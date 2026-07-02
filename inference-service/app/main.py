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
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

from .checks import (
    BLUR_THRESHOLD,
    analyze_document,
    cross_checks,
    name_similarity,
    read_mrz_verso,
    validate_nina_card,
    verify_document_consistency,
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
    documents: list[Document] = []
    applicant: Applicant = Applicant()


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.post("/v1/analyze")
async def analyze(payload: AnalyzeIn, x_inference_secret: str | None = Header(default=None)) -> dict:
    if INFERENCE_SECRET and x_inference_secret != INFERENCE_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized")

    per_doc: dict[str, dict] = {}
    ocr: dict[str, dict] = {}
    nina_data: dict[str, object] | None = None
    nina_validation: dict[str, object] = {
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
                nina_validation = validate_nina_card(res.get("text") or "")
                nina_data = nina_validation.get("extracted_data", {})
            elif doc.kind == "identite_verso":
                mrz = read_mrz_verso(content)

            ocr[doc.kind] = {
                "texte": (res.get("text") or "")[:600],
                "blur_score": res.get("blur_score"),
                "phash": res.get("perceptual_hash"),
                "is_valid_nina": nina_validation.get("is_valid_type") if doc.kind == "identite" else None,
                "extracted_data": nina_validation.get("extracted_data", {}) if doc.kind == "identite" else None,
                "is_expired": nina_validation.get("is_expired") if doc.kind == "identite" else None,
                "invalid_reason": nina_validation.get("reason") if doc.kind == "identite" else None,
                "mrz": mrz if doc.kind == "identite_verso" else None,
            }

    checks = cross_checks(per_doc, payload.applicant.model_dump())

    identite_ocr = ocr.get("identite")
    is_valid_nina = bool(identite_ocr and identite_ocr.get("is_valid_nina") is True)
    is_expired = bool(identite_ocr and identite_ocr.get("is_expired") is True)

    if identite_ocr and not is_valid_nina:
        checks.append({
            "code": "piece_identite_non_nina",
            "label": "La pièce fournie ne ressemble pas à une carte NINA valide "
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

    # Nom déclaré = prénom ET nom du demandeur (l'un seul ne suffit pas à une
    # vérification fiable — un ancien bug ne comparait que le prénom).
    invoice_name = " ".join(part for part in [payload.applicant.prenom, payload.applicant.nom] if part).strip() or None
    consistency = verify_document_consistency(nina_data or {}, invoice_name)
    if not consistency.get("is_consistent"):
        checks.append({
            "code": "nom_non_concordant",
            "label": "Le nom déclaré ne correspond pas au nom lu sur la pièce d'identité "
                      f"(similarité {consistency.get('similarity_score', 0)}%).",
            "severity": "élevé",
            "score_delta": 60,
        })

    # --- Verso (zone MRZ) : chiffres de contrôle + croisement des noms. ---
    # Fail-safe : l'absence de MRZ lisible (photo verso imparfaite) n'entraîne
    # PAS de rejet à elle seule — seul un signal AVÉRÉ (contrôle invalide, ou
    # noms qui se contredisent) est traité comme une preuve de fraude.
    mrz_composite_invalid = False
    mrz_recto_mismatch = False
    if mrz.get("mrz_found"):
        if not mrz.get("checks_ok"):
            mrz_composite_invalid = True
            checks.append({
                "code": "verso_mrz_invalide",
                "label": "Les chiffres de contrôle de la zone MRZ (verso) ne correspondent pas aux données "
                          "— falsification probable du document.",
                "severity": "élevé",
                "score_delta": 90,
            })

        mrz_full = " ".join(part for part in [mrz.get("prenom"), mrz.get("nom")] if part).strip()
        if mrz_full and nina_data and (nina_data.get("nom") or nina_data.get("prenom")):
            recto_full = " ".join(part for part in [nina_data.get("prenom"), nina_data.get("nom")] if part).strip()
            if recto_full and not name_similarity(mrz_full, recto_full)["is_consistent"]:
                mrz_recto_mismatch = True
                checks.append({
                    "code": "verso_recto_non_concordant",
                    "label": "Le nom lu au verso (zone MRZ) ne correspond pas au nom lu au recto de la pièce.",
                    "severity": "élevé",
                    "score_delta": 70,
                })
        if mrz_full and invoice_name and not name_similarity(mrz_full, invoice_name)["is_consistent"]:
            checks.append({
                "code": "nom_non_concordant_mrz",
                "label": "Le nom déclaré ne correspond pas au nom lu dans la zone MRZ (verso).",
                "severity": "élevé",
                "score_delta": 60,
            })

    blur_score = identite_ocr.get("blur_score") if identite_ocr else None
    is_blurry = blur_score is not None and blur_score < BLUR_THRESHOLD

    # --- Décision déterministe : un signal fort et avéré impose REJECT,
    # indépendamment du score agrégé (qui ne sert qu'à l'indicateur global). ---
    reject_reasons: list[str] = []
    if identite_ocr and not is_valid_nina:
        reject_reasons.append("pièce d'identité non reconnue comme carte NINA valide")
    if is_expired:
        reject_reasons.append("pièce d'identité expirée")
    if not consistency.get("is_consistent"):
        reject_reasons.append("nom déclaré non concordant avec la pièce d'identité")
    if any(c["code"] == "documents_visuellement_identiques" for c in checks):
        reject_reasons.append("documents visuellement identiques fournis pour des pièces différentes")
    if mrz_composite_invalid:
        reject_reasons.append("zone MRZ du verso invalide (chiffres de contrôle incohérents)")
    if mrz_recto_mismatch:
        reject_reasons.append("nom du verso (MRZ) non concordant avec le nom du recto")
    if any(c["code"] == "nom_non_concordant_mrz" for c in checks):
        reject_reasons.append("nom déclaré non concordant avec la zone MRZ du verso")

    if reject_reasons:
        recommendation = "REJECT"
    elif is_blurry:
        recommendation = "REVIEW"
    else:
        recommendation = "APPROVE"

    quality_points = 0 if is_blurry else 20
    authenticity_points = 40 if is_valid_nina and not is_expired else 0
    consistency_points = 40 if consistency.get("is_consistent") else 0
    mrz_bonus = 10 if mrz.get("mrz_found") and mrz.get("checks_ok") and not mrz_recto_mismatch else 0
    global_trust_score = min(100, quality_points + authenticity_points + consistency_points + mrz_bonus)

    logger.info(
        "demande=%s recommendation=%s trust_score=%s valid_nina=%s expired=%s consistent=%s mrz_found=%s mrz_ok=%s reasons=%s",
        payload.demande_id, recommendation, global_trust_score, is_valid_nina, is_expired,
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
