import { Bot, Receipt, Monitor, MonitorPlay, PhoneCall, Clock, Inbox, Trophy, FileText, UsersRound, Building2, GanttChart, Calendar, CalendarRange, Send, CalendarCheck, Users, Wallet, BadgeCheck, UserCircle, Settings, Warehouse, ClipboardCheck, Timer, BriefcaseBusiness, FileSignature, Hammer, Landmark, CalendarOff, CalendarDays, Siren, type LucideIcon } from "lucide-react";

import { voitCompta } from "@/lib/compta-acces";
import { apercuAutorise } from "@/lib/fabrication/apercu";

export interface NavItem { title: string; url: string; icon: LucideIcon; cap?: string; flag?: string; subtitle?: string }
export interface NavSection { label: string; items: NavItem[] }
export const SIDEBAR_SECTIONS: NavSection[] = [
  { label: "Accueil", items: [{ title: "Aujourd'hui", url: "/", icon: Clock }] },
  { label: "Commercial", items: [
    { title: "Demandes clients", url: "/demandes-clients", icon: Inbox, cap: "demandes_clients.view" },
    { title: "Opportunités", url: "/opportunites", icon: Trophy, cap: "section.pipeline_opportunites" },
    { title: "À relancer", url: "/relances", icon: PhoneCall, cap: "commercial.relances" },
    { title: "Devis", url: "/devis-staffing", icon: FileText, cap: "devis.view", flag: "devis_staffing_v1" },
    { title: "Clients", url: "/clients", icon: UsersRound, cap: "clients.view" },
    { title: "À facturer", url: "/facturation", icon: Receipt, cap: "devis.view", flag: "devis_staffing_v1" },
  ] },
  { label: "Affaires", items: [
    { title: "Chantiers", url: "/affaires", icon: Building2, cap: "section.affaires" },
    { title: "Documents par affaire", url: "/documents-affaires", icon: FileText, cap: "section.affaires" },
  ] },
  { label: "Gestion", items: [
    { title: "Comptabilité", url: "/compta", icon: Landmark, cap: "section.affaires" },
  ] },
  { label: "Plannings", items: [
    { title: "Mon atelier", url: "/mon-atelier", icon: Hammer, cap: "section.affaires" },
    { title: "Écrans atelier", url: "/ecrans-atelier", icon: Monitor, cap: "section.affaires" },
    { title: "Aperçu des écrans", url: "/apercu-ecrans", icon: MonitorPlay, cap: "section.affaires" },
    { title: "Mon planning", url: "/mon-planning", icon: CalendarDays, cap: "heures.personnelles.saisir" },
    { title: "Planning atelier", url: "/planning-atelier", icon: GanttChart, cap: "section.affaires" },
    { title: "Planning bureau d'études", url: "/planning-be", icon: GanttChart, cap: "planning.pilotage" },
    { title: "Planning logistique", url: "/logistique", icon: Calendar, cap: "logistique.planning.view" },
    { title: "Planning opportunités", url: "/planning-opportunites", icon: CalendarRange, cap: "opportunites.planning.view", subtitle: "Prévisionnel" },
  ] },
  { label: "Logistique", items: [
    { title: "Demandes logistiques", url: "/demandes-logistique", icon: Inbox, cap: "logistique.planning.view" },
    { title: "Nouvelle demande", url: "/nouvelle-demande-logistique", icon: Send, cap: "logistique.planning.view" },
    { title: "Disponibilités intervenants", url: "/logistique/dispos", icon: CalendarCheck, cap: "dispos.view" },
  ] },
  { label: "Équipes", items: [
    // Visibles seulement quand le module « Heures de l'équipe » est ouvert en base.
    { title: "Heures de l'équipe", url: "/heures-equipe", icon: ClipboardCheck, cap: "action.validate_hours" },
    { title: "Mes heures", url: "/mes-heures", icon: Timer, cap: "heures.personnelles.saisir" },
    { title: "Absences", url: "/absences", icon: CalendarOff, cap: "section.equipes" },
    { title: "Employés", url: "/employes", icon: Users, cap: "section.equipes" },
    { title: "RH", url: "/rh", icon: BriefcaseBusiness, cap: "section.contrats_rh" },
    // Le droit n'existe qu'une fois la sécurité en place.
    { title: "Sécurité", url: "/parametres/securite", icon: Siren, cap: "securite.regler" },
    { title: "Demander un contrat", url: "/contrats-demandes", icon: FileSignature, cap: "action.validate_hours" },
    { title: "Valider les notes de frais", url: "/validation-notes-de-frais", icon: Wallet, cap: "section.admin" },
  ] },
  { label: "Administration", items: [
    { title: "Qualité des données", url: "/admin/qualite-donnees", icon: BadgeCheck, cap: "section.admin" },
    { title: "Utilisateurs", url: "/admin/utilisateurs", icon: UserCircle, cap: "section.admin" },
    { title: "Connecteur Claude", url: "/admin/connecteur-claude", icon: Settings, cap: "api.mcp" },
    { title: "Devis (taux, matériaux, modèles)", url: "/parametres/devis-taux", icon: Settings, cap: "devis.parametres", subtitle: "Paramètres" },
    { title: "Référents par rôle", url: "/parametres/referents-roles", icon: UsersRound, cap: "section.admin" },
    { title: "Lien formulaire logistique", url: "/parametres/formulaire-logistique", icon: Settings, cap: "section.admin" },
    { title: "Comptes écran atelier", url: "/parametres/comptes-ecran", icon: Monitor, cap: "section.admin" },
    { title: "Lieux", url: "/parametres/lieux", icon: Warehouse, cap: "section.admin" },
    { title: "Import personnel (Excel)", url: "/parametres/import-personnel", icon: Users, cap: "section.admin" },
    { title: "Charges patronales", url: "/parametres/charges-patronales", icon: Wallet, cap: "section.admin" },
    { title: "Collègues IA", url: "/parametres/collegues-ia", icon: Bot, cap: "section.admin" },
  ] },
];
const URLS_MODULE_HEURES = ["/heures-equipe", "/mes-heures", "/absences"];
export function visibleSidebarSections(caps: Set<string>, devisStaffing: boolean, roles: readonly string[] = [], moduleHeures = false, dossierSociete = false): NavSection[] {
  // La comptable a tout dans « Comptabilité » ; un administrateur garde ses entrées.
  const comptableSeule = roles.includes("comptable") && !roles.includes("admin");
  return SIDEBAR_SECTIONS.map(section => ({ ...section, items: section.items.filter(item =>
    (!item.cap || caps.has(item.cap)) && (!item.flag || devisStaffing)
    && (moduleHeures || !URLS_MODULE_HEURES.includes(item.url))
    && (!["/parametres/comptes-ecran", "/parametres/import-personnel", "/parametres/charges-patronales", "/parametres/collegues-ia"].includes(item.url) || roles.includes("admin"))
    && (item.url !== "/apercu-ecrans" || apercuAutorise(roles))
    // Le dossier de la société y ouvre aussi la porte (RH, chefs de projet).
    && (item.url !== "/compta" || voitCompta(roles) || dossierSociete)
    && (!comptableSeule || !["/mon-atelier", "/facturation"].includes(item.url))
    // Qui a la page RH prépare les contrats lui-même.
    && (item.url !== "/contrats-demandes" || !caps.has("section.contrats_rh"))
    // La journée du chef d'atelier : rien pour une tablette ou un compte métier seul.
    && (item.url !== "/mon-atelier" || !roles.length || roles.some(role => role !== "ecran_atelier" && role !== "atelier_metier"))
    // Montants : jamais pour un compte d'atelier seul.
    && (item.url !== "/facturation" || !roles.length || roles.some(role => !["atelier_chef", "atelier_metier", "ecran_atelier"].includes(role)))
    && (item.url !== "/ecrans-atelier" || (!roles.includes("ecran_atelier") && !roles.includes("atelier_metier") && roles.some(role => ["admin", "bureau_etude", "commercial", "chef_chantier", "atelier_chef"].includes(role))))
  ) })).filter(section => section.items.length > 0);
}
