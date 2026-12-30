import { describe, expect, it } from "vitest";
import { visibleSidebarSections } from "../sidebar-navigation";

// Granted navigation capabilities read from the live matrix on 14 November.
const roles: Record<string, string[]> = {
  admin: ["section.admin", "section.affaires", "section.equipes", "planning.pilotage", "section.pipeline_opportunites", "opportunites.planning.view", "devis.view", "demandes_clients.view", "clients.view", "logistique.planning.view", "dispos.view", "api.mcp", "devis.parametres"],
  commercial: ["section.affaires", "planning.pilotage", "section.pipeline_opportunites", "opportunites.planning.view", "devis.view", "demandes_clients.view", "clients.view", "logistique.planning.view"],
  bureau_etude: ["section.affaires", "planning.pilotage", "opportunites.planning.view", "devis.view", "logistique.planning.view"],
  chef_chantier: ["section.affaires", "section.equipes", "planning.pilotage", "section.pipeline_opportunites", "opportunites.planning.view", "devis.view", "demandes_clients.view", "clients.view", "logistique.planning.view", "dispos.view"],
  logistique: ["section.affaires", "logistique.planning.view", "dispos.view"],
  poseur: ["logistique.planning.view"],
  atelier_chef: ["section.affaires", "section.equipes", "devis.view", "logistique.planning.view"],
  atelier_metier: ["logistique.planning.view"],
  ecran_atelier: ["logistique.planning.view"],
  employe: ["logistique.planning.view"],
  comptable: ["section.affaires", "devis.view", "clients.view"],
};
// Existing cap-gated links surviving the globally enabled suivi-affaires mode.
const before: Record<string, string[]> = {
  "section.affaires": ["/affaires", "/documents-affaires", "/liste-chantiers", "/planning-atelier"],
  "planning.pilotage": ["/planning-be"],
  "section.pipeline_opportunites": ["/opportunites"],
  "opportunites.planning.view": ["/planning-opportunites"],
  "devis.view": ["/devis-staffing"],
  "demandes_clients.view": ["/demandes-clients"],
  "clients.view": ["/clients"],
  "logistique.planning.view": ["/logistique", "/demandes-logistique", "/nouvelle-demande-logistique", "/jalonnements"],
  "dispos.view": ["/logistique/dispos"],
  "section.equipes": ["/employes"],
  "section.admin": ["/validation-notes-de-frais", "/admin/qualite-donnees", "/admin/utilisateurs", "/parametres/referents-roles", "/parametres/formulaire-logistique"],
  "api.mcp": ["/admin/connecteur-claude"],
  "devis.parametres": ["/parametres/devis-taux"],
};
const quoteRoles = new Set(["admin", "commercial", "bureau_etude", "chef_chantier", "comptable"]);
// Lot 2.21 : qui ouvre « Comptabilité » parmi ceux qui ont section.affaires.
const comptaRoles = ["admin", "commercial", "bureau_etude", "chef_chantier", "comptable"];

describe("Menu unique — aucune extension des entrées visibles", () => {
  for (const [role, capabilities] of Object.entries(roles)) {
    it(`${role} conserve son périmètre hors ajouts atelier autorisés`, () => {
      const previous = new Set(["/", ...capabilities.flatMap(cap => before[cap] ?? [])]);
      if (!quoteRoles.has(role)) previous.delete("/devis-staffing");
      const current = visibleSidebarSections(new Set(capabilities), quoteRoles.has(role), [role]).flatMap(s => s.items.map(i => i.url));
      expect(current.filter(url => !previous.has(url))).toEqual([...(quoteRoles.has(role) && role !== "comptable" ? ["/facturation"] : []), ...(comptaRoles.includes(role) ? ["/compta"] : []), ...(capabilities.includes("section.affaires") && role !== "comptable" ? ["/mon-atelier"] : []), ...(["admin", "commercial", "bureau_etude", "chef_chantier", "atelier_chef"].includes(role) ? ["/ecrans-atelier"] : []), ...(["admin", "bureau_etude", "chef_chantier", "atelier_chef"].includes(role) ? ["/apercu-ecrans"] : []), ...(role === "admin" ? ["/parametres/comptes-ecran", "/parametres/lieux", "/parametres/import-personnel", "/parametres/charges-patronales", "/parametres/collegues-ia"] : [])]);
      expect(current).not.toContain("/liste-chantiers");
      expect(current).not.toContain("/jalonnements");
      if (capabilities.includes("logistique.planning.view")) expect(current).toContain("/demandes-logistique");
    });
  }
  it("« Comptabilité » : dans Gestion, après Affaires ; la comptable n'a ni « Mon atelier » ni « À facturer », sauf administratrice", () => {
    const caps = new Set(["section.affaires", "devis.view"]);
    const sections = visibleSidebarSections(caps, true, ["comptable"]);
    expect(sections.map(s => s.label).slice(1, 4)).toEqual(["Commercial", "Affaires", "Gestion"]);
    const urls = (roles: string[]) => visibleSidebarSections(caps, true, roles).flatMap(s => s.items.map(i => i.url));
    expect(urls(["comptable"])).not.toContain("/mon-atelier");
    expect(urls(["comptable"])).not.toContain("/facturation");
    expect(urls(["comptable", "admin"])).toEqual(expect.arrayContaining(["/compta", "/mon-atelier", "/facturation"]));
    expect(urls(["logistique"])).not.toContain("/compta");
  });
  it("heures : rien tant que le module est fermé ; ouvert, « Heures de l'équipe » en premier dans Équipes", () => {
    const caps = new Set(["section.equipes", "action.validate_hours", "heures.personnelles.saisir"]);
    const urls = (ouvert: boolean) => visibleSidebarSections(caps, false, ["chef_chantier"], ouvert).find((s) => s.label === "Équipes")!.items.map((i) => i.url);
    expect(urls(false)).toEqual(["/employes", "/contrats-demandes"]);
    expect(urls(true)).toEqual(["/heures-equipe", "/mes-heures", "/absences", "/employes", "/contrats-demandes"]);
  });
  it("« Absences » : pour qui tient une équipe, jamais pour un simple employé", () => {
    const urls = (caps: string[]) => visibleSidebarSections(new Set(caps), false, [], true).flatMap((s) => s.items.map((i) => i.url));
    expect(urls(["section.equipes"])).toContain("/absences");
    expect(urls(["heures.personnelles.saisir"])).not.toContain("/absences");
  });
  it("le drapeau Devis reste obligatoire même avec la capacité", () => {
    expect(visibleSidebarSections(new Set(["devis.view"]), false).flatMap(s => s.items.map(i => i.url))).toEqual(["/"]);
  });
  it("sans capacité seules les entrées universelles sont conservées", () => {
    expect(visibleSidebarSections(new Set(), true).flatMap(s => s.items.map(i => i.url))).toEqual(["/"]);
  });
  it.each(["admin", "rh"])("%s accède aux contrats avec la capacité existante", role => {
    const sections = visibleSidebarSections(new Set(["section.contrats_rh"]), false, [role]);
    expect(sections.find(section => section.label === "Équipes")?.items.map(item => item.url)).toContain("/rh");
  });
  it("« Demander un contrat » : pour qui valide des heures, caché à qui a la page RH", () => {
    const urls = (caps: string[]) => visibleSidebarSections(new Set(caps), false, []).flatMap(s => s.items.map(i => i.url));
    expect(urls(["action.validate_hours"])).toContain("/contrats-demandes");
    expect(urls(["action.validate_hours"])).not.toContain("/rh");
    expect(urls(["action.validate_hours", "section.contrats_rh"])).not.toContain("/contrats-demandes");
    expect(urls(["action.validate_hours", "section.contrats_rh"])).toContain("/rh");
    expect(urls(["section.equipes"])).not.toContain("/contrats-demandes");
  });
  it("l'aperçu des écrans suit Écrans atelier dans Plannings, sans le rôle commercial", () => {
    const urls = (role: string) => visibleSidebarSections(new Set(["section.affaires"]), false, [role]).find(s => s.label === "Plannings")?.items.map(i => i.url) ?? [];
    expect(urls("admin").slice(0, 3)).toEqual(["/mon-atelier", "/ecrans-atelier", "/apercu-ecrans"]);
    expect(urls("commercial")).not.toContain("/apercu-ecrans");
    expect(urls("logistique")).not.toContain("/apercu-ecrans");
  });
  it("« Mon atelier » : en tête des Plannings, jamais pour une tablette ou un compte métier seul", () => {
    const urls = (roles: string[], caps = ["section.affaires"]) => visibleSidebarSections(new Set(caps), false, roles).find(s => s.label === "Plannings")?.items.map(i => i.url) ?? [];
    expect(urls(["atelier_chef"])[0]).toBe("/mon-atelier");
    expect(urls(["ecran_atelier"])).not.toContain("/mon-atelier");
    expect(urls(["atelier_metier"])).not.toContain("/mon-atelier");
    expect(urls(["ecran_atelier", "atelier_metier"])).not.toContain("/mon-atelier");
    expect(urls(["atelier_metier", "atelier_chef"])).toContain("/mon-atelier");
    expect(urls(["chef_chantier"], [])).not.toContain("/mon-atelier");
  });
  it("« Mon planning » : avec le droit de saisir ses heures seulement ; « Mon atelier » reste en tête des Plannings", () => {
    const plannings = (caps: string[]) => visibleSidebarSections(new Set(caps), false, ["chef_chantier"]).find(s => s.label === "Plannings")?.items.map(i => i.url) ?? [];
    expect(plannings(["heures.personnelles.saisir"])).toEqual(["/mon-planning"]);
    expect(plannings(["section.affaires", "mes_heures.view", "logistique.planning.view"])).not.toContain("/mon-planning");
    const complet = plannings(["section.affaires", "heures.personnelles.saisir"]);
    expect(complet[0]).toBe("/mon-atelier");
    expect(complet.indexOf("/mon-planning")).toBe(complet.indexOf("/planning-atelier") - 1);
  });
  it("ne montre pas les contrats sans leur capacité", () => {
    const sections = visibleSidebarSections(new Set(["section.equipes"]), false, ["chef_chantier"]);
    expect(sections.flatMap(section => section.items.map(item => item.url))).not.toContain("/rh");
  });
});