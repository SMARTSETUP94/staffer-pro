// Lot 2.32, banc isolé seulement : la proposition du carnet sur la base en mémoire, et les réponses que donneraient les
// fonctions du serveur (la passerelle de la tablette et le dépôt des photos sont les vrais). Photos gardées en mémoire.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { createIsolatedDatabase } from './isolated-db';
import { ACTEUR, AFFAIRE } from './isolated-db';
import { carnetEcran, Refus } from '../../src/lib/carnet/ecran-gateway';
import { deposerPhoto, lireCible, type Stockage } from '../../src/lib/carnet/photo.server';

type Banc = Awaited<ReturnType<typeof createIsolatedDatabase>>;
export const photos = new Map<string, Uint8Array>();
const stockage: Stockage = {
  ranger: async (c, o) => { if (photos.has(c)) return 'deja'; photos.set(c, o); return 'neuf'; },
  effacer: async (cs) => { for (const c of cs) photos.delete(c); },
};

async function appeler(bank: Banc, nom: string, args: Record<string, unknown>, service = false) {
  return bank.db.transaction(async tx => {
    await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`, [service ? '' : ACTEUR, JSON.stringify({ role: service ? 'service_role' : 'authenticated' })]);
    const e = Object.entries(args);
    const r = await tx.query<{ v: unknown }>(`SELECT public.${nom}(${e.map(([k], i) => `${k}=>$${i + 1}`).join(',')}) v`, e.map(([, v]) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)));
    return JSON.parse(JSON.stringify(r.rows[0]?.v ?? null)) as unknown;
  });
}
const prete = async (bank: Banc) => (await bank.db.query<{ v: boolean }>("SELECT to_regprocedure('public.carnet_pret()') IS NOT NULL v")).rows[0]!.v;
export const tablette = (bank: Banc) => carnetEcran(async (nom, args) => {
  try { return { data: await appeler(bank, nom, args, true), error: null }; }
  catch (e) { const m = (e as Error).message; return { data: null, error: { message: m, code: /does not exist/.test(m) ? 'PGRST202' : (e as { code?: string }).code } }; }
});
const refusable = async <T>(f: () => Promise<T>) => { try { return await f(); } catch (e) { if (e instanceof Refus) return { refus: e.message }; throw e; } };

/** Envoi d'une photo (formulaire), par la tablette ou le bureau. */
export async function traiterPhoto(bank: Banc, name: string, form: FormData, hash: () => Promise<string>) {
  const cible = lireCible(form);
  if (!cible) return { refus: 'Photo sans fiche.' };
  if (name === 'envoyerPhotoEcran') {
    const h = await hash();
    return refusable(() => deposerPhoto(form.get('photo'), cible, stockage, (chemin, taille) => tablette(bank).photo(h, { ...cible, chemin, taille, prenom: String(form.get('prenom') ?? '') })));
  }
  try { return await deposerPhoto(form.get('photo'), cible, stockage, (chemin, taille) => appeler(bank, 'carnet_photo_ajouter', { _photo: cible.photo, _teinte: cible.teinte, _echantillon: cible.echantillon, _chemin: chemin, _taille: taille })); }
  catch (e) { return { refus: (e as Error).message }; }
}
export async function photoBureau(bank: Banc, id: string) {
  const chemin = await appeler(bank, 'carnet_photo_chemin', { _photo: id }) as string | null;
  return chemin ? photos.get(chemin) : undefined;
}

/** Les lectures et écritures de la tablette. `undefined` : ce nom n'est pas du carnet. */
export async function traiterCarnetTablette(bank: Banc, name: string, d: any, hash: () => Promise<string>): Promise<unknown> {
  const c = tablette(bank);
  if (name === 'lireTeintesEcran') return c.teintes(await hash(), d.piece);
  if (name === 'chercherCarnetEcran') return c.lire(await hash(), d.q, d.debut);
  if (name === 'couleursCarnetEcran') return c.couleurs(await hash());
  if (name === 'caSecheEcran') return c.caSeche(await hash());
  if (name === 'enregistrerFicheEcran') { const h = await hash(); return refusable(() => c.enregistrer(h, { ...d, prenom: d.prenom ?? '' })); }
  if (name === 'servirFicheEcran') { const h = await hash(); return refusable(async () => { await c.servir(h, d.piece, d.teinte, d.cle, d.prenom ?? ''); return { ok: true }; }); }
  if (name === 'echantillonFaitEcran') { const h = await hash(); return refusable(() => c.echantillonFait(h, d.id, d.prenom ?? '')); }
  return undefined;
}

export async function traiterCarnet(bank: Banc, project: string, name: string, d: any): Promise<unknown> {
  if (name === 'activer-carnet') {
    // Après activer-fiches et activer-debit. Le banc n'a pas le connecteur : ses deux tables, vides.
    await bank.db.exec(`ALTER TABLE affaire_documents ADD COLUMN IF NOT EXISTS categorie text; ALTER TABLE affaire_documents ADD COLUMN IF NOT EXISTS categorie_source text;
      ALTER TABLE affaire_documents ADD COLUMN IF NOT EXISTS nom_lisible text;
      CREATE TABLE IF NOT EXISTS public.mcp_write_confirmations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, client_id text, tool text, arguments_hash text, payload_hash text, affaire_id uuid, etape_id uuid, snapshot text, expires_at timestamptz, executed_at timestamptz, result jsonb);
      CREATE TABLE IF NOT EXISTS public.mcp_connections(user_id uuid, client_id text, revoked_at timestamptz)`);
    await bank.db.exec(readFileSync(resolve(project, 'docs/propositions/carnet-teintes-a-approuver.sql'), 'utf8'));
    await bank.db.query("INSERT INTO profiles(id,full_name) VALUES($1,'Camille Essai') ON CONFLICT (id) DO UPDATE SET full_name='Camille Essai'", [ACTEUR]);
    await appeler(bank, 'fabrication_affichage_enregistrer', { _affaire: AFFAIRE, _affiche: true });
    return { ok: true };
  }
  if (name === 'carnetPret') return prete(bank);
  const ouNull = async (f: string, a: Record<string, unknown>) => ((await prete(bank)) ? appeler(bank, f, a) : null);
  if (name === 'chercherCarnet') return ouNull('carnet_lire', { _q: d.q, _debut: d.debut });
  if (name === 'lireFiche') return appeler(bank, 'carnet_fiche_lire', { _teinte: d.id });
  if (name === 'couleursCarnet') return appeler(bank, 'carnet_couleurs', {});
  if (name === 'enregistrerFiche') return appeler(bank, 'carnet_enregistrer', { _operation: d.operation, _teinte: d.teinte, _version: d.version, _fiche: d.fiche, _affaire: d.affaireId, _cle: d.cle });
  if (name === 'retirerFiche') return appeler(bank, 'carnet_retirer', { _teinte: d.id, _version: d.version });
  if (name === 'servirFiche') return appeler(bank, 'carnet_servir', { _teinte: d.id, _affaire: d.affaireId, _cle: d.cle });
  if (name === 'lireTeintesChantier') return ouNull('carnet_chantier_lire', { _affaire: d.affaireId });
  if (name === 'noterEchantillon') return appeler(bank, 'carnet_echantillon_noter', { _affaire: d.affaireId, _cle: d.cle, _version: d.version, _etat: d.etat, _champs: d.champs });
  if (name === 'noterDemandeAccord') return appeler(bank, 'carnet_echantillon_lien', { _echantillon: d.id, _demande: d.demandeId });
  if (name === 'lireSechages') return ouNull('carnet_sechages_lire', {});
  if (name === 'enregistrerSechages') return appeler(bank, 'carnet_sechages_ecrire', { _sechages: d.sechages });
  if (name === 'retirerPhotoCarnet') return appeler(bank, 'carnet_photo_retirer', { _photo: d.id });
  return undefined;
}
