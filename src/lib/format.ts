export function formatBytes(bytes: number | null | undefined, lang = "en"): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) {
    return lang === "ar" ? "غير معروف" : "Unknown";
  }
  if (bytes === 0) return lang === "ar" ? "0 ب" : "0 B";

  const units =
    lang === "ar"
      ? ["ب", "ك.ب", "م.ب", "ج.ب", "ت.ب"]
      : ["B", "KB", "MB", "GB", "TB"];

  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const val = bytes / Math.pow(k, i);
  const decimals = i === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[i]}`;
}

export function formatSpeed(bps: number, lang = "en"): string {
  if (!bps || bps <= 0) return "—";
  const base = formatBytes(bps, lang);
  return lang === "ar" ? `${base}/ث` : `${base}/s`;
}

export function formatEta(seconds: number | null | undefined, lang = "en"): string {
  if (seconds === null || seconds === undefined || seconds < 0 || !Number.isFinite(seconds)) {
    return "—";
  }
  if (seconds === 0) return lang === "ar" ? "ثوانٍ" : "< 1s";

  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (lang === "ar") {
    if (hrs > 0) return `${hrs}س ${mins}د`;
    if (mins > 0) return `${mins}د ${secs}ث`;
    return `${secs}ث`;
  }

  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function calcPercentage(downloaded: number, total: number | null): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.max(0, (downloaded / total) * 100));
}
