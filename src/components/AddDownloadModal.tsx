import {
  CheckCircle2,
  FolderOpen,
  Link2,
  Search,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatBytes } from "../lib/format";
import { api } from "../lib/tauri";
import type { AppSettings, ProbeResult } from "../types/download";
import { AppleSpinner } from "./AppleSpinner";

interface AddDownloadModalProps {
  open: boolean;
  initialUrl?: string;
  settings: AppSettings | null;
  onClose: () => void;
  onCreated: () => void;
}

const THREAD_OPTIONS = [1, 4, 8, 12, 16];

export function AddDownloadModal({
  open,
  initialUrl = "",
  settings,
  onClose,
  onCreated,
}: AddDownloadModalProps) {
  const { t, i18n } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const [filename, setFilename] = useState("");
  const [saveDir, setSaveDir] = useState("");
  const [threads, setThreads] = useState(settings?.defaultThreads ?? 8);
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setFilename("");
      setSaveDir("");
      setThreads(settings?.defaultThreads ?? 8);
      setProbe(null);
      setError(null);
      if (initialUrl.trim()) {
        runProbe(initialUrl.trim());
      }
    }
  }, [open, initialUrl, settings?.defaultThreads]);

  const runProbe = async (targetUrl: string) => {
    if (!/^https?:\/\/.+/i.test(targetUrl)) {
      return;
    }
    setProbing(true);
    setError(null);
    try {
      const res = await api.probeUrl(targetUrl);
      setProbe(res);
      setFilename((prev) => (prev.trim() ? prev : res.filename));
    } catch (err) {
      setProbe(null);
      setError(String(err));
    } finally {
      setProbing(false);
    }
  };

  const handleBrowse = async () => {
    const picked = await api.pickFolder(saveDir || settings?.defaultSaveDir);
    if (picked) {
      setSaveDir(picked);
    }
  };

  const handleSubmit = async (startImmediately: boolean) => {
    const trimmed = url.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setError(t("modal.invalidUrl"));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await api.startDownload({
        url: trimmed,
        filename: filename.trim() || undefined,
        saveDir: saveDir.trim() || undefined,
        threads,
        startImmediately,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 dark:bg-[#05030b]/72 backdrop-blur-lg p-4 animate-backdrop">
      <div className="glass-panel animate-spring-modal rounded-[28px] w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-violet-950/10 dark:border-white/[0.08]">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-violet-600 dark:text-violet-300" />
              <span>{t("modal.addTitle")}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-violet-200/70 mt-0.5">
              {t("modal.addSubtitle")}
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

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* URL Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
              {t("modal.urlLabel")}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 dark:text-violet-300/50 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  dir="ltr"
                  autoFocus
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onBlur={() => {
                    if (url.trim() && !probe) runProbe(url.trim());
                  }}
                  placeholder={t("modal.urlPlaceholder")}
                  className="w-full ps-9 pe-3 py-2.5 rounded-2xl bg-white/80 dark:bg-[#0d081c]/75 border border-violet-950/12 dark:border-white/[0.12] focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-violet-300/40"
                />
              </div>
              <button
                type="button"
                disabled={probing || !url.trim()}
                onClick={() => runProbe(url.trim())}
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl liquid-pill disabled:opacity-40 text-xs font-bold text-violet-800 dark:text-violet-100 cursor-pointer"
              >
                {probing ? (
                  <AppleSpinner
                    size={15}
                    className="text-violet-600 dark:text-violet-300"
                  />
                ) : (
                  <Search className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
                )}
                <span>{t("actions.detect")}</span>
              </button>
            </div>
          </div>

          {/* Probe Metadata Banner */}
          {probe && (
            <div className="animate-card-enter flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-violet-600/12 dark:bg-violet-500/18 border border-violet-500/25 text-xs">
              <div className="flex items-center gap-2 text-violet-900 dark:text-violet-100">
                <CheckCircle2 className="w-4 h-4 text-violet-600 dark:text-violet-300 shrink-0" />
                <span className="font-bold tabular-nums">
                  {formatBytes(probe.totalSize, i18n.language)}
                </span>
                <span className="text-violet-400">·</span>
                <span className="font-semibold">{t(`nav.${probe.category}`)}</span>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  probe.supportsRange
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                }`}
              >
                <Sparkles className="w-3 h-3" />
                {probe.supportsRange
                  ? t("modal.rangeSupported")
                  : t("modal.singleStream")}
              </span>
            </div>
          )}

          {/* Filename */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
              {t("modal.filenameLabel")}
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              placeholder={t("modal.filenamePlaceholder")}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-white/80 dark:bg-[#0d081c]/75 border border-violet-950/12 dark:border-white/[0.12] focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-violet-300/40"
            />
          </div>

          {/* Save Path */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
              {t("modal.savePathLabel")}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder={settings?.defaultSaveDir ?? ""}
                className="flex-1 px-3.5 py-2.5 rounded-2xl bg-white/80 dark:bg-[#0d081c]/75 border border-violet-950/12 dark:border-white/[0.12] focus:border-violet-500 dark:focus:border-violet-400 focus:outline-none text-xs text-slate-800 dark:text-violet-100 placeholder:text-slate-400 dark:placeholder:text-violet-300/40"
              />
              <button
                type="button"
                onClick={handleBrowse}
                className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl liquid-pill text-xs font-bold text-violet-800 dark:text-violet-100 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
                <span>{t("actions.browse")}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-violet-200/55 text-start">
              {t("modal.savePathHint")}
            </p>
          </div>

          {/* Thread Count Liquid Segmented Control */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-violet-100 text-start">
              {t("modal.threadsLabel")}
            </label>
            <div className="grid grid-cols-5 gap-1.5 p-1 rounded-2xl liquid-pill">
              {THREAD_OPTIONS.map((n) => {
                const active = threads === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setThreads(n)}
                    className={`apple-press py-2 rounded-xl text-xs font-extrabold tabular-nums transition-all cursor-pointer ${
                      active
                        ? "liquid-cta text-white"
                        : "text-slate-600 dark:text-violet-200/70 hover:text-violet-800 dark:hover:text-white"
                    }`}
                  >
                    {n}×
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-xs font-semibold text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-violet-950/10 dark:border-white/[0.08] bg-white/40 dark:bg-black/20">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(false)}
            className="apple-press px-4 py-2 rounded-full liquid-pill disabled:opacity-50 text-xs font-bold text-slate-700 dark:text-violet-100 cursor-pointer"
          >
            {t("modal.addToQueue")}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(true)}
            className="apple-press inline-flex items-center gap-2 px-5 py-2 rounded-full liquid-cta disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {submitting && <AppleSpinner size={14} className="text-white" />}
            <span>{t("modal.startNow")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
