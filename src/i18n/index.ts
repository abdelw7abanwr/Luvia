import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import ar from "./locales/ar.json";

export type SupportedLanguage = "en" | "ar";

const STORAGE_KEY = "luvia.language";

export function getInitialLanguage(): SupportedLanguage {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "ar" || stored === "en") {
    return stored;
  }
  return navigator.language.toLowerCase().startsWith("ar") ? "ar" : "en";
}

export function applyDocumentDirection(lang: SupportedLanguage): void {
  const dir = lang === "ar" ? "rtl" : "ltr";
  document.documentElement.dir = dir;
  document.documentElement.lang = lang;
  localStorage.setItem(STORAGE_KEY, lang);
}

const initialLanguage = getInitialLanguage();

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ar: { translation: ar },
  },
  lng: initialLanguage,
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

applyDocumentDirection(initialLanguage);

i18n.on("languageChanged", (lng) => {
  const normalized: SupportedLanguage = lng === "ar" ? "ar" : "en";
  applyDocumentDirection(normalized);
});

export default i18n;
