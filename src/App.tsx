import { DownloadCloud, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AddDownloadModal } from "./components/AddDownloadModal";
import { AppleSpinner } from "./components/AppleSpinner";
import { DownloadItem } from "./components/DownloadItem";
import { PrivacyModal } from "./components/PrivacyModal";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { useDownloads } from "./hooks/useDownloads";
import { useSettings } from "./hooks/useSettings";
import { useTheme } from "./hooks/useTheme";
import { api } from "./lib/tauri";
import type { DownloadTask, FilterKey } from "./types/download";

export default function App() {
  const { t } = useTranslation();
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [prefillUrl, setPrefillUrl] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const { theme, setTheme, toggleTheme } = useTheme();

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3800);
  }, []);

  const { settings, saveSettings, toggleLanguage, regenerateToken } = useSettings();

  const { downloads, loading, refresh } = useDownloads({
    onClipboardUrl: (url) => {
      setPrefillUrl(url);
      setAddModalOpen(true);
      showToast(t("common.detectedFromClipboard"));
    },
    onBridgeDownload: (task: DownloadTask) => {
      showToast(t("common.capturedFromBridge", { filename: task.filename }));
    },
  });

  // Keyboard shortcuts: Ctrl+N to open Add Download, Escape to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setPrefillUrl("");
        setAddModalOpen(true);
      } else if (e.key === "Escape") {
        setAddModalOpen(false);
        setSettingsOpen(false);
        setPrivacyOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return downloads.filter((d) => {
      if (q && !d.filename.toLowerCase().includes(q) && !d.url.toLowerCase().includes(q)) {
        return false;
      }
      switch (activeFilter) {
        case "all":
          return true;
        case "downloading":
          return d.status === "downloading" || d.status === "merging";
        case "completed":
          return d.status === "completed";
        case "queued":
          return d.status === "queued" || d.status === "paused";
        default:
          return d.category === activeFilter;
      }
    });
  }, [downloads, activeFilter, searchQuery]);

  const { totalSpeedBps, activeCount } = useMemo(() => {
    let speed = 0;
    let active = 0;
    for (const d of downloads) {
      if (d.status === "downloading") {
        speed += d.speedBps || 0;
        active += 1;
      }
    }
    return { totalSpeedBps: speed, activeCount: active };
  }, [downloads]);

  const handlePauseAll = async () => {
    await api.pauseAll();
    refresh();
  };

  const handleResumeAll = async () => {
    await api.resumeAll();
    refresh();
  };

  const handleSetupBrowser = async (browser: "chrome" | "edge") => {
    try {
      await api.setupBrowserExtension(browser);
      showToast(t("settings.bridgeAutoSuccess"));
    } catch (err) {
      showToast(String(err));
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col luvia-bg text-slate-900 dark:text-violet-50 overflow-hidden transition-colors duration-300">
      {/* Living Ambient Refractive Orbs (Apple Liquid Glass backdrop) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="liquid-orb-1 absolute -top-28 -start-24 w-96 h-96 rounded-full bg-violet-500/25 dark:bg-violet-600/30 blur-[96px]" />
        <div className="liquid-orb-2 absolute -bottom-32 -end-20 w-[28rem] h-[28rem] rounded-full bg-fuchsia-400/22 dark:bg-fuchsia-600/22 blur-[110px]" />
        <div className="liquid-orb-3 absolute top-1/3 start-1/2 w-80 h-80 rounded-full bg-purple-400/18 dark:bg-indigo-500/20 blur-[100px]" />
      </div>

      <TitleBar
        totalSpeedBps={totalSpeedBps}
        activeCount={activeCount}
        theme={theme}
        onAddClick={() => {
          setPrefillUrl("");
          setAddModalOpen(true);
        }}
        onPauseAll={handlePauseAll}
        onResumeAll={handleResumeAll}
        onSettingsClick={() => setSettingsOpen(true)}
        onToggleLanguage={toggleLanguage}
        onToggleTheme={toggleTheme}
      />

      <div className="relative z-10 flex flex-1 min-h-0">
        <Sidebar
          activeFilter={activeFilter}
          onSelectFilter={setActiveFilter}
          downloads={downloads}
          bridgePort={settings?.bridgePort ?? 17890}
          onQuickConnectBrowser={handleSetupBrowser}
          onOpenPrivacy={() => setPrivacyOpen(true)}
        />

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col min-w-0">
          {/* Toolbar / Search */}
          <div className="px-6 py-3.5 flex items-center justify-between gap-4 border-b border-violet-950/8 dark:border-white/[0.08]">
            <h1 className="text-sm font-extrabold text-slate-800 dark:text-violet-100">
              {t(`nav.${activeFilter}`)}
            </h1>

            <div className="relative w-64 max-w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-violet-300/50 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("common.searchPlaceholder")}
                className="w-full ps-9 pe-3.5 py-1.5 rounded-full liquid-pill focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none text-xs text-slate-800 dark:text-violet-100 placeholder:text-slate-400 dark:placeholder:text-violet-300/45"
              />
            </div>
          </div>

          {/* Download Cards List */}
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
            {loading ? (
              <div className="h-full min-h-64 flex items-center justify-center">
                <AppleSpinner
                  size={28}
                  className="text-violet-600 dark:text-violet-300"
                />
              </div>
            ) : filteredDownloads.length === 0 ? (
              <div className="h-full min-h-64 flex flex-col items-center justify-center text-center px-6 animate-card-enter">
                <div className="w-18 h-18 rounded-[22px] glass-panel flex items-center justify-center mb-4">
                  <DownloadCloud className="w-8 h-8 text-violet-600 dark:text-violet-300" />
                </div>
                <h2 className="text-base font-extrabold text-slate-800 dark:text-violet-100">
                  {t("common.emptyTitle")}
                </h2>
                <p className="text-xs text-slate-500 dark:text-violet-200/65 max-w-sm mt-1.5">
                  {t("common.emptyDesc")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPrefillUrl("");
                    setAddModalOpen(true);
                  }}
                  className="apple-press mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full liquid-cta text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{t("actions.addDownload")}</span>
                </button>
              </div>
            ) : (
              filteredDownloads.map((task) => (
                <DownloadItem key={task.id} task={task} onAction={refresh} />
              ))
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <AddDownloadModal
        open={addModalOpen}
        initialUrl={prefillUrl}
        settings={settings}
        onClose={() => setAddModalOpen(false)}
        onCreated={refresh}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        theme={theme}
        onChangeTheme={setTheme}
        onClose={() => setSettingsOpen(false)}
        onSave={async (next) => {
          const saved = await saveSettings(next);
          showToast(t("settings.saved"));
          return saved;
        }}
        onRegenerateToken={regenerateToken}
        onSetupBrowser={handleSetupBrowser}
        onOpenPrivacy={() => setPrivacyOpen(true)}
      />

      <PrivacyModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
      />

      {/* Floating Liquid Glass Toast */}
      {toast && (
        <div className="fixed bottom-5 end-5 z-50 px-4 py-2.5 rounded-full glass-panel animate-toast text-xs font-bold text-violet-900 dark:text-violet-100">
          {toast}
        </div>
      )}
    </div>
  );
}
