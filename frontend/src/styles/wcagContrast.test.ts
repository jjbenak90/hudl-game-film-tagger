import { describe, expect, it } from "vitest";

// Exact Tailwind CSS v4 OKLCH tokens compiled into this application
const TOKENS: Record<string, [number, number, number]> = {
  "red-100": [0.936, 0.032, 17.717],
  "red-200": [0.885, 0.062, 18.334],
  "red-300": [0.808, 0.114, 19.571],
  "red-400": [0.704, 0.191, 22.216],
  "red-900": [0.396, 0.141, 25.723],
  "red-950": [0.258, 0.092, 26.042],
  "orange-300": [0.837, 0.128, 66.29],
  "orange-400": [0.75, 0.183, 55.934],
  "orange-500": [0.705, 0.213, 47.604],
  "amber-300": [0.879, 0.169, 91.605],
  "amber-500": [0.769, 0.188, 70.08],
  "sky-400": [0.746, 0.16, 232.661],
  "slate-100": [0.968, 0.007, 247.896],
  "slate-200": [0.929, 0.013, 255.508],
  "slate-300": [0.869, 0.022, 252.894],
  "slate-400": [0.704, 0.04, 256.788],
  "slate-500": [0.554, 0.046, 257.417],
  "slate-800": [0.279, 0.041, 260.031],
  "slate-900": [0.208, 0.042, 265.755],
  "slate-950": [0.129, 0.042, 264.695],
  white: [1, 0, 0],
};

function oklchToLinearRgb([L, C, H]: [number, number, number]): [number, number, number] {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  return [
    Math.min(1, Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    Math.min(1, Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    Math.min(1, Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)),
  ];
}

function toSrgb(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function blend(
  fg: [number, number, number],
  bg: [number, number, number],
  alpha: number
): [number, number, number] {
  const fs = fg.map(toSrgb);
  const bs = bg.map(toSrgb);
  return [
    toLinear(fs[0] * alpha + bs[0] * (1 - alpha)),
    toLinear(fs[1] * alpha + bs[1] * (1 - alpha)),
    toLinear(fs[2] * alpha + bs[2] * (1 - alpha)),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(c1: [number, number, number], c2: [number, number, number]): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const RGB = Object.fromEntries(
  Object.entries(TOKENS).map(([k, v]) => [k, oklchToLinearRgb(v)])
) as Record<keyof typeof TOKENS, [number, number, number]>;

describe("WCAG 2.1 Level AA color contrast palette", () => {
  it("meets >= 4.5:1 contrast for all normal text pairs (SC 1.4.3)", () => {
    const alertBg = blend(RGB["red-950"], RGB["slate-950"], 0.6);
    const retryBg = blend(RGB["red-900"], alertBg, 0.6);
    const jumpBg = blend(RGB["orange-500"], RGB["slate-900"], 0.15);
    const explosiveBg = blend(RGB["amber-500"], RGB["slate-900"], 0.15);
    const deleteBg = blend(RGB["slate-800"], RGB["slate-900"], 0.8);

    const textPairs: Array<[string, [number, number, number], [number, number, number]]> = [
      ["Primary CTA text-slate-950 on bg-orange-500", RGB["slate-950"], RGB["orange-500"]],
      ["Primary CTA hover text-slate-950 on bg-orange-400", RGB["slate-950"], RGB["orange-400"]],
      ["Body text-slate-100 on bg-slate-950", RGB["slate-100"], RGB["slate-950"]],
      ["Muted text-slate-400 on bg-slate-950", RGB["slate-400"], RGB["slate-950"]],
      ["Muted text-slate-400 on bg-slate-900", RGB["slate-400"], RGB["slate-900"]],
      ["Placeholder text-slate-400 on bg-slate-950", RGB["slate-400"], RGB["slate-950"]],
      ["Inline URL error text-red-300 on bg-slate-900", RGB["red-300"], RGB["slate-900"]],
      ["Status text-sky-400 on bg-slate-950", RGB["sky-400"], RGB["slate-950"]],
      ["Jump button text-orange-300 on bg-orange-500/15", RGB["orange-300"], jumpBg],
      ["Explosive badge text-amber-300 on bg-amber-500/15", RGB["amber-300"], explosiveBg],
      ["Alert text-red-200 on bg-red-950/60", RGB["red-200"], alertBg],
      ["Retry text-red-100 on bg-red-900/60", RGB["red-100"], retryBg],
      ["PlayType badge text-slate-200 on bg-slate-800", RGB["slate-200"], RGB["slate-800"]],
      ["Delete button text-slate-200 on bg-slate-800/80", RGB["slate-200"], deleteBg],
    ];

    for (const [label, fg, bg] of textPairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets >= 3.0:1 non-text contrast for borders and focus outlines (SC 1.4.11 & 2.4.7)", () => {
    const alertBg = blend(RGB["red-950"], RGB["slate-950"], 0.6);

    const uiPairs: Array<[string, [number, number, number], [number, number, number]]> = [
      ["Input border-slate-500 on bg-slate-950", RGB["slate-500"], RGB["slate-950"]],
      ["Select/Button border-slate-500 on bg-slate-900", RGB["slate-500"], RGB["slate-900"]],
      ["Invalid URL border-red-400 on bg-slate-950", RGB["red-400"], RGB["slate-950"]],
      ["Retry border-red-300/70 on alert bg", blend(RGB["red-300"], alertBg, 0.7), alertBg],
      [
        "Jump border-orange-400/70 on bg-slate-900",
        blend(RGB["orange-400"], RGB["slate-900"], 0.7),
        RGB["slate-900"],
      ],
      ["Focus outline-orange-400 on bg-slate-950", RGB["orange-400"], RGB["slate-950"]],
      ["Focus outline-orange-400 on bg-slate-900", RGB["orange-400"], RGB["slate-900"]],
    ];

    for (const [label, fg, bg] of uiPairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(3.0);
    }
  });
});
