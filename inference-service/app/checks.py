"""
Contrôles documentaires (Phase 1b).

Chaque contrôle renvoie un (ou zéro) « flag » au format attendu par GOUNDO :
    { "code", "label", "severity", "score_delta" }
Le score_delta est additionné au score de risque côté Edge Function.

Implémenté ici (fiable, sans modèle commercial) :
- Netteté (flou) par variance du Laplacien — LE contrôle que le client ne peut pas faire.
- OCR (EasyOCR si dispo, sinon Tesseract FR) pour extraire le texte.
- Validation de pièce d'identité malienne — carte biométrique NINA/CEDEAO,
  passeport, OU permis de conduire selon le choix du citoyen (bannière +
  champs NOM/PRÉNOM), tolérante à une qualité d'image moyenne (recherche
  floue de la bannière officielle propre à chaque type).
- Cohérence du nom déclaré vs nom extrait — tolérante aux noms composés
  maliens (plusieurs prénoms / particules) via token_set_ratio + repli
  accents/casse, tout en exigeant un recouvrement minimal de mots.
- Présence du nom du demandeur sur la pièce d'identité (contrôle secondaire).
- Falsification possible par Error Level Analysis (ELA) — signal conservateur.
- Hash perceptuel (average-hash, NON haché cryptographiquement) pour permettre
  une comparaison de similarité (distance de Hamming) entre documents.
- Lecture de la zone MRZ via PassportEye (verso pour la carte biométrique et
  le permis, même page pour le passeport ; absente sur un permis, dégradation
  normale) — chiffres de contrôle vérifiés mathématiquement, nom croisé avec
  l'OCR et le nom déclaré.

Principe de sécurité : en cas de doute (OCR illisible, champs manquants),
on renvoie systématiquement is_valid_type/is_consistent = False. Le système
ne doit JAMAIS présumer qu'un document est valide faute de preuve du contraire.

À renforcer plus tard : LayoutLM pour les champs structurés, détecteurs de
falsification profonds, face-match + liveness, anti-réphoto (moiré).
"""
from __future__ import annotations

import io
import logging
import re
import unicodedata
from datetime import date, datetime
from typing import Any

import cv2
import numpy as np
import pytesseract
from PIL import Image, ImageChops
from rapidfuzz import fuzz

logger = logging.getLogger("goundo.checks")

BLUR_THRESHOLD = 100.0   # variance du Laplacien en dessous de laquelle l'image est jugée floue
ELA_THRESHOLD = 60       # différence max ELA au-delà de laquelle on signale une retouche possible

# Bannière officielle recherchée par correspondance FLOUE (tolérante à l'OCR moyen).
BANNER_MATCH_THRESHOLD = 82   # rapidfuzz.partial_ratio (0-100)
NINA_KEYWORDS = [
    "NINA",
    "NUMERO D'IDENTIFICATION NATIONAL",
    "NUMERO IDENTIFICATION NATIONALE",
    "CARTE D'IDENTITE",
    "IDENTITE NATIONALE",
    "CARTE NINA",
    "CARTE D'IDENTITE CEDEAO",
    "CEDEAO",
    "ECOWAS",
]
PASSEPORT_KEYWORDS = ["PASSEPORT", "PASSPORT"]
PERMIS_KEYWORDS = ["PERMIS DE CONDUIRE", "DRIVING LICENCE", "DRIVING LICENSE", "PERMIS"]

# Mots-clés de type propres à chaque pièce d'identité — le citoyen choisit son
# type dans l'app (voir app/immatriculation/index.tsx) ; la validation applique
# le bon jeu de mots-clés en conséquence.
DOCUMENT_KEYWORDS: dict[str, list[str]] = {
    "biometrique": NINA_KEYWORDS,
    "passeport": PASSEPORT_KEYWORDS,
    "permis": PERMIS_KEYWORDS,
}
DOCUMENT_TYPE_LABEL = {
    "biometrique": "carte d'identité malienne (NINA/CEDEAO)",
    "passeport": "passeport malien",
    "permis": "permis de conduire malien",
}

# Seuils de cohérence des noms (voir name_similarity). token_set_ratio est
# nettement plus tolérant aux noms composés / prénoms multiples maliens que
# token_sort_ratio seul (qui pénalise les différences de longueur).
NAME_SORT_THRESHOLD = 85
NAME_SET_THRESHOLD = 90
MIN_SHARED_TOKENS = 2  # évite qu'un seul prénom commun (ex. « Amadou ») suffise

LABEL = {
    "identite": "Pièce d'identité (recto)",
    "identite_verso": "Pièce d'identité (verso)",
    "residence": "Certificat de résidence",
    "propriete": "Justificatif de propriété",
    "dmc": "Formulaire DMC",
}


def analyze_document(kind: str, content: bytes) -> dict[str, Any]:
    """Analyse un document : extrait le texte (OCR) et calcule des indicateurs image."""
    is_pdf = content[:4] == b"%PDF"
    pil: Image.Image | None = None

    if is_pdf:
        try:
            from pdf2image import convert_from_bytes

            pages = convert_from_bytes(content, first_page=1, last_page=1, dpi=200)
            pil = pages[0].convert("RGB")
        except Exception as exc:
            logger.warning("Rendu PDF impossible (%s): %s", kind, exc)
            return {"text": "", "blur_score": None, "ela_score": None, "perceptual_hash": None, "is_pdf": True}
    else:
        try:
            pil = Image.open(io.BytesIO(content)).convert("RGB")
        except Exception as exc:
            logger.warning("Image illisible (%s): %s", kind, exc)
            return {"text": "", "blur_score": None, "ela_score": None, "perceptual_hash": None, "is_pdf": False}

    # L'OCR (coûteux avec EasyOCR — plusieurs dizaines de secondes par image sur
    # un VPS sans GPU) n'est utile QUE pour le recto de la carte d'identité :
    # c'est le seul document dont le TEXTE est exploité (nom/prénom/bannière).
    # Le verso utilise la MRZ (lecture séparée), les autres documents
    # (résidence/propriété/DMC) ne s'appuient que sur flou/ELA/hash — l'OCR y
    # était exécuté sans jamais être lu, gaspillant l'essentiel du temps de
    # traitement (observé en test réel : ~93s avec, largement sous le seuil
    # sans, pour un lot de 5 documents).
    text = ""
    if kind == "identite":
        try:
            text = _ocr_text(pil)
        except Exception as exc:
            logger.warning("OCR en échec (%s): %s", kind, exc)
            text = ""
        if not text.strip():
            logger.info("OCR n'a extrait aucun texte pour le document '%s' — champs critiques illisibles.", kind)

    # Netteté (uniquement pour les vraies photos, pas les rendus PDF nets par construction)
    blur_score = None
    ela_score = None
    if not is_pdf:
        cv_img = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)
        gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY)
        blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        ela_score = _ela_score(pil)

    return {
        "text": text,
        "blur_score": blur_score,
        "ela_score": ela_score,
        "perceptual_hash": _perceptual_hash(pil) if pil is not None else None,
        "is_pdf": is_pdf,
    }


def _ocr_text(pil: Image.Image) -> str:
    """Extrait le texte d'une image avec EasyOCR si disponible, sinon Tesseract."""
    try:
        import easyocr

        reader = getattr(_ocr_text, "_reader", None)
        if reader is None:
            reader = easyocr.Reader(["fr"], gpu=False)
            _ocr_text._reader = reader
        results = reader.readtext(np.array(pil))
        pieces = [res[1] for res in results if isinstance(res, (list, tuple)) and len(res) >= 2]
        return "\n".join(pieces).strip()
    except Exception:
        return pytesseract.image_to_string(pil, lang="fra")


def _ela_score(pil: Image.Image) -> int:
    """Error Level Analysis : ré-encode en JPEG et mesure la différence maximale."""
    buf = io.BytesIO()
    pil.save(buf, "JPEG", quality=90)
    buf.seek(0)
    recompressed = Image.open(buf).convert("RGB")
    diff = ImageChops.difference(pil, recompressed)
    extrema = diff.getextrema()  # ((min,max), (min,max), (min,max)) pour R,G,B
    return max(e[1] for e in extrema)


def _perceptual_hash(pil: Image.Image) -> str:
    """
    Hash perceptuel (average-hash 8x8 = 64 bits), renvoyé en HEXADÉCIMAL BRUT
    (surtout PAS haché avec SHA-256 : cela détruirait la propriété recherchée —
    deux images visuellement proches doivent produire des hash proches en
    distance de Hamming, ce qu'un hash cryptographique interdit par construction
    du fait de l'effet avalanche). Utilisé pour détecter des quasi-doublons
    (même photo réencodée/recadrée légèrement) entre documents d'une même demande.
    """
    thumb = pil.convert('L').resize((8, 8), Image.Resampling.LANCZOS)
    pixels = np.array(thumb, dtype=np.uint8)
    avg = float(pixels.mean())
    bits = ''.join('1' if px >= avg else '0' for px in pixels.flatten())
    return f"{int(bits, 2):016x}"


def hamming_distance_hex(hash_a: str, hash_b: str) -> int | None:
    """Distance de Hamming entre deux hash hex de même longueur (bits différents)."""
    try:
        int_a, int_b = int(hash_a, 16), int(hash_b, 16)
    except (TypeError, ValueError):
        return None
    return bin(int_a ^ int_b).count("1")


def _fold_accents(text: str) -> str:
    """Retire les diacritiques (é→e, ô→o…) pour une comparaison de noms tolérante
    aux variations de saisie/OCR, sans jamais modifier les valeurs stockées."""
    normalized = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in normalized if not unicodedata.combining(c))


def _looks_like_document(text: str, doc_type: str = "biometrique") -> bool:
    """
    Détection tolérante (correspondance floue) du type de document : bannière
    « RÉPUBLIQUE DU MALI » OU un mot-clé propre au type choisi (biométrique :
    NINA/CEDEAO ; passeport : PASSEPORT/PASSPORT ; permis : PERMIS DE CONDUIRE).
    L'un des deux suffit.

    Exiger les DEUX à la fois (comme avant) est trop strict : sur une photo
    réelle, le haut du document (bannière) ou le titre peut être coupé, flou
    ou surexposé indépendamment l'un de l'autre — observé en test réel sur une
    carte authentique où la bannière n'apparaissait pas du tout dans le texte
    OCR alors que « CEDEAO » restait lisible.

    Comparaison sur les LETTRES SEULES (espaces/ponctuation retirés avant le
    matching flou) : la ponctuation résiduelle de l'OCR (ex. « CEDE] AO » au
    lieu de « CEDEAO ») casse l'alignement du partial_ratio et fait chuter le
    score sous le seuil alors que les lettres, elles, sont correctes — vérifié
    empiriquement (67% avec ponctuation vs 100% lettres seules, sur le même
    texte réel).
    """
    letters_only = "".join(c for c in _fold_accents(text or "").upper() if c.isalpha())
    if not letters_only:
        return False
    has_republique = fuzz.partial_ratio("REPUBLIQUEDUMALI", letters_only) >= BANNER_MATCH_THRESHOLD
    keywords = DOCUMENT_KEYWORDS.get(doc_type, NINA_KEYWORDS)
    has_keyword = any(
        fuzz.partial_ratio("".join(c for c in _fold_accents(keyword).upper() if c.isalpha()), letters_only) >= BANNER_MATCH_THRESHOLD
        for keyword in keywords
    )
    return has_republique or has_keyword


# Mots qui trahissent un LIBELLÉ ou un autre champ (jamais un nom/prénom) : sert
# à ne pas confondre la valeur avec le texte d'étiquette voisin (cartes bilingues).
_NAME_STOPWORDS = (
    "SURNAME", "FIRST", "NAME", "PRENOM", "NOM", "NATIONAL", "SEXE", "SEX",
    "NAISSANCE", "BIRTH", "LIEU", "PLACE", "DELIVRANCE", "ISSUE", "EXPIR",
    "PROFESSION", "OCCUPATION", "SIGNATURE", "MINISTRE", "NINA", "CARTE",
    "REPUBLIQUE", "MALI", "DATE", "CEDEAO", "ECOWAS", "CARD", "NUMERO", "NUMBER",
    "PASSEPORT", "PASSPORT", "PERMIS", "CONDUIRE", "DRIVING", "LICENCE", "LICENSE",
    "CATEGORIE", "CATEGORY", "AUTORITE", "AUTHORITY",
)


def _looks_like_name_value(candidate: str) -> str | None:
    """
    Nettoie une valeur candidate et la rejette si elle ressemble à un libellé
    ou ne contient pas de vrai mot alphabétique (tolérant au bruit OCR).

    Sur ces cartes, les VALEURS imprimées sont toujours en MAJUSCULES, alors
    que les LIBELLÉS sont en casse mixte (« Nom / Surname »). Un fragment de
    libellé mal lu par l'OCR (ex. « Nonr/ Surmnarhe ») garde des minuscules et
    ne matche aucun mot-clé exact des stopwords — on le rejette donc aussi sur
    la casse, en tolérant 1 seule minuscule isolée (bruit OCR ponctuel).
    """
    cleaned = re.sub(r"[^A-Za-zÀ-ſ' -]", " ", candidate)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" '-")
    if len(cleaned) < 2:
        return None
    folded = _fold_accents(cleaned).upper()
    if any(word in folded for word in _NAME_STOPWORDS):
        return None
    if not re.search(r"[A-Za-z]{2,}", folded):
        return None
    if len(re.findall(r"[a-zà-ÿ]", cleaned)) > 1:
        return None
    return cleaned


def _is_prenom_label(line_folded_upper: str) -> bool:
    return "PRENOM" in line_folded_upper or "FIRST" in line_folded_upper


def _is_nom_label(line_folded_upper: str) -> bool:
    # « Nom / Surname » (ou OCR « Non / Surname ») sans être « Prénoms ».
    if "PRENOM" in line_folded_upper:
        return False
    return "SURNAME" in line_folded_upper or bool(re.search(r"\bNO[MN]S?\b", line_folded_upper))


def _extract_labeled_value(lines: list[str], is_label) -> str | None:
    """Extrait la valeur associée à un libellé, en gérant DEUX dispositions :
    - ancienne carte NINA : « NOM : TRAORE » (valeur sur la même ligne)
    - nouvelle carte CEDEAO : « Nom / Surname » puis « TRAORE » (ligne suivante)
    Tolère le bruit OCR et les libellés bilingues."""
    for i, line in enumerate(lines):
        folded = _fold_accents(line).upper()
        if not is_label(folded):
            continue
        # 1) Valeur en ligne, après un séparateur (: ou -), format ancienne carte.
        inline = re.split(r"[:\-]", line, maxsplit=1)
        if len(inline) == 2:
            value = _looks_like_name_value(inline[1])
            if value:
                return value
        # 2) Sinon, la valeur est sur la ligne suivante (format CEDEAO).
        if i + 1 < len(lines):
            value = _looks_like_name_value(lines[i + 1])
            if value:
                return value
    return None


def _extract_names_positional(lines: list[str]) -> tuple[str | None, str | None]:
    """
    Repli quand les libellés eux-mêmes sont trop mal lus par l'OCR pour être
    reconnus (ex. « Prénoms/First names » devenu « Karrrs »), alors que les
    VALEURS juste en dessous restent lisibles. Sur la carte CEDEAO, prénom(s)
    et nom apparaissent toujours consécutivement, juste avant la ligne
    Sexe/Nationalité — on prend donc les deux dernières lignes « qui
    ressemblent à un nom » avant ce repère (pour ignorer un fragment de
    libellé illisible qui précéderait, ex. « Karrrs »).

    La valeur du champ Nationalité (ex. « MALIENNE », parfois tronquée en
    « LIENNE » par l'OCR) est explicitement exclue des candidats : elle suit
    toujours un libellé Nationalité et se glissait sinon comme faux prénom/nom
    (observé en test réel).
    """
    sexe_idx = next(
        (i for i, l in enumerate(lines) if re.search(r"\bSEXE\b|\bSEX\b", _fold_accents(l).upper())),
        None,
    )
    window = lines[:sexe_idx] if sexe_idx is not None else lines[:6]
    excluded = set()
    for i, l in enumerate(window):
        if "NATIONAL" in _fold_accents(l).upper():
            excluded.add(i)
            excluded.add(i + 1)
    candidates = [v for i, l in enumerate(window) if i not in excluded and (v := _looks_like_name_value(l))]
    if len(candidates) < 2:
        return None, None
    prenom, nom = candidates[-2], candidates[-1]
    return nom, prenom


def validate_identity_document(extracted_text: str, doc_type: str = "biometrique") -> dict[str, Any]:
    """
    Valide une pièce d'identité (carte biométrique NINA/CEDEAO, passeport, ou
    permis de conduire — selon `doc_type`, choisi par le citoyen dans l'app) à
    partir du texte OCR. Même logique pour les 3 types, seuls les mots-clés de
    bannière recherchés changent (voir DOCUMENT_KEYWORDS).

    Principe fail-safe : si l'OCR ne parvient pas à lire la bannière officielle
    OU les champs NOM/PRÉNOM, `is_valid_type` est explicitement `False` — on ne
    présume jamais la validité d'un document faute de preuve suffisante.
    """
    raw = extracted_text or ""
    normalized = re.sub(r"\s+", " ", _fold_accents(raw)).strip().upper()

    if not normalized:
        logger.warning("validate_identity_document(%s): texte OCR vide -> is_valid_type=False (fail-safe)", doc_type)
        return {
            "is_valid_type": False,
            "banner_ok": False,
            "is_expired": None,
            "extracted_data": {"nom": None, "prenom": None, "expiry": None},
            "reason": "ocr_vide",
        }

    banner_ok = _looks_like_document(raw, doc_type)

    lines = [l.strip() for l in raw.splitlines() if l.strip()]
    nom = _extract_labeled_value(lines, _is_nom_label)
    prenom = _extract_labeled_value(lines, _is_prenom_label)
    if not (nom and prenom):
        # Libellés illisibles (bruit OCR trop fort) : repli positionnel.
        fallback_nom, fallback_prenom = _extract_names_positional(lines)
        nom = nom or fallback_nom
        prenom = prenom or fallback_prenom

    expiry = None
    for raw_line in lines:
        label_match = re.search(r"DATE\s+D'?EXPIRATION|EXPIRATION|EXPIRY|VALIDITE", _fold_accents(raw_line), flags=re.IGNORECASE)
        if label_match:
            date_match = re.search(r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})", raw_line)
            if date_match:
                expiry = _parse_date(date_match.group(1))
                break

    # Fail-safe explicite : sans NOM et PRÉNOM lisibles, impossible de faire la
    # vérification de cohérence -> on ne peut pas considérer le document valide,
    # même si la bannière officielle a été détectée.
    has_critical_fields = bool(nom) and bool(prenom)
    is_valid_type = banner_ok and has_critical_fields
    reason = None
    if not banner_ok:
        reason = "banniere_non_detectee"
    elif not has_critical_fields:
        reason = "champs_nom_prenom_illisibles"

    if not is_valid_type:
        logger.warning(
            "validate_identity_document(%s): document jugé invalide (banniere_ok=%s, nom=%r, prenom=%r) motif=%s",
            doc_type, banner_ok, nom, prenom, reason,
        )

    expiry_text = expiry.isoformat() if isinstance(expiry, date) else None
    is_expired = bool(expiry and isinstance(expiry, date) and expiry < date.today())

    return {
        "is_valid_type": is_valid_type,
        "banner_ok": banner_ok,  # type de document reconnu (indépendant de la lisibilité des champs)
        "is_expired": is_expired,
        "extracted_data": {
            "nom": nom,
            "prenom": prenom,
            "expiry": expiry_text,
        },
        "reason": reason,
    }


def _parse_date(value: str) -> date | None:
    cleaned = value.strip().replace(" ", "")
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d/%m/%y", "%d-%m-%y"):
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue
    return None


def name_similarity(name_a: str, name_b: str) -> dict[str, Any]:
    """
    Compare deux noms de façon tolérante aux noms composés maliens (plusieurs
    prénoms, particules) : on combine token_sort_ratio (ordre des mots) et
    token_set_ratio (tolère qu'un nom soit un sous-ensemble de mots de l'autre,
    ex. « Amadou Traoré » vs « Amadou Oumar Traoré »), sur des chaînes sans
    accents/casse. Un recouvrement minimal de MOTS COMMUNS est exigé pour
    empêcher qu'un seul prénom partagé (très fréquent) ne suffise à valider
    une identité dont le NOM DE FAMILLE diffère réellement.
    """
    a = _fold_accents(name_a).lower().strip()
    b = _fold_accents(name_b).lower().strip()
    if not a or not b:
        return {"is_consistent": False, "similarity_score": 0, "method": "champs_vides"}

    tokens_a = set(t for t in re.split(r"\s+", a) if len(t) > 1)
    tokens_b = set(t for t in re.split(r"\s+", b) if len(t) > 1)
    shared = tokens_a & tokens_b

    sort_score = fuzz.token_sort_ratio(a, b)
    set_score = fuzz.token_set_ratio(a, b)

    consistent = (sort_score >= NAME_SORT_THRESHOLD) or (
        set_score >= NAME_SET_THRESHOLD and len(shared) >= min(MIN_SHARED_TOKENS, len(tokens_a), len(tokens_b))
    )

    return {
        "is_consistent": consistent,
        "similarity_score": max(sort_score, set_score),
        "sort_score": sort_score,
        "set_score": set_score,
        "shared_tokens": len(shared),
        "method": "token_set" if set_score >= sort_score else "token_sort",
    }


def read_mrz(content: bytes) -> dict[str, Any]:
    """
    Lit la zone MRZ (bande de texte normalisée ICAO 9303) via PassportEye —
    localisation + OCR de la bande + vérification des chiffres de contrôle
    intégrés au format (falsifier un champ sans recalculer le bon chiffre de
    contrôle devient détectable mathématiquement, sans base de données externe).
    PassportEye détecte automatiquement le format (TD1 3 lignes — carte
    biométrique, verso — ou TD3 2 lignes — passeport, même page que la photo).

    Sur un permis de conduire (pas de format MRZ standardisé), l'appel échoue
    simplement à trouver une bande — mrz_found=False, dégradation normale, pas
    une erreur.

    Fail-safe : toute erreur (bande absente, illisible) renvoie mrz_found=False
    plutôt que de lever une exception — l'absence de MRZ ne doit jamais faire
    planter l'analyse, seulement priver la demande de ce signal de confiance.
    """
    try:
        from passporteye import read_mrz as _read_mrz

        mrz = _read_mrz(io.BytesIO(content))
        if mrz is None:
            return {"mrz_found": False}
        data = mrz.to_dict()
    except Exception as exc:
        logger.warning("read_mrz: lecture MRZ impossible: %s", exc)
        return {"mrz_found": False}

    nom = (data.get("surname") or "").strip() or None
    prenom = (data.get("names") or "").strip() or None
    checks_ok = all(
        data.get(k) for k in ("valid_number", "valid_date_of_birth", "valid_expiration_date", "valid_composite")
    )

    if not checks_ok:
        logger.warning(
            "read_mrz: chiffres de contrôle MRZ invalides (falsification possible) — %s",
            {k: data.get(k) for k in ("valid_number", "valid_date_of_birth", "valid_expiration_date", "valid_composite")},
        )

    return {
        "mrz_found": True,
        "valid_score": data.get("valid_score"),
        "checks_ok": checks_ok,
        "nom": nom,
        "prenom": prenom,
        "date_naissance": data.get("date_of_birth"),
        "expiration": data.get("expiration_date"),
        "numero_document": data.get("number"),
    }


def cross_checks(per_doc: dict[str, dict], applicant: dict) -> list[dict]:
    """Produit la liste des flags à partir des analyses par document + infos demandeur."""
    checks: list[dict] = []

    # 1) Flou / illisibilité (par photo)
    for kind, r in per_doc.items():
        b = r.get("blur_score")
        if b is not None and b < BLUR_THRESHOLD:
            checks.append({
                "code": "photo_floue",
                "label": f"{LABEL.get(kind, kind)} : photo floue ou illisible",
                "severity": "moyen",
                "score_delta": 30,
            })

    # 2) Le nom du demandeur figure-t-il sur la pièce d'identité ? (contrôle
    # secondaire, plus permissif que la comparaison de noms faite dans
    # main.py — celle-ci reste la barrière primaire de cohérence des noms.)
    idr = per_doc.get("identite")
    full = f"{applicant.get('prenom', '')} {applicant.get('nom', '')}".strip()
    nom = (applicant.get("nom") or "").strip()
    if idr and full:
        text = _fold_accents(idr.get("text") or "").lower()
        if text.strip():
            score_full = fuzz.partial_ratio(_fold_accents(full).lower(), text)
            score_nom = fuzz.partial_ratio(_fold_accents(nom).lower(), text) if nom else 0
            if score_full < 75 and score_nom < 85:
                checks.append({
                    "code": "nom_absent_piece",
                    "label": "Le nom du demandeur ne figure pas clairement sur la pièce d'identité",
                    "severity": "élevé",
                    "score_delta": 50,
                })

    # 3) Falsification possible (ELA) — conservateur
    for kind, r in per_doc.items():
        e = r.get("ela_score")
        if e is not None and e > ELA_THRESHOLD:
            checks.append({
                "code": "falsification_possible",
                "label": f"{LABEL.get(kind, kind)} : zone potentiellement retouchée (à vérifier)",
                "severity": "moyen",
                "score_delta": 35,
            })

    # 4) Quasi-doublons entre documents de LA MÊME demande (photo identique
    # réencodée/recadrée servant pour deux pièces différentes) — le SHA-256
    # exact côté Edge Function ne détecte que les fichiers BYTE-À-BYTE identiques.
    HAMMING_NEAR_DUP = 6  # sur 64 bits ; <=6 bits de différence = quasi-identique
    # Le recto et le verso d'une MÊME carte se ressemblent forcément (même carte,
    # même fond, même cadrage) : on exclut cette paire de la détection visuelle
    # pour éviter un faux rejet de documents pourtant légitimes.
    exempt_pairs = {frozenset({"identite", "identite_verso"})}
    kinds = list(per_doc.keys())
    for i in range(len(kinds)):
        for j in range(i + 1, len(kinds)):
            if frozenset({kinds[i], kinds[j]}) in exempt_pairs:
                continue
            ha = per_doc[kinds[i]].get("perceptual_hash")
            hb = per_doc[kinds[j]].get("perceptual_hash")
            if not ha or not hb:
                continue
            dist = hamming_distance_hex(ha, hb)
            if dist is not None and dist <= HAMMING_NEAR_DUP:
                checks.append({
                    "code": "documents_visuellement_identiques",
                    "label": f"{LABEL.get(kinds[i], kinds[i])} et {LABEL.get(kinds[j], kinds[j])} semblent être la même photo (distance {dist}/64)",
                    "severity": "élevé",
                    "score_delta": 70,
                })

    return checks
