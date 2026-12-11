import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  Droplets,
  Languages,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Settings,
  Square,
  Sun,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ThemeMode } from "../hooks/useTheme";
import { formatSpeed } from "../lib/format";
import { AppleSpinner } from "./AppleSpinner";

interface TitleBarProps {
  totalSpeedBps: number;
  activeCount: number;
  theme: ThemeMode;
  onAddClick: () => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onSettingsClick: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
}

export function TitleBar({
  totalSpeedBps,
  activeCount,
  theme,
  onAddClick,
  onPauseAll,
  onResumeAll,
  onSettingsClick,
  onToggleLanguage,
  onToggleTheme,
}: TitleBarProps) {
  const { t, i18n } = useTranslation();
  const appWindow = getCurrentWindow();

  const handleMinimize = () => appWindow.minimize();
  const handleMaximize = () => appWindow.toggleMaximize();
  const handleClose = () => appWindow.close();

  return (
    <header className="relative z-20 h-14 shrink-0 flex items-center justify-between px-4 liquid-chrome">
      {/* Brand + Drag Handle */}
      <div
        data-tauri-drag-region
        className="flex items-center gap-3 min-w-0 flex-1 h-full"
      >
        <div
          data-tauri-drag-region
          className="flex items-center gap-2.5 select-none"
        >
          <div className="w-8 h-8 rounded-2xl liquid-cta flex items-center justify-center">
            <Droplets className="w-4 h-4 text-white stroke-[2.4]" />
          </div>
          <div data-tauri-drag-region className="leading-tight flex items-center">
            <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              {t("app.name")}
            </span>
            <span className="hidden sm:inline-block ms-2 text-[11px] font-bold px-2 py-0.5 rounded-full liquid-pill text-violet-700 dark:text-violet-300">
              v0.1
            </span>
          </div>
        </div>

        {/* Live aggregate speed Liquid Glass pill */}
        <div
          data-tauri-drag-region
          className="hidden md:flex items-center gap-2 ms-3 px-3.5 py-1 rounded-full liquid-pill text-xs"
        >
          {activeCount > 0 ? (
            <AppleSpinner
              size={14}
              className="text-violet-600 dark:text-violet-300"
            />
          ) : (
            <Activity className="w-3.5 h-3.5 text-slate-400 dark:text-violet-300/45" />
          )}
          <span className="font-bold text-slate-800 dark:text-violet-100 tabular-nums">
            {totalSpeedBps > 0 ? formatSpeed(totalSpeedBps, i18n.language) : "0 B/s"}
          </span>
          {activeCount > 0 && (
            <span className="text-violet-700/80 dark:text-violet-300/75 font-medium">
              · {activeCount} {t("common.active")}
            </span>
          )}
        </div>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onAddClick}
          className="apple-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-cta text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>{t("actions.addDownload")}</span>
        </button>

        <div className="hidden sm:flex items-center rounded-full liquid-pill p-0.5">
          <button
            type="button"
            onClick={onResumeAll}
            title={t("actions.resumeAll")}
            className="apple-press p-1.5 rounded-full text-slate-600 dark:text-violet-200/80 hover:text-emerald-600 dark:hover:text-emerald-300 hover:bg-white/70 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onPauseAll}
            title={t("actions.pauseAll")}
            className="apple-press p-1.5 rounded-full text-slate-600 dark:text-violet-200/80 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-white/70 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Light / Dark Mode Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={t("actions.toggleTheme")}
          className="apple-press p-2 rounded-full liquid-pill text-violet-700 dark:text-violet-200 hover:text-violet-900 dark:hover:text-white transition cursor-pointer"
        >
          {theme === "dark" ? (
            <Sun className="w-3.5 h-3.5" />
          ) : (
            <Moon className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Language Toggle */}
        <button
          type="button"
          onClick={onToggleLanguage}
          title={t("settings.language")}
          className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-pill text-slate-800 dark:text-violet-100 text-xs font-bold transition cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
          <span>{i18n.language === "ar" ? "EN" : "عربي"}</span>
        </button>

        {/* Settings */}
        <button
          type="button"
          onClick={onSettingsClick}
          title={t("actions.settings")}
          className="apple-press p-2 rounded-full liquid-pill text-slate-700 dark:text-violet-200 hover:text-violet-700 dark:hover:text-white transition cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        {/* Divider */}
        <div className="w-px h-5 bg-violet-950/10 dark:bg-white/10 mx-1" />

        {/* Window Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Minimize"
            className="apple-press p-1.5 rounded-full text-slate-500 dark:text-violet-200/70 hover:text-slate-900 dark:hover:text-white hover:bg-violet-500/10 transition cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            aria-label="Maximize"
            className="apple-press p-1.5 rounded-full text-slate-500 dark:text-violet-200/70 hover:text-slate-900 dark:hover:text-white hover:bg-violet-500/10 transition cursor-pointer"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Hide to tray"
            title={t("app.runningInTray")}
            className="apple-press p-1.5 rounded-full text-slate-500 dark:text-violet-200/70 hover:text-white hover:bg-rose-500 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
