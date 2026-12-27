import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "@lovable.dev/mcp-js";

// Lot 2.17 : l'accès personnel dans le connecteur, les gardes d'écran et les interrupteurs de la page Utilisateurs.
const base = vi.hoisted(() => ({ roles: [] as string[], caps: [] as { capability: string; scope: string }[], perso: { data: null as unknown, error: null as unknown } }));

function client() {
  const lignes = (data: unknown) => {
    const q: any = {};
    for (const k of ["select", "eq", "in", "is"]) q[k] = () => q;
    q.maybeSingle = () => Promise.resolve({ data: { revoked_at: null }, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
    return q;
  };
  return {
    from: (table: string) => lignes(table === "user_roles" ? base.roles.map((role) => ({ role })) : table === "role_capabilities" ? base.caps : []),
    rpc: async (nom: string) => nom === "mcp_mon_acces_personne" ? base.perso : { data: true, error: null },
    auth: { getUser: async () => ({ data: { user: { id: "moi" } }, error: null }), getSession: async () => ({ data: { session: { user: { id: "moi" } } } }) },
  };
}
vi.mock("../supabase", () => ({ supabaseForUser: () => client() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client() }));

import { createAppContext } from "../policy";
import { clearCapabilityCache, requireCapability } from "@/lib/capability-guard";
import { capsAccesPersonne, etatAccesClaude, prochainAccesPersonne } from "@/lib/mcp-acces";

const contexte = () => createAppContext({ auth: { getUserId: () => "moi", getClientId: () => "claude", getToken: () => "jeton" } as unknown as AuthContext, signal: new AbortController().signal });

beforeEach(() => {
  base.roles = ["chef_chantier"];
  base.caps = [{ capability: "action.create_opportunite", scope: "all" }];
  base.perso = { data: { lecture: true, ecriture: true }, error: null };
  clearCapabilityCache();
});

describe("connecteur", () => {
  it("l'accès personnel ajoute api.mcp et api.mcp.write aux droits et aux portées", async () => {
    const c = await contexte();
    expect([...c.caps].sort()).toEqual(["action.create_opportunite", "api.mcp", "api.mcp.write"]);
    expect(c.writeScopes?.has("api.mcp.write")).toBe(true);
    expect(c.canWrite).toBe(true);
  });
  it("lecture seule : aucune écriture proposée", async () => {
    base.perso = { data: { lecture: true, ecriture: false }, error: null };
    const c = await contexte();
    expect(c.caps.has("api.mcp.write")).toBe(false);
    expect(c.canWrite).toBe(false);
  });
  it("table absente ou en erreur : les droits par rôle seuls, sans échec", async () => {
    base.perso = { data: null, error: { message: "function does not exist" } };
    base.caps.push({ capability: "api.mcp", scope: "all" });
    const c = await contexte();
    expect([...c.caps].sort()).toEqual(["action.create_opportunite", "api.mcp"]);
  });
  it("aucune autre capacité ne peut venir de l'accès personnel", () => {
    expect(capsAccesPersonne({ lecture: true, ecriture: true, "section.admin": true })).toEqual(["api.mcp", "api.mcp.write"]);
    expect(capsAccesPersonne({ lecture: false, ecriture: true })).toEqual([]);
  });
});

describe("gardes d'écran", () => {
  it("l'accès personnel ouvre la page du connecteur, pas les autres", async () => {
    await expect(requireCapability("api.mcp")).resolves.toBeUndefined();
    await expect(requireCapability("section.admin")).rejects.toBeTruthy();
  });
  it("sans accès personnel ni rôle, la page reste fermée", async () => {
    base.perso = { data: { lecture: false, ecriture: false }, error: null };
    await expect(requireCapability("api.mcp")).rejects.toBeTruthy();
  });
});

describe("interrupteurs de la page Utilisateurs", () => {
  const de = (p: Partial<Parameters<typeof etatAccesClaude>[0]>) => etatAccesClaude({
    roles: ["employe"], statut: "actif", perso: { lecture: false, ecriture: false },
    rolesLecture: ["commercial"], rolesEcriture: ["commercial"], ficheActive: true, ...p,
  });
  it("un droit donné par le rôle est signalé et ne peut pas être retiré ici", () => {
    const e = de({ roles: ["commercial"] });
    expect(e.lire).toEqual({ coche: true, parRoles: ["commercial"], verrouille: true });
    expect(e.ecrire.verrouille).toBe(true);
  });
  it("un accès sur un compte sans fiche salarié active est signalé comme partagé", () => {
    expect(de({ perso: { lecture: true, ecriture: false }, ficheActive: false }).comptePartage).toBe(true);
    expect(de({ ficheActive: false }).comptePartage).toBe(false);
    expect(de({ perso: { lecture: true, ecriture: false } }).comptePartage).toBe(false);
  });
  it("écran d'atelier et compte non actif : interrupteurs fermés, ancien accès retirable", () => {
    for (const p of [{ roles: ["ecran_atelier"] }, { statut: "desactive" }, { statut: "invite" }]) {
      const e = de({ ...p, perso: { lecture: true, ecriture: true } });
      expect([e.lire.coche, e.lire.verrouille, e.ecrire.verrouille, e.persoARetirer]).toEqual([false, true, true, true]);
    }
  });
  it("écrire entraîne lire ; couper la lecture coupe tout", () => {
    expect(prochainAccesPersonne({ lecture: false, ecriture: false }, "ecrire", true)).toEqual({ lecture: true, ecriture: true });
    expect(prochainAccesPersonne({ lecture: true, ecriture: true }, "lire", false)).toEqual({ lecture: false, ecriture: false });
    expect(prochainAccesPersonne({ lecture: true, ecriture: true }, "ecrire", false)).toEqual({ lecture: true, ecriture: false });
  });
});
