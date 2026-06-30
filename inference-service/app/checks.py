"""
Contrôles documentaires (Phase 1b).

Chaque contrôle renvoie un (ou zéro) « flag » au format attendu par GOUNDO :
    { "code", "label", "severity", "score_delta" }
Le score_delta est additionné au score de risque côté Edge Function.

Implémenté ici (fiable, sans modèle commercial) :
- Netteté (flou) par variance du Laplacien — LE contrôle que le client ne peut pas faire.
- OCR (Tesseract, français) pour extraire le texte.
- Présence du nom du demandeur sur la pièce d'identité (cohérence).
- Falsification possible par Error Level Analysis (ELA) — signal conservateur.

À renforcer plus tard : MRZ (PassportEye), LayoutLM pour les champs structurés,
détecteurs de falsification profonds, face-match + liveness, anti-réphoto (moiré).
"""
from __future__ import annotations

import io
from typing import Any

import cv2
import numpy as np
import pytesseract
from PIL import Image, ImageChops
from rapidfuzz import fuzz

BLUR_THRESHOLD = 100.0   # variance du Laplacien en dessous de laquelle l'image est jugée floue
ELA_THRESHOLD = 60       # différence max ELA au-delà de laquelle on signale une retouche possible

LABEL = {
    "identite": "Pièce d'identité",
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
        except Exception:
            return {"text": "", "blur_score": None, "ela_score": None, "is_pdf": True}
    else:
        try:
            pil = Image.open(io.BytesIO(content)).convert("RGB")
        except Exception:
            return {"text": "", "blur_score": None, "ela_score": None, "is_pdf": False}

    # OCR (français)
    try:
        text = pytesseract.image_to_string(pil, lang="fra")
    except Exception:
        text = ""

    # Netteté (uniquement pour les vraies photos, pas les rendus PDF nets par construction)
    blur_score = None
    ela_score = None
    if not is_pdf:
        cv_img = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)
        gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY)
        blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        ela_score = _ela_score(pil)

    return {"text": text, "blur_score": blur_score, "ela_score": ela_score, "is_pdf": is_pdf}


def _ela_score(pil: Image.Image) -> int:
    """Error Level Analysis : ré-encode en JPEG et mesure la différence maximale."""
    buf = io.BytesIO()
    pil.save(buf, "JPEG", quality=90)
    buf.seek(0)
    recompressed = Image.open(buf).convert("RGB")
    diff = ImageChops.difference(pil, recompressed)
    extrema = diff.getextrema()  # ((min,max), (min,max), (min,max)) pour R,G,B
    return max(e[1] for e in extrema)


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

    # 2) Le nom du demandeur figure-t-il sur la pièce d'identité ?
    idr = per_doc.get("identite")
    full = f"{applicant.get('prenom', '')} {applicant.get('nom', '')}".strip()
    nom = (applicant.get("nom") or "").strip()
    if idr and full:
        text = (idr.get("text") or "").lower()
        if text.strip():
            score_full = fuzz.partial_ratio(full.lower(), text)
            score_nom = fuzz.partial_ratio(nom.lower(), text) if nom else 0
            if score_full < 70 and score_nom < 80:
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

    return checks
