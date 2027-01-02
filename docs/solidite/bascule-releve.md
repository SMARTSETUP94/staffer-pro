# Relevé : bascule à approuver, non exécutée

Le 2 janvier 2027, `list_http_schedules` décrit le job 6, `poll-shared-inboxes-30min`, actif, `*/30 * * * *`, sans métadonnées de callback géré. Le job 8 `purge-mcp-tmp` est géré. On ne peut pas inscrire la nouvelle tâche dans une proposition SQL sans contourner le système qui possède sa credential. Aucune tâche n'a été touchée.

## Manœuvre exacte après accord

1. Gabin publie le code gardé, puis approuve et applique `solidite-1-a-approuver.sql`. Le drapeau `garde=false` conserve l'ancien appel ; le verrou en base devient commun aux deux voies.
2. Relire `list_http_schedules` et conserver les identifiants actualisés. Créer avec `create_http_schedule` un nouveau job `poll-shared-inboxes-garde-30min`, cron `*/30 * * * *`, cible `/api/public/hooks/poll-shared-inboxes`, corps `{}`. L'outil fournit l'authentification ; aucun secret n'est à copier. Si le helper ou l'outil manque, réparer avec `rebind_secrets(credential="cron_auth")`, puis réessayer ; si indisponible, ne rien fermer.
3. Vérifier un relevé effectivement terminé par ce nouveau job (réponse `ok`, pas seulement « déjà fait »). Les deux jobs ne doublent pas le travail : verrou et délai d'une minute.
4. Dans UNE transaction, pour le job historique encore nommé `poll-shared-inboxes-30min`, utiliser `SELECT cron.alter_job(6, active := false);` puis `UPDATE public.solidite_releve SET garde=true WHERE id;`, puis valider. Utiliser l'identifiant relu, pas 6 aveuglément. Cette étape ne crée ni ne modifie un callback géré : elle désactive l'ancien job non géré et ferme l'ancienne porte ensemble. Aucun appel à la clé publique ne passe alors.
5. Vérifier l'ancien appel refusé et le nouveau relevé accepté. Supprimer l'ancien job seulement après une période d'observation, par son identifiant vérifié ; pas nécessaire à la bascule.

Chaque tâche tourne 48 fois par jour ; pendant la transition il y a 96 déclenchements mais un seul travail à la fois. La planification gérée commence à un décalage d'environ dix secondes dans la minute, pas à une seconde garantie.

## Retour sans coupure

Avant d'exécuter les lignes `--RETOUR` du SQL, remettre `garde=false` et réactiver le job historique dans une transaction. Vérifier un relevé historique réussi ; retirer le nouveau job avec `delete_http_schedule` après relecture de son identifiant et son nom. Exécuter ensuite `--RETOUR`, puis restaurer le code du relevé si souhaité. Les deux lecteurs devis retrouvent leur définition précédente ; leurs grants sont préservés par `CREATE OR REPLACE`.

Le verrou expire au bout de quinze minutes : un serveur coupé net ne bloque pas durablement les relevés suivants. Un relevé raté libère le verrou sans compter comme terminé ; il peut être relancé immédiatement. Un relevé ayant lu au moins une boîte compte comme terminé, même si une autre partie est en erreur.
