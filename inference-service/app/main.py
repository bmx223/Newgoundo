"""
GOUNDO — Service d'inférence documentaire (Phase 1b).

Implémente le contrat `POST /v1/analyze` appelé par l'Edge Function
`analyze-immatriculation`. Télécharge les documents via leurs URLs signées,
exécute l'OCR + les contrôles (flou, cohérence du nom, falsification), et
renvoie `{ "ocr": {...}, "checks": [...] }`. Le service N'ÉCRIT PAS en base.

Démarrage : `uvicorn app.main:app --host 0.0.0.0 --port 8080`
Sécurité : si la variable d'env INFERENCE_SECRET est définie, l'en-tête
`x-inference-secret` doit correspondre.
"""
from __future__ import annotations

import os

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

from .checks import analyze_document, cross_checks, validate_nina_card, verify_document_consistency

app = FastAPI(title="GOUNDO Inference", version="1.0")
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

    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
        for doc in payload.documents:
            try:
                resp = await client.get(doc.signed_url)
                resp.raise_for_status()
                content = resp.content
            except Exception:
                continue
            res = analyze_document(doc.kind, content)
            per_doc[doc.kind] = res
            nina_validation = validate_nina_card(res.get("text") or "") if doc.kind == "identite" else {
                "is_valid_type": None,
                "is_expired": None,
                "extracted_data": {"nom": None, "prenom": None, "expiry": None},
            }
            if doc.kind == "identite":
                nina_data = nina_validation.get("extracted_data", {})
            ocr[doc.kind] = {
                "texte": (res.get("text") or "")[:600],
                "blur_score": res.get("blur_score"),
                "phash": res.get("perceptual_hash"),
                "is_valid_nina": nina_validation.get("is_valid_type"),
                "extracted_data": nina_validation.get("extracted_data", {}),
                "is_expired": nina_validation.get("is_expired"),
            }

    checks = cross_checks(per_doc, payload.applicant.model_dump())
    invoice_name = payload.applicant.prenom or payload.applicant.nom or None
    consistency = verify_document_consistency(nina_data or {}, invoice_name)

    blur_score = None
    if ocr.get("identite"):
        blur_score = ocr["identite"].get("blur_score")

    quality_points = 20 if blur_score is not None and blur_score > 100 else 0
    authenticity_points = 40 if ocr.get("identite", {}).get("is_valid_nina") and not ocr.get("identite", {}).get("is_expired") else 0
    consistency_points = 40 if consistency.get("is_consistent") else 0
    global_trust_score = quality_points + authenticity_points + consistency_points

    if global_trust_score > 85:
        recommendation = "APPROVE"
    elif 50 <= global_trust_score <= 85:
        recommendation = "REVIEW"
    else:
        recommendation = "REJECT"

    return {
        "ocr": ocr,
        "checks": checks,
        "global_trust_score": global_trust_score,
        "recommendation": recommendation,
        "consistency": consistency,
    }
