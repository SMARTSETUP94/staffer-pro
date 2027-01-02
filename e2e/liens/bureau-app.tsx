import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DemandesAccords } from "../../src/components/liens/DemandesAccords";
import { Toaster } from "../../src/components/ui/sonner";
import "../../src/styles.css";

const root = document.getElementById("root")!;
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
createRoot(root).render(
  <QueryClientProvider client={client}>
    <main className="mx-auto max-w-5xl p-4">
      <h1 className="text-sm text-muted-foreground">6094 · Pavillon fictif (banc isolé)</h1>
      <DemandesAccords affaireId="00000000-0000-4000-8000-000000000100" />
    </main>
    <Toaster />
  </QueryClientProvider>,
);
