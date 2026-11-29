import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { useAuth } from "@/lib/auth-context";
import { useMetiers } from "@/hooks/use-metiers";
import { PageHeader } from "@/components/PageHeader";
import { ImportPersonnel } from "@/components/personnel/ImportPersonnel";

export const Route = createFileRoute("/_app/parametres/import-personnel")({
  beforeLoad: () => requireCapability("section.admin"),
  head: () => ({ meta: [
    { title: "Import personnel (Excel) — Paramètres Setup Paris" },
    { name: "description", content: "Alignement des fiches du personnel sur le classeur Excel, avec aperçu et confirmation." },
  ] }),
  component: ImportPersonnelPage,
});

function ImportPersonnelPage() {
  const { roles, rolesLoaded } = useAuth();
  const { metiers } = useMetiers();
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Paramètres" title="Import personnel (Excel)" description="Aligner les fiches sur le classeur de référence. Chaque ligne se coche ; rien n'est écrit sans votre confirmation." />
      {!rolesLoaded ? null : roles.includes("admin")
        ? <ImportPersonnel metiers={metiers} />
        : <p role="alert" className="text-sm text-destructive">Page réservée aux administrateurs.</p>}
    </main>
  );
}
