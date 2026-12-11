<div align="center">

<img src="./assets/icon.png" alt="Luvia App Icon" width="104" height="104" />

# Luvia

### Ultra-Lightweight, High-Performance Open Source Download Manager for Windows

**Built with Rust, Tauri v2, React 19 & Apple Liquid Glass Aesthetics**
Developed by **[Olovix](https://olovix.com)**

<p>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-7c3aed?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Open%20Source-%E2%9D%A4-a855f7?style=for-the-badge" alt="Open Source" />
  <img src="https://img.shields.io/badge/Rust-Engine-1e1633?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=111" alt="React 19" />
  <img src="https://img.shields.io/badge/Tailwind-v4-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind v4" />
  <a href="https://github.com/abdelw7abanwr/Luvia/releases/latest">
    <img src="https://img.shields.io/badge/Download%20for%20Windows-v0.1.0%20(3.37%20MB)-7c3aed?style=for-the-badge&logo=windows&logoColor=white" alt="Download Luvia for Windows" />
  </a>
  <a href="https://olovix.com">
    <img src="https://img.shields.io/badge/By-Olovix.com-6d28d9?style=for-the-badge" alt="Olovix" />
  </a>
</p>

<p>
  <a href="https://github.com/abdelw7abanwr/Luvia/releases/latest"><strong>⬇️ Download Windows Installer (v0.1.0)</strong></a> •
  <a href="#-key-features">Features</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-browser-integration-chrome--edge">Browser Extension</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-build-from-source">Build from Source</a> •
  <a href="#-النسخة-العربية">العربية</a>
</p>

<br />

<img src="./assets/banner.jpg" alt="Luvia — Ultra-Fast Open Source Download Manager by Olovix" width="100%" />

</div>

---

## ✨ Why Luvia?

Traditional Windows download managers are either closed-source, bloated with ads/trial nags, or stuck with 2005-era UIs. **Luvia** is a **100% open-source**, privacy-first alternative engineered from scratch in **Rust** and **Tauri v2** — delivering blazing multi-threaded download speeds inside a **3.37 MB** installer with a modern **Apple Liquid Glass** interface.

| Capability | **Luvia (Open Source)** | Traditional Download Managers |
| :--- | :---: | :---: |
| **License & Price** | **100% Free & Open Source (MIT)** | Paid / Closed-Source / Ad-Supported |
| **Windows Installer Size** | **~3.37 MB** (LZMA Native Binary) | 20 MB – 120 MB+ |
| **Memory Footprint** | **Ultra-Low RAM** (Direct-to-disk streaming) | Heavy Electron / Legacy Runtime |
| **Multi-Threaded Engine** | **1–16× HTTP Range** + Auto Single-Stream Fallback | Varies |
| **Telemetry & Tracking** | **Zero** (100% Local SQLite) | Often collects usage analytics |
| **Design & Themes** | **Apple Liquid Glass** (Dark + Light Mode) | Outdated UI |
| **Bilingual RTL/LTR** | **Native English & Arabic** (`Baloo Bhaijaan 2`) | Partial / Broken RTL |

---

## 🚀 Key Features

- **⚡ Multi-Threaded Rust Download Engine (`tokio` + `reqwest`)**
  - Splits files across **1 to 16 concurrent HTTP `Range` connections** for maximum bandwidth saturation.
  - Automatically falls back to a clean **single-stream download** when a server does not support `Accept-Ranges`.
  - Streams chunks directly to disk (`.luvia.part.*`) using tiny 64 KiB write buffers and merges them sequentially — keeping RAM usage near zero even on multi-gigabyte ISOs.
  - Supports instant **Pause, Crash-Safe Resume, Cancel, and Auto-Retry** with exponential backoff (`1s → 2s → 4s → 8s → 16s`).
  - Uses **Windows Native Schannel TLS** — zero OpenSSL bloat, smaller binary, and native OS certificate trust.

- **💾 Persistent SQLite Queue & Auto-Categorization**
  - Backed by statically bundled **SQLite (`rusqlite`, WAL mode)** so active and paused tasks survive restarts and power drops with exact per-chunk byte offsets.
  - Configurable concurrent download queue (`1–10` active tasks).
  - Automatically sorts downloads into clean subfolders: **Videos, Programs, Compressed, Documents, Music, and Other**.

- **🧩 One-Click Browser Extension Bridge (Chrome & Edge)**
  - Embedded **`axum` local HTTP + WebSocket API** on `127.0.0.1:17890` protected by a per-device `X-Luvia-Token`.
  - Companion **Manifest V3 extension** (`/extension`) intercepts downloads & right-click *"Download with Luvia"* actions, forwarding browser cookies and `Referer` headers directly to Luvia.
  - **Zero manual token copy-paste**: automatic `config.json` sync + local `/pair` auto-handshake + Windows `HKCU` Registry registration support.

- **💎 Apple Liquid Glass UI (Light & Dark Mode)**
  - Crafted with living ambient violet refractive orbs, specular glass rim highlights, shimmering **Liquid Progress Bars**, authentic **12-blade Apple Activity Indicators**, iOS/macOS spring switches, and an expandable **Live Per-Chunk Segment Map**.
  - Styled with **`Baloo Bhaijaan 2`** for ultra-clean typography across both English and Arabic.

- **🌍 Full Bilingual i18n (English LTR & Arabic RTL)**
  - Powered by `i18next` & `react-i18next` with Tailwind CSS v4 logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`).
  - Instant 1-click language switching in the titlebar with automatic `dir` / `lang` mirroring persisted in SQLite.

- **🪶 System Tray & Optional Clipboard Monitor**
  - Closing the window minimizes Luvia to the **Windows System Tray** while the Rust engine finishes your downloads quietly in the background.
  - Optional opt-in clipboard watcher detects direct download URLs and opens the Add Download dialog automatically.

---

## 🧠 Architecture

```mermaid
flowchart LR
    EXT["Chrome / Edge MV3 Extension"] -->|"HTTP/WS 127.0.0.1 + X-Luvia-Token"| BRIDGE["Axum Local Bridge Server"]
    UI["React 19 + Tailwind v4 Liquid Glass UI"] <-->|"Tauri v2 IPC + Live Progress Events (250ms)"| MGR["Rust DownloadManager & Queue"]
    BRIDGE --> MGR
    MGR --> ENG["Tokio Multi-Threaded Range Engine (1-16x)"]
    MGR <--> DB[("SQLite WAL (luvia.db)")]
    ENG -->|"64 KiB Direct Stream + Merge"| DISK["Auto-Categorized Disk Storage"]
```

---

## 📦 Quick Start

### Option 1 — Install on Windows (Recommended)

1. Download the official Windows installer from **[GitHub Releases (Latest)](https://github.com/abdelw7abanwr/Luvia/releases/latest)**:
   - **[`Luvia-Setup-0.1.0-x64.exe`](https://github.com/abdelw7abanwr/Luvia/releases/latest/download/Luvia-Setup-0.1.0-x64.exe)** *(only **3.37 MB**, no Admin/UAC prompt required — installs per-user with Desktop & Start Menu shortcuts and clean Uninstaller)*.
2. Launch **Luvia** and press **`Ctrl + N`** (or click **Add Download**) to start downloading at full speed.

### Option 2 — Portable Executable

Run `src-tauri/target/release/luvia.exe` directly — no installation required.

---

## 🌐 Browser Integration (Chrome & Edge)

1. Open **Luvia** and click **"Connect Browser"** at the bottom of the sidebar (or choose **Connect Chrome / Connect Edge** in **Settings**).
2. Luvia automatically syncs your local authentication token into the extension — **no manual token copying needed**.
3. On first local setup, enable **Developer mode** in `chrome://extensions` (or `edge://extensions`), click **Load unpacked**, and select the opened `extension` folder.
4. Every file you download in the browser (or right-click → **"Download with Luvia"**) is now handed off to Luvia's multi-threaded Rust engine automatically!

---

## 🛠️ Build from Source

### Prerequisites

- **Node.js** `20+` & `npm`
- **Rust** (`rustup` — `stable-x86_64-pc-windows-msvc` or `stable-x86_64-pc-windows-gnullvm`)
- **WebView2 Runtime** (pre-installed on Windows 10/11)

### Clone & Run in Development

```bash
git clone https://github.com/abdelw7abanwr/Luvia.git
cd Luvia
npm install
npm run tauri dev
```

### Build Production Release & Windows Installer

```bash
# 1. Build optimized Rust binary + frontend bundle
npm run tauri build

# 2. (Optional) Package bilingual Windows Setup .exe with NSIS 3.x
makensis /INPUTCHARSET UTF8 src-tauri/installer/luvia-installer.nsi
```

---

## 📂 Project Structure

```text
Luvia/
├── assets/                          # README promotional banner & app icon
├── extension/                       # Companion Chrome / Edge Manifest V3 extension
│   ├── manifest.json
│   ├── background.js                # Download interceptor + auto-token sync
│   ├── pair.js                      # Zero-token local /pair auto-handshaker
│   └── popup.html / popup.js
├── src/                             # React 19 + TypeScript + Tailwind CSS v4 UI
│   ├── components/                  # TitleBar, Sidebar, DownloadItem, ChunkVisualizer, Modals, AppleSpinner
│   ├── hooks/                       # useDownloads, useSettings, useTheme
│   ├── i18n/                        # i18next setup + en.json / ar.json locales
│   └── lib/                         # Typed Tauri IPC client & locale-aware formatters
├── src-tauri/                       # Rust + Tauri v2 backend
│   ├── src/
│   │   ├── engine/                  # Multi-threaded Range downloader + queue scheduler
│   │   ├── bridge/                  # Axum local HTTP/WS API on 127.0.0.1
│   │   ├── db.rs                    # SQLite WAL persistence & crash recovery
│   │   ├── categorizer.rs           # Auto-categorization & filename sanitization
│   │   ├── browser_setup.rs         # Auto-pairing & Windows Registry integration
│   │   ├── clipboard.rs             # Optional clipboard URL detector
│   │   ├── tray.rs                  # System Tray background lifecycle
│   │   └── commands.rs              # Tauri v2 IPC commands
│   └── installer/
│       └── luvia-installer.nsi      # Bilingual EN/AR Windows NSIS installer script
└── LICENSE                          # MIT License
```

---

## 🔒 Privacy & Security

Luvia is built with a **strict local-first philosophy** (also viewable inside the app's built-in **Privacy Policy** page):

- **100% Local Storage** — Download tasks, chunk states, and settings live strictly in your local SQLite database (`luvia.db`).
- **Zero Telemetry** — No analytics, no tracking, no background phone-home requests.
- **Scoped Local Bridge** — The browser bridge binds exclusively to `127.0.0.1` and requires a per-device `X-Luvia-Token`.
- **Opt-In Clipboard Monitor** — Disabled by default; never logs or transmits clipboard data.

---

## 🤝 Contributing

Contributions, bug reports, feature ideas, and translations are always welcome!

1. Fork the repository
2. Create your feature branch (`git checkout -b feat/amazing-feature`)
3. Commit your changes (`git commit -m "feat: add amazing feature"`)
4. Push to the branch (`git push origin feat/amazing-feature`)
5. Open a **Pull Request**

If you find **Luvia** useful, consider giving the repository a **⭐ Star** to support open-source development!

---

<div dir="rtl" align="right">

## 🇪🇬 النسخة العربية

**لوفيا (Luvia)** هو مدير تحميل ملفات **مفتوح المصدر 100%** فائق السرعة وخفيف جداً لنظام **Windows**، من تطوير شركة **[Olovix](https://olovix.com)** ومبني باستخدام **Rust** و **Tauri v2** و **React 19**.

### أبرز المميزات
- **سرعة تحميل قصوى:** تقسيم الملفات حتى **16 اتصال متزامن** عبر `HTTP Range` مع التحول التلقائي لاتصال واحد عند عدم دعم الخادم، واستئناف فوري من نفس البايت حتى بعد انقطاع الإنترنت أو إعادة تشغيل الجهاز.
- **خفيف جداً على الرام والقرص:** حجم ملف التثبيت **3.37 ميجابايت فقط**، ويكتب الأجزاء مباشرة على القرص بأقل استهلاك RAM ممكن.
- **واجهة Apple Liquid Glass عصرية:** دعم كامل للوضعين **الفاتح والداكن** بالهوية البنفسجية وخط **`Baloo Bhaijaan 2`**، ومؤثرات زجاجية حية، وخريطة مباشرة لمتابعة تقدم كل جزء.
- **دعم عربي وإنجليزي كامل (RTL / LTR):** تبديل فوري بين العربية والإنجليزية بضغطة زر.
- **ربط تلقائي مع Chrome و Edge:** إضافة متصفح مدمجة (`/extension`) لالتقاط التحميلات تلقائياً بضغطة زر بدون نسخ أي Token.
- **خصوصية مطلقة ومفتوح المصدر (MIT):** بدون إعلانات، بدون تتبّع، وجميع بياناتك محفوظة محلياً 100% على جهازك.

</div>

---

<div align="center">

**Developed with ❤️ by [Olovix](https://olovix.com)**

Licensed under the [MIT License](./LICENSE) © 2026 Olovix

</div>
