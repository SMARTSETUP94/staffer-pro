import { describe, expect, it, vi } from "vitest";
import outil from "../tools/documents_affaire";

// Client fictif uniquement : aucune lecture ni écriture sur la base réelle.
const document = (id: string, email: string | null = "mail-a", type = "image/png") => ({
  id, filename: `${id}.png`, mime_type: type, taille_bytes: 42, uploaded_at: "2026-12-26",
  storage_path: `affaire/${id}`, source_email_id: email,
  nom_lisible: "Plan atelier", categorie: "plan", categorie_source: "regle",
});
function banc(docs = [document("d1")], mails: "ok" | "refus" | "erreur" | "exception" = "ok") {
  const selectDocs = vi.fn(); const range = vi.fn(async () => ({ data: docs, error: null }));
  const requete: any = { select: selectDocs, eq: vi.fn(), is: vi.fn(), order: vi.fn(), range };
  for (const fn of [selectDocs, requete.eq, requete.is, requete.order]) fn.mockReturnValue(requete);
  const selectMails = vi.fn();
  const inMails = vi.fn(async () => {
    if (mails === "exception") throw new Error("indisponible");
    return { data: mails === "refus" ? [] : [{ id: "mail-a", subject: "Plans du chantier", body: "secret", sender: "secret" }], error: mails === "erreur" ? { message: "refus" } : null };
  });
  selectMails.mockReturnValue({ in: inMails });
  const insert = vi.fn(async () => ({ error: null }));
  const signed = vi.fn(async (paths: string[]) => ({ data: paths.map((path) => ({ signedUrl: `https://exemple.test/${path}` })) }));
  const bucket = vi.fn(() => ({ createSignedUrls: signed }));
  const from = vi.fn((table: string) => {
    if (table === "affaire_documents") return requete;
    if (table === "emails_entrants") return { select: selectMails };
    if (table === "mcp_audit_log") return { insert };
    throw new Error(`Table inattendue : ${table}`);
  });
  const ctx: any = { appContext: { userId: "u", clientId: "c", caps: new Set(["section.affaires"]), db: { from, storage: { from: bucket } } } };
  const appeler = async (cursor = "0", limit = 2) => {
    const result: any = await (outil as any).handler({ affaire_id: "affaire", cursor, limit }, ctx);
    expect(result.isError).toBeUndefined();
    return JSON.parse(result.content[0].text);
  };
  return { appeler, from, selectDocs, range, selectMails, inMails, signed, bucket, requete };
}

describe("documents_affaire : classement et objet du mail", () => {
  it("rend les quatre champs et lit seulement id,subject en une requête groupée sur la page", async () => {
    const b = banc([document("d1"), document("d2"), document("hors-page", "mail-b")]);
    const r = await b.appeler();
    expect(r.rows).toHaveLength(2);
    for (const row of r.rows) expect(row).toMatchObject({ nom_lisible: "Plan atelier", categorie: "plan", categorie_source: "regle", mail_objet: "Plans du chantier" });
    expect(b.selectDocs).toHaveBeenCalledWith("id,filename,mime_type,taille_bytes,uploaded_at,storage_path,source_email_id,nom_lisible,categorie,categorie_source");
    expect(b.selectMails).toHaveBeenCalledTimes(1);
    expect(b.selectMails).toHaveBeenCalledWith("id,subject");
    expect(b.inMails).toHaveBeenCalledTimes(1);
    expect(b.inMails).toHaveBeenCalledWith("id", ["mail-a"]);
    expect(JSON.stringify(r)).not.toContain("secret");
  });
  it.each(["refus", "erreur", "exception"] as const)("mail_objet null si %s, documents toujours renvoyés", async (etat) => {
    const b = banc([document("d1")], etat);
    expect((await b.appeler()).rows[0]).toMatchObject({ id: "d1", categorie: "plan", mail_objet: null });
  });
  it("champs non renseignés : null ; sans origine mail, aucune requête de mails", async () => {
    const d = { ...document("d1", null), nom_lisible: null, categorie: null, categorie_source: null };
    const b = banc([d] as any);
    expect((await b.appeler()).rows[0]).toMatchObject({ nom_lisible: null, categorie: null, categorie_source: null, mail_objet: null });
    expect(b.selectMails).not.toHaveBeenCalled();
  });
  it("pagination, ordre et liens temporaires de 600 secondes inchangés", async () => {
    const b = banc([document("d1"), document("d2", null, "application/pdf"), document("hors-page")]);
    const r = await b.appeler("4", 2);
    expect(b.range).toHaveBeenCalledWith(4, 6);
    expect(b.requete.order.mock.calls).toEqual([["uploaded_at", { ascending: false }], ["id"]]);
    expect(r.next_cursor).toBe("6");
    expect(r.rows[0]).toMatchObject({ nom: "d1.png", type: "image/png", taille_octets: 42, depose_le: "2026-12-26", depuis_mail: true, ajoutable_au_devis: true, lien_temporaire: "https://exemple.test/affaire/d1" });
    expect(r.rows[1]).toMatchObject({ ajoutable_au_devis: false, lien_temporaire: null });
    expect(b.bucket).toHaveBeenCalledWith("affaires-photos");
    expect(b.signed).toHaveBeenCalledTimes(1);
    expect(b.signed).toHaveBeenCalledWith(["affaire/d1"], 600);
    expect((await banc([]).appeler()).next_cursor).toBeNull();
  });
  it("description : nom lisible, catégorie et outil de classement", () => {
    expect(outil.description).toMatch(/nom lisible/);
    expect(outil.description).toMatch(/catégorie/);
    expect(outil.description).toContain("documents_affaire_classer");
  });
});