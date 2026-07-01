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
import hashlib
import re
from datetime import date, datetime
from typing import Any

import cv2
import numpy as np
import pytesseract
from PIL import Image, ImageChops
from rapidfuzz import fuzz
from thefuzz import fuzz as tfuzz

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

    # OCR (français) — priorité à EasyOCR si disponible, sinon Tesseract.
    try:
        text = _ocr_text(pil)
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
    """Calcule un hash perceptuel simple sur une image réduite en niveaux de gris."""
    thumb = pil.convert('L').resize((8, 8), Image.Resampling.LANCZOS)
    pixels = np.array(thumb, dtype=np.uint8)
    avg = float(pixels.mean())
    bits = ''.join('1' if px >= avg else '0' for px in pixels.flatten())
    return hashlib.sha256(bits.encode('ascii')).hexdigest()


def validate_nina_card(extracted_text: str) -> dict[str, Any]:
    """Valide un document de type carte NINA malienne à partir du texte OCR."""
    normalized = re.sub(r"\s+", " ", (extracted_text or "")).strip().upper()
    has_republique = "REPUBLIQUE DU MALI" in normalized
    has_nina = "NINA" in normalized or "NUMERO D'IDENTIFICATION NATIONAL" in normalized
    is_valid_type = has_republique and has_nina

    nom = None
    prenom = None
    expiry = None

    for raw_line in (extracted_text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if not nom:
            for pattern in [r"NOM\s*[:\-]?\s*(.+)", r"NOMS?\s*[:\-]?\s*(.+)"]:
                m = re.search(pattern, line, flags=re.IGNORECASE)
                if m:
                    nom = m.group(1).strip(" :.-")
                    break
        if not prenom:
            for pattern in [r"PRENOMS?\s*[:\-]?\s*(.+)", r"PRENOM\s*[:\-]?\s*(.+)"]:
                m = re.search(pattern, line, flags=re.IGNORECASE)
                if m:
                    prenom = m.group(1).strip(" :.-")
                    break
        if not expiry:
            label_match = re.search(r"DATE\s+D'?EXPIRATION|EXPIRATION|VALIDITE", line, flags=re.IGNORECASE)
            if label_match:
                date_match = re.search(r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})", line)
                if date_match:
                    expiry = _parse_date(date_match.group(1))
                else:
                    next_line = next((l.strip() for l in (extracted_text or "").splitlines() if l.strip()), "")
                    if next_line:
                        date_match = re.search(r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})", next_line)
                        if date_match:
                            expiry = _parse_date(date_match.group(1))

    expiry_text = expiry.isoformat() if isinstance(expiry, date) else None
    is_expired = bool(expiry and isinstance(expiry, date) and expiry < date.today())

    return {
        "is_valid_type": is_valid_type,
        "is_expired": is_expired,
        "extracted_data": {
            "nom": nom,
            "prenom": prenom,
            "expiry": expiry_text,
        },
    }


def _parse_date(value: str) -> date | None:
    cleaned = value.strip().replace(" ", "")
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%d/%m/%y", "%d-%m-%y"):
        try:
            return datetime.strptime(cleaned, fmt).date()
        except ValueError:
            continue
    return None


def verify_document_consistency(nina_data: dict[str, Any], invoice_name: str | None) -> dict[str, Any]:
    """Compare le nom extrait de la carte NINA avec un nom fourni (facture ou saisie)."""
    if not invoice_name:
        return {"is_consistent": False, "similarity_score": 0}

    nina_full = " ".join(part for part in [nina_data.get("prenom"), nina_data.get("nom")] if part).strip()
    if not nina_full:
        return {"is_consistent": False, "similarity_score": 0}

    similarity = tfuzz.token_sort_ratio(nina_full, invoice_name)
    return {
        "is_consistent": similarity >= 80,
        "similarity_score": similarity,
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
