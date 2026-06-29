# GOUNDO — Paiement de l'immatriculation via Trésor Pay ML

> Le coût légal (12 000 FCFA) doit être **payé avant** qu'une demande n'atteigne
> l'agent. Cette note décrit ce qui est **déjà en place** (indépendant du
> fournisseur) et ce qu'il **reste à brancher** avec Trésor Pay.

## Principe
```
Demandeur remplit → demande créée (statut_paiement = "en_attente")
   → PAIEMENT via Trésor Pay (12 000 FCFA)
   → Trésor Pay confirme (webhook) → statut_paiement = "paye"
   → la demande DEVIENT visible et traitable par l'agent
```
Tant que `statut_paiement ≠ "paye"`, l'**agent du Service Immatriculation ne voit pas**
la demande (garanti par la RLS). L'**admin** la voit (supervision).

## Déjà en place (sans dépendre du fournisseur) ✅
- Colonnes `statut_paiement` (en_attente / paye / echoue), `paiement_ref`, `paid_at`.
- **RLS** : l'agent service ne lit que les demandes **payées**.
- **Point d'entrée de confirmation** (webhook) déjà déployé :
  `POST /functions/v1/paiement-immatriculation`
  - En-tête : `x-payment-secret: <PAYMENT_SECRET>`
  - Corps : `{ "tracking": "IMM-…", "statut": "paye", "reference": "<id transaction>" }`
    (ou `demande_id` au lieu de `tracking`)
  - Effet : marque la demande payée → visible par l'agent.
- Dashboard : badge **Paiement** (Payé ✓ / En attente / Échoué) dans le détail.

## À brancher avec Trésor Pay (il me faut la doc)
Pour finaliser, j'ai besoin de la **documentation technique de Trésor Pay ML** :
1. **Initiation du paiement** : endpoint, authentification (clé/compte marchand),
   format de la requête, et **comment l'usager paie** (redirection web ? jeton ?
   USSD ? QR ?).
2. **Notification/confirmation** : format exact du **webhook** envoyé par Trésor Pay
   (champs, signature) — pour l'adapter au point d'entrée ci-dessus.
3. **Identifiant de rapprochement** : quel identifiant relie le paiement à la
   demande (on propose le `tracking` `IMM-…`).
4. **Bac à sable (test)** s'il existe.

### Côté app (à faire une fois la doc reçue)
Ajouter une **étape de paiement** après le formulaire : l'app appelle l'initiation
Trésor Pay, l'usager paie, puis revient. La confirmation arrive par le webhook.

## Sécurité
- Définir le secret partagé `PAYMENT_SECRET` sur l'Edge Function.
- Ne jamais stocker d'identifiants de paiement de l'usager dans l'app.
- Rapprochement par `tracking` + montant attendu (12 000 FCFA).
