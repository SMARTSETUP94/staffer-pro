import { ATELIER_METIERS, type AjoutPiece } from '@/lib/fabrication/contracts';
import { Checkbox } from '@/components/ui/checkbox';
export function MetierPicker({value,onChange,disabled=false}:{value:AjoutPiece['metiers'];onChange:(v:AjoutPiece['metiers'])=>void;disabled?:boolean}){
 return <div className="flex flex-wrap gap-x-4 gap-y-2">{ATELIER_METIERS.map(m=><label key={m.id} className="flex items-center gap-2 text-xs"><Checkbox checked={value.includes(m.id)} disabled={disabled} onCheckedChange={v=>onChange(v?[...value,m.id]:value.filter(id=>id!==m.id))}/><span className={m.couleur}>{m.nom}</span></label>)}</div>;
}
