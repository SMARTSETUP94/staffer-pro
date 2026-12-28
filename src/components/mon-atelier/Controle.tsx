/** Une liste de points à vérifier : contrôle avant départ, revue de plan, tour de sécurité. Rien n'est coché d'avance. */
import { useState } from "react";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Champ, CHAMP } from "@/components/rh/commun";
import { supabase } from "@/integrations/supabase/client";
import { compressImageIfPossible } from "@/lib/image-compression";
import { dateCourte } from "@/lib/heures-equipe";
import { pointsManquants, titreChantier, type Chantier, type Controle as Fait, type Point } from "@/lib/mon-atelier";
import { Feuille, useAtelier, useGestes, Valider } from "./commun";

const TITRES = { depart: "Contrôle avant départ", revue: "Revue de plan", ronde: "Tour de sécurité" } as const;
/** La photo rejoint les documents du chantier, comme depuis la fiche. */
export async function deposerPhoto(affaire: string, fichier: File, nom: string): Promise<string> {
  const c = await compressImageIfPossible(fichier); if (c.compressedSize > 10 * 1024 * 1024) throw new Error("Photo trop lourde (10 Mo au plus).");
  const { data } = await supabase.auth.getUser(), id = crypto.randomUUID(), chemin = `${affaire}/${id}.${c.extension}`; if (!data.user) throw new Error("Reconnectez-vous pour ajouter une photo.");
  const up = await supabase.storage.from("affaires-photos").upload(chemin, c.blob, { contentType: c.mimeType, upsert: false }); if (up.error) throw new Error("La photo n'est pas partie. Réessayez.");
  const { error } = await supabase.from("affaire_documents").insert({ id, affaire_id: affaire, storage_path: chemin, filename: fichier.name || "photo.jpg", nom_lisible: nom, categorie: "autre", categorie_source: "humain", mime_type: c.mimeType, taille_bytes: c.compressedSize, uploaded_by: data.user.id });
  if (error) { await supabase.storage.from("affaires-photos").remove([chemin]); throw new Error("La photo n'est pas enregistrée. Réessayez."); }
  return id;
}
export function FeuilleControle({ genre, chantier, dernier, onFermer }: { genre: keyof typeof TITRES; chantier?: Chantier; dernier?: Fait | null; onFermer: () => void }) {
  const o = useAtelier<{ options: Record<string, string[]> }>(["reglages"], "atelier_reglages"), textes = o.data?.options[`points_${genre}`] ?? [], [rep, setRep] = useState<Record<string, { etat?: Point["etat"]; note?: string }>>({}), [mot, setMot] = useState(""), [photos, setPhotos] = useState<string[]>([]), [envoi, setEnvoi] = useState(false), g = useGestes(onFermer);
  const points = textes.map((t) => ({ texte: t, ...rep[t] })), manque = pointsManquants(points), reprendre = points.filter((p) => p.etat === "a_reprendre").length;
  const photo = async (l: FileList | null) => { if (!l?.length || !chantier) return; setEnvoi(true); try { for (const f of [...l].slice(0, 6)) { const id = await deposerPhoto(chantier.id, f, `${TITRES[genre]} ${chantier.numero}`); setPhotos((p) => [...p, id]); } } catch (e) { toast.error((e as Error).message); } setEnvoi(false); };
  return (
    <Feuille titre={TITRES[genre]} aide={chantier ? `${titreChantier(chantier)}${dernier ? `. Dernier passage le ${dateCourte(dernier.le)}, ${dernier.resultat === "bon" ? "tout était bon" : "il y avait à reprendre"}` : ""}` : "Faites le tour, puis répondez à chaque point."} onFermer={onFermer}>
      <Etats chargement={o.isLoading} erreur={o.error as Error | null}>
        <ul className="space-y-3">{points.map((p) => <li key={p.texte} className="space-y-2 rounded-lg border border-border p-3"><strong className="block text-[15px]">{p.texte}</strong>
          <div role="group" aria-label={p.texte} className="grid grid-cols-3 gap-2">{([["bon", "Bon"], ["a_reprendre", "À reprendre"], ["sans_objet", "Sans objet"]] as const).map(([v, n]) => <Button key={v} type="button" variant="outline" aria-pressed={p.etat === v} className={`h-11 whitespace-normal px-1 leading-tight ${p.etat === v ? (v === "bon" ? "border-emerald-700 bg-emerald-600/15 font-semibold" : v === "a_reprendre" ? "border-red-600 bg-red-500/15 font-semibold" : "border-foreground bg-muted font-semibold") : ""}`} onClick={() => setRep((r) => ({ ...r, [p.texte]: { ...r[p.texte], etat: v } }))}>{n}</Button>)}</div>
          {p.etat === "a_reprendre" && <input aria-label={`Quoi reprendre : ${p.texte}`} className={CHAMP} maxLength={300} placeholder="Quoi, et sur quelle pièce ?" value={p.note ?? ""} onChange={(e) => setRep((r) => ({ ...r, [p.texte]: { ...r[p.texte], note: e.target.value } }))} />}</li>)}</ul>
        {genre === "depart" && chantier && <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input text-[15px] font-medium focus-within:outline-2 focus-within:outline-ring"><Camera className="h-5 w-5" aria-hidden="true" />{envoi ? "Envoi…" : photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""}, en ajouter` : "Prendre des photos"}<input type="file" accept="image/*" multiple className="sr-only" disabled={envoi} onChange={(e) => { void photo(e.target.files); e.target.value = ""; }} /></label>}
        <Champ label="Un mot (facultatif)"><input className={CHAMP} maxLength={1000} value={mot} onChange={(e) => setMot(e.target.value)} /></Champ>
        <Valider enCours={g.isPending} disabled={manque > 0 || envoi || !points.length} onClick={() => g.mutate([{ geste: "controle", genre, affaire_id: chantier?.id ?? null, points: points.map((p) => ({ texte: p.texte, etat: p.etat, note: p.etat === "a_reprendre" ? (p.note ?? "") : "" })), texte: mot, photos }])}>{manque ? `Encore ${manque} point${manque > 1 ? "s" : ""}` : reprendre ? "Enregistrer, il y a à reprendre" : genre === "depart" ? "Bon pour le départ" : "Tout est bon"}</Valider>
      </Etats>
    </Feuille>
  );
}
