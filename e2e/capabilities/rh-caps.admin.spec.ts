/**
 * Lot 2.19 — RH — ADMIN.
 *
 * Admin a `section.contrats_rh` → accès à /rh ; /rh/contrats renvoie vers la vue « Contrats ».
 */
import { test, expect } from "@playwright/test";
import { visitAllowedRoutes } from "../helpers/role-smoke";

test.describe("RH (succès ADMIN)", () => {
  test("admin accède à /rh", async ({ page }) => {
    const errors = await visitAllowedRoutes(page, ["/rh"] as const);
    expect(errors, errors.join("\n")).toEqual([]);
    await expect(page.getByRole("heading", { name: "Ressources humaines" })).toBeVisible();
  });

  test("/rh/contrats renvoie vers la vue Contrats", async ({ page }) => {
    await page.goto("/rh/contrats");
    await expect(page).toHaveURL(/\/rh\?vue=contrats$/);
  });
});
