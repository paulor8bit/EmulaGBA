import { Gamepad2, Settings as SettingsIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Handheld } from "./components/Handheld";
import { cleanTitle, Library } from "./components/Library";
import { BinChoiceDialog, DesktopPlayer, MobileMenu } from "./components/PlayerChrome";
import {
  type Settings,
  SettingsSheet,
} from "./components/SettingsSheet";
import { Toasts, useToasts } from "./components/Toasts";
import { useEmulator } from "./hooks/useEmulator";
import { detectLang, type Lang, translations } from "./i18n";
import * as dropbox from "./lib/dropbox";
import { type KeyBindings, loadBindings, loadKeyboardLayout, saveBindings } from "./lib/keys";
import { localGet, localSet } from "./lib/localStore";
import { isCoverImage, prepareCoverImage, seedCustomCover } from "./lib/covers";
import {
  type SystemDef,
  type SystemId,
  guessBinSystem,
  resolvePickedFiles,
  stripExtension,
  systemById,
  systemForFile,
} from "./lib/systems";

type Session =
  | { source: "dropbox"; romName: string; romPath: string; basePath: string }
  | {
      source: "local";
      romName: string;
      files: File[];
      cloudBase: string;
      /** Console picked by the player (a .bin can be Mega Drive or PlayStation). */
      systemId?: SystemId;
    };

const sessionSystem = (s: Session): SystemDef | null =>
  s.source === "local" && s.systemId ? systemById(s.systemId) : systemForFile(s.romName);

type SaveKind = "state" | "srm";

const loadSettings = (): Settings => {
  const defaults: Settings = {
    deviceMode: "auto",
    shell: "purple",
    vibration: true,
    screenScale: 1,
    quickButtons: true,
    rewind: true,
    desktopFill: false,
  };
  try {
    const raw = localStorage.getItem("gba_settings");
    if (raw) return { ...defaults, ...JSON.parse(raw) };
    const legacyMode = localStorage.getItem("gba_device_mode");
    if (legacyMode === "pc" || legacyMode === "mobile")
      return { ...defaults, deviceMode: legacyMode };
  } catch {
    /* ignore corrupted settings */
  }
  return defaults;
};

const loadRecent = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem("gba_recent") || "{}");
  } catch {
    return {};
  }
};

const useCoarsePointer = () => {
  const query = "(pointer: coarse)";
  const [coarse, setCoarse] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setCoarse(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return coarse;
};

const toggleFullscreen = (el: Element | null) => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else el?.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
};

export default function App() {
  const [lang, setLangState] = useState<Lang>(detectLang);
  const t = translations[lang];
  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("gba_lang", l);
  };

  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const setSettings = (s: Settings) => {
    setSettingsState(s);
    localStorage.setItem("gba_settings", JSON.stringify(s));
  };

  const [bindings, setBindingsState] = useState<KeyBindings>(loadBindings);
  const setBindings = useCallback((b: KeyBindings) => {
    setBindingsState(b);
    saveBindings(b);
  }, []);

  const emu = useEmulator(bindings, settings.rewind);
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem("gba_favorites") ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const toggleFavorite = useCallback((path: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      localStorage.setItem("gba_favorites", JSON.stringify([...next]));
      return next;
    });
  }, []);
  const { toasts, show } = useToasts();

  const [connected, setConnected] = useState(dropbox.isLoggedIn);
  const [files, setFiles] = useState<dropbox.DropboxEntry[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [recent, setRecent] = useState(loadRecent);

  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const coarse = useCoarsePointer();
  const mobile =
    settings.deviceMode === "mobile" ||
    (settings.deviceMode === "auto" && coarse);

  useEffect(() => {
    loadKeyboardLayout();
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
  }, [lang]);

  /* ----------------------------- error handling ---------------------------- */

  const reportError = useCallback(
    (err: unknown, fallback: string) => {
      console.error(err);
      if (err instanceof dropbox.DropboxError) {
        if (err.kind === "auth" && err.status === 401) {
          setConnected(false);
          setFiles([]);
          show(t.sessionExpired, "error");
          return;
        }
        if (err.kind === "scope") {
          show(t.missingScope, "error");
          return;
        }
      }
      show(fallback, "error");
    },
    [show, t],
  );

  /* ------------------------------- dropbox --------------------------------- */

  const refreshFiles = useCallback(async () => {
    if (!dropbox.isLoggedIn()) return;
    setLoadingFiles(true);
    try {
      setFiles(await dropbox.listFiles());
    } catch (err) {
      reportError(err, t.fetchFailed);
    } finally {
      setLoadingFiles(false);
    }
  }, [reportError, t.fetchFailed]);

  useEffect(() => {
    dropbox
      .handleRedirectCallback()
      .then((loggedIn) => {
        if (loggedIn) setConnected(true);
      })
      .catch((err) => show(`${t.authFailed}: ${err.message}`, "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (connected) refreshFiles();
  }, [connected, refreshFiles]);

  const handleConnect = () =>
    dropbox.startLogin().catch((err) => reportError(err, t.authFailed));

  const handleDisconnect = () => {
    dropbox.logout();
    setConnected(false);
    setFiles([]);
  };

  /* ------------------------------ save storage ----------------------------- */

  /*
   * ROMs from Dropbox keep their saves next to the ROM.
   * ROMs from the device (e.g. PlayStation) save to Dropbox under
   * /saves/<system>/ when connected, otherwise in this browser.
   */
  const readSave = async (s: Session, kind: SaveKind) => {
    if (s.source === "dropbox") return dropbox.tryDownload(`${s.basePath}.${kind}`);
    if (dropbox.isLoggedIn()) {
      const cloud = await dropbox.tryDownload(`${s.cloudBase}.${kind}`).catch(() => null);
      if (cloud) return cloud;
    }
    return localGet(`${kind}:${s.romName}`);
  };

  const writeSave = async (s: Session, kind: SaveKind, blob: Blob) => {
    if (s.source === "dropbox") await dropbox.upload(`${s.basePath}.${kind}`, blob);
    else if (dropbox.isLoggedIn()) await dropbox.upload(`${s.cloudBase}.${kind}`, blob);
    else await localSet(`${kind}:${s.romName}`, blob);
  };

  const syncSRAM = useCallback(
    async (s: Session) => {
      const sram = await emu.saveSRAM();
      if (sram) await writeSave(s, "srm", sram);
      return Boolean(sram);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emu.saveSRAM],
  );

  /* -------------------------------- gameplay ------------------------------- */

  const startSession = async (
    s: Session,
    getRom: () => Promise<Blob | File | File[]>,
  ) => {
    const system = sessionSystem(s);
    if (!system) {
      show(t.selectGba, "error");
      return;
    }
    setSession(s);
    setMenuOpen(false);
    try {
      const [rom, sram, bios] = await Promise.all([
        getRom(),
        readSave(s, "srm").catch(() => null),
        system.id === "ps1"
          ? (localGet("bios:ps1").catch(() => null) as Promise<File | null>)
          : null,
      ]);
      await emu.launch({ rom, romName: s.romName, core: system.core, sram, bios });
      if (s.source === "local")
        show(dropbox.isLoggedIn() ? t.savesInDropbox : t.savesLocal, "info");
      const next = { ...loadRecent(), [s.romName]: Date.now() };
      localStorage.setItem("gba_recent", JSON.stringify(next));
      setRecent(next);
    } catch (err) {
      setSession(null);
      reportError(err, t.startFailed);
    }
  };

  const playDropbox = (file: dropbox.DropboxEntry) =>
    startSession(
      {
        source: "dropbox",
        romName: file.name,
        romPath: file.path_lower,
        basePath: stripExtension(file.path_display),
      },
      () => dropbox.download(file.path_lower),
    );

  type PickedGame = NonNullable<ReturnType<typeof resolvePickedFiles>>;
  const [binChoice, setBinChoice] = useState<{ game: PickedGame; guess: SystemId | null } | null>(
    null,
  );

  const launchLocal = (game: PickedGame, system: SystemDef) => {
    const base = stripExtension(game.main.name).replace(/[\\/:*?"<>|]/g, "_");
    return startSession(
      {
        source: "local",
        romName: game.main.name,
        files: game.files,
        cloudBase: `/saves/${system.short}/${base}`,
        systemId: system.id,
      },
      async () => (game.files.length > 1 ? game.files : game.main),
    );
  };

  const playLocal = async (picked: File[]) => {
    const game = resolvePickedFiles(picked);
    if (!game || !game.system) {
      show(t.selectGba, "error");
      return;
    }
    if (game.missingTracks) {
      show(t.cueMissingBin, "error");
      return;
    }
    if (game.ambiguous) {
      setBinChoice({ game, guess: await guessBinSystem(game.main) });
      return;
    }
    return launchLocal(game, game.system);
  };

  const closeMenu = () => {
    setMenuOpen(false);
    if (!settingsOpen) emu.resume();
  };

  const handleSave = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const state = await emu.saveState();
      await writeSave(session, "state", state);
      show(t.stateSaved, "success");
      closeMenu();
      syncSRAM(session).catch(() => {});
    } catch (err) {
      reportError(err, t.stateSaveFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleLoad = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const state = await readSave(session, "state");
      if (!state) {
        show(t.noState, "info");
        return;
      }
      await emu.loadState(state);
      show(t.stateLoaded, "success");
      closeMenu();
    } catch (err) {
      reportError(err, t.stateLoadFailed);
    } finally {
      setBusy(false);
    }
  };

  /* Custom covers: "<ROM name>.jpg" next to the ROM on Dropbox. */
  const handleSetCover = async (rom: dropbox.DropboxEntry, image: File) => {
    try {
      const blob = await prepareCoverImage(image);
      const base = stripExtension(rom.path_display);
      const meta = await dropbox.upload(`${base}.jpg`, blob);
      if (meta?.path_lower) seedCustomCover(meta, blob);
      // Another picture with the same name but another type would compete with it.
      await Promise.all(
        files
          .filter(
            (f) =>
              isCoverImage(f.name) &&
              stripExtension(f.path_lower) === stripExtension(rom.path_lower) &&
              f.path_lower !== `${base}.jpg`.toLowerCase(),
          )
          .map((f) => dropbox.remove(f.path_lower)),
      );
      show(t.coverSaved, "success");
      await refreshFiles();
    } catch (err) {
      reportError(err, t.coverFailed);
    }
  };

  const handleRemoveCover = async (cover: dropbox.DropboxEntry) => {
    try {
      await dropbox.remove(cover.path_lower);
      show(t.coverRemoved, "success");
      await refreshFiles();
    } catch (err) {
      reportError(err, t.coverFailed);
    }
  };

  const handleRewind = async () => {
    try {
      const seconds = await emu.rewind();
      if (seconds === null) show(t.rewindNotYet, "info");
      else show(t.rewound.replace("{s}", String(seconds)), "success");
    } catch (err) {
      reportError(err, t.stateLoadFailed);
    }
  };

  const handleQuit = async () => {
    if (!session) return;
    setBusy(true);
    try {
      if (await syncSRAM(session)) show(t.sramSynced, "success");
    } catch (err) {
      reportError(err, t.stateSaveFailed);
    }
    emu.stop();
    setSession(null);
    setMenuOpen(false);
    setBusy(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (session.source === "dropbox") refreshFiles();
  };

  // Sync the in-game save when the user leaves the tab / app (mobile).
  useEffect(() => {
    if (!session) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") syncSRAM(session).catch(() => {});
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [session, syncSRAM]);

  const openMenu = () => {
    emu.pause();
    setMenuOpen(true);
  };

  const openSettings = () => {
    emu.pause();
    setSettingsOpen(true);
  };

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    if (!menuOpen) emu.resume();
  }, [menuOpen, emu]);

  const handleFullscreen = () => {
    toggleFullscreen(
      mobile ? document.documentElement : document.getElementById("game-frame"),
    );
    if (menuOpen) closeMenu();
  };

  /* Esc leaves the fill-window mode (unless Esc is bound to a game button). */
  useEffect(() => {
    if (!session || mobile || !settings.desktopFill || menuOpen || settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement)
        setSettings({ ...settings, desktopFill: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const loadingGame = Boolean(session) && (emu.status === "idle" || emu.status === "loading");
  const title = useMemo(() => (session ? cleanTitle(session.romName) : ""), [session]);
  const system = session ? sessionSystem(session) : null;

  const actions = {
    onSave: handleSave,
    onLoad: handleLoad,
    onQuit: handleQuit,
    onSettings: openSettings,
    onFullscreen: handleFullscreen,
    onFastForward: emu.toggleFastForward,
    fastForward: emu.fastForward,
    onRewind: settings.rewind ? handleRewind : undefined,
    canRewind: emu.canRewind,
  };

  return (
    <div className="relative min-h-dvh font-sans">
      <div className="aurora" />
      <div className="grain" />

      {!(session && mobile) && (
        <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-10 sm:px-6">
          <header className="flex items-center justify-between py-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-fuchsia-500 shadow-lg shadow-fuchsia-500/20">
                <Gamepad2 className="h-5 w-5 text-white" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-white">
                EmulaGBA
              </span>
            </div>
            {!session && (
              <button
                type="button"
                onClick={openSettings}
                className="glass flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-zinc-300 hover:text-white"
              >
                <SettingsIcon className="h-4 w-4" />
                <span className="hidden sm:inline">{t.settings}</span>
              </button>
            )}
          </header>

          <main className="flex-1">
            {session ? (
              <DesktopPlayer
                fill={settings.desktopFill}
                onToggleFill={() =>
                  setSettings({ ...settings, desktopFill: !settings.desktopFill })
                }
                system={system!}
                t={t}
                title={title}
                busy={busy}
                loading={loadingGame}
                bindings={bindings}
                attachScreen={emu.attachScreen}
                screenScale={settings.screenScale}
                {...actions}
              />
            ) : (
              <Library
                t={t}
                connected={connected}
                configured={dropbox.isConfigured()}
                files={files}
                loadingFiles={loadingFiles}
                recent={recent}
                favorites={favorites}
                onToggleFavorite={toggleFavorite}
                onSetCover={handleSetCover}
                onRemoveCover={handleRemoveCover}
                onConnect={handleConnect}
                onDisconnect={handleDisconnect}
                onRefresh={refreshFiles}
                onPlay={playDropbox}
                onPlayLocal={playLocal}
              />
            )}
          </main>
        </div>
      )}

      {session && mobile && (
        <Handheld
          system={system!}
          theme={settings.shell}
          vibration={settings.vibration}
          running={emu.status === "running"}
          loading={loadingGame}
          loadingText={t.loadingGame}
          attachScreen={emu.attachScreen}
          press={emu.press}
          onMenu={openMenu}
          menuLabel={t.menu}
          screenScale={settings.screenScale}
          quickButtons={settings.quickButtons}
          busy={busy}
          labels={{
            save: t.saveState,
            load: t.loadState,
            fastForward: t.fastForward,
            rewind: t.rewind,
          }}
          fastForward={emu.fastForward}
          onQuickSave={handleSave}
          onQuickLoad={handleLoad}
          onFastForward={emu.toggleFastForward}
          onRewind={settings.rewind ? handleRewind : undefined}
          canRewind={emu.canRewind}
        />
      )}

      {session && menuOpen && (
        <MobileMenu
          t={t}
          title={title}
          busy={busy}
          onResume={closeMenu}
          screenScale={settings.screenScale}
          onScreenScale={(screenScale) => setSettings({ ...settings, screenScale })}
          {...actions}
        />
      )}

      {settingsOpen && (
        <SettingsSheet
          t={t}
          lang={lang}
          setLang={setLang}
          settings={settings}
          setSettings={setSettings}
          bindings={bindings}
          setBindings={setBindings}
          keyCaptureRef={emu.keyCaptureRef}
          onClose={closeSettings}
        />
      )}

      {binChoice && (
        <BinChoiceDialog
          t={t}
          fileName={binChoice.game.main.name}
          guess={binChoice.guess}
          onCancel={() => setBinChoice(null)}
          onChoose={(id) => {
            const { game } = binChoice;
            setBinChoice(null);
            launchLocal(game, systemById(id));
          }}
        />
      )}

      <Toasts toasts={toasts} />
    </div>
  );
}
