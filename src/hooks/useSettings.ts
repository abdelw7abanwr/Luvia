import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/tauri";
import type { AppSettings } from "../types/download";

export function useSettings() {
  const { i18n } = useTranslation();
  const [settings, setSettings] = useState<AppSettings | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s);
      if (s.language && s.language !== i18n.language) {
        await i18n.changeLanguage(s.language);
      }
    } catch (err) {
      console.error("Failed to load settings:", err);
    }
  }, [i18n]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveSettings = useCallback(
    async (next: AppSettings) => {
      const saved = await api.updateSettings(next);
      setSettings(saved);
      if (saved.language !== i18n.language) {
        await i18n.changeLanguage(saved.language);
      }
      return saved;
    },
    [i18n]
  );

  const toggleLanguage = useCallback(async () => {
    const nextLang: "en" | "ar" = i18n.language === "ar" ? "en" : "ar";
    await i18n.changeLanguage(nextLang);
    if (settings) {
      const updated = { ...settings, language: nextLang };
      setSettings(updated);
      try {
        await api.updateSettings(updated);
      } catch (err) {
        console.error("Failed to persist language:", err);
      }
    }
  }, [i18n, settings]);

  const regenerateToken = useCallback(async () => {
    const updated = await api.regenerateBridgeToken();
    setSettings(updated);
    return updated;
  }, []);

  return { settings, saveSettings, toggleLanguage, regenerateToken };
}
