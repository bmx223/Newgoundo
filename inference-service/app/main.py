"""
GOUNDO — Service d'inférence documentaire (Phase 1b).

Implémente le contrat `POST /v1/analyze` appelé par l'Edge Function
`analyze-immatriculation`. Télécharge les documents via leurs URLs signées,
exécute l'OCR + les contrôles (flou, cohérence du nom, falsification), et
renvoie `{ "ocr": {...}, "checks": [...], "recommendation": ... }`.
Le service N'ÉCRIT PAS en base.

Démarrage : `uvicorn app.main:app --host 0.0.0.0 --port 8080`
Sécurité : si la variable d'env INFERENCE_SECRET est définie, l'en-tête
`x-inference-secret` doit correspondre.

Principe de décision : `recommendation` est calculée par des RÈGLES
DÉTERMINISTES (pas seulement un score agrégé) — un signal fort isolé
(pièce non-NINA, expirée, ou nom non concordant) impose REJECT, même si
d'autres critères (netteté...) sont bons. Un score agrégé seul pourrait
diluer une fraude évidente derrière une bonne moyenne ; ce n'est pas
acceptable ici. `global_trust_score` (0-100, haut = fiable) reste fourni
à titre indicatif pour le tableau de bord agent.
"""
from __future__ import annotations

import logging
import os

import httpx
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

from .checks import (
    BLUR_THRESHOLD,
    DOCUMENT_TYPE_LABEL,
    analyze_document,
    cross_checks,
    name_similarity,
    read_mrz,
    validate_identity_document,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("goundo.inference")

app = FastAPI(title="GOUNDO Inference", version="1.1")
INFERENCE_SECRET = os.environ.get("INFERENCE_SECRET")


class Document(BaseModel):
    kind: str
    signed_url: str


class Applicant(BaseModel):
    nom: str = ""
    prenom: str = ""
    telephone: str = ""
    adresse: str = ""


class AnalyzeIn(BaseModel):
    demande_id: str
    document_type: str = "biometrique"  # biometrique | passeport | permis — choisi par le citoyen dans l'app
    documents: list[Document] = []
    applicant: Applicant = Applicant()


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/v1/analyze")
async def analyze(payload: AnalyzeIn, x_inference_secret: str | None = Header(default=None)) -> dict:
    if INFERENCE_SECRET and x_inference_secret != INFERENCE_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized")

    # biometrique / passeport / permis — détermine les mots-clés de bannière
    # attendus (validate_identity_document) et où chercher la MRZ (ci-dessous).
    document_type = payload.document_type if payload.document_type in DOCUMENT_TYPE_LABEL else "biometrique"

    per_doc: dict[str, dict] = {}
    ocr: dict[str, dict] = {}
    id_data: dict[str, object] | None = None
    id_validation: dict[str, object] = {
        "is_valid_type": False,
        "is_expired": None,
        "extracted_data": {"nom": None, "prenom": None, "expiry": None},
        "reason": "document_non_fourni",
    }
    mrz: dict[str, object] = {"mrz_found": False}

    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
        for doc in payload.documents:
            try:
                resp = await client.get(doc.signed_url)
                resp.raise_for_status()
                content = resp.content
            except Exception as exc:
                logger.error("demande=%s document=%s: téléchargement impossible (%s)", payload.demande_id, doc.kind, exc)
                continue

            res = analyze_document(doc.kind, content)
            per_doc[doc.kind] = res

            if doc.kind == "identite":
                id_validation = validate_identity_document(res.get("text") or "", document_type)
                id_data = id_validation.get("extracted_data", {})
                # Le passeport tient sur UNE SEULE page : la bande MRZ (TD3) est
                # au bas de la MÊME photo que le nom/la bannière — contrairement
                # à la carte biométrique où elle est sur une photo séparée
                # (verso). PassportEye détecte le format automatiquement.
                if document_type == "passeport":
                    mrz = read_mrz(content)
            elif doc.kind == "identite_verso":
                # Carte biométrique : MRZ attendue (verso). Permis de conduire :
                # pas de format MRZ standardisé — l'appel échoue simplement à
                # en trouver une (mrz_found=False), dégradation normale.
                mrz = read_mrz(content)

            ocr[doc.kind] = {
                "texte": (res.get("text") or "")[:600],
                "blur_score": res.get("blur_score"),
                "phash": res.get("perceptual_hash"),
                "is_valid_type": id_validation.get("is_valid_type") if doc.kind == "identite" else None,
                "banner_ok": id_validation.get("banner_ok") if doc.kind == "identite" else None,
                "extracted_data": id_validation.get("extracted_data", {}) if doc.kind == "identite" else None,
                "is_expired": id_validation.get("is_expired") if doc.kind == "identite" else None,
                "invalid_reason": id_validation.get("reason") if doc.kind == "identite" else None,
                "mrz": mrz if doc.kind in ("identite", "identite_verso") and mrz.get("mrz_found") else None,
            }

    checks = cross_checks(per_doc, payload.applicant.model_dump())

    identite_ocr = ocr.get("identite")
    is_expired = bool(identite_ocr and identite_ocr.get("is_expired") is True)

    # --- Zone MRZ du verso : source de nom la PLUS FIABLE quand elle est lue
    # (lecture machine + chiffres de contrôle). L'OCR du recto reste utile mais
    # son extraction dépend du format de carte (ancienne NINA vs CEDEAO). ---
    # NB : un échec de contrôle MRZ est TRAITÉ COMME UN SIGNAL DE QUALITÉ, pas
    # comme une preuve de fraude — la lecture MRZ sur une photo prise au
    # téléphone (angle, reflet, flou) est bruitée, et un seul caractère mal lu
    # invalide le chiffre de contrôle sur une carte pourtant authentique
    # (observé en test réel). Seule une bannière/nom illisibles AU RECTO ET
    # une MRZ absente/invalide AU VERSO, ENSEMBLE, remettent en cause la pièce.
    mrz_full = " ".join(part for part in [mrz.get("prenom"), mrz.get("nom")] if part).strip() or None
    mrz_composite_invalid = bool(mrz.get("mrz_found")) and not bool(mrz.get("checks_ok"))
    if mrz_composite_invalid:
        checks.append({
            "code": "verso_mrz_qualite_insuffisante",
            "label": "La zone MRZ (verso) a été lue mais les chiffres de contrôle ne correspondent pas — "
                      "probablement une photo de qualité insuffisante (reprendre avec un meilleur éclairage), "
                      "pas nécessairement une fraude.",
            "severity": "moyen",
            "score_delta": 20,
        })

    # --- Distinction CLÉ : « mauvais type de document » (fraude → REJECT) vs
    # « champs illisibles / photo floue » (qualité → REVIEW). Ne pas confondre
    # « je n'arrive pas à LIRE la carte » avec « ce n'est PAS une carte ». ---
    banner_ok = bool(identite_ocr and identite_ocr.get("banner_ok") is True)
    mrz_valid = bool(mrz.get("mrz_found")) and bool(mrz.get("checks_ok"))
    # Le document est-il bien du type déclaré (bannière OU MRZ) ? Indépendant de
    # la lisibilité des champs — c'est ce qui distingue une vraie pièce (même
    # floue) d'un tout autre document (ex. une ordonnance médicale).
    right_document_type = banner_ok or mrz_valid
    doc_type_label = DOCUMENT_TYPE_LABEL.get(document_type, "pièce d'identité malienne")
    if identite_ocr and not right_document_type:
        checks.append({
            "code": "piece_identite_type_invalide",
            "label": f"La pièce fournie ne ressemble pas à un(e) {doc_type_label} valide "
                      f"({identite_ocr.get('invalid_reason') or 'non déterminé'}).",
            "severity": "élevé",
            "score_delta": 80,
        })
    if is_expired:
        checks.append({
            "code": "piece_identite_expiree",
            "label": "La pièce d'identité fournie est expirée.",
            "severity": "élevé",
            "score_delta": 80,
        })

    # Nom déclaré = prénom ET nom du demandeur (l'un seul ne suffit pas).
    invoice_name = " ".join(part for part in [payload.applicant.prenom, payload.applicant.nom] if part).strip() or None
    recto_full = " ".join(part for part in [(id_data or {}).get("prenom"), (id_data or {}).get("nom")] if part).strip() or None
    # La MRZ (mrz_valid, cf. plus haut) n'est prioritaire QUE si ses chiffres de
    # contrôle sont valides — sinon son texte est aussi bruité que
    # « SOUMAILAS         KSSS » (constaté en test réel sur une vraie carte),
    # pas plus fiable que le recto. Sans cette garde, un OCR MRZ bruité
    # pouvait à la fois échouer son propre contrôle ET être quand même utilisé
    # pour rejeter le recto comme « non concordant » — un double signal de
    # fraude tiré d'UNE SEULE lecture déjà connue pour ne pas être fiable.
    ref_name = (mrz_full if mrz_valid else None) or recto_full

    # `is_consistent` a TROIS états : True (concordant), False (nom lu MAIS
    # différent = fraude), None (nom illisible sur la pièce = on ne peut pas
    # comparer -> problème de qualité, PAS une fraude).
    name_unreadable = False
    if not invoice_name:
        consistency = {"is_consistent": False, "similarity_score": 0, "method": "nom_declare_absent"}
    elif not ref_name:
        consistency = {"is_consistent": None, "similarity_score": 0, "method": "nom_piece_illisible"}
        name_unreadable = True
    else:
        consistency = name_similarity(ref_name, invoice_name)
    # REJECT « nom non concordant » UNIQUEMENT si un nom a pu être LU et diffère.
    if consistency.get("is_consistent") is False:
        ref_source = "la zone MRZ (verso)" if mrz_full else "la pièce d'identité (recto)"
        checks.append({
            "code": "nom_non_concordant",
            "label": f"Le nom déclaré ne correspond pas au nom lu sur {ref_source} "
                      f"(similarité {consistency.get('similarity_score', 0)}%).",
            "severity": "élevé",
            "score_delta": 60,
        })

    # Carte du bon type mais champs illisibles (photo floue) : signal de QUALITÉ
    # -> l'usager doit reprendre une photo nette, ce n'est pas une fraude.
    id_unreadable = right_document_type and not ref_name
    if id_unreadable:
        checks.append({
            "code": "piece_identite_illisible",
            "label": "La carte d'identité est reconnue mais le nom n'a pas pu être lu "
                      "(photo floue ou reflet). Reprenez une photo nette du recto.",
            "severity": "moyen",
            "score_delta": 30,
        })

    # Croisement recto ↔ MRZ : signal de fraude UNIQUEMENT si la MRZ est FIABLE
    # (chiffres de contrôle valides) ET contredit le recto. Une MRZ dont le
    # contrôle échoue déjà est trop bruitée pour servir de preuve de fraude
    # contre le recto — elle est déjà traitée comme un problème de qualité
    # (verso_mrz_qualite_insuffisante), pas dupliquée ici comme second rejet.
    mrz_recto_mismatch = False
    if mrz_valid and mrz_full and recto_full and not name_similarity(mrz_full, recto_full)["is_consistent"]:
        mrz_recto_mismatch = True
        checks.append({
            "code": "verso_recto_non_concordant",
            "label": "Le nom lu au verso (zone MRZ) ne correspond pas au nom lu au recto de la pièce.",
            "severity": "élevé",
            "score_delta": 70,
        })

    blur_score = identite_ocr.get("blur_score") if identite_ocr else None
    is_blurry = blur_score is not None and blur_score < BLUR_THRESHOLD

    # --- Décision déterministe : le REJECT est réservé aux PREUVES POSITIVES
    # de fraude. Un simple problème de LISIBILITÉ (photo floue) n'est jamais un
    # rejet dur : il déclenche REVIEW (l'usager reprend la photo / l'agent
    # tranche), pour ne pas refuser une carte authentique mal photographiée. ---
    reject_reasons: list[str] = []
    if identite_ocr and not right_document_type:
        reject_reasons.append(f"pièce d'identité non reconnue comme {doc_type_label} valide")
    if is_expired:
        reject_reasons.append("pièce d'identité expirée")
    if consistency.get("is_consistent") is False:  # nom LU mais différent (None = illisible ≠ fraude)
        reject_reasons.append("nom déclaré non concordant avec la pièce d'identité")
    if any(c["code"] == "documents_visuellement_identiques" for c in checks):
        reject_reasons.append("documents visuellement identiques fournis pour des pièces différentes")
    # mrz_composite_invalid n'entraîne PAS de rejet automatique (voir commentaire
    # plus haut — trop souvent un artefact de qualité photo, pas une fraude) ;
    # reste visible dans `checks` comme signal secondaire pour l'agent.
    if mrz_recto_mismatch:
        reject_reasons.append("nom du verso (MRZ) non concordant avec le nom du recto")

    # Problèmes de qualité (non frauduleux) qui justifient une revue plutôt qu'un rejet.
    needs_review = is_blurry or id_unreadable or name_unreadable or mrz_composite_invalid

    if reject_reasons:
        recommendation = "REJECT"
    elif needs_review:
        recommendation = "REVIEW"
    else:
        recommendation = "APPROVE"

    quality_points = 0 if is_blurry else 20
    authenticity_points = 40 if right_document_type and not is_expired else 0
    consistency_points = 40 if consistency.get("is_consistent") is True else 0
    mrz_bonus = 10 if mrz.get("mrz_found") and mrz.get("checks_ok") and not mrz_recto_mismatch else 0
    global_trust_score = min(100, quality_points + authenticity_points + consistency_points + mrz_bonus)

    logger.info(
        "demande=%s recommendation=%s trust_score=%s right_type=%s expired=%s consistent=%s mrz_found=%s mrz_ok=%s reasons=%s",
        payload.demande_id, recommendation, global_trust_score, right_document_type, is_expired,
        consistency.get("is_consistent"), mrz.get("mrz_found"), mrz.get("checks_ok"), reject_reasons,
    )

    return {
        "ocr": ocr,
        "checks": checks,
        "global_trust_score": global_trust_score,
        "recommendation": recommendation,
        "reject_reasons": reject_reasons,
        "consistency": consistency,
    }


# --- Espace de test « hors app » -------------------------------------------
# Permet d'envoyer directement des photos de pièce d'identité (recto/verso)
# au service, sans passer par une demande d'immatriculation complète (5
# documents, écriture en base). Utile pour entraîner/valider le traitement
# OCR + MRZ sur de vraies pièces avant de les tester dans l'app. Protégé par
# le même secret que /v1/analyze. Couvre les 3 types (biometrique/passeport/
# permis) via le même paramètre document_type que /v1/analyze.

@app.post("/v1/test-card")
async def test_card(
    recto: UploadFile = File(...),
    verso: UploadFile | None = File(None),
    document_type: str = Form("biometrique"),
    nom_declare: str = Form(""),
    prenom_declare: str = Form(""),
    x_inference_secret: str | None = Header(default=None),
) -> dict:
    if INFERENCE_SECRET and x_inference_secret != INFERENCE_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if document_type not in DOCUMENT_TYPE_LABEL:
        document_type = "biometrique"

    recto_bytes = await recto.read()
    recto_res = analyze_document("identite", recto_bytes)
    id_validation = validate_identity_document(recto_res.get("text") or "", document_type)
    # Passeport : la MRZ (TD3) est sur la MÊME page que la photo/le nom.
    recto_mrz = read_mrz(recto_bytes) if document_type == "passeport" else {"mrz_found": False}

    result: dict = {
        "document_type": document_type,
        "recto": {
            "texte_ocr": recto_res.get("text"),
            "blur_score": recto_res.get("blur_score"),
            "ela_score": recto_res.get("ela_score"),
            "banniere_reconnue": id_validation.get("banner_ok"),
            "nom_extrait": id_validation.get("extracted_data", {}).get("nom"),
            "prenom_extrait": id_validation.get("extracted_data", {}).get("prenom"),
            "date_expiration": id_validation.get("extracted_data", {}).get("expiry"),
            "expiree": id_validation.get("is_expired"),
            "motif_si_invalide": id_validation.get("reason"),
            "mrz_meme_page": recto_mrz if recto_mrz.get("mrz_found") else None,
        },
        "verso": None,
        "coherence_recto_verso": None,
        "coherence_nom_declare": None,
    }

    # MRZ effective pour la cohérence : verso (biométrique/permis) ou même
    # page que le recto (passeport).
    mrz = recto_mrz
    if verso is not None:
        verso_bytes = await verso.read()
        verso_res = analyze_document("identite_verso", verso_bytes)
        mrz = read_mrz(verso_bytes)
        result["verso"] = {
            "blur_score": verso_res.get("blur_score"),
            "mrz_trouvee": mrz.get("mrz_found"),
            "mrz_chiffres_controle_ok": mrz.get("checks_ok"),
            "mrz_score_confiance": mrz.get("valid_score"),
            "nom_extrait": mrz.get("nom"),
            "prenom_extrait": mrz.get("prenom"),
            "date_naissance": mrz.get("date_naissance"),
            "date_expiration": mrz.get("expiration"),
            "numero_document": mrz.get("numero_document"),
        }

    mrz_full = " ".join(p for p in [mrz.get("prenom"), mrz.get("nom")] if p).strip()
    recto_full = " ".join(p for p in [id_validation.get("extracted_data", {}).get("prenom"), id_validation.get("extracted_data", {}).get("nom")] if p).strip()
    if mrz_full and recto_full and verso is not None:
        result["coherence_recto_verso"] = name_similarity(mrz_full, recto_full)

    declared = " ".join(p for p in [prenom_declare, nom_declare] if p).strip()
    if declared:
        ref = mrz_full or recto_full
        if ref:
            result["coherence_nom_declare"] = name_similarity(ref, declared)

    return result


TEST_PAGE_HTML = """<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GOUNDO — Test carte d'identité</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 640px; margin: 24px auto; padding: 0 16px; background: #F8FAFC; color: #1E293B; }
  h1 { font-size: 20px; }
  .field { margin-bottom: 16px; }
  label { display: block; font-weight: 700; font-size: 13px; margin-bottom: 6px; }
  input[type=file], input[type=text], input[type=password], select { width: 100%; padding: 10px; border: 1px solid #E2E8F0; border-radius: 8px; box-sizing: border-box; background: #fff; }
  button { background: #0B6E5F; color: #fff; border: none; padding: 12px 20px; border-radius: 8px; font-weight: 700; cursor: pointer; }
  button:disabled { opacity: 0.6; }
  pre { background: #0F172A; color: #E8EEF6; padding: 16px; border-radius: 8px; overflow-x: auto; font-size: 12.5px; white-space: pre-wrap; word-break: break-word; }
  .hint { color: #64748B; font-size: 12px; margin-top: -10px; margin-bottom: 16px; }
</style>
</head>
<body>
  <h1>🪪 GOUNDO — Test pièce d'identité (hors app)</h1>
  <p class="hint">Envoie directement une photo de pièce d'identité au service, sans passer par une demande d'immatriculation. Pour entraîner/valider l'OCR + la MRZ sur de vraies pièces (carte biométrique, passeport, permis de conduire).</p>

  <form id="f">
    <div class="field">
      <label>Clé secrète (INFERENCE_SECRET)</label>
      <input type="password" name="secret" required>
    </div>
    <div class="field">
      <label>Type de pièce</label>
      <select name="document_type" id="docType">
        <option value="biometrique">Carte biométrique (NINA/CEDEAO)</option>
        <option value="passeport">Passeport</option>
        <option value="permis">Permis de conduire</option>
      </select>
    </div>
    <div class="field">
      <label id="rectoLabel">Recto (obligatoire)</label>
      <input type="file" name="recto" accept="image/*" required>
    </div>
    <div class="field" id="versoField">
      <label>Verso (optionnel — pour tester la MRZ)</label>
      <input type="file" name="verso" accept="image/*">
    </div>
    <div class="field">
      <label>Prénom déclaré (optionnel — pour tester la cohérence des noms)</label>
      <input type="text" name="prenom_declare">
    </div>
    <div class="field">
      <label>Nom déclaré (optionnel)</label>
      <input type="text" name="nom_declare">
    </div>
    <button type="submit" id="btn">Analyser</button>
  </form>

  <h2 style="margin-top:24px">Résultat</h2>
  <pre id="out">En attente...</pre>

<script>
const form = document.getElementById('f');
const out = document.getElementById('out');
const btn = document.getElementById('btn');
const docType = document.getElementById('docType');
const versoField = document.getElementById('versoField');
const rectoLabel = document.getElementById('rectoLabel');
function updateFieldsForType() {
  const isPasseport = docType.value === 'passeport';
  versoField.style.display = isPasseport ? 'none' : 'block';
  rectoLabel.textContent = isPasseport ? 'Page d\\'identité (obligatoire — contient photo + nom + MRZ)' : 'Recto (obligatoire)';
}
docType.addEventListener('change', updateFieldsForType);
updateFieldsForType();
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  const secret = fd.get('secret');
  fd.delete('secret');
  btn.disabled = true;
  out.textContent = 'Analyse en cours (peut prendre 30-90s avec EasyOCR)...';
  try {
    const res = await fetch('/v1/test-card', {
      method: 'POST',
      headers: { 'x-inference-secret': secret },
      body: fd,
    });
    const json = await res.json();
    out.textContent = JSON.stringify(json, null, 2);
  } catch (err) {
    out.textContent = 'Erreur : ' + err;
  } finally {
    btn.disabled = false;
  }
});
</script>
</body>
</html>
"""


@app.get("/test", response_class=HTMLResponse)
def test_page() -> str:
    return TEST_PAGE_HTML
