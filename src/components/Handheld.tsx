import { FastForward, FolderDown, Menu, RotateCcw, Save } from "lucide-react";
import React, { useCallback, useRef, useState } from "react";
import type { PadButton } from "../lib/keys";
import { buttonLabel, type SystemDef } from "../lib/systems";

export type ShellTheme = "classic" | "purple" | "teal" | "black" | "clear";
export const SHELL_THEMES: { id: ShellTheme; color: string }[] = [
  { id: "classic", color: "#d6d2ca" },
  { id: "purple", color: "#5b3fb0" },
  { id: "teal", color: "#1fa699" },
  { id: "black", color: "#232428" },
  { id: "clear", color: "rgba(214,226,240,0.6)" },
];

type PressFn = (button: PadButton, down: boolean) => void;

const useHaptics = (enabled: boolean) =>
  useCallback(() => {
    if (enabled) navigator.vibrate?.(8);
  }, [enabled]);

/**
 * Tracks pointers inside a zone and maps each to a set of buttons.
 * Lets the player slide a finger between directions / buttons.
 */
function usePointerZone(
  resolve: (x: number, y: number, rect: DOMRect) => PadButton[],
  press: PressFn,
  haptic: () => void,
) {
  const pointers = useRef(new Map<number, PadButton[]>());
  const [active, setActive] = useState<PadButton[]>([]);

  const activeRef = useRef<PadButton[]>([]);

  const sync = () => {
    const now = new Set<PadButton>();
    for (const list of pointers.current.values()) list.forEach((b) => now.add(b));
    const prev = new Set(activeRef.current);
    let added = false;
    for (const b of prev) if (!now.has(b)) press(b, false);
    for (const b of now)
      if (!prev.has(b)) {
        press(b, true);
        added = true;
      }
    if (added) haptic();
    if (added || now.size !== prev.size) {
      activeRef.current = [...now];
      setActive(activeRef.current);
    }
  };

  const update = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointers.current.set(e.pointerId, resolve(e.clientX, e.clientY, rect));
    sync();
  };

  const end = (e: React.PointerEvent<HTMLElement>) => {
    pointers.current.delete(e.pointerId);
    sync();
  };

  return {
    active,
    handlers: {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* pointer already gone */
        }
        update(e);
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        if (pointers.current.has(e.pointerId)) update(e);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}

const DPad = ({ press, haptic }: { press: PressFn; haptic: () => void }) => {
  const { active, handlers } = usePointerZone(
    (x, y, rect) => {
      const dx = (x - (rect.left + rect.width / 2)) / (rect.width / 2);
      const dy = (y - (rect.top + rect.height / 2)) / (rect.height / 2);
      if (Math.hypot(dx, dy) < 0.18) return [];
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180, 0 = right
      const dirs: PadButton[] = [];
      // 8-way with generous cardinal zones (each diagonal = 40°).
      if (angle > -70 && angle < 70) dirs.push("right");
      if (angle > 110 || angle < -110) dirs.push("left");
      if (angle > 20 && angle < 160) dirs.push("down");
      if (angle < -20 && angle > -160) dirs.push("up");
      return dirs;
    },
    press,
    haptic,
  );
  const tilt = active.length === 1 ? `tilt-${active[0]}` : "";
  const rotation: Record<string, number> = { up: 0, right: 90, down: 180, left: 270 };
  const arrow = (b: PadButton, left: string, top: string) => (
    <svg
      viewBox="0 0 24 24"
      className={`dpad-arrow ${active.includes(b) ? "active" : ""}`}
      style={{ left, top }}
      aria-hidden
    >
      <path
        d="M12 6 L19 16 L5 16 Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
        transform={`rotate(${rotation[b]} 12 12)`}
      />
    </svg>
  );
  const ridges = (dir: "h" | "v", style: React.CSSProperties) => (
    <div className={`dpad-ridges ${dir}`} style={style}>
      <span />
      <span />
      <span />
    </div>
  );
  return (
    <div className="dpad hh-dpad" {...handlers} aria-label="D-pad">
      <div className={`absolute inset-0 ${tilt}`}>
        <div className="dpad-arm h" />
        <div className="dpad-arm v" />
        <div className="dpad-center" />
        {ridges("v", { left: "50%", top: "24%", transform: "translate(-50%,-50%)" })}
        {ridges("v", { left: "50%", top: "76%", transform: "translate(-50%,-50%)" })}
        {ridges("h", { left: "24%", top: "50%", transform: "translate(-50%,-50%)" })}
        {ridges("h", { left: "76%", top: "50%", transform: "translate(-50%,-50%)" })}
        {arrow("up", "50%", "11%")}
        {arrow("down", "50%", "89%")}
        {arrow("left", "11%", "50%")}
        {arrow("right", "89%", "50%")}
      </div>
    </div>
  );
};

const ABPad = ({ press, haptic }: { press: PressFn; haptic: () => void }) => {
  const { active, handlers } = usePointerZone(
    (x, y, rect) => {
      // Work in the element's rotated space using its center line.
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const rad = (25 * Math.PI) / 180; // undo the -25deg rotation
      const lx = (x - cx) * Math.cos(rad) - (y - cy) * Math.sin(rad);
      const el = Math.max(rect.width, rect.height);
      const t = lx / (el / 2); // -1 (B) .. 1 (A)
      if (Math.abs(t) < 0.16) return ["a", "b"];
      return t > 0 ? ["a"] : ["b"];
    },
    press,
    haptic,
  );
  return (
    <div className="ab hh-ab" {...handlers} aria-label="A / B">
      <div className={`ab-btn b ${active.includes("b") ? "pressed" : ""}`} />
      <div className={`ab-btn a ${active.includes("a") ? "pressed" : ""}`} />
      <span className="ab-label" style={{ left: "24%" }}>
        B
      </span>
      <span className="ab-label" style={{ left: "76%" }}>
        A
      </span>
    </div>
  );
};

type FaceButton = { button: PadButton; left: number; top: number };

/** Free-form face buttons (SNES diamond, Mega Drive A/B/C) with chords. */
const FacePad = ({
  layout,
  items,
  system,
  press,
  haptic,
}: {
  layout: "diamond" | "abc";
  items: FaceButton[];
  system: SystemDef;
  press: PressFn;
  haptic: () => void;
}) => {
  const size = layout === "diamond" ? 0.34 : 0.3; // button diameter / width
  const { active, handlers } = usePointerZone(
    (x, y, rect) => {
      const d = items
        .map((it) => ({
          b: it.button,
          dist: Math.hypot(
            x - (rect.left + (rect.width * it.left) / 100),
            y - (rect.top + (rect.height * it.top) / 100),
          ),
        }))
        .sort((p, q) => p.dist - q.dist);
      const px = rect.width * size;
      if (d[0].dist > px * 0.9) return [];
      // Pressing between two buttons presses both.
      return d
        .filter((p, i) => i === 0 || (p.dist < px * 0.72 && p.dist - d[0].dist < px * 0.28))
        .map((p) => p.b);
    },
    press,
    haptic,
  );
  return (
    <div className={`face face-${layout} hh-ab`} {...handlers} aria-label="Buttons">
      {items.map((it) => (
        <div
          key={it.button}
          className={`face-btn ${active.includes(it.button) ? "pressed" : ""}`}
          style={{
            left: `${it.left}%`,
            top: `${it.top}%`,
            width: `${size * 100}%`,
            color: system.labelColors?.[it.button],
          }}
        >
          {buttonLabel(system, it.button)}
        </div>
      ))}
    </div>
  );
};

const FaceButtons = ({
  system,
  press,
  haptic,
}: {
  system: SystemDef;
  press: PressFn;
  haptic: () => void;
}) => {
  if (system.face === "diamond")
    return (
      <FacePad
        layout="diamond"
        system={system}
        press={press}
        haptic={haptic}
        items={[
          { button: "x", left: 50, top: 19 },
          { button: "a", left: 81, top: 50 },
          { button: "b", left: 50, top: 81 },
          { button: "y", left: 19, top: 50 },
        ]}
      />
    );
  if (system.face === "abc")
    return (
      <FacePad
        layout="abc"
        system={system}
        press={press}
        haptic={haptic}
        items={[
          { button: "y", left: 17, top: 66 },
          { button: "b", left: 50, top: 50 },
          { button: "a", left: 83, top: 34 },
        ]}
      />
    );
  return <ABPad press={press} haptic={haptic} />;
};

const HoldButton = ({
  button,
  press,
  haptic,
  className,
  children,
}: {
  button: PadButton;
  press: PressFn;
  haptic: () => void;
  className: string;
  children?: React.ReactNode;
}) => {
  const { active, handlers } = usePointerZone(() => [button], press, haptic);
  return (
    <button
      type="button"
      className={`${className} ${active.length ? "pressed" : ""}`}
      {...handlers}
    >
      {children}
    </button>
  );
};

type Props = {
  theme: ShellTheme;
  vibration: boolean;
  running: boolean;
  loading: boolean;
  loadingText: string;
  attachScreen: (el: HTMLElement | null) => void;
  press: PressFn;
  onMenu: () => void;
  menuLabel: string;
  screenScale: number;
  system: SystemDef;
  quickButtons: boolean;
  busy: boolean;
  labels: { save: string; load: string; fastForward: string; rewind: string };
  fastForward: boolean;
  onQuickSave: () => void;
  onQuickLoad: () => void;
  onFastForward: () => void;
  /** Undefined when rewind is turned off. */
  onRewind?: () => void;
  canRewind: boolean;
};

export function Handheld({
  theme,
  vibration,
  running,
  loading,
  loadingText,
  attachScreen,
  press,
  onMenu,
  menuLabel,
  screenScale,
  system,
  quickButtons,
  busy,
  labels,
  fastForward,
  onQuickSave,
  onQuickLoad,
  onFastForward,
  onRewind,
  canRewind,
}: Props) {
  const haptic = useHaptics(vibration);
  return (
    <div
      className={`handheld shell-${theme}`}
      style={
        {
          "--screen-scale": screenScale,
          "--screen-aspect": system.aspect,
        } as React.CSSProperties
      }
    >
      <div className="hh-screen min-h-0">
        <div className="bezel">
          <div className="flex items-center gap-2 mb-1.5 text-[9px] font-semibold tracking-[0.18em] text-[var(--bezel-text)]">
            <span className={`led ${running ? "on" : ""}`} />
            <span className="power-label">POWER</span>
            <span className="flex-1 h-px bg-[var(--bezel-text)]/30" />
            {onRewind && (
              <button
                type="button"
                className="bezel-btn"
                disabled={loading || !canRewind}
                aria-label={labels.rewind}
                title={labels.rewind}
                onClick={() => {
                  haptic();
                  onRewind();
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>15s</span>
              </button>
            )}
            {quickButtons && (
              <>
                <button
                  type="button"
                  className="bezel-btn"
                  disabled={busy || loading}
                  aria-label={labels.save}
                  title={labels.save}
                  onClick={() => {
                    haptic();
                    onQuickSave();
                  }}
                >
                  <Save className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className="bezel-btn"
                  disabled={busy || loading}
                  aria-label={labels.load}
                  title={labels.load}
                  onClick={() => {
                    haptic();
                    onQuickLoad();
                  }}
                >
                  <FolderDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className={`bezel-btn ${fastForward ? "active" : ""}`}
                  disabled={loading}
                  aria-label={labels.fastForward}
                  aria-pressed={fastForward}
                  title={labels.fastForward}
                  onClick={() => {
                    haptic();
                    onFastForward();
                  }}
                >
                  <FastForward className="h-3.5 w-3.5" />
                  {fastForward && <span>3x</span>}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onMenu}
              className="pointer-events-auto -my-1 flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1 text-[10px] tracking-wider text-[var(--bezel-text)] active:bg-black/50"
              aria-label={menuLabel}
            >
              <Menu className="h-3 w-3" />
              {menuLabel.toUpperCase()}
            </button>
          </div>
          <div className="bezel-screen mx-auto">
            <div ref={attachScreen} className="absolute inset-0" />
            {loading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black text-white/80">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                <span className="text-xs font-medium">{loadingText}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="hh-brand flex items-baseline justify-start gap-2 px-2 pt-1.5">
        <span className="brand-text text-xl">EmulaGBA</span>
        <span className="text-[9px] font-bold tracking-[0.3em] opacity-60">
          {system.short}
        </span>
      </div>

      {/* Portrait: one flexible block right below the screen. Landscape: dissolved into the grid. */}
      <div className="hh-controls">
        <DPad press={press} haptic={haptic} />
        <div className="hh-right">
          {system.shoulders && (
            <div className={`hh-lr ${system.shoulders2 ? "dual" : ""}`}>
              {(["l", "r"] as const).map((side) => (
                <div key={side} className={`hh-${side} shoulder-group`}>
                  {system.shoulders2 && (
                    <HoldButton
                      button={side === "l" ? "l2" : "r2"}
                      press={press}
                      haptic={haptic}
                      className="shoulder small"
                    >
                      {buttonLabel(system, side === "l" ? "l2" : "r2")}
                    </HoldButton>
                  )}
                  <HoldButton button={side} press={press} haptic={haptic} className="shoulder">
                    {buttonLabel(system, side)}
                  </HoldButton>
                </div>
              ))}
            </div>
          )}
          <FaceButtons system={system} press={press} haptic={haptic} />
        </div>
      </div>

      <div className="hh-sys flex items-end justify-center gap-6 pb-2 landscape:justify-start landscape:pl-6 landscape:gap-5">
        {system.select && (
          <div className="pill-wrap">
            <HoldButton button="select" press={press} haptic={haptic} className="pill" />
            <span className="pill-label">SELECT</span>
          </div>
        )}
        <div className="pill-wrap">
          <HoldButton button="start" press={press} haptic={haptic} className="pill" />
          <span className="pill-label">START</span>
        </div>
        <div className="speaker ml-auto mr-2 landscape:hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
      </div>

    </div>
  );
}
