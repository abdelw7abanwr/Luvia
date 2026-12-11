import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FolderOpen,
  Globe,
  Moon,
  PlugZap,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ThemeMode } from "../hooks/useTheme";
import { api } from "../lib/tauri";
import type { AppSettings } from "../types/download";
import { AppleSpinner } from "./AppleSpinner";
import { AppleSwitch } from "./AppleSwitch";

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings | null;
  theme: ThemeMode;
  onChangeTheme: (next: ThemeMode) => void;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<AppSettings>;
  onRegenerateToken: () => Promise<AppSettings>;
  onSetupBrowser: (browser: "chrome" | "edge") => Promise<void>;
  onOpenPrivacy: () => void;
}

export function SettingsModal({
  open,
  settings,
  theme,
  onChangeTheme,
  onClose,
  onSave,
  onRegenerateToken,
  onSetupBrowser,
  onOpenPrivacy,
}: SettingsModalProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [connectingBrowser, setConnectingBrowser] = useState<"chrome" | "edge" | null>(
    null
  );
  const [showAdvancedToken, setShowAdvancedToken] = useState(false);

  useEffect(() => {
    if (open && settings) {
      setDraft({ ...settings });
      setCopied(false);
      setShowAdvancedToken(false);
    }
  }, [open, settings]);

  if (!open || !draft) return null;

  const handleBrowseDefault = async () => {
    const picked = await api.pickFolder(draft.defaultSaveDir);
    if (picked) {
      setDraft({ ...draft, defaultSaveDir: picked });
    }
  };

  const handleCopyToken = async () => {
    await navigator.clipboard.writeText(draft.bridgeToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRegenerate = async () => {
    const updated = await onRegenerateToken();
    setDraft(updated);
  };

  const handleConnect = async (browser: "chrome" | "edge") => {
    setConnectingBrowser(browser);
    try {
      await onSetupBrowser(browser);
    } finally {
      setConnectingBrowser(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 dark:bg-[#05030b]/72 backdrop-blur-lg p-4 animate-backdrop">
      <div className="glass-panel animate-spring-modal rounded-[28px] w-full max-w-xl max-h-[86vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-violet-950/10 dark:border-white/[0.08] shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-violet-600 dark:text-violet-300" />
              <span>{t("settings.title")}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-violet-200/70 mt-0.5">
              {t("settings.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="apple-press p-1.5 rounded-full text-slate-400 dark:text-violet-200/70 hover:text-slate-900 dark:hover:text-white hover:bg-violet-500/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Theme & Language Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Appearance Segmented Control */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
                {t("settings.theme")}
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl liquid-pill">
                <button
                  type="button"
                  onClick={() => onChangeTheme("light")}
                  className={`apple-press inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    theme === "light"
                      ? "liquid-cta text-white"
                      : "text-slate-600 dark:text-violet-200/70 hover:text-violet-800 dark:hover:text-white"
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{t("settings.lightMode")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTheme("dark")}
                  className={`apple-press inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    theme === "dark"
                      ? "liquid-cta text-white"
                      : "text-slate-600 dark:text-violet-200/70 hover:text-violet-800 dark:hover:text-white"
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t("settings.darkMode")}</span>
                </button>
              </div>
            </div>

            {/* Language Segmented Control */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
                {t("settings.language")}
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl liquid-pill">
                {(["en", "ar"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setDraft({ ...draft, language: lang })}
                    className={`apple-press py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                      draft.language === lang
                        ? "liquid-cta text-white"
                        : "text-slate-600 dark:text-violet-200/70 hover:text-violet-800 dark:hover:text-white"
                    }`}
                  >
                    {lang === "en" ? "English" : "العربية"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Default Save Path */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
              {t("settings.defaultPath")}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={draft.defaultSaveDir}
                onChange={(e) =>
                  setDraft({ ...draft, defaultSaveDir: e.target.value })
                }
                className="flex-1 px-3.5 py-2 rounded-2xl bg-white/80 dark:bg-[#0d081c]/75 border border-violet-950/12 dark:border-white/[0.12] text-xs text-slate-800 dark:text-violet-100 focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleBrowseDefault}
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl liquid-pill text-xs font-bold text-violet-800 dark:text-violet-100 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
                <span>{t("actions.browse")}</span>
              </button>
            </div>
          </div>

          {/* Concurrency sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-2xl liquid-pill space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-violet-100">
                  {t("settings.maxConcurrent")}
                </span>
                <span className="font-extrabold text-violet-700 dark:text-violet-300 tabular-nums">
                  {draft.maxConcurrentDownloads}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={draft.maxConcurrentDownloads}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    maxConcurrentDownloads: Number(e.target.value),
                  })
                }
                className="w-full accent-violet-600 dark:accent-violet-400 cursor-pointer"
              />
            </div>

            <div className="p-3.5 rounded-2xl liquid-pill space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-violet-100">
                  {t("settings.defaultThreads")}
                </span>
                <span className="font-extrabold text-violet-700 dark:text-violet-300 tabular-nums">
                  {draft.defaultThreads}×
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={16}
                value={draft.defaultThreads}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultThreads: Number(e.target.value),
                  })
                }
                className="w-full accent-violet-600 dark:accent-violet-400 cursor-pointer"
              />
            </div>
          </div>

          {/* Apple Liquid Switches */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl liquid-pill">
              <div className="text-start">
                <p className="text-xs font-bold text-slate-800 dark:text-violet-100">
                  {t("settings.autoCategorize")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-violet-200/65">
                  {t("settings.autoCategorizeDesc")}
                </p>
              </div>
              <AppleSwitch
                checked={draft.autoCategorize}
                onChange={(checked) => setDraft({ ...draft, autoCategorize: checked })}
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl liquid-pill">
              <div className="text-start">
                <p className="text-xs font-bold text-slate-800 dark:text-violet-100">
                  {t("settings.clipboardMonitor")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-violet-200/65">
                  {t("settings.clipboardMonitorDesc")}
                </p>
              </div>
              <AppleSwitch
                checked={draft.clipboardMonitor}
                onChange={(checked) =>
                  setDraft({ ...draft, clipboardMonitor: checked })
                }
              />
            </div>
          </div>

          {/* One-Click Browser Integration Card */}
          <div className="p-4 rounded-2xl bg-violet-600/8 dark:bg-violet-500/12 border border-violet-500/25 space-y-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl liquid-cta flex items-center justify-center shrink-0">
                <PlugZap className="w-4 h-4 text-white" />
              </div>
              <div className="text-start">
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {t("settings.bridgeTitle")}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-violet-200/70">
                  {t("settings.bridgeDesc")}
                </p>
              </div>
            </div>

            {/* 1-Click Connect Chrome / Edge Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={connectingBrowser !== null}
                onClick={() => handleConnect("chrome")}
                className="apple-press inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl liquid-cta text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {connectingBrowser === "chrome" ? (
                  <AppleSpinner size={14} className="text-white" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>{t("settings.connectChrome")}</span>
              </button>

              <button
                type="button"
                disabled={connectingBrowser !== null}
                onClick={() => handleConnect("edge")}
                className="apple-press inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl liquid-pill text-violet-800 dark:text-violet-100 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {connectingBrowser === "edge" ? (
                  <AppleSpinner
                    size={14}
                    className="text-violet-600 dark:text-violet-300"
                  />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
                )}
                <span>{t("settings.connectEdge")}</span>
              </button>
            </div>

            {/* Collapsible Advanced Manual Token (hidden for normal users) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowAdvancedToken((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-violet-300/70 hover:text-violet-700 dark:hover:text-violet-200 cursor-pointer"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    showAdvancedToken ? "rotate-180" : ""
                  }`}
                />
                <span>{t("settings.advancedToken")}</span>
              </button>

              {showAdvancedToken && (
                <div className="mt-3 space-y-2.5 animate-card-enter">
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-violet-300/70 text-start">
                      {t("settings.bridgeEndpoint")}
                    </span>
                    <code
                      dir="ltr"
                      className="block px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#0d081c]/75 border border-violet-500/15 text-xs font-mono text-violet-700 dark:text-violet-300 text-start"
                    >
                      http://127.0.0.1:{draft.bridgePort}
                    </code>
                  </div>

                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-violet-300/70 text-start">
                      {t("settings.bridgeToken")}
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        dir="ltr"
                        value={draft.bridgeToken}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#0d081c]/75 border border-violet-500/15 text-xs font-mono text-slate-800 dark:text-violet-100"
                      />
                      <button
                        type="button"
                        onClick={handleCopyToken}
                        className="apple-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl liquid-pill text-xs font-bold text-violet-700 dark:text-violet-200 cursor-pointer"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copied ? t("actions.copied") : t("actions.copy")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRegenerate}
                        title={t("actions.regenerate")}
                        className="apple-press p-2 rounded-xl liquid-pill text-slate-600 dark:text-violet-200 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-6 py-4 border-t border-violet-950/10 dark:border-white/[0.08] bg-white/40 dark:bg-black/20 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPrivacy();
              }}
              className="apple-press inline-flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300 hover:text-violet-900 dark:hover:text-white cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t("app.privacyPolicy")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                api.openExternalUrl("https://olovix.com").catch(() => {
                  window.open("https://olovix.com", "_blank", "noopener,noreferrer");
                });
              }}
              className="apple-press hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-violet-200/65 hover:text-violet-700 dark:hover:text-violet-200 cursor-pointer"
            >
              <span>
                {t("app.company")} · {t("app.website")}
              </span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="apple-press px-4 py-2 rounded-full liquid-pill text-xs font-bold text-slate-700 dark:text-violet-100 cursor-pointer"
            >
              {t("actions.close")}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="apple-press inline-flex items-center gap-2 px-5 py-2 rounded-full liquid-cta disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {saving && <AppleSpinner size={14} className="text-white" />}
              <span>{t("actions.save")}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
