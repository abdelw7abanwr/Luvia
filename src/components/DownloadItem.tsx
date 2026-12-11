import {
  Archive,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Film,
  FolderKanban,
  FolderOpen,
  Music,
  Package,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { calcPercentage, formatBytes, formatEta, formatSpeed } from "../lib/format";
import { api } from "../lib/tauri";
import type { DownloadStatus, DownloadTask, FileCategory } from "../types/download";
import { AppleSpinner } from "./AppleSpinner";
import { ChunkVisualizer } from "./ChunkVisualizer";

interface DownloadItemProps {
  task: DownloadTask;
  onAction: () => void;
}

function categoryIcon(category: FileCategory) {
  switch (category) {
    case "videos":
      return Film;
    case "programs":
      return Package;
    case "compressed":
      return Archive;
    case "documents":
      return FileText;
    case "music":
      return Music;
    default:
      return FolderKanban;
  }
}

function statusBadgeStyle(status: DownloadStatus): string {
  switch (status) {
    case "downloading":
      return "bg-violet-600/14 dark:bg-violet-500/22 text-violet-700 dark:text-violet-200 border-violet-500/30";
    case "merging":
      return "bg-fuchsia-600/14 dark:bg-fuchsia-500/22 text-fuchsia-700 dark:text-fuchsia-200 border-fuchsia-500/30";
    case "completed":
      return "bg-emerald-600/14 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "paused":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
    case "queued":
      return "bg-slate-500/12 text-slate-600 dark:text-violet-200/75 border-slate-400/25";
    case "failed":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
    case "cancelled":
      return "bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/20";
  }
}

function progressBarStyle(status: DownloadStatus): string {
  switch (status) {
    case "completed":
      return "bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400";
    case "merging":
      return "bg-gradient-to-r from-fuchsia-500 via-purple-500 to-violet-500 liquid-shimmer";
    case "paused":
      return "bg-gradient-to-r from-amber-500 to-amber-400";
    case "failed":
      return "bg-gradient-to-r from-rose-600 to-rose-400";
    case "downloading":
      return "bg-gradient-to-r from-violet-600 via-purple-500 to-fuchsia-500 liquid-shimmer";
    default:
      return "bg-gradient-to-r from-violet-500 to-purple-500";
  }
}

export function DownloadItem({ task, onAction }: DownloadItemProps) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const Icon = categoryIcon(task.category);
  const pct =
    task.status === "completed"
      ? 100
      : calcPercentage(task.downloadedBytes, task.totalSize);

  const canPause = task.status === "downloading" || task.status === "queued";
  const canResume =
    task.status === "paused" || task.status === "failed" || task.status === "cancelled";
  const canCancel =
    task.status === "downloading" || task.status === "queued" || task.status === "paused";
  const isCompleted = task.status === "completed";
  const isBusySpinner = task.status === "merging" || task.status === "queued";

  const handlePause = async () => {
    await api.pauseDownload(task.id);
    onAction();
  };

  const handleResume = async () => {
    await api.resumeDownload(task.id);
    onAction();
  };

  const handleCancel = async () => {
    await api.cancelDownload(task.id);
    onAction();
  };

  const handleRemove = async () => {
    await api.removeDownload(task.id, false);
    onAction();
  };

  const handleOpenFile = async () => {
    try {
      await api.openDownloadedFile(task.filePath);
    } catch (err) {
      console.error(err);
    }
  };

  const handleRevealFolder = async () => {
    try {
      await api.revealDownloadedFile(task.filePath);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="glass-card animate-card-enter rounded-3xl p-4">
      <div className="flex items-start justify-between gap-4">
        {/* Start: Icon + File Info */}
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-2xl liquid-pill flex items-center justify-center shrink-0 mt-0.5">
            {isBusySpinner ? (
              <AppleSpinner
                size={20}
                className="text-violet-600 dark:text-violet-300"
              />
            ) : (
              <Icon className="w-5 h-5 text-violet-600 dark:text-violet-300" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3
                className="text-sm font-extrabold text-slate-900 dark:text-white truncate max-w-md"
                title={task.filename}
              >
                {task.filename}
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeStyle(
                  task.status
                )}`}
              >
                {task.status === "downloading" && (
                  <AppleSpinner size={11} className="text-current" />
                )}
                <span>{t(`status.${task.status}`)}</span>
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full liquid-pill text-violet-700 dark:text-violet-300 tabular-nums">
                {task.supportsRange ? `${task.threads}×` : "1×"}
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-violet-200/70 flex-wrap tabular-nums">
              <span className="font-semibold">
                {formatBytes(task.downloadedBytes, i18n.language)}
                {task.totalSize ? ` / ${formatBytes(task.totalSize, i18n.language)}` : ""}
              </span>
              {task.status === "downloading" && (
                <>
                  <span className="text-violet-700 dark:text-violet-300 font-extrabold">
                    {formatSpeed(task.speedBps, i18n.language)}
                  </span>
                  <span>
                    {t("common.eta")}: {formatEta(task.etaSeconds, i18n.language)}
                  </span>
                </>
              )}
              <span
                className="text-slate-400 dark:text-violet-300/45 truncate max-w-xs"
                title={task.saveDir}
              >
                {task.saveDir}
              </span>
            </div>

            {task.errorMessage && (
              <p
                className="text-xs text-rose-600 dark:text-rose-400 truncate font-semibold"
                title={task.errorMessage}
              >
                {task.errorMessage}
              </p>
            )}
          </div>
        </div>

        {/* End: Liquid Pill Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canPause && (
            <button
              type="button"
              onClick={handlePause}
              title={t("actions.pause")}
              className="apple-press p-2 rounded-full bg-amber-500/14 hover:bg-amber-500/24 border border-amber-500/30 text-amber-700 dark:text-amber-300 transition cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          )}
          {canResume && (
            <button
              type="button"
              onClick={handleResume}
              title={task.status === "failed" ? t("actions.retry") : t("actions.resume")}
              className="apple-press p-2 rounded-full liquid-cta text-white cursor-pointer"
            >
              {task.status === "failed" ? (
                <RotateCcw className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {isCompleted && (
            <>
              <button
                type="button"
                onClick={handleOpenFile}
                title={t("actions.openFile")}
                className="apple-press p-2 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRevealFolder}
                title={t("actions.showInFolder")}
                className="apple-press p-2 rounded-full liquid-pill text-slate-700 dark:text-violet-200 transition cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={handleCancel}
              title={t("actions.cancel")}
              className="apple-press p-2 rounded-full liquid-pill text-slate-500 dark:text-violet-200/70 hover:text-rose-600 dark:hover:text-rose-300 transition cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleRemove}
            title={t("actions.remove")}
            className="apple-press p-2 rounded-full liquid-pill text-slate-500 dark:text-violet-200/70 hover:text-rose-600 dark:hover:text-rose-300 transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          {task.chunks.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={t("common.chunkMap")}
              className="apple-press p-2 rounded-full liquid-pill text-violet-700 dark:text-violet-200 transition cursor-pointer"
            >
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Apple Liquid Progress Bar */}
      <div className="mt-3.5 flex items-center gap-3">
        <div className="flex-1 h-2.5 liquid-progress-track p-[1px]">
          <div
            className={`liquid-progress-fill ${progressBarStyle(task.status)}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs font-extrabold text-slate-700 dark:text-violet-100 tabular-nums w-12 text-end">
          {pct.toFixed(1)}%
        </span>
      </div>

      {/* Expandable per-chunk progress bars */}
      {expanded && <ChunkVisualizer chunks={task.chunks} totalSize={task.totalSize} />}
    </div>
  );
}
