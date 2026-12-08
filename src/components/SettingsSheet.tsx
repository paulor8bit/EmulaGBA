import { Cpu, Keyboard, Maximize, Monitor, Palette, RotateCcw, Smartphone, Sparkles, X } from "lucide-react";
import { localDelete, localGet, localSet } from "../lib/localStore";

export const ScreenSizeSlider = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) => (
  <label className="flex items-center gap-4 rounded-xl bg-white/5 px-4 py-3 text-sm">
    <span className="shrink-0 text-zinc-300">{label}</span>
    <input
      type="range"
      min={60}
      max={100}
      step={5}
      value={Math.round(value * 100)}
      onChange={(e) => onChange(Number(e.target.value) / 100)}
      className="w-full accent-indigo-500"
    />
    <span className="w-10 shrink-0 text-right font-mono text-xs text-zinc-400">
      {Math.round(value * 100)}%
    </span>
  </label>
);
import { useEffect, useState, type MutableRefObject, type ReactNode } from "react";
import type { Lang, Strings } from "../i18n";
import {
  DEFAULT_BINDINGS,
  PAD_BUTTONS,
  type PadButton,
  type KeyBindings,
  prettyKey,
} from "../lib/keys";
import { SHELL_THEMES, type ShellTheme } from "./Handheld";

export type DeviceMode = "auto" | "pc" | "mobile";

export type Settings = {
  deviceMode: DeviceMode;
  shell: ShellTheme;
  vibration: boolean;
  /** Screen size multiplier, 0.6 – 1. */
  screenScale: number;
  /** Save / Load / Fast-forward bar on the handheld. */
  quickButtons: boolean;
  /** In-memory rewind snapshots and the "back 15 s" button. */
  rewind: boolean;
  /** PC: the game fills the browser window. */
  desktopFill: boolean;
};

type Props = {
  t: Strings;
  lang: Lang;
  setLang: (l: Lang) => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  bindings: KeyBindings;
  setBindings: (b: KeyBindings) => void;
  keyCaptureRef: MutableRefObject<((e: KeyboardEvent) => void) | null>;
  onClose: () => void;
};

const Segmented = <T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string; icon?: ReactNode }[];
  onChange: (v: T) => void;
}) => (
  <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-white/5 p-1">
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        onClick={() => onChange(o.id)}
        className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
          value === o.id
            ? "bg-white text-zinc-900 shadow"
            : "text-zinc-400 hover:text-white"
        }`}
      >
        {o.icon}
        {o.label}
      </button>
    ))}
  </div>
);

const Section = ({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) => (
  <section className="space-y-3">
    <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
      {icon}
      {title}
    </h3>
    {children}
  </section>
);

export function SettingsSheet({
  t,
  lang,
  setLang,
  settings,
  setSettings,
  bindings,
  setBindings,
  keyCaptureRef,
  onClose,
}: Props) {
  const [editing, setEditing] = useState<PadButton | null>(null);
  const [biosName, setBiosName] = useState<string | null>(null);

  useEffect(() => {
    localGet("bios:ps1")
      .then((b) => setBiosName(b instanceof File ? b.name : b ? "bios.bin" : null))
      .catch(() => setBiosName(null));
  }, []);

  useEffect(() => {
    if (!editing) {
      keyCaptureRef.current = null;
      return;
    }
    keyCaptureRef.current = (e) => {
      if (e.code === "Escape" || !e.code) {
        setEditing(null);
        return;
      }
      // If the key is already used by another button, swap them.
      const next = { ...bindings };
      const other = PAD_BUTTONS.find(
        (b) => b !== editing && bindings[b] === e.code,
      );
      if (other) next[other] = bindings[editing];
      next[editing] = e.code;
      setBindings(next);
      setEditing(null);
    };
    return () => {
      keyCaptureRef.current = null;
    };
  }, [editing, bindings, setBindings, keyCaptureRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !keyCaptureRef.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, keyCaptureRef]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="glass slide-up flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-zinc-950/80">
        <div className="flex items-center justify-between border-b border-white/5 px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-white">
            {t.settings}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-zinc-400 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-7 overflow-y-auto px-6 py-6">
          <Section icon={<Monitor className="h-3.5 w-3.5" />} title={t.deviceMode}>
            <Segmented
              value={settings.deviceMode}
              onChange={(deviceMode) => setSettings({ ...settings, deviceMode })}
              options={[
                { id: "auto", label: t.auto, icon: <Sparkles className="h-4 w-4" /> },
                { id: "pc", label: t.pc, icon: <Monitor className="h-4 w-4" /> },
                { id: "mobile", label: t.mobile, icon: <Smartphone className="h-4 w-4" /> },
              ]}
            />
          </Section>

          <Section icon={<Maximize className="h-3.5 w-3.5" />} title={t.screenSize}>
            <ScreenSizeSlider
              label={t.screenSizeLabel}
              value={settings.screenScale}
              onChange={(screenScale) => setSettings({ ...settings, screenScale })}
            />
          </Section>

          <Section icon={<Palette className="h-3.5 w-3.5" />} title={t.shell}>
            <div className="flex flex-wrap gap-3">
              {SHELL_THEMES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSettings({ ...settings, shell: s.id })}
                  className={`group flex flex-col items-center gap-1.5 text-xs ${
                    settings.shell === s.id ? "text-white" : "text-zinc-500"
                  }`}
                >
                  <span
                    className={`h-11 w-11 rounded-2xl border transition-all ${
                      settings.shell === s.id
                        ? "scale-110 border-white ring-2 ring-indigo-400/60"
                        : "border-white/15 group-hover:scale-105"
                    }`}
                    style={{ background: s.color }}
                  />
                  {t.shells[s.id]}
                </button>
              ))}
            </div>
            <label className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-3 text-sm">
              {t.vibration}
              <input
                type="checkbox"
                checked={settings.vibration}
                onChange={(e) =>
                  setSettings({ ...settings, vibration: e.target.checked })
                }
                className="h-5 w-5 accent-indigo-500"
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl bg-white/5 px-4 py-3 text-sm">
              <span>
                {t.quickButtons}
                <span className="block text-xs text-zinc-500">{t.quickButtonsHint}</span>
              </span>
              <input
                type="checkbox"
                checked={settings.quickButtons}
                onChange={(e) =>
                  setSettings({ ...settings, quickButtons: e.target.checked })
                }
                className="h-5 w-5 shrink-0 accent-indigo-500"
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl bg-white/5 px-4 py-3 text-sm">
              <span>
                {t.rewindSetting}
                <span className="block text-xs text-zinc-500">{t.rewindHint}</span>
              </span>
              <input
                type="checkbox"
                checked={settings.rewind}
                onChange={(e) => setSettings({ ...settings, rewind: e.target.checked })}
                className="h-5 w-5 shrink-0 accent-indigo-500"
              />
            </label>
          </Section>

          <Section icon={<Keyboard className="h-3.5 w-3.5" />} title={t.controls}>
            <p className="text-sm text-zinc-400">{t.controlsHint}</p>
            <div className="grid grid-cols-2 gap-2">
              {PAD_BUTTONS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setEditing(editing === b ? null : b)}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm transition-all ${
                    editing === b
                      ? "border-indigo-400 bg-indigo-500/15"
                      : "border-white/5 bg-white/5 hover:border-white/15"
                  }`}
                >
                  <span className="text-zinc-300">{t.buttons[b]}</span>
                  <kbd
                    className={`min-w-10 rounded-md px-2 py-1 text-center font-mono text-xs ${
                      editing === b
                        ? "animate-pulse bg-indigo-500 text-white"
                        : "bg-zinc-800 text-zinc-100 shadow-[inset_0_-2px_0_rgba(0,0,0,0.4)]"
                    }`}
                  >
                    {editing === b ? t.pressKey : prettyKey(bindings[b])}
                  </kbd>
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-500">{t.mdHint}</p>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">{t.gamepadHint}</span>
              <button
                type="button"
                onClick={() => setBindings({ ...DEFAULT_BINDINGS })}
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-400 hover:bg-white/5 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.resetDefaults}
              </button>
            </div>
          </Section>

          <Section icon={<Cpu className="h-3.5 w-3.5" />} title={t.ps1Bios}>
            <p className="text-sm text-zinc-400">{t.ps1BiosHint}</p>
            <div className="flex items-center gap-2 rounded-xl bg-white/5 px-4 py-3 text-sm">
              <span className="flex-1 truncate font-mono text-xs text-zinc-300">
                {biosName ?? t.noBios}
              </span>
              <label className="cursor-pointer rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20">
                {t.chooseBios}
                <input
                  type="file"
                  accept=".bin"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    await localSet("bios:ps1", f);
                    setBiosName(f.name);
                  }}
                />
              </label>
              {biosName && (
                <button
                  type="button"
                  onClick={async () => {
                    await localDelete("bios:ps1");
                    setBiosName(null);
                  }}
                  className="rounded-lg px-2 py-1.5 text-xs text-zinc-400 hover:text-red-400"
                >
                  {t.removeBios}
                </button>
              )}
            </div>
          </Section>

          <Section icon={<span className="text-[11px]">🌐</span>} title={t.language}>
            <Segmented
              value={lang}
              onChange={setLang}
              options={[
                { id: "pt", label: "Português" },
                { id: "en", label: "English" },
              ]}
            />
          </Section>
        </div>

        <div className="border-t border-white/5 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-white py-3 font-semibold text-zinc-900 transition hover:bg-zinc-200"
          >
            {t.done}
          </button>
        </div>
      </div>
    </div>
  );
}
