import {
  ArrowLeft,
  Download,
  Expand,
  Shrink,
  FastForward,
  RotateCcw,
  Maximize2,
  Play,
  Settings,
  Upload,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Strings } from "../i18n";
import { ScreenSizeSlider } from "./SettingsSheet";
import { type KeyBindings, prettyKey } from "../lib/keys";
import { type SystemDef, type SystemId, systemById } from "../lib/systems";

type Actions = {
  onSave: () => void;
  onLoad: () => void;
  onQuit: () => void;
  onSettings: () => void;
  onFullscreen: () => void;
  onFastForward: () => void;
  fastForward: boolean;
  /** Undefined when rewind is turned off. */
  onRewind?: () => void;
  canRewind: boolean;
};

type DesktopProps = Actions & {
  t: Strings;
  /** Game fills the browser window (without going fullscreen). */
  fill: boolean;
  onToggleFill: () => void;
  screenScale: number;
  system: SystemDef;
  title: string;
  busy: boolean;
  loading: boolean;
  bindings: KeyBindings;
  attachScreen: (el: HTMLElement | null) => void;
};

const ToolButton = ({
  onClick,
  icon,
  label,
  disabled,
  accent,
}: {
  onClick: () => void;
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  accent?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition disabled:opacity-40 ${
      accent
        ? "bg-white text-zinc-900 hover:bg-zinc-200"
        : "text-zinc-300 hover:bg-white/10 hover:text-white"
    }`}
  >
    {icon}
    <span className="hidden md:inline">{label}</span>
  </button>
);

export function DesktopPlayer({
  t,
  title,
  busy,
  loading,
  bindings,
  attachScreen,
  screenScale,
  system,
  onSave,
  onLoad,
  onQuit,
  onSettings,
  onFullscreen,
  onFastForward,
  fastForward,
  onRewind,
  canRewind,
  fill,
  onToggleFill,
}: DesktopProps) {
  // Toolbar ~52px + gaps; normal mode also leaves room for the header and key hints.
  const frameWidth = fill
    ? `calc(${screenScale} * min(100vw - 16px, (100dvh - 72px) * ${system.aspect}))`
    : `calc(${screenScale} * min(100%, (100dvh - 200px) * ${system.aspect}))`;
  return (
    <div
      className={
        fill
          ? "fixed inset-0 z-40 flex flex-col items-center gap-2 bg-black p-2"
          : "pop-in flex flex-col items-center gap-4"
      }
    >
      <div className="glass flex w-full items-center gap-2 rounded-2xl p-1.5">
        <ToolButton onClick={onQuit} icon={<ArrowLeft className="h-4 w-4" />} label={t.stop} />
        <div className="min-w-0 flex-1 px-2 text-center">
          <p className="truncate font-display font-semibold text-white">{title}</p>
        </div>
        <ToolButton
          onClick={onLoad}
          disabled={busy || loading}
          icon={<Download className="h-4 w-4" />}
          label={t.loadState}
        />
        <ToolButton
          onClick={onSave}
          disabled={busy || loading}
          accent
          icon={<Upload className="h-4 w-4" />}
          label={t.saveState}
        />
        {onRewind && (
          <ToolButton
            onClick={onRewind}
            disabled={loading || !canRewind}
            icon={<RotateCcw className="h-4 w-4" />}
            label={t.rewind}
          />
        )}
        <ToolButton
          onClick={onFastForward}
          disabled={loading}
          accent={fastForward}
          icon={<FastForward className="h-4 w-4" />}
          label={fastForward ? t.fastForwardOn : t.fastForward}
        />
        <ToolButton
          onClick={onToggleFill}
          accent={fill}
          icon={fill ? <Shrink className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
          label={fill ? t.normalSize : t.fillScreen}
        />
        <ToolButton onClick={onFullscreen} icon={<Maximize2 className="h-4 w-4" />} label={t.fullscreen} />
        <ToolButton onClick={onSettings} icon={<Settings className="h-4 w-4" />} label={t.settings} />
      </div>

      <div className={`relative w-full ${fill ? "flex min-h-0 flex-1 items-center" : ""}`}>
        {!fill && (
          <div className="absolute -inset-6 rounded-[3rem] bg-gradient-to-br from-indigo-500/25 via-fuchsia-500/10 to-transparent blur-3xl" />
        )}
        <div
          id="game-frame"
          className="relative mx-auto overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl ring-1 ring-black"
          style={{ aspectRatio: String(system.aspect), width: frameWidth }}
        >
          <div ref={attachScreen} className="absolute inset-0" />
          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-indigo-400" />
              <span className="text-sm text-zinc-400">{t.loadingGame}</span>
            </div>
          )}
        </div>
      </div>

      <div
        className={`flex max-w-5xl flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-zinc-500 ${
          fill ? "hidden" : ""
        }`}
      >
        <span className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: system.color }}>
          {system.short}
        </span>
        {system.buttons.map((b) => (
          <span key={b} className="flex items-center gap-1.5">
            <kbd className="rounded-md bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 shadow-[inset_0_-2px_0_rgba(0,0,0,0.4)]">
              {prettyKey(bindings[b])}
            </kbd>
            {system.labels?.[b] ?? t.buttons[b]}
          </span>
        ))}
      </div>
    </div>
  );
}

type MenuProps = Actions & {
  t: Strings;
  title: string;
  busy: boolean;
  onResume: () => void;
  screenScale: number;
  onScreenScale: (v: number) => void;
};

export function MobileMenu({
  t,
  title,
  busy,
  onResume,
  onSave,
  onLoad,
  onQuit,
  onSettings,
  onFullscreen,
  screenScale,
  onScreenScale,
}: MenuProps) {
  const item =
    "flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/5 py-4 text-sm font-medium text-zinc-200 active:bg-white/15 disabled:opacity-40";
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
      onPointerDown={(e) => e.target === e.currentTarget && onResume()}
    >
      <div className="slide-up w-full max-w-lg rounded-t-3xl border-t border-white/10 bg-zinc-950/95 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
        <div className="mb-4 flex items-center justify-between">
          <p className="truncate font-display text-lg font-semibold">{title}</p>
          <button type="button" onClick={onResume} className="rounded-full p-2 text-zinc-400 active:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        <button
          type="button"
          onClick={onResume}
          className="mb-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-4 font-semibold text-zinc-900 active:bg-zinc-200"
        >
          <Play className="h-5 w-5 fill-current" />
          {t.resume}
        </button>
        <div className="mb-3">
          <ScreenSizeSlider label={t.screenSizeLabel} value={screenScale} onChange={onScreenScale} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className={item} onClick={onSave} disabled={busy}>
            <Upload className="h-5 w-5" />
            {t.saveState}
          </button>
          <button type="button" className={item} onClick={onLoad} disabled={busy}>
            <Download className="h-5 w-5" />
            {t.loadState}
          </button>
          <button type="button" className={item} onClick={onFullscreen}>
            <Maximize2 className="h-5 w-5" />
            {t.fullscreen}
          </button>
          <button type="button" className={item} onClick={onSettings}>
            <Settings className="h-5 w-5" />
            {t.settings}
          </button>
          <button
            type="button"
            className={`${item} col-span-2 text-red-300`}
            onClick={onQuit}
            disabled={busy}
          >
            <ArrowLeft className="h-5 w-5" />
            {t.stop}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Asks which console a lone .bin belongs to. */
export function BinChoiceDialog({
  t,
  fileName,
  guess,
  onChoose,
  onCancel,
}: {
  t: Strings;
  fileName: string;
  guess: SystemId | null;
  onChoose: (id: SystemId) => void;
  onCancel: () => void;
}) {
  const options: SystemId[] = guess === "megadrive" ? ["megadrive", "ps1"] : ["ps1", "megadrive"];
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      onPointerDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="slide-up w-full max-w-sm rounded-3xl border border-white/10 bg-zinc-950/95 p-5 text-white shadow-2xl">
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">{t.binQuestion}</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.cancel}
            className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-4 truncate text-sm text-zinc-500">{fileName}</p>
        <div className="grid gap-2">
          {options.map((id) => {
            const sys = systemById(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChoose(id)}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition active:scale-[0.99] ${
                  guess === id
                    ? "border-indigo-400/60 bg-indigo-500/15"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
              >
                <span
                  className="rounded-md px-1.5 py-0.5 text-[11px] font-bold"
                  style={{ background: sys.color }}
                >
                  {sys.short}
                </span>
                <span className="flex-1 font-medium">{sys.name}</span>
                {guess === id && (
                  <span className="text-xs font-semibold text-indigo-300">{t.likely}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
