import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  FilmTimelineTagger,
  type FormationTendency,
  type LoggedPlay,
} from "./FilmTimelineTagger";

const SAMPLE_TENDENCIES: FormationTendency[] = [
  {
    formation: "Trips Right",
    playType: "PASS",
    down: 2,
    distanceBucket: "Medium (4-6)",
    downAndDistance: "2nd & Medium (4-6)",
    playCount: 2,
    avgYardsPerPlay: 19,
    explosivePlays: 2,
  },
];

const SAMPLE_PLAYS: LoggedPlay[] = [
  {
    eventId: "seed-1",
    timestampMs: 49000,
    quarter: 1,
    down: 2,
    distance: 4,
    formation: "Trips Right",
    playType: "PASS",
    yardsGained: 22,
    isExplosive: true,
    customTags: { hashMark: "RIGHT", coverageShell: "Cover 3" },
  },
];

describe("FilmTimelineTagger", () => {
  it("scopes single-key R/P/A hotkeys to the Play Type control while keeping Alt+Shift+R/P/A global (WCAG 2.1.4)", async () => {
    const user = userEvent.setup();
    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={SAMPLE_PLAYS}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={vi.fn()}
      />
    );

    const select = await screen.findByRole("combobox", { name: /Play Type/i });
    const status = await screen.findByRole("status");

    // Plain single-key presses outside Play Type must NOT trigger hotkeys (WCAG 2.1.4)
    const heading = await screen.findByRole("heading", { name: "Game Film Play Breakdown" });
    await user.click(heading);
    await user.keyboard("r");
    await user.keyboard("a");
    await user.keyboard("p");
    expect(select).toHaveValue("PASS");

    // Global Alt+Shift+R works from non-input focus too
    await user.keyboard("{Alt>}{Shift>}r{/Shift}{/Alt}");
    expect(select).toHaveValue("RUN");
    await user.keyboard("{Alt>}{Shift>}p{/Shift}{/Alt}");
    expect(select).toHaveValue("PASS");

    // Focusing Play Type activates single-key r/a/p AND uppercase Shift+R/A/P
    await user.click(select);
    await user.keyboard("r");
    expect(select).toHaveValue("RUN");
    expect(status).toHaveTextContent("Play type set to Run");

    await user.keyboard("a");
    expect(select).toHaveValue("PLAY_ACTION");
    expect(status).toHaveTextContent("Play type set to Play Action");

    await user.keyboard("p");
    expect(select).toHaveValue("PASS");
    expect(status).toHaveTextContent("Play type set to Pass");

    await user.keyboard("{Shift>}A{/Shift}");
    expect(select).toHaveValue("PLAY_ACTION");
    expect(status).toHaveTextContent("Play type set to Play Action");

    await user.keyboard("{Shift>}R{/Shift}");
    expect(select).toHaveValue("RUN");
    await user.keyboard("{Shift>}P{/Shift}");
    expect(select).toHaveValue("PASS");

    // Option labels start with R / P / A so native open-<select> popup typeahead also matches A
    expect(await screen.findByRole("option", { name: /^R\b.*Run/i })).toHaveValue("RUN");
    expect(await screen.findByRole("option", { name: /^P\b.*Pass/i })).toHaveValue("PASS");
    expect(await screen.findByRole("option", { name: /^A\b.*Play Action/i })).toHaveValue(
      "PLAY_ACTION"
    );

    // Browser shortcuts with Ctrl/Meta must be ignored
    await user.keyboard("{Control>}r{/Control}");
    await user.keyboard("{Meta>}r{/Meta}");
    expect(select).toHaveValue("PASS");

    // Typing inside Formation input must NOT trigger plain hotkeys
    const formationInput = await screen.findByRole("textbox", { name: "Formation" });
    await user.clear(formationInput);
    await user.type(formationInput, "Pro Right");
    expect(formationInput).toHaveValue("Pro Right");
    expect(select).toHaveValue("PASS");

    // Global Alt+Shift+R / A / P work from anywhere, including inside Formation input
    await user.keyboard("{Alt>}{Shift>}r{/Shift}{/Alt}");
    expect(select).toHaveValue("RUN");
    expect(status).toHaveTextContent("Play type set to Run");
    expect(formationInput).toHaveValue("Pro Right");

    await user.keyboard("{Alt>}{Shift>}a{/Shift}{/Alt}");
    expect(select).toHaveValue("PLAY_ACTION");
    expect(status).toHaveTextContent("Play type set to Play Action");

    await user.keyboard("{Alt>}{Shift>}p{/Shift}{/Alt}");
    expect(select).toHaveValue("PASS");
    expect(status).toHaveTextContent("Play type set to Pass");
  });

  it("parses YouTube URL formats and announces validation error for invalid URLs", async () => {
    const user = userEvent.setup();
    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={[]}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={vi.fn()}
      />
    );

    const urlInput = await screen.findByRole("textbox", { name: "YouTube Film URL:" });
    const loadButton = await screen.findByRole("button", { name: "Load Film" });

    const validInputs = [
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "dQw4w9WgXcQ",
    ];
    for (const candidate of validInputs) {
      await user.clear(urlInput);
      await user.type(urlInput, candidate);
      await user.click(loadButton);

      const player = await screen.findByTitle("YouTube game film player");
      expect(player).toHaveAttribute(
        "src",
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=0&autoplay=0&playsinline=1"
      );
      expect(player).toHaveAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      expect(urlInput).toHaveAttribute("aria-invalid", "false");
      expect(urlInput).toHaveClass("border-slate-500");
    }

    await user.clear(urlInput);
    await user.type(urlInput, "not-a-valid-url");
    await user.click(loadButton);

    expect(screen.queryByTitle("YouTube game film player")).not.toBeInTheDocument();
    expect(urlInput).toHaveAttribute("aria-invalid", "true");
    expect(urlInput).toHaveClass("border-red-400");
    expect(urlInput).toHaveAccessibleDescription(
      "Enter a valid YouTube URL or 11-character video ID."
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Enter a valid YouTube URL or 11-character video ID."
    );

    await user.type(urlInput, "x");
    expect(urlInput).toHaveAttribute("aria-invalid", "false");
    expect(urlInput).toHaveClass("border-slate-500");
  });

  it("submits play tag with computed timestampMs and explosive flag, disables button while saving, and handles errors", async () => {
    const user = userEvent.setup();
    let resolveSave!: () => void;
    const onTagPlay = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSave = resolve;
          })
      )
      .mockRejectedValueOnce(new Error("Network error"));

    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={SAMPLE_PLAYS}
        onTagPlay={onTagPlay}
        onDeletePlay={vi.fn()}
      />
    );

    const timestampInput = await screen.findByRole("spinbutton", { name: "Timestamp (sec)" });
    await user.clear(timestampInput);
    await user.type(timestampInput, "75");

    const yardsInput = await screen.findByRole("spinbutton", { name: "Yards Gained" });
    await user.clear(yardsInput);
    await user.type(yardsInput, "15");

    await user.click(await screen.findByRole("button", { name: "Log Play Tag" }));

    expect(await screen.findByRole("button", { name: "Saving..." })).toBeDisabled();
    resolveSave();

    expect(await screen.findByRole("button", { name: "Log Play Tag" })).toBeEnabled();

    expect(onTagPlay).toHaveBeenCalledWith({
      timestampMs: 75000,
      quarter: 1,
      down: 1,
      distance: 10,
      formation: "Trips Right",
      playType: "PASS",
      yardsGained: 15,
      isExplosive: true,
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Tagged Q1 1&10 Trips Right PASS at 75s for 15 yards."
    );

    // Second submission fails and surfaces error in status region
    await user.click(await screen.findByRole("button", { name: "Log Play Tag" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Error saving play tag: Network error"
    );
  });

  it("renders customTags, jumps video timestamp, triggers delete, and displays empty/loading tendency states", async () => {
    const user = userEvent.setup();
    const onDeletePlay = vi.fn();

    const { rerender } = render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={[]}
        isLoadingTendencies={true}
        recentPlays={SAMPLE_PLAYS}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={onDeletePlay}
      />
    );

    const loadingTable = await screen.findByRole("table", {
      name: "Opponent Tendencies by Formation (updating...)",
    });
    expect(loadingTable.parentElement).toHaveAttribute("aria-busy", "true");
    expect(
      await screen.findByRole("cell", { name: "No plays match the current down filter." })
    ).toBeInTheDocument();
    expect(await screen.findByRole("listitem")).toHaveTextContent(
      /hashMark: RIGHT, coverageShell: Cover 3/
    );

    await user.click(await screen.findByRole("button", { name: "Jump to 49s" }));
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/Ns6cdTzH2Rg?start=49&autoplay=1&playsinline=1"
    );

    const deleteButton = await screen.findByRole("button", { name: "Delete play at 49 seconds" });
    expect(deleteButton).toHaveTextContent("Delete");
    await user.click(deleteButton);
    expect(onDeletePlay).toHaveBeenCalledWith("seed-1");

    rerender(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        isLoadingTendencies={false}
        recentPlays={SAMPLE_PLAYS}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={onDeletePlay}
      />
    );
    const loadedTable = await screen.findByRole("table", {
      name: "Opponent Tendencies by Formation",
    });
    expect(loadedTable.parentElement).toHaveAttribute("aria-busy", "false");
    expect(await screen.findByRole("cell", { name: "19.00" })).toBeInTheDocument();
  });

  it("renders hotkey hints, conditional explosive badges, and zero inline styles", async () => {
    const mixedPlays: LoggedPlay[] = [
      ...SAMPLE_PLAYS,
      {
        eventId: "seed-2",
        timestampMs: 14000,
        quarter: 1,
        down: 1,
        distance: 10,
        formation: "I-Form Right",
        playType: "RUN",
        yardsGained: 6,
        isExplosive: false,
      },
    ];

    const { container } = render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={mixedPlays}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={vi.fn()}
      />
    );

    expect(await screen.findByText(/Hotkeys:/)).toBeInTheDocument();

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("[Explosive]");
    expect(items[1]).not.toHaveTextContent("[Explosive]");

    // Label in Name (WCAG 2.5.3): every button with an aria-label includes its visible text
    const allButtons = await screen.findAllByRole("button");
    for (const button of allButtons) {
      const ariaLabel = button.getAttribute("aria-label");
      if (ariaLabel) {
        const visibleText = (button.textContent ?? "").trim().toLowerCase();
        expect(ariaLabel.toLowerCase()).toContain(visibleText);
      }
    }

    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("applies AA contrast, focus, flex reflow, and >=24px target sizing across all tagger controls (WCAG 1.4.3, 1.4.10, 1.4.11, 2.4.7, 2.5.8)", async () => {
    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={SAMPLE_PLAYS}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={vi.fn()}
      />
    );

    const urlInput = await screen.findByRole("textbox", { name: "YouTube Film URL:" });
    const loadBtn = await screen.findByRole("button", { name: "Load Film" });
    const timestampInput = await screen.findByRole("spinbutton", { name: "Timestamp (sec)" });
    const quarterInput = await screen.findByRole("spinbutton", { name: "Quarter" });
    const downInput = await screen.findByRole("spinbutton", { name: "Down" });
    const distanceInput = await screen.findByRole("spinbutton", { name: "Distance" });
    const formationInput = await screen.findByRole("textbox", { name: "Formation" });
    const playTypeSelect = await screen.findByRole("combobox", { name: /Play Type/i });
    const yardsInput = await screen.findByRole("spinbutton", { name: "Yards Gained" });
    const tagKeyInput = await screen.findByRole("textbox", { name: "Tag Key" });
    const tagValueInput = await screen.findByRole("textbox", { name: "Tag Value" });
    const addTagBtn = await screen.findByRole("button", { name: "+ Add Tag" });
    const presetKeyBtn = await screen.findByRole("button", { name: "coverageShell" });
    const logBtn = await screen.findByRole("button", { name: "Log Play Tag" });
    const jumpBtn = await screen.findByRole("button", { name: "Jump to 49s" });
    const deleteBtn = await screen.findByRole("button", { name: "Delete play at 49 seconds" });

    // Reflow + placeholder + border + focus contrast on URL input
    expect(urlInput).toHaveClass(
      "min-w-0",
      "placeholder:text-slate-400",
      "border-slate-500",
      "focus-visible:outline-orange-400"
    );
    expect(urlInput).not.toHaveClass("placeholder:text-slate-500", "focus:outline-none");

    // Primary CTA AA text contrast (dark text on orange) + focus ring + >= 24px target size
    expect(logBtn).toHaveClass(
      "min-h-9",
      "bg-orange-500",
      "text-slate-950",
      "focus-visible:outline-orange-400"
    );
    expect(logBtn).not.toHaveClass("text-white");

    // All form inputs & select carry AA placeholder, border, and focus outline classes
    for (const control of [
      timestampInput,
      quarterInput,
      downInput,
      distanceInput,
      formationInput,
      playTypeSelect,
      yardsInput,
      tagKeyInput,
      tagValueInput,
    ]) {
      expect(control).toHaveClass(
        "placeholder:text-slate-400",
        "border-slate-500",
        "focus-visible:outline-orange-400"
      );
      expect(control).not.toHaveClass(
        "placeholder:text-slate-500",
        "border-slate-700",
        "focus:outline-none"
      );
    }

    // All action buttons enforce >= 24px target size, AA borders, and visible focus outlines
    expect(loadBtn).toHaveClass("min-h-9", "border-slate-500", "focus-visible:outline-orange-400");
    expect(addTagBtn).toHaveClass("min-h-9", "border-slate-500", "focus-visible:outline-orange-400");
    expect(presetKeyBtn).toHaveClass("min-h-8", "border-slate-500", "focus-visible:outline-orange-400");
    expect(jumpBtn).toHaveClass(
      "min-h-8",
      "border-orange-400/70",
      "focus-visible:outline-orange-400"
    );
    expect(deleteBtn).toHaveClass(
      "min-h-8",
      "border-slate-500",
      "focus-visible:outline-orange-400"
    );
  });

  it("loads initialFilmUrl, saves updated film URLs via onSaveFilmUrl, and surfaces save errors", async () => {
    const user = userEvent.setup();
    let resolveSave!: () => void;
    const onSaveFilmUrl = vi
      .fn<(filmUrl: string) => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSave = resolve;
          })
      )
      .mockRejectedValueOnce(new Error("API 500"));

    render(
      <FilmTimelineTagger
        gameId="g1"
        initialFilmUrl=""
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={[]}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={vi.fn()}
        onSaveFilmUrl={onSaveFilmUrl}
      />
    );

    // Empty initialFilmUrl mounts with no iframe until a film is loaded
    expect(screen.queryByTitle("YouTube game film player")).not.toBeInTheDocument();

    const urlInput = await screen.findByRole("textbox", { name: "YouTube Film URL:" });
    expect(urlInput).toHaveValue("");

    await user.type(urlInput, "https://youtu.be/XQidK23zSPU");
    await user.click(await screen.findByRole("button", { name: "Load Film" }));

    expect(await screen.findByRole("button", { name: "Saving Film..." })).toBeDisabled();
    resolveSave();

    expect(await screen.findByRole("button", { name: "Load Film" })).toBeEnabled();
    expect(onSaveFilmUrl).toHaveBeenCalledWith("https://youtu.be/XQidK23zSPU");
    expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/XQidK23zSPU?start=0&autoplay=0&playsinline=1"
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Loaded and saved YouTube game film (XQidK23zSPU)."
    );

    // Failed persistence shows accessible inline error while keeping video loaded locally
    await user.clear(urlInput);
    await user.type(urlInput, "vEbSw8pRlNA");
    await user.click(await screen.findByRole("button", { name: "Load Film" }));

    expect(urlInput).toHaveAttribute("aria-invalid", "true");
    expect(urlInput).toHaveAccessibleDescription(
      "Loaded film locally, but could not save to game: API 500"
    );
  });

  it("renders empty-filter timeline message when totalPlayCount > 0 but recentPlays is empty", async () => {
    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={[]}
        recentPlays={[]}
        totalPlayCount={3}
        onTagPlay={vi.fn().mockResolvedValue(undefined)}
        onDeletePlay={vi.fn()}
      />
    );

    expect(
      await screen.findByRole("heading", { name: "Logged Play Timeline (0)" })
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No logged plays match the current down filter.")
    ).toBeInTheDocument();
  });

  it("strips leading zeros when typing into numeric inputs and restores defaults on empty blur", async () => {
    const user = userEvent.setup();
    const onTagPlay = vi.fn().mockResolvedValue(undefined);

    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={[]}
        recentPlays={[]}
        onTagPlay={onTagPlay}
        onDeletePlay={vi.fn()}
      />
    );

    const timestampInput = (await screen.findByRole("spinbutton", {
      name: "Timestamp (sec)",
    })) as HTMLInputElement;
    expect(timestampInput.value).toBe("0");

    // Typing directly after default 0 strips the leading zero (never shows "0120" or "00")
    await user.click(timestampInput);
    await user.keyboard("0");
    expect(timestampInput.value).toBe("0");

    await user.keyboard("120");
    expect(timestampInput.value).toBe("120");

    // Clearing and blurring restores fallback "0"
    await user.clear(timestampInput);
    expect(timestampInput.value).toBe("");
    await user.tab();
    expect(timestampInput.value).toBe("0");

    // Negative yards work cleanly both directly from default 0 and after clearing, plus ArrowDown/Up
    const yardsInput = (await screen.findByRole("spinbutton", {
      name: "Yards Gained",
    })) as HTMLInputElement;
    expect(yardsInput.value).toBe("0");

    await user.click(yardsInput);
    await user.keyboard("-5");
    expect(yardsInput.value).toBe("-5");

    await user.clear(yardsInput);
    await user.type(yardsInput, "-8");
    expect(yardsInput.value).toBe("-8");

    await user.keyboard("{ArrowUp}");
    expect(yardsInput.value).toBe("-7");
    await user.keyboard("{ArrowDown}");
    expect(yardsInput.value).toBe("-8");

    await user.click(await screen.findByRole("button", { name: "Log Play Tag" }));
    expect(onTagPlay).toHaveBeenCalledWith(
      expect.objectContaining({ timestampMs: 0, yardsGained: -8, isExplosive: false })
    );
  });

  it("supports building, validating, removing, and submitting polymorphic customTags without triggering Play Type hotkeys", async () => {
    const user = userEvent.setup();
    const onTagPlay = vi.fn().mockResolvedValue(undefined);

    render(
      <FilmTimelineTagger
        gameId="g1"
        tendencies={SAMPLE_TENDENCIES}
        recentPlays={[]}
        onTagPlay={onTagPlay}
        onDeletePlay={vi.fn()}
      />
    );

    const playTypeSelect = await screen.findByRole("combobox", { name: /Play Type/i });
    const tagKeyInput = await screen.findByRole("textbox", { name: "Tag Key" });
    const tagValueInput = await screen.findByRole("textbox", { name: "Tag Value" });
    const addTagBtn = await screen.findByRole("button", { name: "+ Add Tag" });
    const logPlayBtn = await screen.findByRole("button", { name: "Log Play Tag" });

    // Empty + Add Tag surfaces accessible inline validation error
    await user.click(addTagBtn);
    expect(tagKeyInput).toHaveAttribute("aria-invalid", "true");
    expect(tagValueInput).toHaveAttribute("aria-invalid", "true");
    expect(tagKeyInput).toHaveAccessibleDescription("Enter both a Tag Key and Tag Value.");

    // Preset key button populates Tag Key, clears error, and focuses Tag Value
    await user.click(await screen.findByRole("button", { name: "coverageShell" }));
    expect(tagKeyInput).toHaveValue("coverageShell");
    expect(tagKeyInput).toHaveAttribute("aria-invalid", "false");
    expect(tagValueInput).toHaveFocus();

    // Typing letters including r/p/a into Tag Value must not hijack Play Type (WCAG 2.1.4)
    await user.keyboard("Cover 3 Press{Enter}");
    expect(playTypeSelect).toHaveValue("PASS");
    expect(tagKeyInput).toHaveValue("");
    expect(tagValueInput).toHaveValue("");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added custom tag coverageShell: Cover 3 Press."
    );

    // Add a second custom tag via + Add Tag, then add & remove a third tag
    await user.type(tagKeyInput, "hashMark");
    await user.type(tagValueInput, "RIGHT");
    await user.click(addTagBtn);

    await user.type(tagKeyInput, "personnelPackage");
    await user.type(tagValueInput, "11");
    await user.click(addTagBtn);

    const queuedGroup = await screen.findByRole("group", { name: "Queued custom tags" });
    expect(queuedGroup).toHaveTextContent("coverageShell: Cover 3 Press");
    expect(queuedGroup).toHaveTextContent("hashMark: RIGHT");
    expect(queuedGroup).toHaveTextContent("personnelPackage: 11");

    const removeHashBtn = await screen.findByRole("button", { name: "Remove hashMark tag" });
    expect(removeHashBtn).toHaveTextContent("Remove");
    await user.click(removeHashBtn);
    expect(queuedGroup).not.toHaveTextContent("hashMark: RIGHT");
    expect(await screen.findByRole("status")).toHaveTextContent("Removed custom tag hashMark.");

    // Partial pending tag blocks submit with clear inline error instead of silently dropping it
    await user.type(tagKeyInput, "blitz");
    await user.click(logPlayBtn);
    expect(onTagPlay).not.toHaveBeenCalled();
    expect(tagValueInput).toHaveAttribute("aria-invalid", "true");
    expect(tagValueInput).toHaveAccessibleDescription(
      "Enter both a Tag Key and Tag Value, or clear the partial tag before logging."
    );

    // Completing the pending tag and clicking Log Play Tag merges it with queued tags and resets state
    await user.type(tagValueInput, "Fire Zone");
    await user.click(logPlayBtn);

    expect(onTagPlay).toHaveBeenCalledWith(
      expect.objectContaining({
        customTags: {
          coverageShell: "Cover 3 Press",
          personnelPackage: "11",
          blitz: "Fire Zone",
        },
      })
    );
    expect(screen.queryByRole("group", { name: "Queued custom tags" })).not.toBeInTheDocument();
    expect(tagKeyInput).toHaveValue("");
    expect(tagValueInput).toHaveValue("");
  });

  it("scrolls and focuses the video player on Jump to Xs (including 0s) and falls back to URL input when no film is loaded", async () => {
    const user = userEvent.setup();
    const scrollIntoViewMock = vi.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    try {
      const zeroSecondPlay: LoggedPlay[] = [
        {
          eventId: "zero-1",
          timestampMs: 0,
          quarter: 1,
          down: 1,
          distance: 10,
          formation: "I-Form Right",
          playType: "RUN",
          yardsGained: 4,
          isExplosive: false,
        },
        ...SAMPLE_PLAYS,
      ];

      const { unmount } = render(
        <FilmTimelineTagger
          gameId="g1"
          tendencies={SAMPLE_TENDENCIES}
          recentPlays={zeroSecondPlay}
          onTagPlay={vi.fn().mockResolvedValue(undefined)}
          onDeletePlay={vi.fn()}
        />
      );

      const player = await screen.findByTitle("YouTube game film player");
      const videoContainer = player.parentElement as HTMLElement;

      await user.click(await screen.findByRole("button", { name: "Jump to 0s" }));
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
      expect(videoContainer).toHaveFocus();
      expect(await screen.findByTitle("YouTube game film player")).toHaveAttribute(
        "src",
        "https://www.youtube-nocookie.com/embed/Ns6cdTzH2Rg?start=0&autoplay=1&playsinline=1"
      );
      expect(await screen.findByRole("status")).toHaveTextContent("Jumped game film to 0s.");

      // When no film is loaded, clicking Jump to 49s guides focus to the YouTube Film URL input
      unmount();
      scrollIntoViewMock.mockClear();

      render(
        <FilmTimelineTagger
          gameId="g2"
          initialFilmUrl=""
          tendencies={SAMPLE_TENDENCIES}
          recentPlays={SAMPLE_PLAYS}
          onTagPlay={vi.fn().mockResolvedValue(undefined)}
          onDeletePlay={vi.fn()}
        />
      );

      const urlInput = await screen.findByRole("textbox", { name: "YouTube Film URL:" });
      await user.click(await screen.findByRole("button", { name: "Jump to 49s" }));
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
      expect(urlInput).toHaveFocus();
      expect(await screen.findByRole("status")).toHaveTextContent(
        "No game film loaded yet. Enter a YouTube Film URL to jump to 49s."
      );
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
});
