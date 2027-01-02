/** Un choix qu'on cherche par mot-clé (personnes, carnet, documents). */
import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type Option = { id: string; nom: string; detail?: string };

export function Choisir({ valeur, options, onChange, libelle, vide = "Aucun" }: { valeur: string; options: Option[]; onChange: (id: string) => void; libelle: string; vide?: string }) {
  const [ouvert, setOuvert] = useState(false);
  const choisi = options.find((o) => o.id === valeur);
  return (
    <Popover open={ouvert} onOpenChange={setOuvert}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={ouvert} aria-label={libelle} className="w-full min-w-0 justify-between font-normal">
          <span className="truncate">{choisi?.nom ?? vide}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[22rem] max-w-[calc(100vw-2rem)] p-0" align="start">
        <Command>
          <CommandInput placeholder="Rechercher…" />
          <CommandList>
            <CommandEmpty>Rien trouvé.</CommandEmpty>
            <CommandItem value={vide} onSelect={() => { onChange(""); setOuvert(false); }}>{vide}</CommandItem>
            {options.map((o) => (
              <CommandItem key={o.id} value={`${o.nom} ${o.detail ?? ""} ${o.id}`} onSelect={() => { onChange(o.id); setOuvert(false); }}>
                <Check className={`mr-2 h-4 w-4 ${valeur === o.id ? "opacity-100" : "opacity-0"}`} />
                <span className="min-w-0 break-words">{o.nom}{o.detail ? <span className="text-muted-foreground"> · {o.detail}</span> : null}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
