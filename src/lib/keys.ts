/**
 * Key bindings are stored as physical key codes (KeyboardEvent.code, e.g. "KeyZ"),
 * which do not depend on the keyboard layout (ABNT2, US, AZERTY...) or the OS.
 *
 * The emulator itself always uses a fixed internal mapping (RETRO_INTERNAL_KEYS).
 * Real keyboard events are intercepted by the app and forwarded to the emulator
 * through Nostalgist's pressDown/pressUp, so remapping works instantly, even
 * while a game is running, and any key on any keyboard can be used.
 */

export const GBA_BUTTONS = [
  "up",
  "down",
  "left",
  "right",
  "a",
  "b",
  "l",
  "r",
  "start",
  "select",
] as const;

export type GbaButton = (typeof GBA_BUTTONS)[number];
export type KeyBindings = Record<GbaButton, string>;

export const DEFAULT_BINDINGS: KeyBindings = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  a: "KeyX",
  b: "KeyZ",
  l: "KeyA",
  r: "KeyS",
  start: "Enter",
  select: "ShiftRight",
};

/** Fixed mapping given to RetroArch. Never shown to the user. */
export const RETRO_INTERNAL_KEYS: KeyBindings = {
  up: "up",
  down: "down",
  left: "left",
  right: "right",
  a: "x",
  b: "z",
  l: "q",
  r: "w",
  start: "enter",
  select: "rshift",
};

export const retroarchInputConfig = () =>
  Object.fromEntries(
    GBA_BUTTONS.map((b) => [`input_player1_${b}`, RETRO_INTERNAL_KEYS[b]]),
  );

/** Converts bindings saved by older versions (RetroArch names like "z", "enter"). */
const LEGACY_TO_CODE: Record<string, string> = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  enter: "Enter",
  shift: "ShiftLeft",
  ctrl: "ControlLeft",
  alt: "AltLeft",
  space: "Space",
  tab: "Tab",
  backspace: "Backspace",
  escape: "Escape",
};

const toCode = (value: unknown): string | null => {
  if (typeof value !== "string" || !value) return null;
  if (/^(Key[A-Z]|Digit\d|Arrow|Numpad|F\d)/.test(value) || value.length > 3) {
    if (LEGACY_TO_CODE[value]) return LEGACY_TO_CODE[value];
    return value;
  }
  if (/^[a-z]$/i.test(value)) return `Key${value.toUpperCase()}`;
  if (/^\d$/.test(value)) return `Digit${value}`;
  return LEGACY_TO_CODE[value] ?? null;
};

export const loadBindings = (): KeyBindings => {
  try {
    const raw = localStorage.getItem("gba_key_bindings");
    if (!raw) return { ...DEFAULT_BINDINGS };
    const parsed = JSON.parse(raw);
    const result = { ...DEFAULT_BINDINGS };
    for (const b of GBA_BUTTONS) {
      const code = toCode(parsed?.[b]);
      if (code) result[b] = code;
    }
    return result;
  } catch {
    return { ...DEFAULT_BINDINGS };
  }
};

export const saveBindings = (bindings: KeyBindings) =>
  localStorage.setItem("gba_key_bindings", JSON.stringify(bindings));

const PRETTY: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "Enter",
  Space: "Espaço",
  ShiftLeft: "Shift E",
  ShiftRight: "Shift D",
  ControlLeft: "Ctrl E",
  ControlRight: "Ctrl D",
  AltLeft: "Alt",
  AltRight: "AltGr",
  Backspace: "⌫",
  Tab: "Tab",
};

/** Fallback labels (US layout) when the browser cannot tell the real one. */
const SYMBOLS: Record<string, string> = {
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Comma: ",",
  Period: ".",
  Slash: "/",
  IntlRo: "/",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
};

/** Real labels for the user's keyboard layout (Chromium only). */
let layoutMap: Map<string, string> | null = null;
export const loadKeyboardLayout = async () => {
  try {
    const kb = (navigator as any).keyboard;
    if (kb?.getLayoutMap) layoutMap = await kb.getLayoutMap();
  } catch {
    /* not supported */
  }
};

export const prettyKey = (code: string) => {
  if (PRETTY[code]) return PRETTY[code];
  const fromLayout = layoutMap?.get(code);
  if (fromLayout) return fromLayout.toUpperCase();
  if (SYMBOLS[code]) return SYMBOLS[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  return code;
};
