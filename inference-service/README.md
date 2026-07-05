# GOUNDO — Service d'inférence documentaire (Phase 1b)

Micro-service qui ajoute l'**OCR** et la **détection de fraude par le contenu**
à l'analyse des demandes d'immatriculation. Il implémente le contrat
`POST /v1/analyze` (voir `docs/PHASE1B_INFERENCE_SERVICE.md`) appelé par
l'Edge Function `analyze-immatriculation`.

## Contrôles implémentés
- **3 types de pièce d'identité** au choix du citoyen (`document_type` dans le
  payload) : carte biométrique NINA/CEDEAO (recto+verso), passeport (page
  unique), permis de conduire (recto+verso) — chacun avec ses propres
  mots-clés de bannière (voir `checks.py`, `DOCUMENT_KEYWORDS`).
- **Netteté / flou** (variance du Laplacien) — le contrôle que le client ne peut pas faire de façon fiable.
- **OCR** (EasyOCR si dispo, sinon Tesseract FR) — extraction du texte, limitée au recto pour la performance.
- **Lecture de la zone MRZ** (PassportEye, chiffres de contrôle vérifiés
  mathématiquement) — verso pour la carte biométrique/le permis, même page
  que la photo pour le passeport (TD3). Absente sur un permis (pas de format
  standard) → dégradation gracieuse, pas une erreur.
- **Cohérence du nom** — recto ↔ MRZ ↔ nom déclaré par le demandeur, tolérante aux noms composés maliens.
- **Falsification possible** (Error Level Analysis) — signal conservateur.
- **Détection de quasi-doublon** (hash perceptuel) entre documents d'une même demande.

> Espace de test hors app : `GET /test` (page HTML) + `POST /v1/test-card`
> (upload direct recto/verso, sans créer de demande) — pratique pour valider
> l'OCR/MRZ sur une vraie pièce avant de la tester dans l'app.

> À renforcer ensuite : champs structurés (LayoutLM), détecteurs de
> falsification profonds, face-match + liveness, anti-réphoto. Pour les
> pièces d'identité, envisager un SDK clé-en-main (Regula, BlinkID…) exposé
> derrière le même endpoint `/v1/analyze`.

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

## Déployer — méthode facile et GRATUITE (Render)
1. Le code doit être sur **GitHub** (dépôt du projet, branche à jour).
2. Sur [render.com](https://render.com) : **New + → Blueprint** → connecter le
   dépôt GitHub `goundo` → Render détecte automatiquement `render.yaml`
   (à la racine du dépôt) qui pointe vers `inference-service/Dockerfile`.
3. Render demande la valeur de `INFERENCE_SECRET` : choisissez une chaîne
   aléatoire forte (ex. générée par un gestionnaire de mots de passe) et
   **notez-la** — vous la réutiliserez à l'étape suivante.
4. **Create** → build (~5 min) → Render donne une URL du type
   `https://goundo-inference.onrender.com`.
5. Vérifier : ouvrir `https://goundo-inference.onrender.com/health` dans un
   navigateur → doit afficher `{"ok":true}`.

> ⚠️ **Limite du tier gratuit Render** : le service **s'endort après ~15 min
> d'inactivité** et met 30-60 s à se réveiller au prochain appel. Ce n'est PAS
> un problème de sécurité (le fail-safe de GOUNDO bloque le paiement tant que
> l'analyse n'a pas abouti — voir plus haut), juste un léger délai occasionnel.
> Pour un service qui reste toujours actif (usage réel), passer au plan payant
> Render (~7 $/mois) ou migrer vers un VPS (voir ci-dessous) — le déploiement
> est identique, seul l'hébergement change.

> ℹ️ `easyocr` est **activé** par défaut dans `requirements.txt` (nettement
> plus précis que Tesseract, notamment sur le texte flou/de petite taille) —
> nécessite un VPS avec ≥ 2 Go de RAM. Sur un hébergement gratuit type Render
> free (512 Mo), recommentez la ligne `easyocr` : le service bascule
> automatiquement sur Tesseract si l'import échoue (voir `checks.py`, `_ocr_text`).

## Déployer — VPS (plus fiable pour la production)
N'importe quel VPS avec Docker (Hetzner, DigitalOcean, Contabo…) fonctionne :
```bash
git clone <votre-dépôt> && cd goundo/inference-service
docker build -t goundo-inference .
docker run -d -p 80:8080 --restart unless-stopped \
  -e INFERENCE_SECRET="votre-secret" goundo-inference
```
Ajoutez un reverse proxy HTTPS (Caddy est le plus simple : un `Caddyfile` de
2 lignes suffit pour un certificat automatique) ou un tunnel comme
[ngrok](https://ngrok.com) pour tester rapidement sans certificat.
Un serveur **on-premise de l'administration** convient aussi, pour la
souveraineté des données.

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
