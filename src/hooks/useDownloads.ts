import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api } from "../lib/tauri";
import type { DownloadProgressEvent, DownloadTask } from "../types/download";

interface UseDownloadsOptions {
  onClipboardUrl?: (url: string) => void;
  onBridgeDownload?: (task: DownloadTask) => void;
}

export function useDownloads(options?: UseDownloadsOptions) {
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const list = await api.getDownloads();
      setDownloads((prev) => {
        const liveSpeeds = new Map(
          prev.map((d) => [d.id, { speedBps: d.speedBps, etaSeconds: d.etaSeconds }])
        );
        return list.map((item) => {
          if (item.status === "downloading") {
            const live = liveSpeeds.get(item.id);
            if (live) {
              return {
                ...item,
                speedBps: live.speedBps,
                etaSeconds: live.etaSeconds,
              };
            }
          }
          return item;
        });
      });
    } catch (err) {
      console.error("Failed to fetch downloads:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();

    const unlistenProgress = listen<DownloadProgressEvent>(
      "luvia://progress",
      (event) => {
        const p = event.payload;
        setDownloads((prev) =>
          prev.map((task) =>
            task.id === p.id
              ? {
                  ...task,
                  status: p.status,
                  totalSize: p.totalSize ?? task.totalSize,
                  downloadedBytes: p.downloadedBytes,
                  speedBps: p.speedBps,
                  etaSeconds: p.etaSeconds,
                  chunks: p.chunks,
                  errorMessage: p.errorMessage,
                }
              : task
          )
        );
      }
    );

    const unlistenList = listen("luvia://downloads-updated", () => {
      refresh();
    });

    const unlistenClipboard = listen<string>("luvia://clipboard-url", (event) => {
      options?.onClipboardUrl?.(event.payload);
    });

    const unlistenBridge = listen<DownloadTask>("luvia://bridge-download", (event) => {
      refresh();
      options?.onBridgeDownload?.(event.payload);
    });

    return () => {
      unlistenProgress.then((fn) => fn());
      unlistenList.then((fn) => fn());
      unlistenClipboard.then((fn) => fn());
      unlistenBridge.then((fn) => fn());
    };
  }, [refresh]);

  return { downloads, loading, refresh };
}
