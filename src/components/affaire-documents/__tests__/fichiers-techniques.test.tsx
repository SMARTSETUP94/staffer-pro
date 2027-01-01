// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DocumentThumbnail } from "../DocumentThumbnail";
import { PhotoLightbox } from "../PhotoLightbox";
import type { AffaireDocument } from "@/hooks/use-affaire-documents";
vi.mock("@/hooks/use-affaire-documents", () => ({ formatBytes: (n: number) => `${n} octets` }));
afterEach(cleanup);
const document = (ext: string): AffaireDocument => ({ id: "d", affaire_id: "a", objet_id: null, filename: `dessin.${ext}`, mime_type: ext === "zip" ? "application/zip" : "application/vnd.sketchup.skp", storage_path: `a/d.${ext}`, taille_bytes: 100, description: null, prise_le: null, uploaded_by: "u", uploaded_at: "2027-01-01" });
describe("fichiers zip et SketchUp", () => {
  it.each(["zip", "skp"])("la miniature .%s montre l'extension sans demander d'image", (ext) => {
    const signed = vi.fn();
    const { container } = render(<DocumentThumbnail doc={document(ext)} getSignedUrl={signed} />);
    expect(screen.getByText(ext)).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(signed).not.toHaveBeenCalled();
  });
  it.each(["zip", "skp"])("la fenêtre .%s propose un fichier à télécharger, sans image ni iframe", async (ext) => {
    const { container } = render(<PhotoLightbox documents={[document(ext)]} startIndex={0} getSignedUrl={async () => "https://fichier.test/document"} onClose={vi.fn()} onUpdate={async () => ({ ok: true })} onDelete={async () => ({ ok: true })} canEdit={false} canDelete={false} />);
    const link = await screen.findByRole("link", { name: /^Télécharger$/ });
    expect(link.getAttribute("download")).toBe(`dessin.${ext}`);
    expect(screen.getByText(ext)).toBeTruthy();
    expect(container.querySelector("img,iframe")).toBeNull();
  });
});
