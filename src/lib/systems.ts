import type { PadButton } from "./keys";

export type SystemId = "gba" | "gb" | "gbc" | "nes" | "snes" | "megadrive" | "ps1";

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
  /** Second pair of shoulders (L2 / R2). */
  shoulders2?: boolean;
  /** ROMs are only opened from the device (too big for Dropbox streaming). */
  localOnly?: boolean;
  /** Colors for face button labels (PlayStation symbols). */
  labelColors?: Partial<Record<PadButton, string>>;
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
  {
    id: "ps1",
    name: "PlayStation",
    short: "PS1",
    core: "pcsx_rearmed",
    extensions: ["cue", "chd", "pbp"],
    aspect: 4 / 3,
    face: "diamond",
    shoulders: true,
    shoulders2: true,
    select: true,
    localOnly: true,
    // PCSX ReARMed: RetroPad X = Triangle, A = Circle, B = Cross, Y = Square.
    buttons: [...DIRS, "x", "a", "b", "y", "l", "r", "l2", "r2", "start", "select"],
    labels: { x: "△", a: "○", b: "✕", y: "□", l: "L1", r: "R1", l2: "L2", r2: "R2" },
    labelColors: { x: "#5eead4", a: "#fb7185", b: "#93c5fd", y: "#f9a8d4" },
    color: "#64748b",
  },
];

const BY_EXT = new Map(
  SYSTEMS.flatMap((s) => s.extensions.map((e) => [e, s] as const)),
);

export const ROM_EXTENSIONS = [...BY_EXT.keys()];
/** File picker: every ROM type plus .bin tracks that go with a .cue. */
export const ROM_ACCEPT = [...ROM_EXTENSIONS, "bin", "img"].map((e) => `.${e}`).join(",");

const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

export const systemForFile = (name: string): SystemDef | null =>
  BY_EXT.get(extOf(name)) ?? null;

/** Systems whose ROMs can be listed / streamed from Dropbox. */
export const systemForCloudFile = (name: string): SystemDef | null => {
  const sys = systemForFile(name);
  return sys && !sys.localOnly ? sys : null;
};

/**
 * Works out which game a set of picked files is. A .cue comes first, followed
 * by its tracks (the emulator opens the first file). Returns null when empty.
 */
export const systemById = (id: SystemId) => SYSTEMS.find((s) => s.id === id)!;

/**
 * Best guess for a lone .bin: Mega Drive cartridges have "SEGA" in their
 * header at 0x100; PlayStation CD images start with a CD sector sync mark
 * (raw 2352-byte sectors) or carry an ISO 9660 volume descriptor.
 */
export const guessBinSystem = async (file: File): Promise<SystemId | null> => {
  try {
    const head = new Uint8Array(await file.slice(0, 0x9400).arrayBuffer());
    const text = (from: number, len: number) =>
      String.fromCharCode(...head.subarray(from, from + len));
    const sync =
      head[0] === 0 && head[11] === 0 && head.subarray(1, 11).every((b) => b === 0xff);
    if (sync || text(0x8001, 5) === "CD001" || text(0x9319, 5) === "CD001") return "ps1";
    if (text(0x100, 16).includes("SEGA")) return "megadrive";
  } catch {
    /* unreadable: no guess */
  }
  return null;
};

export const resolvePickedFiles = (
  files: File[],
): {
  main: File;
  files: File[];
  system: SystemDef | null;
  missingTracks: boolean;
  /** A lone .bin: could be Mega Drive or PlayStation, ask the player. */
  ambiguous: boolean;
} | null => {
  if (files.length === 0) return null;
  const cue = files.find((f) => extOf(f.name) === "cue");
  if (cue) {
    const rest = files.filter((f) => f !== cue);
    return {
      main: cue,
      files: [cue, ...rest],
      system: SYSTEMS.find((s) => s.id === "ps1")!,
      missingTracks: !rest.some((f) => ["bin", "img"].includes(extOf(f.name))),
      ambiguous: false,
    };
  }
  const main = files.find((f) => systemForFile(f.name)) ?? files[0];
  return {
    main,
    files: [main],
    system: systemForFile(main.name),
    missingTracks: false,
    ambiguous: extOf(main.name) === "bin",
  };
};

export const stripExtension = (name: string) => name.replace(/\.[^./]+$/, "");

export const buttonLabel = (system: SystemDef | null, b: PadButton) =>
  system?.labels?.[b] ?? b.toUpperCase();
