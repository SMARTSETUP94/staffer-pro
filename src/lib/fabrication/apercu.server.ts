// Liens temporaires des plans de l'aperçu. Appelé seulement après que la base a vérifié le rôle de l'utilisateur
// et renvoyé elle-même la liste des documents rattachés à une pièce affichée : aucun chemin ne vient du navigateur.
export async function signerDocumentsApercu<T extends { storage_path: string }>(documents: T[]) {
 if (documents.length === 0) return [];
 const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
 const { data, error } = await supabaseAdmin.storage.from('affaires-photos').createSignedUrls(documents.map(d => d.storage_path), 600);
 if (error || !data) return [];
 return documents.flatMap((doc, i) => {
  const url = data[i]?.signedUrl;
  if (!url) return [];
  const { storage_path: _, ...reste } = doc;
  return [{ ...reste, url }];
 });
}
