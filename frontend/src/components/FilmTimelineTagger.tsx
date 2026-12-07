import React, { useEffect, useState } from "react";

export interface FormationTendency {
  formation: string;
  playType: string;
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
  tendencies: FormationTendency[];
  isLoadingTendencies?: boolean;
  recentPlays: LoggedPlay[];
  onTagPlay: (payload: Omit<LoggedPlay, "eventId">) => Promise<void>;
  onDeletePlay: (eventId: string) => Promise<void> | void;
}

function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes("youtu.be")) {
      const id = url.pathname.replace("/", "");
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split("/").filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === "embed" || p === "shorts");
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export const FilmTimelineTagger: React.FC<Props> = ({
  tendencies,
  isLoadingTendencies = false,
  recentPlays,
  onTagPlay,
  onDeletePlay,
}) => {
  const [filmUrlInput, setFilmUrlInput] = useState("https://www.youtube.com/watch?v=Ns6cdTzH2Rg");
  const [videoId, setVideoId] = useState<string | null>("Ns6cdTzH2Rg");
  const [seekSeconds, setSeekSeconds] = useState(0);

  const [filmSeconds, setFilmSeconds] = useState(0);
  const [quarter, setQuarter] = useState(1);
  const [down, setDown] = useState(1);
  const [distance, setDistance] = useState(10);
  const [formation, setFormation] = useState("Trips Right");
  const [playType, setPlayType] = useState("PASS");
  const [yardsGained, setYardsGained] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const HOTKEY_MAP: Record<string, { value: string; label: string }> = {
      KeyR: { value: "RUN", label: "Run" },
      KeyP: { value: "PASS", label: "Pass" },
      KeyA: { value: "PLAY_ACTION", label: "Play Action" },
    };

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      const tag = target.tagName;
      if (tag === "TEXTAREA") return true;
      if (tag === "INPUT") {
        const type = (target as HTMLInputElement).type.toLowerCase();
        return !["button", "submit", "reset", "checkbox", "radio"].includes(type);
      }
      return false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) return;

      const match = HOTKEY_MAP[e.code];
      if (!match) return;

      const isPlainShortcut = !e.altKey && !e.shiftKey && !isEditableTarget(e.target);
      const isAltShortcut = e.altKey;

      if (!isPlainShortcut && !isAltShortcut) return;

      e.preventDefault();
      setPlayType(match.value);
      setAnnouncement(`Play type set to ${match.label}`);
    };

    document.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => document.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, []);

  const handleLoadFilm = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedId = extractYouTubeId(filmUrlInput);
    setVideoId(parsedId);
    setSeekSeconds(0);
    setAnnouncement(
      parsedId
        ? `Loaded YouTube game film (${parsedId}).`
        : "Enter a valid YouTube URL or 11-character video ID."
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const timestampMs = Math.max(0, Math.round(filmSeconds * 1000));
    setIsSubmitting(true);
    try {
      await onTagPlay({
        timestampMs,
        quarter,
        down,
        distance,
        formation: formation.trim() || "Unknown",
        playType,
        yardsGained,
        isExplosive: yardsGained >= 15,
      });
      setAnnouncement(
        `Tagged Q${quarter} ${down}&${distance} ${formation} ${playType} at ${filmSeconds}s for ${yardsGained} yards.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save play tag";
      setAnnouncement(`Error saving play tag: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section aria-labelledby="film-tagger-heading">
      <h2 id="film-tagger-heading">Game Film Play Breakdown</h2>

      <form onSubmit={handleLoadFilm} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        <label htmlFor="yt-url-input" style={{ alignSelf: "center", fontWeight: 600 }}>
          YouTube Film URL:
        </label>
        <input
          id="yt-url-input"
          style={{ flex: 1, padding: "0.4rem" }}
          value={filmUrlInput}
          onChange={(e) => setFilmUrlInput(e.target.value)}
        />
        <button type="submit">Load Film</button>
      </form>

      {videoId && (
        <div style={{ marginBottom: "1.25rem" }}>
          <iframe
            key={`${videoId}-${seekSeconds}`}
            width="100%"
            height="450"
            src={`https://www.youtube-nocookie.com/embed/${videoId}?start=${seekSeconds}&autoplay=${seekSeconds > 0 ? 1 : 0}`}
            title="YouTube game film player"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
          gap: "0.75rem",
          padding: "1rem",
          border: "1px solid #ccc",
          borderRadius: "6px",
          marginBottom: "1rem",
        }}
      >
        <div>
          <label htmlFor="film-sec-input" style={{ display: "block", fontSize: "0.85rem" }}>
            Timestamp (sec)
          </label>
          <input
            id="film-sec-input"
            type="number"
            min={0}
            value={filmSeconds}
            onChange={(e) => setFilmSeconds(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label htmlFor="quarter-input" style={{ display: "block", fontSize: "0.85rem" }}>
            Quarter
          </label>
          <input
            id="quarter-input"
            type="number"
            min={1}
            max={5}
            value={quarter}
            onChange={(e) => setQuarter(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label htmlFor="down-input" style={{ display: "block", fontSize: "0.85rem" }}>
            Down
          </label>
          <input
            id="down-input"
            type="number"
            min={1}
            max={4}
            value={down}
            onChange={(e) => setDown(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label htmlFor="distance-input" style={{ display: "block", fontSize: "0.85rem" }}>
            Distance
          </label>
          <input
            id="distance-input"
            type="number"
            min={1}
            max={99}
            value={distance}
            onChange={(e) => setDistance(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label htmlFor="formation-input" style={{ display: "block", fontSize: "0.85rem" }}>
            Formation
          </label>
          <input
            id="formation-input"
            value={formation}
            onChange={(e) => setFormation(e.target.value)}
            required
            style={{ width: "100%" }}
          />
        </div>

        <div>
          <label
            htmlFor="playtype-select"
            title="Press R (Run), P (Pass), or A (Play Action) outside text inputs, or Alt+Shift+R/P/A anywhere"
            style={{ display: "block", fontSize: "0.85rem" }}
          >
            Play Type (R / P / A)
          </label>
          <select
            id="playtype-select"
            value={playType}
            onChange={(e) => setPlayType(e.target.value)}
            style={{ width: "100%" }}
          >
            <option value="RUN">Run</option>
            <option value="PASS">Pass</option>
            <option value="PLAY_ACTION">Play Action</option>
          </select>
        </div>

        <div>
          <label htmlFor="yards-input" style={{ display: "block", fontSize: "0.85rem" }}>
            Yards Gained
          </label>
          <input
            id="yards-input"
            type="number"
            value={yardsGained}
            onChange={(e) => setYardsGained(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "flex-end" }}>
            <button
              type="submit"
              disabled={isSubmitting}
              style={{ width: "100%", padding: "0.45rem", fontWeight: 600 }}
            >
              {isSubmitting ? "Saving..." : "Log Play Tag"}
            </button>
        </div>
      </form>

      <div role="status" aria-live="polite" style={{ minHeight: "1.5rem", marginBottom: "1rem", color: "#0b57d0" }}>
        {announcement}
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "1.5rem" }}>
        <caption style={{ textAlign: "left", fontWeight: 700, marginBottom: "0.5rem" }}>
          Opponent Tendencies by Formation{isLoadingTendencies ? " (updating...)" : ""}
        </caption>
        <thead>
          <tr style={{ borderBottom: "2px solid #333", textAlign: "left" }}>
            <th scope="col">Formation</th>
            <th scope="col">Play Type</th>
            <th scope="col">Plays</th>
            <th scope="col">Avg Yards</th>
            <th scope="col">Explosive (15+ yds)</th>
          </tr>
        </thead>
        <tbody>
              {tendencies.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ color: "#555" }}>
                    No plays match the current down filter.
                  </td>
                </tr>
              ) : (
            tendencies.map((row) => (
              <tr key={`${row.formation}-${row.playType}`} style={{ borderBottom: "1px solid #ddd" }}>
                <td>{row.formation}</td>
                <td>{row.playType}</td>
                <td>{row.playCount}</td>
                <td>{row.avgYardsPerPlay.toFixed(2)}</td>
                <td>{row.explosivePlays}</td>
              </tr>
              ))
          )}
            </tbody>
      </table>

      {recentPlays.length > 0 && (
        <div>
          <h3>Logged Play Timeline ({recentPlays.length})</h3>
          <ul style={{ listStyle: "none", padding: 0 }}>
            {recentPlays.map((play) => {
              const sec = Math.floor(play.timestampMs / 1000);
              return (
                <li
                  key={play.eventId}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.4rem 0",
                    borderBottom: "1px solid #eee",
                  }}
                >
                  <span>
                    <button type="button" onClick={() => setSeekSeconds(sec)}>
                      Jump to {sec}s
                    </button>{" "}
                    <strong>
                      Q{play.quarter} ({play.down}&amp;{play.distance})
                    </strong>{" "}
                    — {play.formation} | {play.playType} | {play.yardsGained} yds
                    {play.isExplosive ? " [Explosive]" : ""}
                    {play.customTags && Object.keys(play.customTags).length > 0 && (
                      <span style={{ color: "#555", fontSize: "0.85rem" }}>
                        {" "}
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
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
};