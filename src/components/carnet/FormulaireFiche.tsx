/** Écrire une fiche : de gros boutons pour les choix courants, la recette ligne par ligne, une photo. */
import { useEffect, useState } from "react";
import { Camera, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { NUANCIERS, type Nuancier } from "@/lib/fabrication/fiche-finition";
import { APPLICATIONS, BRILLANCES, EFFETS, NOM_EFFET, PHOTOS_MAX, SUPPORTS, type Effet, type LigneRecette, type SaisieComplete } from "@/lib/carnet/regles";

const NOM_NUANCIER: Record<Nuancier, string> = { RAL: "RAL", NCS: "NCS", Pantone: "Pantone", libre: "Autre" };
const EXEMPLE: Record<Nuancier, string> = { RAL: "5015", NCS: "S 2050-B", Pantone: "2728 C", libre: "Comme l’échantillon" };
const nombre = (t: string) => { const v = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(v) && v > 0 ? v : null; };

function Choix({ legende, options, valeur, onChange, grand, libre }: { legende: string; options: readonly string[]; valeur: string; onChange: (v: string) => void; grand: boolean; libre?: boolean }) {
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className={cn("font-semibold", grand ? "text-xl" : "text-sm")}>{legende}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Button key={o} type="button" variant={valeur === o ? "default" : "outline"} aria-pressed={valeur === o} className={grand ? "h-14 px-5 text-lg" : "h-9"} onClick={() => onChange(valeur === o ? "" : o)}>{o}</Button>
        ))}
        {libre && <Input aria-label={`${legende} : autre`} placeholder="Autre…" className={cn("w-48", grand && "h-14 text-lg")} maxLength={120} value={options.includes(valeur) ? "" : valeur} onChange={(e) => onChange(e.target.value)} />}
      </div>
    </fieldset>
  );
}

export function FormulaireFiche({ initiale, titre, grand, avecPhoto, photos = 0, envoi, onEnregistrer, onAnnuler }: {
  initiale: SaisieComplete; titre: string; grand: boolean; avecPhoto: boolean; photos?: number; envoi: boolean;
  onEnregistrer: (fiche: SaisieComplete, photo: Blob | null) => void; onAnnuler: () => void;
}) {
  const [f, setF] = useState<SaisieComplete>(initiale);
  const [couches, setCouches] = useState(initiale.sechage_couches_h === null ? "" : String(initiale.sechage_couches_h).replace(".", ","));
  const [manip, setManip] = useState(initiale.sechage_manip_h === null ? "" : String(initiale.sechage_manip_h).replace(".", ","));
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [lecture, setLecture] = useState(false);
  const [erreurPhoto, setErreurPhoto] = useState("");
  useEffect(() => {
    if (!photo) { setApercu(null); return; }
    const u = URL.createObjectURL(photo); setApercu(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  const maj = (p: Partial<SaisieComplete>) => setF((x) => ({ ...x, ...p }));
  const ligne = (i: number, p: Partial<LigneRecette>) => maj({ recette: f.recette.map((l, k) => (k === i ? { ...l, ...p } : l)) });
  const champ = cn(grand && "h-14 text-lg");
  const libelle = cn("block space-y-1.5 font-semibold", grand ? "text-xl" : "text-sm");
  const pret = f.nom.trim() && (!f.nuancier || f.code?.trim()) && f.recette.every((l) => l.nom.trim());

  async function choisirPhoto(file: File) {
    setLecture(true); setErreurPhoto("");
    try {
      // Redessinée dans le navigateur : ni position ni donnée du téléphone, 2 048 points au plus.
      const { enJpeg } = await import("@/lib/chantier/photo");
      setPhoto(await enJpeg(file));
    } catch { setErreurPhoto("Cette image ne se lit pas. Essayez une autre photo."); }
    finally { setLecture(false); }
  }
  return (
    <form className={cn("space-y-5", grand && "text-lg")} aria-label={titre} onSubmit={(e) => {
      e.preventDefault();
      if (!pret || envoi) return;
      onEnregistrer({ ...f, nom: f.nom.trim(), code: f.nuancier ? f.code!.trim() : null, recette: f.recette.map((l) => ({ nom: l.nom.trim(), quantite: l.quantite.trim(), unite: l.unite.trim() })),
        sechage_couches_h: nombre(couches), sechage_manip_h: nombre(manip) }, photo);
    }}>
      <h3 className={cn("font-bold", grand ? "text-3xl" : "text-lg")}>{titre}</h3>
      <label className={libelle}>Nom de la teinte<Input className={champ} required maxLength={120} value={f.nom} onChange={(e) => maj({ nom: e.target.value })} /></label>
      <fieldset className="space-y-1.5">
        <legend className={cn("font-semibold", grand ? "text-xl" : "text-sm")}>Référence</legend>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={!f.nuancier ? "default" : "outline"} aria-pressed={!f.nuancier} className={grand ? "h-14 px-5 text-lg" : "h-9"} onClick={() => maj({ nuancier: null, code: null })}>Sans référence</Button>
          {NUANCIERS.map((n) => <Button key={n} type="button" variant={f.nuancier === n ? "default" : "outline"} aria-pressed={f.nuancier === n} className={grand ? "h-14 px-5 text-lg" : "h-9"} onClick={() => maj({ nuancier: n })}>{NOM_NUANCIER[n]}</Button>)}
          {f.nuancier && <Input aria-label="Numéro de la référence" className={cn("w-56", champ)} maxLength={60} placeholder={EXEMPLE[f.nuancier]} value={f.code ?? ""} onChange={(e) => maj({ code: e.target.value })} />}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <label className={libelle}>Couleur à l’écran<input type="color" className={cn("block cursor-pointer rounded-md border border-border bg-card", grand ? "h-14 w-24" : "h-9 w-16")} value={f.couleur ?? "#808080"} onChange={(e) => maj({ couleur: e.target.value })} /></label>
        {f.couleur ? <Button type="button" variant="ghost" className={grand ? "h-14" : "h-9"} onClick={() => maj({ couleur: null })}><X />Pas de couleur</Button> : <p className="pb-2 text-muted-foreground">Pas de couleur notée.</p>}
      </div>
      <label className={libelle}>Produit<Input className={champ} maxLength={160} value={f.produit} onChange={(e) => maj({ produit: e.target.value })} /></label>
      <Choix legende="Brillance" options={BRILLANCES} valeur={f.brillance} onChange={(v) => maj({ brillance: v })} grand={grand} libre />
      <Choix legende="Support" options={SUPPORTS} valeur={f.support} onChange={(v) => maj({ support: v })} grand={grand} libre />
      <Choix legende="Façon d’appliquer" options={APPLICATIONS} valeur={f.application} onChange={(v) => maj({ application: v })} grand={grand} libre />
      <fieldset className="space-y-1.5">
        <legend className={cn("font-semibold", grand ? "text-xl" : "text-sm")}>Nombre de couches</legend>
        <div className="flex flex-wrap gap-2">{[1, 2, 3, 4].map((n) => <Button key={n} type="button" variant={f.couches === n ? "default" : "outline"} aria-pressed={f.couches === n} className={grand ? "h-14 w-16 text-xl" : "h-9 w-10"} onClick={() => maj({ couches: f.couches === n ? null : n })}>{n}</Button>)}
          <Input aria-label="Autre nombre de couches" type="number" min={1} max={20} className={cn("w-24", champ)} value={f.couches !== null && f.couches > 4 ? f.couches : ""} placeholder="Autre" onChange={(e) => { const v = Math.trunc(Number(e.target.value)); maj({ couches: v >= 1 && v <= 20 ? v : null }); }} /></div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={libelle}>Séchage entre deux couches (heures)<Input className={champ} inputMode="decimal" maxLength={6} value={couches} onChange={(e) => setCouches(e.target.value)} /></label>
        <label className={libelle}>Séchage avant de manipuler (heures)<Input className={champ} inputMode="decimal" maxLength={6} value={manip} onChange={(e) => setManip(e.target.value)} /></label>
      </div>
      <fieldset className="space-y-2">
        <legend className={cn("font-semibold", grand ? "text-xl" : "text-sm")}>Recette</legend>
        {f.recette.map((l, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <Input aria-label={`Composant ${i + 1}`} placeholder="Composant" className={cn("min-w-40 flex-1", champ)} maxLength={120} value={l.nom} onChange={(e) => ligne(i, { nom: e.target.value })} />
            <Input aria-label={`Quantité ${i + 1}`} placeholder="Quantité" inputMode="decimal" className={cn("w-28", champ)} maxLength={20} value={l.quantite} onChange={(e) => ligne(i, { quantite: e.target.value })} />
            <Input aria-label={`Unité ${i + 1}`} placeholder="Unité" list="carnet-unites" className={cn("w-24", champ)} maxLength={20} value={l.unite} onChange={(e) => ligne(i, { unite: e.target.value })} />
            <Button type="button" variant="ghost" className={grand ? "h-14 w-14" : "h-9 w-9"} aria-label={`Retirer le composant ${i + 1}`} onClick={() => maj({ recette: f.recette.filter((_, k) => k !== i) })}><Trash2 /></Button>
          </div>
        ))}
        <datalist id="carnet-unites"><option value="L" /><option value="mL" /><option value="g" /><option value="kg" /><option value="%" /><option value="gouttes" /></datalist>
        <Button type="button" variant="outline" className={grand ? "h-14 text-lg" : "h-9"} disabled={f.recette.length >= 30} onClick={() => maj({ recette: [...f.recette, { nom: "", quantite: "", unite: "" }] })}><Plus />Ajouter un composant</Button>
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className={cn("font-semibold", grand ? "text-xl" : "text-sm")}>Effet</legend>
        <div className="flex flex-wrap gap-2">{EFFETS.map((e: Effet) => <Button key={e} type="button" variant={f.effet === e ? "default" : "outline"} aria-pressed={f.effet === e} className={grand ? "h-14 px-5 text-lg" : "h-9"} onClick={() => maj({ effet: f.effet === e ? null : e })}>{NOM_EFFET[e]}</Button>)}</div>
      </fieldset>
      <label className={libelle}>Un mot<Textarea className={cn(grand && "text-lg")} rows={2} maxLength={1000} value={f.mot} onChange={(e) => maj({ mot: e.target.value })} /></label>
      {avecPhoto && photos < PHOTOS_MAX && (
        <div className="space-y-2">
          <Button asChild variant="outline" className={grand ? "h-16 px-6 text-xl" : "h-9"}>
            <label className="cursor-pointer"><Camera />{photo ? "Reprendre la photo" : "Prendre la photo"}
              <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Photo de la teinte" onChange={(e) => { const file = e.target.files?.[0]; if (file) void choisirPhoto(file); e.target.value = ""; }} />
            </label>
          </Button>
          {lecture && <p role="status">Préparation de la photo…</p>}
          {erreurPhoto && <p role="alert" className="text-destructive">{erreurPhoto}</p>}
          {apercu && <img src={apercu} alt="Photo à envoyer" className="max-h-48 rounded-md border border-border" />}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" className={grand ? "h-16 px-8 text-xl" : ""} onClick={onAnnuler}>Annuler</Button>
        <Button type="submit" className={grand ? "h-16 px-10 text-xl" : ""} disabled={!pret || envoi || lecture}>{envoi ? "Enregistrement…" : "Enregistrer la fiche"}</Button>
      </div>
    </form>
  );
}
