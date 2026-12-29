-- COMPTABILITÉ (lot 2.21), partie 0 : le rôle « comptable ». Migration à part : une valeur d'énumération ne sert pas dans la transaction qui la crée.
-- Aucun compte ne le reçoit ici : c'est Gabin qui crée le compte de la comptable.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'comptable';
