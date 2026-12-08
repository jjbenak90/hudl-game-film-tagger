import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { setupStatefulMockApi } from "./helpers/mockApi";

const require = createRequire(import.meta.url);
const axeScriptPath = require.resolve("axe-core");

interface AxeViolation {
  id: string;
  impact?: string;
  help: string;
  nodes: Array<{ html: string; failureSummary?: string }>;
}

async function runLiveAxeWcagAA(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: axeScriptPath });
  return page.evaluate(async () => {
    const axeGlobal = (
      window as unknown as {
        axe: {
          run: (
            context: Document,
            options: Record<string, unknown>
          ) => Promise<{ violations: AxeViolation[] }>;
        };
      }
    ).axe;

    const results = await axeGlobal.run(document, {
      iframes: false,
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return results.violations;
  });
}

test.describe("Keyboard workflows & live Chromium WCAG 2.2 AA accessibility", () => {
  test("reveals Skip to main content on first Tab and moves focus to #main-content", async ({
    page,
  }) => {
    await setupStatefulMockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toBeFocused();

    const box = await skipLink.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(80);
    expect(box!.height).toBeGreaterThanOrEqual(24);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);

    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
  });

  test("enforces focus-scoped R/P/A and global Alt+Shift+R/P/A hotkeys in real Chromium (WCAG 2.1.4)", async ({
    page,
  }) => {
    await setupStatefulMockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    const playTypeSelect = page.getByRole("combobox", { name: /Play Type/i });
    const status = page.getByRole("status");

    // Plain R/A/P outside Play Type must not trigger
    await page.getByRole("heading", { name: "Game Film Play Breakdown" }).click();
    await page.keyboard.press("r");
    await page.keyboard.press("a");
    await expect(playTypeSelect).toHaveValue("PASS");

    // Focusing Play Type enables both lowercase (r/a/p) and uppercase (Shift+R/A/P) hotkeys
    await playTypeSelect.focus();
    await page.keyboard.press("r");
    await expect(playTypeSelect).toHaveValue("RUN");
    await expect(status).toHaveText("Play type set to Run");

    await page.keyboard.press("a");
    await expect(playTypeSelect).toHaveValue("PLAY_ACTION");
    await expect(status).toHaveText("Play type set to Play Action");

    await page.keyboard.press("p");
    await expect(playTypeSelect).toHaveValue("PASS");
    await expect(status).toHaveText("Play type set to Pass");

    await page.keyboard.press("Shift+KeyA");
    await expect(playTypeSelect).toHaveValue("PLAY_ACTION");
    await expect(status).toHaveText("Play type set to Play Action");

    await page.keyboard.press("Shift+KeyR");
    await expect(playTypeSelect).toHaveValue("RUN");
    await page.keyboard.press("Shift+KeyP");
    await expect(playTypeSelect).toHaveValue("PASS");

    // Typing inside Formation input works normally; Alt+Shift+R/A/P work globally
    const formationInput = page.getByRole("textbox", { name: "Formation" });
    await formationInput.fill("");
    await formationInput.pressSequentially("Pro Right");
    await expect(formationInput).toHaveValue("Pro Right");
    await expect(playTypeSelect).toHaveValue("PASS");

    await page.keyboard.press("Alt+Shift+KeyR");
    await expect(playTypeSelect).toHaveValue("RUN");
    await expect(formationInput).toHaveValue("Pro Right");

    await page.keyboard.press("Alt+Shift+KeyA");
    await expect(playTypeSelect).toHaveValue("PLAY_ACTION");

    await page.keyboard.press("Alt+Shift+KeyP");
    await expect(playTypeSelect).toHaveValue("PASS");
  });

  test("supports keyboard-only play tagging end-to-end without mouse clicks", async ({ page }) => {
    await setupStatefulMockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    const tsInput = page.getByRole("spinbutton", { name: "Timestamp (sec)" });
    await tsInput.focus();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("130");

    // Tab through Quarter -> Down -> Distance -> Formation -> Play Type -> Yards -> Log Play Tag
    await page.keyboard.press("Tab");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("3");

    await page.keyboard.press("Tab");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("2");

    await page.keyboard.press("Tab");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("5");

    await page.keyboard.press("Tab");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Bunch Left");

    await page.keyboard.press("Tab");
    await expect(page.getByRole("combobox", { name: /Play Type/i })).toBeFocused();
    await page.keyboard.press("a");

    await page.keyboard.press("Tab");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("21");

    await page.keyboard.press("Tab");
    const submitBtn = page.getByRole("button", { name: "Log Play Tag" });
    await expect(submitBtn).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Bunch Left" })).toBeVisible();
    await expect(page.getByRole("listitem").first()).toContainText("[Explosive]");
  });

  test("passes live Chromium axe-core WCAG 2.2 AA audit (including real CSS color-contrast) across desktop, mobile, form, and error states", async ({
    page,
  }) => {
    const api = await setupStatefulMockApi(page, { failGetGames: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    // 1. Error alert state
    await expect(page.getByRole("alert")).toBeVisible();
    expect(await runLiveAxeWcagAA(page)).toEqual([]);

    // 2. Recover to loaded desktop state
    api.failGetGames = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();
    expect(await runLiveAxeWcagAA(page)).toEqual([]);

    // 3. Expanded + New Game form
    await page.getByRole("button", { name: "+ New Game" }).click();
    await expect(page.getByRole("textbox", { name: "Opponent" })).toBeVisible();
    expect(await runLiveAxeWcagAA(page)).toEqual([]);
    await page.getByRole("button", { name: "Cancel" }).click();

    // 4. Invalid YouTube URL error state
    await page.getByRole("textbox", { name: "YouTube Film URL:" }).fill("not-a-valid-url");
    await page.getByRole("button", { name: "Load Film" }).click();
    await expect(page.locator("#yt-url-error")).toBeVisible();
    expect(await runLiveAxeWcagAA(page)).toEqual([]);

    // 5. Mobile 320px viewport
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await runLiveAxeWcagAA(page)).toEqual([]);
  });
});
