import React, { useEffect, useRef, useState } from "react";
import { DEFAULT_FILM_URL, extractYouTubeId } from "../utils/youtube";

export interface FormationTendency {
  formation: string;
  playType: string;
  down: number;
  distanceBucket: string;
  downAndDistance: string;
  playCount: number;
  avgYardsPerPlay: number;
  explosivePlays: number;
}

export interface LoggedPlay {
  eventId: string;
  timestampMs: number;
  quarter: number;
  down: number;
  distance: number;
  formation: string;
  playType: string;
  yardsGained: number;
  isExplosive: boolean;
  customTags?: Record<string, string>;
}

interface Props {
  gameId: string;
  initialFilmUrl?: string | null;
  tendencies: FormationTendency[];
  isLoadingTendencies?: boolean;
  recentPlays: LoggedPlay[];
  totalPlayCount?: number;
  onTagPlay: (payload: Omit<LoggedPlay, "eventId">) => Promise<void>;
  onDeletePlay: (eventId: string) => Promise<void> | void;
  onSaveFilmUrl?: (filmUrl: string) => Promise<void>;
}

const focusRingClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400";
const fieldLabelClass = "mb-1 block text-xs font-medium text-slate-300";
const fieldControlClass = `w-full rounded-lg border border-slate-500 bg-slate-950 px-2.5 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${focusRingClass}`;

const COMMON_CUSTOM_TAG_KEYS = [
  "hashMark",
  "personnelPackage",
  "coverageShell",
  "front",
  "motion",
  "redZone",
  "result",
] as const;

const CUSTOM_TAG_VALUE_PLACEHOLDERS: Record<string, string> = {
  hashMark: "e.g. LEFT, MIDDLE, RIGHT",
  personnelPackage: "e.g. 11, 12, 21",
  coverageShell: "e.g. Cover 3",
  front: "e.g. 4-3 Over",
  motion: "e.g. Jet Right",
  redZone: "e.g. true",
  result: "e.g. TD, 1st Down",
};

function normalizeNumericInput(raw: string): string {
  if (raw === "") return "";
  return raw.replace(/^0+(?=\d)/, "");
}

function normalizeSignedIntegerInput(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") return "";
  if (trimmed === "-" || trimmed === "0-" || trimmed === "-0") return "-";
  const isNegative = trimmed.startsWith("-");
  const digits = (isNegative ? trimmed.slice(1) : trimmed).replace(/\D/g, "");
  if (digits === "") return isNegative ? "-" : "";
  const stripped = digits.replace(/^0+(?=\d)/, "");
  if (isNegative) {
    return stripped === "0" ? "-" : `-${stripped}`;
  }
  return stripped;
}

export const FilmTimelineTagger: React.FC<Props> = ({
  initialFilmUrl,
  tendencies,
  isLoadingTendencies = false,
  recentPlays,
  totalPlayCount,
  onTagPlay,
  onDeletePlay,
  onSaveFilmUrl,
}) => {
  const resolvedInitialUrl = initialFilmUrl === undefined ? DEFAULT_FILM_URL : (initialFilmUrl ?? "");
  const [filmUrlInput, setFilmUrlInput] = useState(resolvedInitialUrl);
  const [videoId, setVideoId] = useState<string | null>(() => extractYouTubeId(resolvedInitialUrl));
  const [filmUrlError, setFilmUrlError] = useState<string | null>(null);
  const [isSavingFilm, setIsSavingFilm] = useState(false);
  const [seekState, setSeekState] = useState({ seconds: 0, nonce: 0 });

  const [filmSeconds, setFilmSeconds] = useState("0");
  const [quarter, setQuarter] = useState("1");
  const [down, setDown] = useState("1");
  const [distance, setDistance] = useState("10");
  const [formation, setFormation] = useState("Trips Right");
  const [playType, setPlayType] = useState("PASS");
  const [yardsGained, setYardsGained] = useState("0");
  const [customTags, setCustomTags] = useState<Record<string, string>>({});
  const [tagKeyInput, setTagKeyInput] = useState("");
  const [tagValueInput, setTagValueInput] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const playTypeSelectRef = useRef<HTMLSelectElement | null>(null);
  const tagValueInputRef = useRef<HTMLInputElement | null>(null);
  const filmUrlInputRef = useRef<HTMLInputElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);

  const handleNumericChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const normalized = normalizeNumericInput(e.target.value);
    if (e.target.value !== normalized) {
      e.target.value = normalized;
    }
    setter(normalized);
  };

  const handleYardsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const normalized = normalizeSignedIntegerInput(e.target.value);
    if (e.target.value !== normalized) {
      e.target.value = normalized;
    }
    setYardsGained(normalized);
  };

  const handleYardsKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const current = Number(yardsGained);
      const base = Number.isFinite(current) ? Math.trunc(current) : 0;
      const next = e.key === "ArrowUp" ? base + 1 : base - 1;
      setYardsGained(String(next));
    }
  };

  const handleNumericBlur = (
    value: string,
    fallback: string,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => {
    if (value === "" || value === "-") {
      setter(fallback);
    }
  };

  useEffect(() => {
    const HOTKEY_MAP: Record<string, { value: string; label: string }> = {
      KeyR: { value: "RUN", label: "Run" },
      KeyP: { value: "PASS", label: "Pass" },
      KeyA: { value: "PLAY_ACTION", label: "Play Action" },
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) return;

      const match = HOTKEY_MAP[e.code];
      if (!match) return;

      const isFocusedSingleKey =
        !e.altKey && !e.shiftKey && e.target === playTypeSelectRef.current;
      const isAltShortcut = e.altKey;

      if (!isFocusedSingleKey && !isAltShortcut) return;

      e.preventDefault();
      setPlayType(match.value);
      setAnnouncement(`Play type set to ${match.label}`);
    };

    document.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => document.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, []);

  const handleLoadFilm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = filmUrlInput.trim();
    const parsedId = extractYouTubeId(trimmed);
    setVideoId(parsedId);
    setSeekState({ seconds: 0, nonce: 0 });
    if (!parsedId) {
      const errorText = "Enter a valid YouTube URL or 11-character video ID.";
      setFilmUrlError(errorText);
      setAnnouncement(errorText);
      return;
    }

    setFilmUrlError(null);
    if (!onSaveFilmUrl) {
      setAnnouncement(`Loaded YouTube game film (${parsedId}).`);
      return;
    }

    setIsSavingFilm(true);
    try {
      await onSaveFilmUrl(trimmed);
      setAnnouncement(`Loaded and saved YouTube game film (${parsedId}).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save film URL";
      const errorText = `Loaded film locally, but could not save to game: ${msg}`;
      setFilmUrlError(errorText);
      setAnnouncement(errorText);
    } finally {
      setIsSavingFilm(false);
    }
  };

  const handleJumpToTimestamp = (sec: number) => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scrollBehavior: ScrollBehavior = prefersReducedMotion ? "auto" : "smooth";

    if (!videoId) {
      filmUrlInputRef.current?.scrollIntoView?.({ behavior: scrollBehavior, block: "center" });
      filmUrlInputRef.current?.focus({ preventScroll: true });
      setAnnouncement(`No game film loaded yet. Enter a YouTube Film URL to jump to ${sec}s.`);
      return;
    }

    setSeekState((prev) => ({ seconds: sec, nonce: prev.nonce + 1 }));
    videoContainerRef.current?.scrollIntoView?.({ behavior: scrollBehavior, block: "center" });
    videoContainerRef.current?.focus({ preventScroll: true });
    setAnnouncement(`Jumped game film to ${sec}s.`);
  };

  const handleSelectPresetKey = (presetKey: string) => {
    setTagKeyInput(presetKey);
    if (tagError) setTagError(null);
    tagValueInputRef.current?.focus();
  };

  const handleAddCustomTag = () => {
    const key = tagKeyInput.trim();
    const val = tagValueInput.trim();
    if (!key || !val) {
      const errorText = "Enter both a Tag Key and Tag Value.";
      setTagError(errorText);
      setAnnouncement(errorText);
      return;
    }
    setCustomTags((prev) => ({ ...prev, [key]: val }));
    setTagKeyInput("");
    setTagValueInput("");
    setTagError(null);
    setAnnouncement(`Added custom tag ${key}: ${val}.`);
  };

  const handleRemoveCustomTag = (key: string) => {
    setCustomTags((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setAnnouncement(`Removed custom tag ${key}.`);
  };

  const handleTagInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    field: "key" | "value"
  ) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (field === "key" && tagKeyInput.trim() && !tagValueInput.trim()) {
      tagValueInputRef.current?.focus();
      return;
    }
    handleAddCustomTag();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pendingKey = tagKeyInput.trim();
    const pendingVal = tagValueInput.trim();
    if (Boolean(pendingKey) !== Boolean(pendingVal)) {
      const errorText = "Enter both a Tag Key and Tag Value, or clear the partial tag before logging.";
      setTagError(errorText);
      setAnnouncement(errorText);
      return;
    }

    const mergedTags: Record<string, string> = { ...customTags };
    if (pendingKey && pendingVal) {
      mergedTags[pendingKey] = pendingVal;
    }
    const hasCustomTags = Object.keys(mergedTags).length > 0;

    const parsedFilmSeconds = Math.max(0, Number(filmSeconds) || 0);
    const parsedQuarter = Math.min(5, Math.max(1, Math.trunc(Number(quarter) || 1)));
    const parsedDown = Math.min(4, Math.max(1, Math.trunc(Number(down) || 1)));
    const parsedDistance = Math.min(99, Math.max(1, Math.trunc(Number(distance) || 10)));
    const parsedYardsGained = Math.trunc(Number(yardsGained) || 0);
    const timestampMs = Math.max(0, Math.round(parsedFilmSeconds * 1000));
    setIsSubmitting(true);
    try {
      await onTagPlay({
        timestampMs,
        quarter: parsedQuarter,
        down: parsedDown,
        distance: parsedDistance,
        formation: formation.trim() || "Unknown",
        playType,
        yardsGained: parsedYardsGained,
        isExplosive: parsedYardsGained >= 15,
        ...(hasCustomTags ? { customTags: mergedTags } : {}),
      });
      setCustomTags({});
      setTagKeyInput("");
      setTagValueInput("");
      setTagError(null);
      setAnnouncement(
        `Tagged Q${parsedQuarter} ${parsedDown}&${parsedDistance} ${formation} ${playType} at ${parsedFilmSeconds}s for ${parsedYardsGained} yards.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save play tag";
      setAnnouncement(`Error saving play tag: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const tagValuePlaceholder =
    CUSTOM_TAG_VALUE_PLACEHOLDERS[tagKeyInput.trim()] ?? "e.g. Cover 3";
  const customTagEntries = Object.entries(customTags);

  return (
    <section aria-labelledby="film-tagger-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="film-tagger-heading" className="text-lg font-semibold text-white">
          Game Film Play Breakdown
        </h2>
        <span className="text-xs text-slate-400">
          Hotkeys:{" "}
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">
            Alt+Shift+R/P/A
          </kbd>{" "}
          (or{" "}
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">R</kbd>/
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">P</kbd>/
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">A</kbd> when
          Play Type is focused)
        </span>
      </div>

      <form
        onSubmit={handleLoadFilm}
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label
            htmlFor="yt-url-input"
            className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-300"
          >
            YouTube Film URL:
          </label>
          <input
            ref={filmUrlInputRef}
            id="yt-url-input"
            placeholder="https://www.youtube.com/watch?v=..."
            aria-invalid={Boolean(filmUrlError)}
            aria-describedby={filmUrlError ? "yt-url-error" : undefined}
            className={`min-w-0 flex-1 rounded-lg border bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${filmUrlError ? "border-red-400" : "border-slate-500"
              } ${focusRingClass}`}
            value={filmUrlInput}
            onChange={(e) => {
              setFilmUrlInput(e.target.value);
              if (filmUrlError) setFilmUrlError(null);
            }}
          />
          <button
            type="submit"
            disabled={isSavingFilm}
            className={`min-h-9 shrink-0 rounded-lg border border-slate-500 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-orange-400 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
          >
            {isSavingFilm ? "Saving Film..." : "Load Film"}
          </button>
        </div>
        {filmUrlError && (
          <p id="yt-url-error" className="mt-2 text-xs font-medium text-red-300">
            {filmUrlError}
          </p>
        )}
      </form>

      {videoId && (
          <div
            ref={videoContainerRef}
            tabIndex={-1}
            className={`scroll-mt-4 overflow-hidden rounded-xl border border-slate-800 bg-black shadow-lg ${focusRingClass}`}
          >
            <iframe
              key={`${videoId}-${seekState.seconds}-${seekState.nonce}`}
              className="aspect-video w-full"
              src={`https://www.youtube-nocookie.com/embed/${videoId}?start=${seekState.seconds}&autoplay=${seekState.nonce > 0 ? 1 : 0}&playsinline=1`}
              title="YouTube game film player"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
          )}

          <div className="space-y-2">
            <form
              onSubmit={handleSubmit}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-4 sm:grid-cols-2 md:grid-cols-4"
            >
              <div>
                <label htmlFor="film-sec-input" className={fieldLabelClass}>
                  Timestamp (sec)
                </label>
                <input
                  id="film-sec-input"
                  type="number"
                  min={0}
                  value={filmSeconds}
                  onChange={(e) => handleNumericChange(e, setFilmSeconds)}
                  onBlur={() => handleNumericBlur(filmSeconds, "0", setFilmSeconds)}
                  className={fieldControlClass}
                />
              </div>

              <div>
                <label htmlFor="quarter-input" className={fieldLabelClass}>
                  Quarter
                </label>
                <input
                  id="quarter-input"
                  type="number"
                  min={1}
                  max={5}
                  value={quarter}
                  onChange={(e) => handleNumericChange(e, setQuarter)}
                  onBlur={() => handleNumericBlur(quarter, "1", setQuarter)}
                  className={fieldControlClass}
                />
              </div>

              <div>
                <label htmlFor="down-input" className={fieldLabelClass}>
                  Down
                </label>
                <input
                  id="down-input"
                  type="number"
                  min={1}
                  max={4}
                  value={down}
                  onChange={(e) => handleNumericChange(e, setDown)}
                  onBlur={() => handleNumericBlur(down, "1", setDown)}
                  className={fieldControlClass}
                />
              </div>

              <div>
                <label htmlFor="distance-input" className={fieldLabelClass}>
                  Distance
                </label>
                <input
                  id="distance-input"
                  type="number"
                  min={1}
                  max={99}
                  value={distance}
                  onChange={(e) => handleNumericChange(e, setDistance)}
                  onBlur={() => handleNumericBlur(distance, "10", setDistance)}
                  className={fieldControlClass}
                />
              </div>

              <div>
                <label htmlFor="formation-input" className={fieldLabelClass}>
                  Formation
                </label>
                <input
                  id="formation-input"
                  value={formation}
                  onChange={(e) => setFormation(e.target.value)}
                  required
                  className={fieldControlClass}
                />
              </div>

              <div>
                <label
                  htmlFor="playtype-select"
                  title="Press R (Run), P (Pass), or A (Play Action) while focused here, or Alt+Shift+R/P/A anywhere"
                  className={fieldLabelClass}
                >
                  Play Type (R / P / A)
                </label>
                <select
                  ref={playTypeSelectRef}
                  id="playtype-select"
                  value={playType}
                  onChange={(e) => setPlayType(e.target.value)}
                  className={fieldControlClass}
                >
                  <option value="RUN">Run</option>
                  <option value="PASS">Pass</option>
                  <option value="PLAY_ACTION">Play Action</option>
                </select>
              </div>

              <div>
                <label htmlFor="yards-input" className={fieldLabelClass}>
                  Yards Gained
                </label>
                <input
                  id="yards-input"
                  type="text"
                  role="spinbutton"
                  aria-valuenow={Number.isFinite(Number(yardsGained)) && yardsGained !== "" && yardsGained !== "-" ? Math.trunc(Number(yardsGained)) : 0}
                  value={yardsGained}
                  onChange={handleYardsChange}
                  onKeyDown={handleYardsKeyDown}
                  onBlur={() => handleNumericBlur(yardsGained, "0", setYardsGained)}
                  className={fieldControlClass}
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`min-h-9 w-full rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50 ${focusRingClass}`}
                >
                  {isSubmitting ? "Saving..." : "Log Play Tag"}
                </button>
              </div>

              <div className="col-span-full space-y-2.5 border-t border-slate-800 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Custom Tags (Optional)
                  </span>
                  <div
                    role="group"
                    aria-label="Common custom tag keys"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {COMMON_CUSTOM_TAG_KEYS.map((presetKey) => (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() => handleSelectPresetKey(presetKey)}
                        className={`min-h-8 rounded-md border border-slate-500 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-orange-400 hover:bg-slate-700 ${focusRingClass}`}
                      >
                        {presetKey}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                  <div className="min-w-0">
                    <label htmlFor="custom-tag-key" className={fieldLabelClass}>
                      Tag Key
                    </label>
                    <input
                      id="custom-tag-key"
                      type="text"
                      value={tagKeyInput}
                      onChange={(e) => {
                        setTagKeyInput(e.target.value);
                        if (tagError) setTagError(null);
                      }}
                      onKeyDown={(e) => handleTagInputKeyDown(e, "key")}
                      placeholder="e.g. coverageShell"
                      aria-invalid={Boolean(tagError && !tagKeyInput.trim())}
                      aria-describedby={tagError ? "custom-tag-error" : undefined}
                      className={`w-full rounded-lg border bg-slate-950 px-2.5 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${tagError && !tagKeyInput.trim() ? "border-red-400" : "border-slate-500"} ${focusRingClass}`}
                    />
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="custom-tag-value" className={fieldLabelClass}>
                      Tag Value
                    </label>
                    <input
                      ref={tagValueInputRef}
                      id="custom-tag-value"
                      type="text"
                      value={tagValueInput}
                      onChange={(e) => {
                        setTagValueInput(e.target.value);
                        if (tagError) setTagError(null);
                      }}
                      onKeyDown={(e) => handleTagInputKeyDown(e, "value")}
                      placeholder={tagValuePlaceholder}
                      aria-invalid={Boolean(tagError && !tagValueInput.trim())}
                      aria-describedby={tagError ? "custom-tag-error" : undefined}
                      className={`w-full rounded-lg border bg-slate-950 px-2.5 py-2 text-sm text-slate-100 placeholder:text-slate-400 focus:border-orange-400 ${tagError && !tagValueInput.trim() ? "border-red-400" : "border-slate-500"} ${focusRingClass}`}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddCustomTag}
                    className={`min-h-9 shrink-0 rounded-lg border border-slate-500 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 transition hover:border-orange-400 hover:bg-slate-700 ${focusRingClass}`}
                  >
                    + Add Tag
                  </button>
                </div>

                {tagError && (
                  <p id="custom-tag-error" className="text-xs font-medium text-red-300">
                    {tagError}
                  </p>
                )}

                {customTagEntries.length > 0 && (
                  <div
                    role="group"
                    aria-label="Queued custom tags"
                    className="flex flex-wrap gap-2"
                  >
                    {customTagEntries.map(([key, val]) => (
                      <span
                        key={key}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800/90 py-1 pl-2.5 pr-1 text-xs text-slate-100"
                      >
                        <span className="break-all font-medium text-slate-100">
                          <span className="text-orange-300">{key}:</span> {val}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomTag(key)}
                          aria-label={`Remove ${key} tag`}
                          className={`min-h-8 rounded-md border border-slate-500 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-red-400/70 hover:bg-red-950/60 hover:text-red-200 ${focusRingClass}`}
                        >
                          Remove
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </form>

            <div
              role="status"
              aria-live="polite"
              className="min-h-6 px-1 text-sm font-medium text-sky-400"
            >
              {announcement}
            </div>
          </div>

          <div
            role="region"
            aria-label="Opponent tendencies by formation"
            aria-busy={isLoadingTendencies}
            tabIndex={0}
            className={`overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70 ${focusRingClass}`}
          >
            <table className="w-full border-collapse text-left text-sm">
              <caption className="border-b border-slate-800 bg-slate-900 px-4 py-3 text-left text-base font-semibold text-white">
                Opponent Tendencies by Formation{isLoadingTendencies ? " (updating...)" : ""}
              </caption>
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/50 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th scope="col" className="px-4 py-2.5">
                    Formation
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Play Type
                  </th>
                  <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                    Down &amp; Distance
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Plays
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Avg Yards
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Explosive (15+ yds)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {tendencies.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                      No plays match the current down filter.
                    </td>
                  </tr>
                ) : (
                  tendencies.map((row) => (
                    <tr
                      key={`${row.formation}-${row.playType}-${row.down}-${row.distanceBucket}`}
                      className="transition hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-100">{row.formation}</td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-200">
                          {row.playType}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-200">
                        {row.downAndDistance}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-slate-200">{row.playCount}</td>
                      <td className="px-4 py-2.5 tabular-nums font-medium text-slate-100">
                        {row.avgYardsPerPlay.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-amber-300">{row.explosivePlays}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {(totalPlayCount ?? recentPlays.length) > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="border-b border-slate-800 bg-slate-900 px-4 py-3">
                <h3 className="text-base font-semibold text-white">
                  Logged Play Timeline ({recentPlays.length})
                </h3>
              </div>
              {recentPlays.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-slate-400">
                  No logged plays match the current down filter.
                </p>
              ) : (
                <ul className="divide-y divide-slate-800/80">
                  {recentPlays.map((play) => {
                    const sec = Math.floor(play.timestampMs / 1000);
                    return (
                      <li
                        key={play.eventId}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm transition hover:bg-slate-800/40"
                      >
                        <span className="flex flex-wrap items-center gap-2 text-slate-200">
                          <button
                            type="button"
                            onClick={() => handleJumpToTimestamp(sec)}
                            className={`min-h-8 rounded-md border border-orange-400/70 bg-orange-500/15 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-orange-300 transition hover:bg-orange-500/25 ${focusRingClass}`}
                          >
                            Jump to {sec}s
                          </button>{" "}
                          <strong className="font-semibold text-white">
                            Q{play.quarter} ({play.down}&amp;{play.distance})
                          </strong>{" "}
                          — {play.formation} | {play.playType} | {play.yardsGained} yds
                          {play.isExplosive && (
                            <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-300">
                              [Explosive]
                            </span>
                          )}
                          {play.customTags && Object.keys(play.customTags).length > 0 && (
                            <span className="text-xs text-slate-400">
                              (
                              {Object.entries(play.customTags)
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(", ")}
                              )
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete play at ${sec} seconds`}
                          onClick={() => onDeletePlay(play.eventId)}
                          className={`min-h-8 rounded-md border border-slate-500 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-red-400/70 hover:bg-red-950/60 hover:text-red-200 ${focusRingClass}`}
                        >
                          Delete
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )
          }
        </section >
      );
    };
