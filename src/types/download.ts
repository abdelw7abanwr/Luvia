export type DownloadStatus =
  | "queued"
  | "downloading"
  | "paused"
  | "merging"
  | "completed"
  | "failed"
  | "cancelled";

export type FileCategory =
  | "videos"
  | "programs"
  | "compressed"
  | "documents"
  | "music"
  | "other";

export type FilterKey =
  | "all"
  | "downloading"
  | "completed"
  | "queued"
  | FileCategory;

export interface ChunkState {
  index: number;
  startByte: number;
  endByte: number;
  downloaded: number;
  status: string;
}

export interface DownloadTask {
  id: string;
  url: string;
  filename: string;
  saveDir: string;
  filePath: string;
  category: FileCategory;
  totalSize: number | null;
  downloadedBytes: number;
  speedBps: number;
  etaSeconds: number | null;
  status: DownloadStatus;
  threads: number;
  supportsRange: boolean;
  etag: string | null;
  headersJson: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  chunks: ChunkState[];
}

export interface AppSettings {
  language: "en" | "ar";
  defaultSaveDir: string;
  maxConcurrentDownloads: number;
  defaultThreads: number;
  autoCategorize: boolean;
  clipboardMonitor: boolean;
  bridgePort: number;
  bridgeToken: string;
}

export interface AddDownloadRequest {
  url: string;
  filename?: string;
  saveDir?: string;
  threads?: number;
  headers?: Record<string, string>;
  startImmediately?: boolean;
}

export interface ProbeResult {
  url: string;
  filename: string;
  totalSize: number | null;
  supportsRange: boolean;
  category: FileCategory;
  contentType: string | null;
  etag: string | null;
}

export interface DownloadProgressEvent {
  id: string;
  status: DownloadStatus;
  totalSize: number | null;
  downloadedBytes: number;
  speedBps: number;
  etaSeconds: number | null;
  percentage: number;
  chunks: ChunkState[];
  errorMessage: string | null;
}

export interface BrowserSetupResult {
  extensionDir: string | null;
  configSynced: boolean;
  registryRegistered: boolean;
  mode: string;
  message: string;
}
