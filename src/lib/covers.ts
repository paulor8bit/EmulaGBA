/**
 * Automatic box art from the libretro-thumbnails project on GitHub.
 *
 * The list of box arts of each console is fetched once (GitHub API, two
 * requests) and kept in IndexedDB for a week. Each ROM name is then matched
 * against that list by words, so "Pokemon Sapphire (BR).gba" still finds
 * "Pokemon - Sapphire Version (USA, Europe)".
 */
import { localGet, localSet } from "./localStore";
import type { SystemId } from "./systems";

const REPOS: Record<SystemId, string> = {
  gba: "Nintendo_-_Game_Boy_Advance",
  gb: "Nintendo_-_Game_Boy",
  gbc: "Nintendo_-_Game_Boy_Color",
  nes: "Nintendo_-_Nintendo_Entertainment_System",
  snes: "Nintendo_-_Super_Nintendo_Entertainment_System",
  megadrive: "Sega_-_Mega_Drive_-_Genesis",
  ps1: "Sony_-_PlayStation",
};

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FOLDER = "Named_Boxarts";

/** `link`: the file is a symlink whose text is the real file name. */
type Entry = { name: string; words: string[]; link: boolean };

/** Words that say nothing about which game it is. */
const NOISE = new Set([
  "the", "a", "an", "of", "and", "version", "edition", "rom", "hack",
  "br", "ptbr", "pt", "bra", "brasil", "traduzido", "traducao", "portugues",
  "rev", "v1", "v2", "eng", "usa", "europe", "japan", "world",
]);

const toWords = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/, "")
    .replace(/[([][^)\]]*[)\]]/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !NOISE.has(w));

const indexes = new Map<SystemId, Promise<Entry[] | null>>();

const fetchJson = async (url: string) => {
  const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const fetchNames = async (repo: string): Promise<string[]> => {
  const api = `https://api.github.com/repos/libretro-thumbnails/${repo}/git/trees`;
  let root: { tree: { path: string; type: string; sha: string }[] } | null = null;
  for (const branch of ["master", "main"]) {
    try {
      root = await fetchJson(`${api}/${branch}`);
      break;
    } catch {
      /* try the next branch name */
    }
  }
  const folder = root?.tree.find((e) => e.path === FOLDER && e.type === "tree");
  if (!folder) throw new Error("no box art folder");
  const tree: { tree: { path: string; mode?: string }[] } = await fetchJson(
    `${api}/${folder.sha}`,
  );
  // Symlinks (mode 120000) are stored with a leading "@".
  return tree.tree
    .filter((e) => e.path.toLowerCase().endsWith(".png"))
    .map((e) => (e.mode === "120000" ? "@" : "") + e.path.slice(0, -4));
};

const loadIndex = async (system: SystemId): Promise<Entry[] | null> => {
  const repo = REPOS[system];
  const key = `covers2:${repo}`;
  let names: string[] | null = null;
  try {
    const cached = await localGet(key);
    if (cached) {
      const data = JSON.parse(await cached.text()) as { at: number; names: string[] };
      if (Date.now() - data.at < WEEK) names = data.names;
    }
  } catch {
    /* no cache */
  }
  if (!names) {
    try {
      names = await fetchNames(repo);
      localSet(key, new Blob([JSON.stringify({ at: Date.now(), names })])).catch(() => {});
    } catch {
      return null;
    }
  }
  return names.map((raw) => {
    const link = raw.startsWith("@");
    const name = link ? raw.slice(1) : raw;
    return { name, words: toWords(name), link };
  });
};

const getIndex = (system: SystemId) => {
  let p = indexes.get(system);
  if (!p) {
    p = loadIndex(system);
    indexes.set(system, p);
    // A failed fetch (offline, rate limit) is retried on the next page load.
    p.then((v) => v === null && setTimeout(() => indexes.delete(system), 60_000));
  }
  return p;
};

/** Regions shown first when several box arts match equally well. */
const regionBonus = (name: string) => {
  if (/\(Brazil/.test(name)) return 0.03;
  if (/\(USA/.test(name)) return 0.025;
  if (/\(World/.test(name)) return 0.02;
  if (/\(Europe/.test(name)) return 0.01;
  if (/\((Beta|Proto|Demo|Sample)/.test(name)) return -0.05;
  return 0;
};

/** Does a ROM word match a box art word? Also "crystalbr" -> "crystal". */
const wordScore = (romWord: string, artWord: string) => {
  if (romWord === artWord) return 1;
  if (artWord.length >= 4 && romWord.startsWith(artWord)) return 0.8;
  if (romWord.length >= 4 && artWord.startsWith(romWord)) return 0.8;
  return 0;
};

export const bestMatch = (romName: string, index: Entry[]): Entry | null => {
  const rom = toWords(romName);
  if (rom.length === 0) return null;
  let best: Entry | null = null;
  let bestScore = 0;
  for (const entry of index) {
    if (entry.words.length === 0) continue;
    let common = 0;
    for (const w of rom) {
      let s = 0;
      for (const a of entry.words) s = Math.max(s, wordScore(w, a));
      common += s;
    }
    if (common < 1) continue;
    // Dice coefficient: shared words relative to both lengths.
    const score = (2 * common) / (rom.length + entry.words.length) + regionBonus(entry.name);
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return bestScore >= 0.6 ? best : null;
};

const urlFor = (system: SystemId, name: string) =>
  `https://raw.githubusercontent.com/libretro-thumbnails/${REPOS[system]}/master/${FOLDER}/${encodeURIComponent(name)}.png`;

const found = new Map<string, Promise<string | null>>();

/** Box art URL for a ROM, or null when none matches. */
export const coverFor = (system: SystemId, romName: string): Promise<string | null> => {
  const key = `${system}:${romName}`;
  let p = found.get(key);
  if (!p) {
    p = getIndex(system).then(async (index) => {
      const entry = index ? bestMatch(romName, index) : null;
      if (!entry) return null;
      if (!entry.link) return urlFor(system, entry.name);
      // A symlink's raw content is the name of the real image.
      try {
        const res = await fetch(urlFor(system, entry.name));
        const target = (await res.text()).trim().split("/").pop() ?? "";
        return res.ok && target.endsWith(".png") ? urlFor(system, target.slice(0, -4)) : null;
      } catch {
        return null;
      }
    });
    found.set(key, p);
  }
  return p;
};

/* ------------------------------------------------------------------ */
/* Covers chosen by the player: an image next to the ROM on Dropbox,  */
/* with the same name (e.g. "Pokemon Sapphire.jpg").                  */
/* ------------------------------------------------------------------ */

export const COVER_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

export const isCoverImage = (name: string) =>
  COVER_EXTENSIONS.includes(name.split(".").pop()?.toLowerCase() ?? "");

type CoverFile = { path_lower: string; content_hash?: string; server_modified?: string };

const customUrls = new Map<string, Promise<string | null>>();
const customKey = (f: CoverFile) =>
  `ccover:${f.path_lower}:${f.content_hash ?? f.server_modified ?? ""}`;

/** Object URL for a cover image stored on Dropbox, cached in this browser. */
export const customCoverUrl = (
  file: CoverFile,
  download: (path: string) => Promise<Blob | null>,
): Promise<string | null> => {
  const key = customKey(file);
  let p = customUrls.get(key);
  if (!p) {
    p = (async () => {
      let blob = await localGet(key).catch(() => null);
      if (!blob) {
        blob = await download(file.path_lower);
        if (blob) localSet(key, blob).catch(() => {});
      }
      return blob ? URL.createObjectURL(blob) : null;
    })().catch(() => null);
    customUrls.set(key, p);
  }
  return p;
};

/** Shows a just-uploaded cover right away, without downloading it again. */
export const seedCustomCover = (file: CoverFile, blob: Blob) => {
  const key = customKey(file);
  customUrls.set(key, Promise.resolve(URL.createObjectURL(blob)));
  localSet(key, blob).catch(() => {});
};

/** Shrinks a picked picture to at most 600 px and encodes it as JPEG. */
export const prepareCoverImage = async (file: File): Promise<Blob> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.85),
  );
};
