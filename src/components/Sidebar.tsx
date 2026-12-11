import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderKanban,
  Layers,
  Music,
  Package,
  PlugZap,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/tauri";
import type { DownloadTask, FilterKey } from "../types/download";
import { AppleSpinner } from "./AppleSpinner";

interface SidebarProps {
  activeFilter: FilterKey;
  onSelectFilter: (filter: FilterKey) => void;
  downloads: DownloadTask[];
  bridgePort: number;
  onQuickConnectBrowser: (browser: "chrome" | "edge") => Promise<void>;
  onOpenPrivacy: () => void;
}

export function Sidebar({
  activeFilter,
  onSelectFilter,
  downloads,
  bridgePort,
  onQuickConnectBrowser,
  onOpenPrivacy,
}: SidebarProps) {
  const { t } = useTranslation();
  const [connecting, setConnecting] = useState(false);

  const countBy = (key: FilterKey) => {
    switch (key) {
      case "all":
        return downloads.length;
      case "downloading":
        return downloads.filter(
          (d) => d.status === "downloading" || d.status === "merging"
        ).length;
      case "completed":
        return downloads.filter((d) => d.status === "completed").length;
      case "queued":
        return downloads.filter(
          (d) => d.status === "queued" || d.status === "paused"
        ).length;
      default:
        return downloads.filter((d) => d.category === key).length;
    }
  };

  const primaryItems: { key: FilterKey; label: string; icon: typeof Layers }[] = [
    { key: "all", label: t("nav.all"), icon: Layers },
    { key: "downloading", label: t("nav.downloading"), icon: Download },
    { key: "completed", label: t("nav.completed"), icon: CheckCircle2 },
    { key: "queued", label: t("nav.queued"), icon: Clock },
  ];

  const categoryItems: { key: FilterKey; label: string; icon: typeof Film }[] = [
    { key: "videos", label: t("nav.videos"), icon: Film },
    { key: "programs", label: t("nav.programs"), icon: Package },
    { key: "compressed", label: t("nav.compressed"), icon: Archive },
    { key: "documents", label: t("nav.documents"), icon: FileText },
    { key: "music", label: t("nav.music"), icon: Music },
    { key: "other", label: t("nav.other"), icon: FolderKanban },
  ];

  const handleQuickConnect = async () => {
    setConnecting(true);
    try {
      await onQuickConnectBrowser("chrome");
    } finally {
      setConnecting(false);
    }
  };

  const renderItem = (item: { key: FilterKey; label: string; icon: typeof Layers }) => {
    const Icon = item.icon;
    const isActive = activeFilter === item.key;
    const count = countBy(item.key);

    return (
      <button
        key={item.key}
        type="button"
        onClick={() => onSelectFilter(item.key)}
        className={`apple-press w-full flex items-center justify-between px-3 py-2 rounded-2xl text-[13px] font-semibold transition-all duration-200 cursor-pointer ${
          isActive
            ? "liquid-pill text-violet-800 dark:text-white border-violet-500/35 shadow-sm"
            : "text-slate-600 dark:text-violet-200/65 hover:text-slate-900 dark:hover:text-white hover:bg-white/45 dark:hover:bg-white/[0.05] border border-transparent"
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon
            className={`w-4 h-4 shrink-0 transition-colors ${
              isActive
                ? "text-violet-600 dark:text-violet-300"
                : "text-slate-400 dark:text-violet-300/45"
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {count > 0 && (
          <span
            className={`text-[11px] tabular-nums px-2 py-0.5 rounded-full font-bold ${
              isActive
                ? "bg-violet-600 text-white shadow-sm shadow-violet-600/25"
                : "bg-violet-950/6 dark:bg-white/[0.08] text-slate-600 dark:text-violet-200/80"
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="relative z-10 w-60 shrink-0 flex flex-col justify-between border-e border-violet-950/8 dark:border-white/[0.08] bg-white/40 dark:bg-[#0e091c]/45 backdrop-blur-2xl p-3 overflow-y-auto">
      <div className="space-y-6">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-violet-300/45 text-start">
            {t("nav.overview")}
          </p>
          {primaryItems.map(renderItem)}
        </div>

        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-violet-300/45 text-start">
            {t("nav.categories")}
          </p>
          {categoryItems.map(renderItem)}
        </div>
      </div>

      {/* Bottom: Browser Connect + Olovix Branding & Privacy Policy */}
      <div className="mt-4 space-y-2.5">
        <div className="p-3 rounded-2xl glass-card space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="text-xs font-bold text-slate-800 dark:text-violet-100">
                {t("common.bridgeOnline")}
              </span>
            </div>
            <PlugZap className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
          </div>

          <p className="text-[11px] text-slate-500 dark:text-violet-200/65 font-mono">
            127.0.0.1:{bridgePort}
          </p>

          <button
            type="button"
            disabled={connecting}
            onClick={handleQuickConnect}
            className="apple-press w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl liquid-cta text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {connecting ? (
              <AppleSpinner size={14} className="text-white" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{t("common.connectBrowser")}</span>
          </button>
        </div>

        {/* Olovix Footer & Privacy Policy Link */}
        <div className="px-2.5 py-2 rounded-2xl liquid-pill flex flex-col gap-1.5">
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="apple-press w-full flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-violet-200/80 hover:text-violet-700 dark:hover:text-white transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
              <span>{t("app.privacyPolicy")}</span>
            </span>
          </button>

          <div className="h-px bg-violet-950/8 dark:bg-white/[0.08]" />

          <button
            type="button"
            onClick={() => {
              api.openExternalUrl("https://olovix.com").catch(() => {
                window.open("https://olovix.com", "_blank", "noopener,noreferrer");
              });
            }}
            className="apple-press w-full flex items-center justify-between text-[11px] text-slate-500 dark:text-violet-200/65 hover:text-violet-700 dark:hover:text-violet-200 transition cursor-pointer"
          >
            <span>
              {t("app.developedBy")}{" "}
              <strong className="font-extrabold text-violet-700 dark:text-violet-300">
                {t("app.company")}
              </strong>
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono text-[10px] opacity-85">
              <span>{t("app.website")}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
}
