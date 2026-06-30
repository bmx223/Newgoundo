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

from .checks import analyze_document, cross_checks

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
            ocr[doc.kind] = {
                "texte": (res.get("text") or "")[:600],
                "nettete": res.get("blur_score"),
            }

    checks = cross_checks(per_doc, payload.applicant.model_dump())
    return {"ocr": ocr, "checks": checks}
