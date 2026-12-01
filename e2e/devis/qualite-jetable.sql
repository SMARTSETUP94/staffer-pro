-- État fictif pour le banc « Qualité des données » (BASE JETABLE locale uniquement) :
-- 6001 renégociation sans nouvelle version, 6003 annulation client, 6004 renégociation avec nouvelle version brouillon, 6002 garde un devis signé.
\ir donnees-fictives.sql
SELECT pg_temp.moi('00000000-0000-0000-0000-0000000000c1');
SELECT public.devis_signe_refuser(:'d1','renegociation') \gset r1_
SELECT public.devis_signe_refuser(:'d3','annulation_client','Client fictif désisté') \gset r3_
SELECT public.devis_signe_refuser(:'d4','renegociation',NULL,true) \gset r4_
SELECT public.devis_signe_refuser(:'d2','erreur_saisie') \gset r2_
