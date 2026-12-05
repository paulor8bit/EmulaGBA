import type { PadButton } from "./keys";

export type SystemId = "gba" | "gb" | "gbc" | "nes" | "snes" | "megadrive";

/** Which set of face buttons the touch controller shows. */
export type FaceLayout = "ab" | "diamond" | "abc";

export type SystemDef = {
  id: SystemId;
  name: string;
  short: string;
  core: string;
  extensions: string[];
  /** Screen width / height as displayed. */
  aspect: number;
  face: FaceLayout;
  shoulders: boolean;
  select: boolean;
  /** Buttons that exist on this console (for key hints). */
  buttons: PadButton[];
  /** Console button names when they differ from the RetroPad name. */
  labels?: Partial<Record<PadButton, string>>;
  /** Accent color used for badges and covers. */
  color: string;
};

const DIRS: PadButton[] = ["up", "down", "left", "right"];

export const SYSTEMS: SystemDef[] = [
  {
    id: "gba",
    name: "Game Boy Advance",
    short: "GBA",
    core: "mgba",
    extensions: ["gba"],
    aspect: 3 / 2,
    face: "ab",
    shoulders: true,
    select: true,
    buttons: [...DIRS, "a", "b", "l", "r", "start", "select"],
    color: "#7c5cff",
  },
  {
    id: "gbc",
    name: "Game Boy Color",
    short: "GBC",
    core: "mgba",
    extensions: ["gbc"],
    aspect: 10 / 9,
    face: "ab",
    shoulders: false,
    select: true,
    buttons: [...DIRS, "a", "b", "start", "select"],
    color: "#14b8a6",
  },
  {
    id: "gb",
    name: "Game Boy",
    short: "GB",
    core: "mgba",
    extensions: ["gb"],
    aspect: 10 / 9,
    face: "ab",
    shoulders: false,
    select: true,
    buttons: [...DIRS, "a", "b", "start", "select"],
    color: "#84cc16",
  },
  {
    id: "nes",
    name: "NES",
    short: "NES",
    core: "fceumm",
    extensions: ["nes"],
    aspect: 4 / 3,
    face: "ab",
    shoulders: false,
    select: true,
    buttons: [...DIRS, "a", "b", "start", "select"],
    color: "#ef4444",
  },
  {
    id: "snes",
    name: "Super Nintendo",
    short: "SNES",
    core: "snes9x",
    extensions: ["sfc", "smc"],
    aspect: 4 / 3,
    face: "diamond",
    shoulders: true,
    select: true,
    buttons: [...DIRS, "a", "b", "x", "y", "l", "r", "start", "select"],
    color: "#a78bfa",
  },
  {
    id: "megadrive",
    name: "Mega Drive",
    short: "MD",
    core: "genesis_plus_gx",
    extensions: ["md", "gen", "smd", "bin"],
    aspect: 4 / 3,
    face: "abc",
    shoulders: false,
    select: false,
    // Genesis Plus GX: RetroPad Y = A, B = B, A = C (X/Y/Z on X, L, R).
    buttons: [...DIRS, "y", "b", "a", "start"],
    labels: { y: "A", b: "B", a: "C", l: "X", x: "Y", r: "Z", select: "Mode" },
    color: "#3b82f6",
  },
];

const BY_EXT = new Map(
  SYSTEMS.flatMap((s) => s.extensions.map((e) => [e, s] as const)),
);

export const ROM_EXTENSIONS = [...BY_EXT.keys()];
export const ROM_ACCEPT = ROM_EXTENSIONS.map((e) => `.${e}`).join(",");

const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

export const systemForFile = (name: string): SystemDef | null =>
  BY_EXT.get(extOf(name)) ?? null;

export const stripExtension = (name: string) => name.replace(/\.[^./]+$/, "");

export const buttonLabel = (system: SystemDef | null, b: PadButton) =>
  system?.labels?.[b] ?? b.toUpperCase();
