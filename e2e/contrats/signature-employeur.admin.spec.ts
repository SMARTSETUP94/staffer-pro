/**
 * Lot 2.19 — l'ancienne liste /rh/contrats (signature employeur) n'existe plus : la signature
 * pour Set Up se fait dans la vue « Contrats » de la page RH. Aucune donnée n'est écrite ici.
 */
import { expect, test } from "@playwright/test";

test("l'ancienne adresse des contrats mène à la vue Contrats", async ({ page }) => {
  await page.goto("/rh/contrats");
  await expect(page).toHaveURL(/\/rh\?vue=contrats$/);
  await expect(page.getByRole("button", { name: "Contrats", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
