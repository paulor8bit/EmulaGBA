import {
  ChevronDown,
  Cloud,
  HelpCircle,
  FolderOpen,
  Gamepad2,
  History,
  LogOut,
  Play,
  RefreshCw,
  Save,
  Search,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { Strings } from "../i18n";
import type { DropboxEntry } from "../lib/dropbox";
import {
  ROM_ACCEPT,
  SYSTEMS,
  type SystemId,
  stripExtension,
  systemForCloudFile as systemForFile,
} from "../lib/systems";

export const cleanTitle = (name: string) =>
  name
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/[([][^)\]]*[)\]]/g, "")
    .replace(/[_.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || name;

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

const Cover = ({ name }: { name: string }) => {
  const title = cleanTitle(name);
  const h = hash(title);
  const hue = h % 360;
  const hue2 = (hue + 40 + ((h >> 8) % 80)) % 360;
  const initials = title
    .split(" ")
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  return (
    <div
      className="relative aspect-[3/2] w-full overflow-hidden rounded-xl"
      style={{
        background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${hue2} 75% 35%))`,
      }}
    >
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.15) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.15) 1px, transparent 1px)",
          backgroundSize: "12px 12px",
        }}
      />
      <span className="absolute inset-0 flex items-center justify-center font-display text-4xl font-bold text-white/90 drop-shadow-lg">
        {initials || "?"}
      </span>
    </div>
  );
};

const DropboxHelp = ({ t, open }: { t: Strings; open: boolean }) => (
  <details open={open} className="glass group rounded-2xl text-sm text-zinc-300">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold text-white [&::-webkit-details-marker]:hidden">
      <HelpCircle className="h-4 w-4 text-indigo-300" />
      {t.helpTitle}
      <ChevronDown className="ml-auto h-4 w-4 text-zinc-500 transition group-open:rotate-180" />
    </summary>
    <div className="space-y-4 px-4 pb-4">
      <ol className="space-y-2">
        {t.helpSteps.map((step, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/25 text-[11px] font-bold text-indigo-200">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="rounded-xl bg-black/30 px-3 py-2.5 font-mono text-xs leading-relaxed text-zinc-400">
        Dropbox/
        <br />
        └ {t.helpAppsFolder}/
        <br />
        &nbsp;&nbsp;└ {t.helpAppFolder}/
        <br />
        &nbsp;&nbsp;&nbsp;&nbsp;├ Pokemon Sapphire.gba
        <br />
        &nbsp;&nbsp;&nbsp;&nbsp;├ Pokemon Sapphire.srm
        <br />
        &nbsp;&nbsp;&nbsp;&nbsp;└ SNES/Super Jogo.sfc
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {t.helpFormats}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SYSTEMS.filter((sys) => !sys.localOnly).map((sys) => (
            <span
              key={sys.id}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1 text-xs"
            >
              <span
                className="rounded px-1 text-[10px] font-bold text-white"
                style={{ background: sys.color }}
              >
                {sys.short}
              </span>
              {sys.extensions.map((e) => `.${e}`).join(" ")}
            </span>
          ))}
        </div>
      </div>
      <p className="text-zinc-400">{t.helpSaves}</p>
      <p className="text-zinc-400">{t.helpPs1}</p>
    </div>
  </details>
);

type Props = {
  t: Strings;
  connected: boolean;
  configured: boolean;
  files: DropboxEntry[];
  loadingFiles: boolean;
  recent: Record<string, number>;
  onConnect: () => void;
  onDisconnect: () => void;
  onRefresh: () => void;
  onPlay: (file: DropboxEntry) => void;
  onPlayLocal: (files: File[]) => void;
};

export function Library({
  t,
  connected,
  configured,
  files,
  loadingFiles,
  recent,
  onConnect,
  onDisconnect,
  onRefresh,
  onPlay,
  onPlayLocal,
}: Props) {
  const [query, setQuery] = useState("");
  const [systemFilter, setSystemFilter] = useState<SystemId | "all">("all");
  const fileInput = useRef<HTMLInputElement>(null);

  const { roms, withSave } = useMemo(() => {
    const states = new Set(
      files
        .filter((f) => /\.(state|srm)$/i.test(f.name))
        .map((f) => f.path_lower.replace(/\.(state|srm)$/i, "")),
    );
    const roms = files
      .filter((f) => systemForFile(f.name))
      .sort(
        (a, b) =>
          (recent[b.name] ?? 0) - (recent[a.name] ?? 0) ||
          cleanTitle(a.name).localeCompare(cleanTitle(b.name)),
      );
    const withSave = new Set(
      roms
        .filter((r) => states.has(stripExtension(r.path_lower)))
        .map((r) => r.id),
    );
    return { roms, withSave };
  }, [files, recent]);

  const presentSystems = SYSTEMS.filter((sys) =>
    roms.some((r) => systemForFile(r.name)?.id === sys.id),
  );
  const filtered = roms.filter(
    (r) =>
      (systemFilter === "all" || systemForFile(r.name)?.id === systemFilter) &&
      (!query || cleanTitle(r.name).toLowerCase().includes(query.toLowerCase())),
  );

  const localButton = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept={ROM_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length) onPlayLocal(picked);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-5 py-3 font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/10"
      >
        <FolderOpen className="h-4 w-4" />
        {t.playLocal}
      </button>
    </>
  );

  if (!connected) {
    return (
      <div className="pop-in mx-auto flex max-w-xl flex-col items-center gap-10 pt-10 text-center sm:pt-20">
        <div className="relative">
          <div className="absolute inset-0 rounded-[2rem] bg-indigo-500 blur-2xl opacity-40" />
          <div className="relative flex h-24 w-24 items-center justify-center rounded-[2rem] bg-gradient-to-br from-indigo-400 to-fuchsia-500 shadow-2xl">
            <Gamepad2 className="h-12 w-12 text-white" strokeWidth={1.75} />
          </div>
        </div>
        <div className="space-y-4">
          <h1 className="font-display text-4xl font-bold tracking-tight text-white sm:text-6xl">
            {t.tagline}
          </h1>
          <p className="mx-auto max-w-md text-lg text-zinc-400">{t.subtitle}</p>
        </div>
        <div className="flex w-full max-w-sm flex-col gap-3">
          <button
            type="button"
            onClick={onConnect}
            disabled={!configured}
            className="flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3.5 font-semibold text-zinc-900 shadow-xl shadow-indigo-500/20 transition hover:scale-[1.02] hover:bg-zinc-100 disabled:opacity-40 disabled:hover:scale-100"
          >
            <Cloud className="h-5 w-5" />
            {t.connectButton}
          </button>
          {localButton}
          <p className="text-xs text-zinc-500">
            {configured ? t.playLocalHint : t.notConfigured}
          </p>
          <p className="text-xs text-zinc-500">{t.ps1Hint}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="pop-in space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-indigo-300">
            {roms.length} ROM{roms.length === 1 ? "" : "s"}
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {t.library}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="glass flex flex-1 items-center gap-2 rounded-xl px-3 sm:w-64 sm:flex-none">
            <Search className="h-4 w-4 text-zinc-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.search}
              className="w-full bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-zinc-500"
            />
          </div>
          <button
            type="button"
            onClick={onRefresh}
            title={t.refresh}
            className="glass rounded-xl p-2.5 text-zinc-300 hover:text-white"
          >
            <RefreshCw className={`h-5 w-5 ${loadingFiles ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            title={t.playLocal}
            className="glass rounded-xl p-2.5 text-zinc-300 hover:text-white"
          >
            <FolderOpen className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onDisconnect}
            title={t.disconnect}
            className="glass rounded-xl p-2.5 text-zinc-300 hover:text-red-400"
          >
            <LogOut className="h-5 w-5" />
          </button>
          <div className="hidden">{localButton}</div>
        </div>
      </div>

      {presentSystems.length > 1 && (
        <div className="-mt-2 flex flex-wrap gap-2">
          {[{ id: "all" as const, short: t.all, color: "#ffffff" }, ...presentSystems].map(
            (sys) => (
              <button
                key={sys.id}
                type="button"
                onClick={() => setSystemFilter(sys.id)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  systemFilter === sys.id
                    ? "border-white bg-white text-zinc-900"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25"
                }`}
              >
                {sys.short}
              </button>
            ),
          )}
        </div>
      )}

      {loadingFiles && roms.length === 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="glass animate-pulse rounded-2xl p-2">
              <div className="aspect-[3/2] rounded-xl bg-white/5" />
              <div className="m-2 h-4 w-2/3 rounded bg-white/5" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center text-zinc-400">
          {roms.length === 0 ? t.noFiles : t.noResults}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {filtered.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => onPlay(file)}
              className="glass group relative rounded-2xl p-2 text-left transition duration-200 hover:-translate-y-1 hover:border-white/20 hover:shadow-2xl hover:shadow-indigo-500/10"
            >
              <div className="relative">
                <Cover name={file.name} />
                <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40 opacity-0 transition group-hover:opacity-100">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-zinc-900 shadow-xl">
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  </span>
                </div>
                {(() => {
                  const sys = systemForFile(file.name);
                  return sys ? (
                    <span
                      className="absolute right-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow"
                      style={{ background: sys.color }}
                    >
                      {sys.short}
                    </span>
                  ) : null;
                })()}
                <div className="absolute left-2 top-2 flex gap-1">
                  {recent[file.name] && (
                    <span className="flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                      <History className="h-3 w-3" />
                    </span>
                  )}
                  {withSave.has(file.id) && (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-500/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
                      <Save className="h-3 w-3" />
                      {t.hasSave}
                    </span>
                  )}
                </div>
              </div>
              <div className="px-1.5 pb-1 pt-2.5">
                <p className="truncate text-sm font-semibold text-white">
                  {cleanTitle(file.name)}
                </p>
                <p className="truncate text-xs text-zinc-500">{file.name}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {!loadingFiles && <DropboxHelp t={t} open={roms.length === 0} />}
    </div>
  );
}
