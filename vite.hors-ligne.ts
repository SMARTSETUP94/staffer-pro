/**
 * À la construction : la liste fermée des fichiers que les pages hors ligne chargent (public/hors-ligne.js les
 * garde ensemble avec les pages), le lecteur de plans de « Mon chantier » compris (chargé à la demande). Écrite dans hors-ligne-liste.json, avec une version tirée de leurs noms.
 */
import { createHash } from "node:crypto";
import type { Plugin } from "vite";

const ROUTES = [
  "/src/routes/__root.tsx",
  "/src/routes/_app.tsx",
  "/src/routes/dispos.tsx",
  "/src/routes/_app.mon-planning.tsx",
  "/src/routes/_app.mes-heures.tsx",
  "/src/routes/_app.heures-equipe.tsx",
  "/src/routes/_app.mon-chantier.tsx",
];

export function listeHorsLigne(): Plugin {
  return {
    name: "hors-ligne-liste",
    apply: "build",
    generateBundle(_options, bundle) {
      if (this.environment.name !== "client") return;
      const morceaux = Object.values(bundle).filter((x) => x.type === "chunk");
      const parNom = new Map(morceaux.map((c) => [c.fileName, c]));
      const estRoute = (c: (typeof morceaux)[number]) => c.moduleIds.some((m) => m.includes("/src/routes/"));
      const voulue = (c: (typeof morceaux)[number]) => c.moduleIds.some((m) => ROUTES.some((r) => m.split("?")[0]!.endsWith(r)));
      const vus = new Set<string>();
      const fichiers = new Set<string>();
      const pile = morceaux.filter((c) => c.isEntry || voulue(c)).map((c) => c.fileName);
      while (pile.length) {
        const nom = pile.pop()!;
        if (vus.has(nom)) continue;
        vus.add(nom);
        const c = parNom.get(nom);
        if (!c) continue;
        fichiers.add(c.fileName);
        const meta = (c as { viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> } }).viteMetadata;
        for (const f of [...(meta?.importedCss ?? []), ...(meta?.importedAssets ?? [])]) fichiers.add(f);
        pile.push(...c.imports);
        // Les autres pages ne sont pas gardées : on ne suit un chargement différé que s'il n'est pas une autre page.
        for (const d of c.dynamicImports) {
          const x = parNom.get(d);
          if (x && (!estRoute(x) || voulue(x))) pile.push(d);
        }
      }
      // La feuille de style est importée par son adresse (styles.css?url).
      for (const a of Object.values(bundle)) if (a.type === "asset" && /^assets\/styles-.*\.css$/.test(a.fileName)) fichiers.add(a.fileName);
      const liste = [...fichiers].filter((f) => f.startsWith("assets/") && !f.endsWith(".map")).sort().map((f) => `/${f}`);
      const version = createHash("sha256").update(liste.join("\n")).digest("hex").slice(0, 16);
      this.emitFile({ type: "asset", fileName: "hors-ligne-liste.json", source: JSON.stringify({ version, fichiers: liste }) });
    },
  };
}
