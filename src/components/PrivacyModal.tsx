import {
  ClipboardCheck,
  Database,
  ExternalLink,
  EyeOff,
  Globe,
  PlugZap,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/tauri";

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyModal({ open, onClose }: PrivacyModalProps) {
  const { t } = useTranslation();

  if (!open) return null;

  const sections = [
    {
      icon: Database,
      title: t("privacy.sections.localStorageTitle"),
      body: t("privacy.sections.localStorageBody"),
    },
    {
      icon: EyeOff,
      title: t("privacy.sections.noTrackingTitle"),
      body: t("privacy.sections.noTrackingBody"),
    },
    {
      icon: PlugZap,
      title: t("privacy.sections.bridgeTitle"),
      body: t("privacy.sections.bridgeBody"),
    },
    {
      icon: ClipboardCheck,
      title: t("privacy.sections.clipboardTitle"),
      body: t("privacy.sections.clipboardBody"),
    },
    {
      icon: Globe,
      title: t("privacy.sections.contactTitle"),
      body: t("privacy.sections.contactBody"),
    },
  ];

  const handleVisitWebsite = async () => {
    try {
      await api.openExternalUrl("https://olovix.com");
    } catch {
      window.open("https://olovix.com", "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 dark:bg-[#05030b]/72 backdrop-blur-lg p-4 animate-backdrop">
      <div className="glass-panel animate-spring-modal rounded-[28px] w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-violet-950/10 dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl liquid-cta flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="text-start">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {t("privacy.title")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-violet-200/70">
                {t("privacy.subtitle")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="apple-press p-1.5 rounded-full text-slate-400 dark:text-violet-200/70 hover:text-slate-900 dark:hover:text-white hover:bg-violet-500/10 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Privacy Content */}
        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-3 rounded-2xl bg-violet-600/10 dark:bg-violet-500/15 border border-violet-500/25">
            <p className="text-xs leading-relaxed text-slate-700 dark:text-violet-100 text-start flex-1">
              {t("privacy.intro")}
            </p>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full liquid-pill text-violet-700 dark:text-violet-300 shrink-0">
              {t("privacy.updated")}
            </span>
          </div>

          <div className="space-y-3">
            {sections.map((sec) => {
              const Icon = sec.icon;
              return (
                <div
                  key={sec.title}
                  className="p-4 rounded-2xl liquid-pill space-y-1.5 text-start"
                >
                  <h3 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Icon className="w-4 h-4 text-violet-600 dark:text-violet-300 shrink-0" />
                    <span>{sec.title}</span>
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-violet-200/75">
                    {sec.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-violet-950/10 dark:border-white/[0.08] bg-white/40 dark:bg-black/20 shrink-0">
          <button
            type="button"
            onClick={handleVisitWebsite}
            className="apple-press inline-flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300 hover:text-violet-900 dark:hover:text-white transition cursor-pointer"
          >
            <span>
              {t("app.developedBy")} {t("app.company")} · {t("app.website")}
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="apple-press px-5 py-2 rounded-full liquid-cta text-white text-xs font-bold cursor-pointer"
          >
            {t("actions.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
