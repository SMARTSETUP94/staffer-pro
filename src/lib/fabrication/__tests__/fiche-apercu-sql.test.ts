import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createIsolatedDatabase, AFFAIRE } from "../../../../e2e/fabrication/isolated-db";
import { createApercuGateway } from "../apercu-gateway";
import { hashScreenToken } from "../ecran-core.server";
let banc: Awaited<ReturnType<typeof createIsolatedDatabase>>;
let session: string;
const fiche = JSON.parse(
  readFileSync("src/lib/fabrication/__tests__/fiches/cloison-essai.json", "utf8"),
) as unknown;
beforeAll(async () => {
  banc = await createIsolatedDatabase(process.cwd());
  await banc.db.exec(
    "CREATE SCHEMA IF NOT EXISTS extensions; CREATE OR REPLACE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$SELECT sha256(convert_to($1,'UTF8'))$$;",
  );
  await banc.db.exec(readFileSync("drizzle/migrations/0235_ecran_suivi.sql", "utf8"));
  const sql = readFileSync("docs/propositions/fiches-atelier-a-approuver.sql", "utf8");
  await banc.db.exec(sql.slice(0, sql.indexOf("-- ═══════════ PARTIE B")));
  const poste = banc.postes[0];
  if (!poste) throw new Error("Poste absent");
  session = await hashScreenToken("fiche-parite");
  await banc.gateway.pair(await hashScreenToken(poste.ticket), session);
}, 60000);
afterAll(async () => {
  await banc?.close();
});
const apercu = () =>
  createApercuGateway(
    async () => {
      throw new Error("hors périmètre");
    },
    undefined,
    undefined,
    (args) => banc.rpc("fabrication_ecran_apercu_fiche", args, true),
  );
describe("Fiche montage — tablette et aperçu lisent exactement la même chose", () => {
  it("sans fiche, les deux lecteurs rendent null", async () => {
    expect(await apercu().fiche(3, banc.planPiece)).toBeNull();
    expect(await banc.gateway.fiche(session, 3, banc.planPiece)).toBeNull();
  });
  it("contenu et coches identiques ; lecture du bureau sans écriture", async () => {
    const f = (await banc.rpc(
      "fabrication_fiche_deposer",
      { _affaire: AFFAIRE, _piece: banc.planPiece, _genre: "montage", _contenu: fiche, _vue: null },
      true,
    )) as { fiche_id: string };
    await banc.gateway.cocher(session, 3, banc.planPiece, f.fiche_id, "p:B1", true, "Inès");
    const avant = await banc.db.query("SELECT * FROM fabrication_fiche_coches ORDER BY cle");
    expect(await apercu().fiche(3, banc.planPiece)).toEqual(
      await banc.gateway.fiche(session, 3, banc.planPiece),
    );
    expect(await apercu().ficheContenu(3, banc.planPiece, f.fiche_id)).toEqual(fiche);
    expect(await apercu().ficheContenu(3, banc.planPiece, f.fiche_id)).toEqual(
      await banc.gateway.ficheContenu(session, 3, banc.planPiece, f.fiche_id),
    );
    expect(await banc.db.query("SELECT * FROM fabrication_fiche_coches ORDER BY cle")).toEqual(
      avant,
    );
  });
  it("une ancienne fiche remplacée ne fournit plus de contenu aux deux lecteurs", async () => {
    const lu = await apercu().fiche(3, banc.planPiece);
    if (!lu) throw new Error("Fiche absente");
    const nouvelle = structuredClone(fiche) as { objet: { consigne: string } };
    nouvelle.objet.consigne = "Nouvelle consigne";
    await banc.rpc(
      "fabrication_fiche_deposer",
      {
        _affaire: AFFAIRE,
        _piece: banc.planPiece,
        _genre: "montage",
        _contenu: nouvelle,
        _vue: lu.id,
      },
      true,
    );
    expect(await apercu().ficheContenu(3, banc.planPiece, lu.id)).toBeNull();
    expect(await banc.gateway.ficheContenu(session, 3, banc.planPiece, lu.id)).toBeNull();
    expect(await apercu().fiche(3, banc.planPiece)).toEqual(
      await banc.gateway.fiche(session, 3, banc.planPiece),
    );
  });
});
