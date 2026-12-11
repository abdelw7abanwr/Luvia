import { useTranslation } from "react-i18next";
import { formatBytes } from "../lib/format";
import type { ChunkState } from "../types/download";

interface ChunkVisualizerProps {
  chunks: ChunkState[];
  totalSize: number | null;
}

function chunkBarColor(status: string): string {
  switch (status) {
    case "completed":
      return "bg-gradient-to-r from-emerald-500 to-teal-400";
    case "downloading":
      return "bg-gradient-to-r from-violet-600 via-purple-500 to-fuchsia-400 liquid-shimmer";
    case "paused":
      return "bg-amber-500 dark:bg-amber-400";
    case "failed":
      return "bg-rose-500 dark:bg-rose-400";
    default:
      return "bg-slate-400 dark:bg-violet-300/30";
  }
}

export function ChunkVisualizer({ chunks, totalSize }: ChunkVisualizerProps) {
  const { t, i18n } = useTranslation();

  if (!chunks || chunks.length === 0) {
    return null;
  }

  return (
    <div className="mt-3.5 pt-3.5 border-t border-violet-950/10 dark:border-white/[0.08] space-y-3 animate-card-enter">
      {/* Unified segmented Liquid file map */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-violet-200/75">
          <span className="font-bold">{t("common.chunkMap")}</span>
          <span className="tabular-nums font-semibold">
            {chunks.length} {t("common.chunks")}
          </span>
        </div>
        <div className="h-3 w-full liquid-progress-track flex gap-0.5 p-0.5">
          {chunks.map((chunk) => {
            const expected =
              chunk.endByte >= chunk.startByte && (totalSize ?? 0) > 0
                ? chunk.endByte - chunk.startByte + 1
                : 0;
            const pct =
              expected > 0
                ? Math.min(100, (chunk.downloaded / expected) * 100)
                : chunk.status === "completed"
                  ? 100
                  : 0;
            return (
              <div
                key={chunk.index}
                className="flex-1 h-full bg-violet-950/8 dark:bg-white/[0.06] rounded-full overflow-hidden"
              >
                <div
                  className={`h-full relative overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${chunkBarColor(
                    chunk.status
                  )}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-connection individual progress grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {chunks.map((chunk) => {
          const expected =
            chunk.endByte >= chunk.startByte && (totalSize ?? 0) > 0
              ? chunk.endByte - chunk.startByte + 1
              : null;
          const pct =
            expected && expected > 0
              ? Math.min(100, (chunk.downloaded / expected) * 100)
              : chunk.status === "completed"
                ? 100
                : 0;

          return (
            <div
              key={chunk.index}
              className="rounded-2xl liquid-pill px-3 py-2 space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-700 dark:text-violet-100 font-bold">
                  #{chunk.index + 1}
                </span>
                <span className="text-violet-700 dark:text-violet-300 tabular-nums font-bold">
                  {pct.toFixed(0)}%
                </span>
              </div>
              <div className="h-1.5 w-full liquid-progress-track">
                <div
                  className={`h-full relative overflow-hidden rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${chunkBarColor(
                    chunk.status
                  )}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-violet-200/60 tabular-nums truncate">
                {formatBytes(chunk.downloaded, i18n.language)}
                {expected ? ` / ${formatBytes(expected, i18n.language)}` : ""}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
