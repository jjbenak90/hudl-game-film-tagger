import { expect, test } from "@playwright/test";
import { setupStatefulMockApi } from "./helpers/mockApi";

test.describe("Film tagging, YouTube player controls, and tendency analytics", () => {
  test("tags non-explosive (14 yds) and explosive (15+ yds) plays, persists across reload, filters by down, and deletes", async ({
    page,
  }) => {
    await setupStatefulMockApi(page, { postEventDelayMs: 120 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    // Verify customTags render on seeded timeline rows
    const initialItems = page.getByRole("listitem");
    await expect(initialItems.first()).toContainText("hashMark: LEFT, personnelPackage: 11");
    await expect(initialItems.nth(1)).toContainText("coverageShell: Cover 2");

    // Tag a 14-yard 1st & 10 play (just below explosive threshold) and check in-flight Saving... state
    await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).fill("160");
    await page.getByRole("spinbutton", { name: "Quarter" }).fill("3");
    await page.getByRole("spinbutton", { name: "Down" }).fill("1");
    await page.getByRole("spinbutton", { name: "Distance" }).fill("10");
    await page.getByRole("textbox", { name: "Formation" }).fill("I-Form Right");
    await page.getByRole("combobox", { name: /Play Type/i }).selectOption("RUN");
    await page.getByRole("spinbutton", { name: "Yards Gained" }).fill("14");

    await page.getByRole("button", { name: "Log Play Tag" }).click();
    await expect(page.getByRole("button", { name: "Saving..." })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Log Play Tag" })).toBeEnabled();

    await expect(page.getByRole("status")).toContainText(
      "Tagged Q3 1&10 I-Form Right RUN at 160s for 14 yards."
    );
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
    await expect(page.getByRole("listitem").first()).not.toContainText("[Explosive]");

    // I-Form Right | RUN | 1st & 10 aggregates to 2 plays, 10.00 avg yards ((6+14)/2), 0 explosive
    const iFormRow = page.getByRole("row", { name: /I-Form Right.*1st & 10/ });
    await expect(iFormRow).toContainText("2");
    await expect(iFormRow).toContainText("10.00");

    // Tag a 15-yard play (exact explosive threshold) on 4th & 8 -> 4th & Long (7+)
    await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).fill("210");
    await page.getByRole("spinbutton", { name: "Down" }).fill("4");
    await page.getByRole("spinbutton", { name: "Distance" }).fill("8");
    await page.getByRole("textbox", { name: "Formation" }).fill("Trips Right");
    await page.getByRole("combobox", { name: /Play Type/i }).selectOption("PASS");
    await page.getByRole("spinbutton", { name: "Yards Gained" }).fill("15");
    await page.getByRole("button", { name: "Log Play Tag" }).click();

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (6)" })).toBeVisible();
    await expect(page.getByRole("listitem").first()).toContainText("[Explosive]");

    // Reload and verify both new plays persisted
    await page.reload();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (6)" })).toBeVisible();

    // Filter tendencies by 4th Down -> isolates our new 15-yard 4th & Long (7+) play in BOTH table and timeline
    const downFilter = page.getByRole("combobox", { name: "Filter Tendencies:" });
    await downFilter.selectOption("4");
    await expect(page.getByRole("cell", { name: "4th & Long (7+)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "15.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "I-Form Right" })).not.toBeVisible();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (1)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Jump to 210s" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Jump to 160s" })).not.toBeVisible();

    // Delete the 4th-down play -> both tendencies table and timeline show empty filter state
    await page.getByRole("button", { name: "Delete play at 210 seconds" }).click();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (0)" })).toBeVisible();
    await expect(page.getByText("No logged plays match the current down filter.")).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "No plays match the current down filter." })
    ).toBeVisible();

    // Reset filter to All Downs and verify all 5 remaining plays + Down & Distance buckets persist
    await downFilter.selectOption("ALL");
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "2nd & Medium (4-6)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "3rd & Medium (4-6)" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "22.00" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
  });

  test("loads all YouTube URL formats, shows inline validation errors, and jumps iframe to play timestamps", async ({
    page,
  }) => {
    await setupStatefulMockApi(page);
    await page.goto("/");

    const urlInput = page.getByRole("textbox", { name: "YouTube Film URL:" });
    const loadBtn = page.getByRole("button", { name: "Load Film" });
    const iframe = page.getByTitle("YouTube game film player");

    // Default embed loaded
    await expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/Ns6cdTzH2Rg?start=0&autoplay=0&playsinline=1"
    );

    // Scroll down to the timeline so the video player is above the viewport, then click Jump to 92s
    const jump92Btn = page.getByRole("button", { name: "Jump to 92s" });
    await jump92Btn.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const beforeRect = await iframe.evaluate((el) => el.getBoundingClientRect().top);
    expect(beforeRect).toBeLessThan(0);

    // Jump to play timestamp updates iframe src with start & autoplay=1 and scrolls video back into view
    await jump92Btn.click();
    await expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/Ns6cdTzH2Rg?start=92&autoplay=1&playsinline=1"
    );
    await expect
      .poll(async () => {
        const rect = await iframe.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
        });
        return rect.top >= -1 && rect.bottom <= rect.vh + 1;
      })
      .toBe(true);

    // All valid YouTube formats parse cleanly
    const formats = [
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "dQw4w9WgXcQ",
    ];
    for (const candidate of formats) {
      await urlInput.fill(candidate);
      await loadBtn.click();
      await expect(iframe).toHaveAttribute(
        "src",
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=0&autoplay=0&playsinline=1"
      );
      await expect(urlInput).toHaveAttribute("aria-invalid", "false");
    }

    // Invalid URL sets aria-invalid, shows inline error, and unmounts iframe
    await urlInput.fill("not-a-valid-youtube-url");
    await loadBtn.click();
    await expect(iframe).not.toBeVisible();
    await expect(urlInput).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#yt-url-error")).toHaveText(
      "Enter a valid YouTube URL or 11-character video ID."
    );

    // Typing clears inline error state
    await urlInput.fill("https://www.youtube.com/watch?v=XQidK23zSPU");
    await expect(urlInput).toHaveAttribute("aria-invalid", "false");
    await expect(page.locator("#yt-url-error")).not.toBeVisible();

    await loadBtn.click();
    await expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );

    // Reloading the page retains the saved YouTube film URL for this game
    await page.reload();
    await expect(page.getByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );
  });

  test("strips leading zeros when typing into numeric tagger inputs in real Chromium", async ({
    page,
  }) => {
    await setupStatefulMockApi(page);
    await page.goto("/");

    const timestampInput = page.getByRole("spinbutton", { name: "Timestamp (sec)" });
    await expect(timestampInput).toHaveValue("0");

    // Click and type directly next to default 0 (without clearing) -> displays "120", never "0120"
    await timestampInput.click();
    await page.keyboard.press("End");
    await page.keyboard.type("0");
    await expect(timestampInput).toHaveValue("0");

    await page.keyboard.type("120");
    await expect(timestampInput).toHaveValue("120");

    // Yards Gained supports key-by-key negative entry directly from default 0, from empty, and via ArrowDown
    const yardsInput = page.getByRole("spinbutton", { name: "Yards Gained" });
    await yardsInput.click();
    await page.keyboard.press("End");
    await page.keyboard.type("-6");
    await expect(yardsInput).toHaveValue("-6");

    // Clear and type "-" then "12" key-by-key in real Chromium
    await yardsInput.selectText();
    await page.keyboard.press("Backspace");
    await page.keyboard.type("-");
    await expect(yardsInput).toHaveValue("-");
    await page.keyboard.type("12");
    await expect(yardsInput).toHaveValue("-12");

    // ArrowUp / ArrowDown stepping works on spinbutton
    await page.keyboard.press("ArrowUp");
    await expect(yardsInput).toHaveValue("-11");
    await page.keyboard.press("ArrowDown");
    await expect(yardsInput).toHaveValue("-12");

    // Submit the negative play and verify -12 yds is logged
    await page.getByRole("button", { name: "Log Play Tag" }).click();
    await expect(page.getByRole("listitem").first()).toContainText("-12 yds");
  });

  test("adds, removes, and persists arbitrary polymorphic customTags when logging a play", async ({
    page,
  }) => {
    await setupStatefulMockApi(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (4)" })).toBeVisible();

    await page.getByRole("spinbutton", { name: "Timestamp (sec)" }).fill("195");
    await page.getByRole("spinbutton", { name: "Yards Gained" }).fill("18");

    // 1. Preset key chip -> focuses Tag Value -> Enter adds tag
    await page.getByRole("button", { name: "coverageShell" }).click();
    await expect(page.getByRole("textbox", { name: "Tag Value" })).toBeFocused();
    await page.keyboard.type("Cover 3");
    await page.keyboard.press("Enter");

    const queuedTags = page.getByRole("group", { name: "Queued custom tags" });
    await expect(queuedTags).toContainText("coverageShell: Cover 3");

    // 2. Arbitrary custom key/value via + Add Tag
    await page.getByRole("textbox", { name: "Tag Key" }).fill("blitz");
    await page.getByRole("textbox", { name: "Tag Value" }).fill("Fire Zone");
    await page.getByRole("button", { name: "+ Add Tag" }).click();
    await expect(queuedTags).toContainText("blitz: Fire Zone");

    // 3. Add and remove a tag chip before submitting
    await page.getByRole("button", { name: "hashMark" }).click();
    await page.keyboard.type("RIGHT");
    await page.getByRole("button", { name: "+ Add Tag" }).click();
    await expect(queuedTags).toContainText("hashMark: RIGHT");

    await page.getByRole("button", { name: "Remove hashMark tag" }).click();
    await expect(queuedTags).not.toContainText("hashMark: RIGHT");

    // 4. Leave a complete pending tag in the inputs and submit directly
    await page.getByRole("button", { name: "motion" }).click();
    await page.keyboard.type("Jet Right");
    await page.getByRole("button", { name: "Log Play Tag" }).click();

    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
    await expect(queuedTags).not.toBeVisible();

    const newestPlay = page.getByRole("listitem").first();
    await expect(newestPlay).toContainText(
      "coverageShell: Cover 3, blitz: Fire Zone, motion: Jet Right"
    );
    await expect(newestPlay).not.toContainText("hashMark: RIGHT");

    // 5. Reload and verify polymorphic customTags persisted
    await page.reload();
    await expect(page.getByRole("heading", { name: "Logged Play Timeline (5)" })).toBeVisible();
    await expect(page.getByRole("listitem").first()).toContainText(
      "coverageShell: Cover 3, blitz: Fire Zone, motion: Jet Right"
    );
  });
});
