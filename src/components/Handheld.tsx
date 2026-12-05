import { Menu } from "lucide-react";
import React, { useCallback, useRef, useState } from "react";
import type { GbaButton } from "../lib/keys";

export type ShellTheme = "classic" | "purple" | "teal" | "black" | "clear";
export const SHELL_THEMES: { id: ShellTheme; color: string }[] = [
  { id: "classic", color: "#d6d2ca" },
  { id: "purple", color: "#5b3fb0" },
  { id: "teal", color: "#1fa699" },
  { id: "black", color: "#232428" },
  { id: "clear", color: "rgba(214,226,240,0.6)" },
];

type PressFn = (button: GbaButton, down: boolean) => void;

const useHaptics = (enabled: boolean) =>
  useCallback(() => {
    if (enabled) navigator.vibrate?.(8);
  }, [enabled]);

/**
 * Tracks pointers inside a zone and maps each to a set of buttons.
 * Lets the player slide a finger between directions / buttons.
 */
function usePointerZone(
  resolve: (x: number, y: number, rect: DOMRect) => GbaButton[],
  press: PressFn,
  haptic: () => void,
) {
  const pointers = useRef(new Map<number, GbaButton[]>());
  const [active, setActive] = useState<GbaButton[]>([]);

  const activeRef = useRef<GbaButton[]>([]);

  const sync = () => {
    const now = new Set<GbaButton>();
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
      const dirs: GbaButton[] = [];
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
  const arrow = (b: GbaButton, left: string, top: string) => (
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

const HoldButton = ({
  button,
  press,
  haptic,
  className,
  children,
}: {
  button: GbaButton;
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
}: Props) {
  const haptic = useHaptics(vibration);
  return (
    <div
      className={`handheld shell-${theme}`}
      style={{ "--screen-scale": screenScale } as React.CSSProperties}
    >
      <div className="hh-lr">
        <HoldButton button="l" press={press} haptic={haptic} className="shoulder hh-l">
          L
        </HoldButton>
        <HoldButton button="r" press={press} haptic={haptic} className="shoulder hh-r">
          R
        </HoldButton>
      </div>

      <div className="hh-screen mt-1 landscape:mt-0 min-h-0">
        <div className="bezel">
          <div className="flex items-center gap-2 mb-2 text-[9px] font-semibold tracking-[0.18em] text-[var(--bezel-text)]">
            <span className={`led ${running ? "on" : ""}`} />
            <span>POWER</span>
            <span className="flex-1 h-px bg-[var(--bezel-text)]/30" />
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

      <div className="hh-brand flex items-baseline justify-start gap-2 px-2 pt-2">
        <span className="brand-text text-xl">EmulaGBA</span>
        <span className="text-[9px] font-bold tracking-[0.3em] opacity-60">
          POCKET
        </span>
      </div>

      <DPad press={press} haptic={haptic} />
      <ABPad press={press} haptic={haptic} />

      <div className="hh-sys flex items-end justify-center gap-6 pb-2 landscape:justify-start landscape:pl-6 landscape:gap-5">
        <div className="pill-wrap">
          <HoldButton button="select" press={press} haptic={haptic} className="pill" />
          <span className="pill-label">SELECT</span>
        </div>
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
