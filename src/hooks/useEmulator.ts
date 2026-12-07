import { Nostalgist } from "nostalgist";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  PAD_BUTTONS,
  type PadButton,
  type KeyBindings,
  retroarchInputConfig,
} from "../lib/keys";

export type EmulatorStatus = "idle" | "loading" | "running" | "paused";

type LaunchOptions = {
  /** One ROM file, or a .cue followed by its tracks. */
  rom: Blob | File | File[];
  romName: string;
  core: string;
  sram?: Blob | null;
  bios?: File | null;
};

const RETROARCH_CONFIG = {
  ...retroarchInputConfig(),
  // Keyboard hotkeys are handled by the app; keep RetroArch from reacting.
  input_menu_toggle: "nul",
  input_toggle_fullscreen: "nul",
  savestate_auto_load: false,
  // Fast-forward speed cap (3x) and no on-screen ">>" message.
  fastforward_ratio: 3,
  notification_show_fast_forward: false,
  // Rewind snapshots are taken every few seconds: keep them quiet and light.
  notification_show_save_state: false,
  notification_show_load_state: false,
  savestate_thumbnail_enable: false,
};

/** Rewind: a snapshot every 5 s, kept in memory for the last 40 s. */
const SNAPSHOT_EVERY_MS = 5000;
const SNAPSHOT_KEEP = 8;
export const REWIND_SECONDS = 15;

type Snapshot = { at: number; state: Blob };

const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), ms),
    ),
  ]);

const nextFrame = () =>
  new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Owns the Nostalgist instance and its canvas. The canvas is created
 * imperatively so it can be moved between layouts (desktop / handheld)
 * without restarting the game.
 */
export function useEmulator(bindings: KeyBindings, rewindEnabled = true) {
  const [status, setStatus] = useState<EmulatorStatus>("idle");
  const [fastForward, setFastForward] = useState(false);
  const fastForwardRef = useRef(false);
  const snapshotsRef = useRef<Snapshot[]>([]);
  const [canRewind, setCanRewind] = useState(false);
  /** Save / load state calls share one file inside the emulator: run them one at a time. */
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const serial = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(fn, fn);
    queueRef.current = run.catch(() => {});
    return run;
  }, []);
  const nostalgistRef = useRef<Nostalgist | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);
  const bindingsRef = useRef(bindings);
  const pressedRef = useRef(new Set<PadButton>());
  const pausedRef = useRef(false);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  /** When set, the next key press is given to this callback (key remapping). */
  const keyCaptureRef = useRef<((e: KeyboardEvent) => void) | null>(null);

  bindingsRef.current = bindings;

  const fitCanvas = useCallback(() => {
    const host = hostRef.current;
    const nostalgist = nostalgistRef.current;
    if (!host || !nostalgist) return;
    const { width, height } = host.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    try {
      nostalgist.resize({
        width: Math.round(width * dpr),
        height: Math.round(height * dpr),
      });
    } catch {
      /* emulator not ready yet */
    }
  }, []);

  /** Ref callback for the element that should display the game screen. */
  const attachScreen = useCallback(
    (el: HTMLElement | null) => {
      resizeObserverRef.current?.disconnect();
      hostRef.current = el;
      if (!el) return;
      if (canvasRef.current && canvasRef.current.parentElement !== el) {
        el.appendChild(canvasRef.current);
      }
      resizeObserverRef.current = new ResizeObserver(() => fitCanvas());
      resizeObserverRef.current.observe(el);
      fitCanvas();
    },
    [fitCanvas],
  );

  const press = useCallback((button: PadButton, down: boolean) => {
    const nostalgist = nostalgistRef.current;
    if (!nostalgist || pausedRef.current) return;
    const pressed = pressedRef.current;
    if (down === pressed.has(button)) return;
    if (down) pressed.add(button);
    else pressed.delete(button);
    try {
      if (down) nostalgist.pressDown(button);
      else nostalgist.pressUp(button);
    } catch {
      /* emulator not ready */
    }
  }, []);

  const releaseAll = useCallback(() => {
    for (const b of [...pressedRef.current]) press(b, false);
  }, [press]);

  /* Keyboard router: physical key (e.code) -> GBA button. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (keyCaptureRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === "keydown") keyCaptureRef.current(e);
        return;
      }
      if (!nostalgistRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("input, textarea, select")) return;

      const map = bindingsRef.current;
      const button = PAD_BUTTONS.find((b) => map[b] === e.code);
      // Unbound Escape is left for the app (closing menus).
      if (!button && e.code === "Escape") return;
      // Never let raw events reach RetroArch: everything goes through press().
      e.stopImmediatePropagation();
      if (!button) return;
      e.preventDefault();
      if (e.type === "keydown" && e.repeat) return;
      press(button, e.type === "keydown");
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", releaseAll);
    };
  }, [press, releaseAll]);

  const teardown = useCallback(() => {
    pressedRef.current.clear();
    try {
      nostalgistRef.current?.exit({ removeCanvas: true });
    } catch {
      /* already gone */
    }
    canvasRef.current?.remove();
    nostalgistRef.current = null;
    canvasRef.current = null;
    pausedRef.current = false;
    fastForwardRef.current = false;
    setFastForward(false);
    snapshotsRef.current = [];
    setCanRewind(false);
  }, []);

  useEffect(() => teardown, [teardown]);

  const launch = useCallback(
    async ({ rom, romName, core, sram, bios }: LaunchOptions) => {
      teardown();
      setStatus("loading");

      // Wait for the screen host to be rendered.
      for (let i = 0; i < 30 && !hostRef.current; i++) await nextFrame();
      const host = hostRef.current;
      if (!host) throw new Error("Screen not mounted");

      const canvas = document.createElement("canvas");
      canvas.className = "emu-canvas";
      canvas.tabIndex = -1;
      canvas.addEventListener("contextmenu", (e) => e.preventDefault());
      host.appendChild(canvas);
      canvasRef.current = canvas;

      try {
        const file = Array.isArray(rom)
          ? rom
          : rom instanceof File
            ? rom
            : new File([rom], romName);
        const nostalgist = await Nostalgist.launch({
          core,
          rom: file,
          sram: sram ?? undefined,
          bios: bios ? [bios] : undefined,
          element: canvas,
          style: { width: "100%", height: "100%", display: "block" },
          retroarchConfig: RETROARCH_CONFIG,
        });
        if (canvasRef.current !== canvas) {
          // A newer launch or a stop happened meanwhile.
          nostalgist.exit({ removeCanvas: true });
          return;
        }
        nostalgistRef.current = nostalgist;
        setStatus("running");
        fitCanvas();
      } catch (err) {
        teardown();
        setStatus("idle");
        throw err;
      }
    },
    [teardown, fitCanvas],
  );

  const stop = useCallback(() => {
    teardown();
    setStatus("idle");
  }, [teardown]);

  const pause = useCallback(() => {
    const n = nostalgistRef.current;
    if (!n || pausedRef.current) return;
    releaseAll();
    pausedRef.current = true;
    n.pause();
    setStatus("paused");
  }, [releaseAll]);

  const resume = useCallback(() => {
    const n = nostalgistRef.current;
    if (!n || !pausedRef.current) return;
    pausedRef.current = false;
    n.resume();
    setStatus("running");
  }, []);

  /** Turns fast-forward on or off. */
  const toggleFastForward = useCallback(() => {
    const n = nostalgistRef.current;
    if (!n || pausedRef.current) return;
    try {
      n.sendCommand("FAST_FORWARD");
    } catch {
      return;
    }
    fastForwardRef.current = !fastForwardRef.current;
    setFastForward(fastForwardRef.current);
  }, []);

  const saveState = useCallback(
    () =>
      serial(async () => {
        const n = nostalgistRef.current;
        if (!n) throw new Error("not running");
        const { state } = await n.saveState();
        return state;
      }),
    [serial],
  );

  const loadState = useCallback(
    (state: Blob) =>
      serial(async () => {
        const n = nostalgistRef.current;
        if (!n) throw new Error("not running");
        await n.loadState(state);
        // Older snapshots belong to another timeline now.
        snapshotsRef.current = [];
        setCanRewind(false);
      }),
    [serial],
  );

  /* Rewind snapshots, kept only in memory on this device. */
  useEffect(() => {
    if (!rewindEnabled || status !== "running") return;
    let busy = false;
    const id = window.setInterval(async () => {
      const n = nostalgistRef.current;
      if (busy || !n || pausedRef.current || document.hidden) return;
      busy = true;
      try {
        const state = await serial(async () => {
          if (nostalgistRef.current !== n || pausedRef.current) return null;
          return (await n.saveState()).state;
        });
        if (state && state.size > 0 && nostalgistRef.current === n) {
          const list = snapshotsRef.current;
          list.push({ at: Date.now(), state });
          if (list.length > SNAPSHOT_KEEP) list.splice(0, list.length - SNAPSHOT_KEEP);
          setCanRewind(true);
        }
      } catch {
        /* skip this snapshot */
      } finally {
        busy = false;
      }
    }, SNAPSHOT_EVERY_MS);
    return () => window.clearInterval(id);
  }, [rewindEnabled, status, serial]);

  useEffect(() => {
    if (!rewindEnabled) {
      snapshotsRef.current = [];
      setCanRewind(false);
    }
  }, [rewindEnabled]);

  /**
   * Goes back about REWIND_SECONDS. Returns how many seconds it went back,
   * or null when there is nothing to go back to yet.
   */
  const rewind = useCallback(
    () =>
      serial(async () => {
        const n = nostalgistRef.current;
        const list = snapshotsRef.current;
        if (!n || list.length === 0) return null;
        const target = Date.now() - REWIND_SECONDS * 1000;
        // Newest snapshot taken at least ~15 s ago, else the oldest one.
        let index = 0;
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].at <= target + 2000) {
            index = i;
            break;
          }
        }
        const snap = list[index];
        await n.loadState(snap.state);
        // Pressing again keeps going further back.
        list.splice(index);
        setCanRewind(list.length > 0);
        return Math.max(1, Math.round((Date.now() - snap.at) / 1000));
      }),
    [serial],
  );

  /** In-game (battery) save. Resolves null for games without SRAM. */
  const saveSRAM = useCallback(async () => {
    const n = nostalgistRef.current;
    if (!n) return null;
    try {
      const blob = await withTimeout(n.saveSRAM(), 5000);
      return blob.size > 0 ? blob : null;
    } catch {
      return null;
    }
  }, []);

  return {
    status,
    attachScreen,
    launch,
    stop,
    pause,
    resume,
    press,
    saveState,
    loadState,
    saveSRAM,
    fastForward,
    toggleFastForward,
    rewind,
    canRewind,
    keyCaptureRef,
  };
}

export type Emulator = ReturnType<typeof useEmulator>;
