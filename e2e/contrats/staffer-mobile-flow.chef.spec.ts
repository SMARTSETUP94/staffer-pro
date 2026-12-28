/** Lot 2.19 — /staffer-mobile est retiré : l'adresse ne montre plus le formulaire. */
import { expect, test } from "@playwright/test";

test("/staffer-mobile redirige hors de l'ancien écran", async ({ page }) => {
  await page.goto("/staffer-mobile");
  await expect(page).not.toHaveURL(/\/staffer-mobile/);
});
