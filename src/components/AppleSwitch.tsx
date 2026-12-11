interface AppleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Apple iOS / macOS Liquid Glass Toggle Switch
 */
export function AppleSwitch({ checked, onChange }: AppleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-250 cursor-pointer apple-press ${
        checked
          ? "bg-gradient-to-r from-violet-600 to-purple-500 shadow-inner shadow-violet-900/20"
          : "bg-slate-300/90 dark:bg-violet-950/90 border border-violet-950/10 dark:border-white/10"
      }`}
    >
      <span
        className={`pointer-events-none block h-5 w-5 rounded-full bg-white shadow-md shadow-black/25 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          checked
            ? "ltr:translate-x-5 rtl:-translate-x-5"
            : "translate-x-0"
        }`}
      />
    </button>
  );
}
