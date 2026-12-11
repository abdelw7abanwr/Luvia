import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import type {
  AddDownloadRequest,
  AppSettings,
  BrowserSetupResult,
  DownloadTask,
  ProbeResult,
} from "../types/download";

export const api = {
  probeUrl: (url: string, headers?: Record<string, string>) =>
    invoke<ProbeResult>("probe_download_url", { url, headers }),

  startDownload: (request: AddDownloadRequest) =>
    invoke<DownloadTask>("start_download", { request }),

  pauseDownload: (id: string) => invoke<void>("pause_download", { id }),

  resumeDownload: (id: string) => invoke<void>("resume_download", { id }),

  cancelDownload: (id: string) => invoke<void>("cancel_download", { id }),

  removeDownload: (id: string, deleteFile = false) =>
    invoke<void>("remove_download", { id, deleteFile }),

  pauseAll: () => invoke<void>("pause_all_downloads"),

  resumeAll: () => invoke<void>("resume_all_downloads"),

  getDownloads: () => invoke<DownloadTask[]>("get_downloads"),

  getSettings: () => invoke<AppSettings>("get_settings"),

  updateSettings: (settings: AppSettings) =>
    invoke<AppSettings>("update_settings", { settings }),

  regenerateBridgeToken: () =>
    invoke<AppSettings>("regenerate_bridge_token"),

  setupBrowserExtension: (browser: "chrome" | "edge" = "chrome") =>
    invoke<BrowserSetupResult>("setup_browser_extension", { browser }),

  pickFolder: async (defaultPath?: string): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      defaultPath,
    });
    return typeof selected === "string" ? selected : null;
  },

  openDownloadedFile: (path: string) => openPath(path),

  revealDownloadedFile: (path: string) => revealItemInDir(path),

  openExternalUrl: (url: string) => openUrl(url),
};
