/**
 * Lot 2.19 — RH — CHEF.
 *
 * Chef N'A PAS `section.contrats_rh` → /rh et /rh/contrats bloqués ; il demande un contrat
 * depuis /contrats-demandes.
 */
import { test, expect } from "@playwright/test";
import { assertForbiddenRoutes } from "../helpers/role-smoke";

test.describe("RH (CHEF interdit)", () => {
  test("chef est bloqué sur /rh et /rh/contrats", async ({ page }) => {
    await assertForbiddenRoutes(page, ["/rh", "/rh/contrats"] as const);
  });

  test("chef peut demander un contrat", async ({ page }) => {
    await page.goto("/contrats-demandes");
    await expect(page.getByRole("heading", { name: "Demander un contrat" })).toBeVisible();
  });
});
