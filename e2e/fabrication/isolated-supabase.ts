// Banc isolé : le dépôt d'un visuel passe par le serveur d'essai, en mémoire.
const enAttente = new Map<string, File>();
async function base64(f: File) { const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
export const supabase = {
  auth: { getUser: async () => ({ data: { user: { id: '00000000-0000-0000-0000-000000000001' } } }), getSession: async () => ({ data: { session: { access_token: 'essai' } } }) },
  storage: { from: () => ({ upload: async (chemin: string, f: File) => { enAttente.set(chemin, f); return { error: null }; }, remove: async () => ({ error: null }) }) },
  from: () => ({ insert: async (l: { id: string; affaire_id: string; storage_path: string; filename: string; mime_type: string }) => {
    const f = enAttente.get(l.storage_path)!;
    const r = await fetch('/__recette/upload-document', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: l.id, affaire: l.affaire_id, nom: l.filename, mime: l.mime_type, base64: await base64(f) }) });
    return { error: r.ok ? null : { message: 'refusé' } };
  } }),
};
