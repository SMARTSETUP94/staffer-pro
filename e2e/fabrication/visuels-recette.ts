// Lot 2.31, banc isolé seulement : la proposition des visuels sur la base en mémoire, et les réponses que donneraient
// visuels.functions. Fichiers gardés en mémoire ; aucune donnée réelle, aucun réseau.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { createIsolatedDatabase } from './isolated-db';
import { ACTEUR, AFFAIRE } from './isolated-db';
import { hashScreenToken, newScreenToken } from '../../src/lib/fabrication/ecran-core.server';

type Banc = Awaited<ReturnType<typeof createIsolatedDatabase>>;
export const fichiers = new Map<string, { octets: Buffer; mime: string; nom: string }>();

async function appeler(bank: Banc, nom: string, args: Record<string, unknown>) {
  return bank.db.transaction(async tx => {
    await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`, [ACTEUR, JSON.stringify({ role: 'authenticated' })]);
    const e = Object.entries(args);
    const r = await tx.query<{ v: unknown }>(`SELECT public.${nom}(${e.map(([k], i) => `${k}=>$${i + 1}`).join(',')}) v`, e.map(([, v]) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)));
    return JSON.parse(JSON.stringify(r.rows[0]?.v ?? null)) as unknown;
  });
}
const prete = async (bank: Banc) => (await bank.db.query<{ v: boolean }>("SELECT to_regprocedure('public.visuels_pret()') IS NOT NULL v")).rows[0]!.v;

/** Réponses du bureau. `undefined` : ce nom n'est pas des visuels. */
export async function traiterVisuels(bank: Banc, project: string, name: string, d: any): Promise<unknown> {
  if (name === 'activer-visuels') {
    await bank.db.exec("ALTER TABLE affaire_documents ADD COLUMN IF NOT EXISTS categorie text; ALTER TABLE affaire_documents ADD COLUMN IF NOT EXISTS categorie_source text");
    // Le banc n'a pas le connecteur : la table dont la proposition cite le type, vide.
    await bank.db.exec('CREATE TABLE IF NOT EXISTS public.mcp_write_confirmations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, client_id text, tool text, arguments_hash text, payload_hash text, affaire_id uuid, etape_id uuid, snapshot text, expires_at timestamptz, executed_at timestamptz, result jsonb)');
    await bank.db.exec(readFileSync(resolve(project, 'docs/propositions/visuels-a-approuver.sql'), 'utf8'));
    await bank.db.query("INSERT INTO profiles(id,full_name) VALUES($1,'Camille Essai') ON CONFLICT (id) DO UPDATE SET full_name='Camille Essai'", [ACTEUR]);
    // L'Impression UV sur deux pièces, le chantier affiché, et un poste Impression.
    const pieces = (await bank.db.query<{ id: string; nom: string; code: string | null }>("SELECT id,nom,code FROM fabrication_pieces WHERE affaire_id=$1 AND NOT est_groupe AND supprime_le IS NULL ORDER BY code NULLS LAST, nom", [AFFAIRE])).rows;
    for (const p of pieces.slice(0, 3)) await bank.db.query("INSERT INTO fabrication_piece_metiers(piece_id,metier_id,actif,ordre,statut) VALUES($1,9,true,9,'a_faire') ON CONFLICT DO NOTHING", [p.id]);
    await appeler(bank, 'fabrication_affichage_enregistrer', { _affaire: AFFAIRE, _affiche: true });
    const poste = await appeler(bank, 'fabrication_ecran_poste_enregistrer', { _poste: null, _libelle: 'Impression 1', _metiers: '{9}' }) as string;
    const ticket = newScreenToken();
    await appeler(bank, 'fabrication_ecran_appairage_creer', { _poste: poste, _empreinte: await hashScreenToken(ticket) });
    return { ticket, poste, pieces: pieces.slice(0, 3) };
  }
  if (name === 'visuelsPrets') return prete(bank);
  if (name === 'droitsLiens') return { genres: [] };
  if (name === 'upload-document') {
    const octets = Buffer.from(String(d.base64), 'base64');
    fichiers.set(d.id, { octets, mime: d.mime, nom: d.nom });
    await bank.db.query("INSERT INTO affaire_documents(id,affaire_id,filename,mime_type,taille_bytes,storage_path,uploaded_by,categorie) VALUES($1,$2,$3,$4,$5,$6,$7,'visuel')",
      [d.id, d.affaire, d.nom, d.mime, octets.length, `essai/${d.id}`, ACTEUR]);
    return { ok: true };
  }
  if (name === 'lireVisuels') return (await prete(bank)) ? appeler(bank, 'visuels_lire', { _affaire: d.affaireId }) : null;
  if (name === 'historiqueVisuels') return appeler(bank, 'visuels_historique_lire', { _affaire: d.affaireId });
  if (name === 'enregistrerVisuels') return appeler(bank, 'visuels_enregistrer', { _affaire: d.affaireId, _lignes: d.lignes });
  if (name === 'relierVisuel') return appeler(bank, 'visuels_relier', { _visuel: d.id, _version: d.version, _document: d.documentId });
  if (name === 'etatVisuel') return appeler(bank, 'visuels_etat', { _visuel: d.id, _version: d.version, _cible: d.cible, _mot: d.mot ?? null, _imprimes: d.imprimes ?? null });
  if (name === 'retirerVisuel') return appeler(bank, 'visuels_retirer', { _visuel: d.id, _version: d.version });
  if (name === 'controlerVisuel') return appeler(bank, 'visuels_controle', { _visuel: d.id, _document: d.documentId, _controle: d.controle, _vignette: d.vignette });
  if (name === 'reglerLes') return appeler(bank, 'visuels_les', { _visuel: d.id, _version: d.version, _les: d.les });
  if (name === 'documentsPourVisuel') return (await bank.db.query("SELECT id,filename,mime_type,coalesce(taille_bytes,0) taille_bytes,categorie FROM affaire_documents WHERE affaire_id=$1 AND deleted_at IS NULL ORDER BY filename", [d.affaireId])).rows;
  if (name === 'adresseFichierVisuel') { const f = fichiers.get(d.documentId); return { url: `/__recette/fichier/${d.documentId}`, nom: f?.nom ?? 'plan.pdf', mime: f?.mime ?? 'application/pdf' }; }
  if (name === 'readApercuVisuels') return (await prete(bank)) ? appeler(bank, 'visuels_apercu_ecran', { _piece: d.piece }) : null;
  return undefined;
}
