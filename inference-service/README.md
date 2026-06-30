# GOUNDO — Service d'inférence documentaire (Phase 1b)

Micro-service qui ajoute l'**OCR** et la **détection de fraude par le contenu**
à l'analyse des demandes d'immatriculation. Il implémente le contrat
`POST /v1/analyze` (voir `docs/PHASE1B_INFERENCE_SERVICE.md`) appelé par
l'Edge Function `analyze-immatriculation`.

## Contrôles implémentés
- **Netteté / flou** (variance du Laplacien) — le contrôle que le client ne peut pas faire de façon fiable.
- **OCR** (Tesseract, français) — extraction du texte des documents.
- **Cohérence du nom** — le nom du demandeur figure-t-il sur la pièce d'identité ?
- **Falsification possible** (Error Level Analysis) — signal conservateur.

> À renforcer ensuite : MRZ (passeport/CNI), champs structurés (LayoutLM),
> détecteurs de falsification profonds, face-match + liveness, anti-réphoto.
> Pour les pièces d'identité, envisager un SDK clé-en-main (Regula, BlinkID…)
> exposé derrière le même endpoint `/v1/analyze`.

## Lancer en local
```bash
cd inference-service
docker build -t goundo-inference .
docker run -p 8080:8080 -e INFERENCE_SECRET="un-secret-fort" goundo-inference
# test :
curl http://localhost:8080/health
```
Sans Docker :
```bash
pip install -r requirements.txt
# nécessite tesseract-ocr + tesseract-ocr-fra + poppler installés sur la machine
uvicorn app.main:app --host 0.0.0.0 --port 8080
```

## Déployer
N'importe quel hébergeur de conteneurs (VPS + Docker, Cloud Run, Render, Fly.io,
ou un serveur **on-premise de l'administration** pour la souveraineté des données).
Exposer en **HTTPS** et définir `INFERENCE_SECRET`.

## Activer dans GOUNDO (aucun code à changer)
Dans Supabase → Edge Functions → `analyze-immatriculation` → **Secrets** :
- `INFERENCE_URL` = URL publique du service (ex. `https://infer.goundo.ml`)
- `INFERENCE_SECRET` = le même secret que ci-dessus

Dès lors, à chaque dépôt de documents, l'Edge Function appelle ce service,
**fusionne ses `checks`** dans le `risk_score`/`risk_flags` de la demande, et
stocke l'OCR dans `extracted_data`. L'agent voit le tout dans le bandeau de
risque du dashboard. Si le service est indisponible → **dégradation gracieuse**
(les contrôles Phase 1 restent actifs).

## Sécurité & conformité
- Le service **ne stocke aucun document** : il télécharge via l'URL signée
  (valable 10 min), analyse en mémoire, renvoie le résultat.
- Authentification par `x-inference-secret` (ajouter mTLS / IP allow-list en prod).
- Conformité **APDP Mali** : traitement éphémère, sur infrastructure maîtrisée.
