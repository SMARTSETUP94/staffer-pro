/** Règles pures des bons de commande clients, partagées entre l'écran et le connecteur. */

/** Table pas encore créée (migration non appliquée) : la carte et le champ sont simplement omis. */
export const tableAbsente = (e: { code?: string; message?: string }) => e.code === "PGRST205" || e.code === "42P01" || /Could not find the table/i.test(e.message ?? "");

export const aujourdhuiParis = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
