# GOUNDO — Service d'inférence documentaire (Phase 1b)

> Contrat technique pour développer/héberger le micro-service qui ajoute l'**OCR**,
> la **détection de falsification** et la **biométrie** à l'analyse des demandes
> d'immatriculation. Il se **branche sans modifier l'app ni la base** : il suffit
> de configurer deux variables d'environnement sur l'Edge Function existante.

## 1. Où il s'insère
```
Demande déposée → trigger → Edge Function `analyze-immatriculation`
   ├─ Phase 1 (déjà en place) : empreintes SHA-256, réutilisation, téléphone, complétude
   └─ Phase 1b (ce service)   : POST /v1/analyze  →  OCR + forensics + face
        → l'Edge Function FUSIONNE les `checks` renvoyés dans le même
          `risk_score` / `risk_flags`, et stocke l'OCR dans `extracted_data`
        → le dashboard agent affiche le tout dans le même bandeau de risque
```
L'Edge Function appelle le service **uniquement si** `INFERENCE_URL` est défini.
Si le service est absent ou en erreur → **dégradation gracieuse** (on garde la Phase 1).

## 2. Activation (côté GOUNDO, rien à coder)
Définir sur l'Edge Function `analyze-immatriculation` (Supabase → Edge Functions → Secrets) :
- `INFERENCE_URL` = URL de base du service (ex. `https://infer.goundo.ml`)
- `INFERENCE_SECRET` = secret partagé (envoyé dans l'en-tête `x-inference-secret`)

## 3. Contrat de l'API

### `POST /v1/analyze`
**En-têtes** : `Content-Type: application/json` · `x-inference-secret: <secret>`

**Requête** (envoyée par l'Edge Function) :
```json
{
  "demande_id": "uuid",
  "documents": [
    { "kind": "identite",  "signed_url": "https://…(URL signée, valable 10 min)" },
    { "kind": "residence",  "signed_url": "https://…" },
    { "kind": "propriete",  "signed_url": "https://…" },
    { "kind": "dmc",        "signed_url": "https://…" }
  ],
  "applicant": { "nom": "…", "prenom": "…", "telephone": "…", "adresse": "…" }
}
```
> `kind` ∈ `identite | residence | propriete | dmc`. Les documents absents ne sont pas envoyés.
> Les `signed_url` sont temporaires : le service télécharge les fichiers, **ne les stocke pas**.

**Réponse attendue** :
```json
{
  "ocr": {
    "identite": { "nom": "…", "prenom": "…", "date_naissance": "1990-01-01", "numero": "…", "mrz_valide": true },
    "propriete": { "vendeur": "…", "montant": 350000, "date": "2026-05-01" },
    "dmc": { "numero_chassis": "…", "signature_presente": true }
  },
  "checks": [
    { "code": "incoherence_identite", "label": "Nom différent entre la pièce d'identité et le DMC", "severity": "élevé", "score_delta": 50 },
    { "code": "falsification_detectee", "label": "Zone modifiée détectée (ELA)", "severity": "élevé", "score_delta": 55 },
    { "code": "rephotographie", "label": "Photo d'écran / photocopie détectée", "severity": "moyen", "score_delta": 30 },
    { "code": "visage_non_concordant", "label": "Le selfie ne correspond pas à la pièce", "severity": "élevé", "score_delta": 50 }
  ]
}
```
**Règles** :
- `checks[].score_delta` (0-100) est **additionné** au score Phase 1 (plafonné à 100).
- `severity` ∈ `faible | moyen | élevé` (sert à l'affichage).
- `ocr` est libre (stocké tel quel dans `extracted_data`, consultable par l'agent).
- Le service **n'écrit jamais** en base : il renvoie, l'Edge Function persiste.

## 4. Modules à implémenter (technos recommandées)

| Module | Rôle | Techno conseillée |
|---|---|---|
| **Prétraitement** | Redressement, perspective, débruitage | OpenCV |
| **Classification** | Vérifier que le bon type est dans le bon emplacement | MobileNet/EfficientNet (fine-tuné) |
| **OCR** | Extraire les champs | **PaddleOCR** (souverain) ou Google Document AI / AWS Textract |
| **MRZ** | Valider les chiffres de contrôle (CNI/passeport) | PassportEye |
| **Compréhension de doc** | Champs des factures / DMC | LayoutLMv3 ou Donut |
| **Manuscrit** | Champs remplis à la main du DMC | TrOCR |
| **Cohérence inter-docs** | Nom/date/n° identiques entre documents | Logique + fuzzy matching (rapidfuzz) |
| **Forensics** | ELA, copy-move, bruit, EXIF, polices | OpenCV + modèles (TruFor, DocTamper) |
| **Anti-réphoto** | Photo d'écran / photocopie (moiré) | CNN dédié |
| **Doublons ré-encodés** | Même doc légèrement modifié | pHash (imagehash) |
| **Biométrie** (si selfie) | Face-match pièce ↔ selfie + vivacité | ArcFace/FaceNet + liveness passif |

## 5. Pile & déploiement
- **Service** : Python **FastAPI** + **ONNX Runtime / PyTorch** + OpenCV. GPU recommandé pour le forensics/face (CPU possible pour OCR léger).
- **Asynchrone** : l'Edge Function attend la réponse ; viser **< 10 s**. Au-delà, prévoir un mode *callback* (le service rappelle l'Edge Function quand c'est prêt) — à spécifier en v2.
- **Hébergement** : conteneur (Docker) sur un VPS/GPU, ou un serveur **on-premise de l'administration** pour la souveraineté des données.

## 6. Sécurité & conformité
- Authentifier chaque appel par `x-inference-secret` (idéalement aussi mTLS / IP allow-list).
- Les `signed_url` expirent en 10 min ; le service **ne conserve aucun document** après traitement.
- Journaliser les contrôles (audit) **sans** stocker les images.
- Conformité **APDP Mali** : minimisation, rétention courte, traitement sur infrastructure maîtrisée.

## 7. Build vs Buy (rappel)
- **Pièces d'identité** (CNI/passeport/permis) : envisager un SDK clé-en-main (Regula, Microblink BlinkID, Veriff, Onfido) qui fournit OCR+MRZ+liveness+forensics ; l'exposer derrière ce même contrat `/v1/analyze`.
- **Documents locaux** (résidence, facture, **DMC**) : à construire (aucun fournisseur ne les connaît).

---

### Résumé pour le développeur
Construire un service exposant **un seul endpoint** `POST /v1/analyze` qui :
1. télécharge les documents via les `signed_url`,
2. fait OCR + cohérence + forensics (+ face si selfie),
3. renvoie `ocr` + une liste de `checks` (`code`, `label`, `severity`, `score_delta`).

GOUNDO se charge du reste (déclenchement, fusion du score, affichage agent, stockage).
