import { expect, test } from "@playwright/test";
import { setupStatefulMockApi } from "./helpers/mockApi";

test.describe("API error handling and recovery", () => {
  test("recovers from initial GET /api/games failure when clicking Retry", async ({ page }) => {
    const api = await setupStatefulMockApi(page, { failGetGames: true });
    await page.goto("/");

    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("503");

    api.failGetGames = false;
    await page.getByRole("button", { name: "Retry" }).click();

    await expect(alert).not.toBeVisible();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
  });

  test("surfaces POST /api/games failure while keeping form open and succeeds on retry", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, { failNextCreateGame: 1 });
    await page.goto("/");

    await page.getByRole("button", { name: "+ New Game" }).click();
    await page.getByRole("textbox", { name: "Opponent" }).fill("Papillion-La Vista");
    await page.getByRole("button", { name: "Create Game" }).click();

    await expect(page.getByRole("alert")).toContainText("Could not create game");
    await expect(page.getByRole("textbox", { name: "Opponent" })).toHaveValue("Papillion-La Vista");

    // Second attempt succeeds
    await page.getByRole("button", { name: "Create Game" }).click();
    await expect(page.getByRole("alert")).not.toBeVisible();
    await expect(
      page.getByText(/LINCOLN-NORTH-STAR-VARSITY vs\. Papillion-La Vista.*Live MongoDB API/)
    ).toBeVisible();
  });

  test("announces POST event error without corrupting timeline and recovers on next submit", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, { failNextPostEvent: 1 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).fill("175");
    await page.getByRole("button", { name: "Log Play Tag" }).click();

    await expect(page.getByRole("status")).toContainText("Error saving play tag");
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Log Play Tag" })).toBeEnabled();

    // Retry succeeds
    await page.getByRole("button", { name: "Log Play Tag" }).click();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
  });

  test("shows alert on DELETE 500 error without removing play, and treats DELETE 404 gracefully", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, {
      failNextDeleteEvent: 1,
      deleteReturns404Once: true,
    });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    // First delete hits 500 -> alert shown, play stays in timeline
    await page.getByRole("button", { name: "Delete play at 145 seconds" }).click();
    await expect(page.getByRole("alert")).toContainText("Could not delete play");
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    // Second delete hits 404 -> treated gracefully and removed from UI
    await page.getByRole("button", { name: "Delete play at 145 seconds" }).click();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (3)" })).toBeVisible();
  });

  test("surfaces tendencies aggregation failure in alert banner without crashing", async ({
    page,
  }) => {
    const api = await setupStatefulMockApi(page, { failTendencies: true });
    await page.goto("/");

    await expect(page.getByRole("alert")).toContainText("Could not load tendencies");
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    // Switching down filter triggers fresh fetch and clears error
    api.failTendencies = false;
    await page.getByRole("combobox", { name: "Filter Tendencies:" }).selectOption("3");
    await expect(page.getByRole("alert")).not.toBeVisible();
    await expect(page.getByRole("cell", { name: "16.00" })).toBeVisible();
  });

  test("shows alert on DELETE /api/teams 500 failure without removing team and succeeds on retry", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, { failNextDeleteTeam: 1 });
    await page.goto("/");

    const teamSelect = page.getByRole("combobox", { name: "Team:" });
    await teamSelect.selectOption("LINCOLN-NORTH-STAR-VARSITY");
    await page
      .getByRole("button", { name: "Delete Team LINCOLN-NORTH-STAR-VARSITY" })
      .click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();

    await expect(page.getByRole("alert")).toContainText("Could not delete team");
    await expect(teamSelect).toHaveValue("LINCOLN-NORTH-STAR-VARSITY");

    // Retry succeeds -> transitions to empty-database state
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(page.getByRole("alert")).not.toBeVisible();
    await expect(page.getByText("No games found in MongoDB")).toBeVisible();
  });

  test("shows alert on DELETE /api/games/{id} 500 failure without removing game and succeeds on retry", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, { failNextDeleteGame: 1 });
    await page.goto("/");

    await page
      .getByRole("button", { name: "Delete Game LINCOLN-NORTH-STAR-VARSITY vs. Omaha Westside" })
      .click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();

    await expect(page.getByRole("alert")).toContainText("Could not delete game");
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    // Retry succeeds -> transitions to empty-database state
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(page.getByRole("alert")).not.toBeVisible();
    await expect(page.getByText("No games found in MongoDB")).toBeVisible();
  });
});
