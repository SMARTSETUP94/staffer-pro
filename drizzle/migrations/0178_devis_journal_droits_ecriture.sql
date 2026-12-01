-- Journal des statuts de devis : retrait explicite des droits d'écriture directe.
-- Plus restrictif, sans effet sur les données : le journal n'est écrit que par devis_signe_refuser
-- (fonction propriétaire), et reste lisible par les comptes connectés à travers la règle de lecture existante.
-- Jusqu'ici, seule l'absence de règle d'écriture protégeait le journal ; ces droits de table sont désormais retirés.
REVOKE INSERT, UPDATE, DELETE ON public.devis_statuts_journal FROM anon, authenticated;
