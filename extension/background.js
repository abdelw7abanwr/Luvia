const DEFAULT_CONFIG = {
  enabled: true,
  port: 17890,
  token: "",
};

async function loadBundledConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL("config.json"), {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.token === "string" && data.token.trim()) {
      return {
        enabled: data.enabled !== false,
        port: Number(data.port) || 17890,
        token: data.token.trim(),
      };
    }
  } catch {
    // config.json may not exist in Store builds; /pair handles auto-pairing there
  }
  return null;
}

async function getConfig(forceReloadBundled = false) {
  const stored = await chrome.storage.local.get(DEFAULT_CONFIG);
  let cfg = {
    enabled: Boolean(stored.enabled),
    port: Number(stored.port) || 17890,
    token: String(stored.token || "").trim(),
  };

  if (forceReloadBundled || !cfg.token) {
    const bundled = await loadBundledConfig();
    if (bundled) {
      cfg = {
        enabled: stored.enabled === undefined ? bundled.enabled : Boolean(stored.enabled),
        port: bundled.port,
        token: bundled.token,
      };
      await chrome.storage.local.set(cfg);
    }
  }

  return cfg;
}

async function getCookiesHeader(targetUrl) {
  try {
    const cookies = await chrome.cookies.getAll({ url: targetUrl });
    if (!cookies || cookies.length === 0) return "";
    return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  } catch {
    return "";
  }
}

async function postDownload(cfg, { url, filename, referer, cookies }) {
  return fetch(`http://127.0.0.1:${cfg.port}/api/downloads`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Luvia-Token": cfg.token,
    },
    body: JSON.stringify({
      url,
      filename: filename || undefined,
      referer: referer || undefined,
      cookies: cookies || undefined,
      userAgent: navigator.userAgent,
      startImmediately: true,
    }),
  });
}

async function sendToLuvia({ url, filename, referer }) {
  let cfg = await getConfig(false);
  if (!cfg.token) {
    return { ok: false, reason: "Not paired yet" };
  }

  const cookies = await getCookiesHeader(url);

  try {
    let response = await postDownload(cfg, { url, filename, referer, cookies });

    // If token rotated in Luvia, auto-reload bundled config.json and retry once
    if (response.status === 401) {
      cfg = await getConfig(true);
      if (cfg.token) {
        response = await postDownload(cfg, { url, filename, referer, cookies });
      }
    }

    if (!response.ok) {
      return { ok: false, reason: `HTTP ${response.status}` };
    }
    const data = await response.json();
    return { ok: Boolean(data.ok), data };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await getConfig(true);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "luvia-download-link",
      title: "Download with Luvia",
      contexts: ["link", "image", "video", "audio"],
    });
  });
});

chrome.runtime.onStartup.addListener(async () => {
  await getConfig(true);
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "luvia-download-link") return;
  const targetUrl = info.linkUrl || info.srcUrl;
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return;

  const res = await sendToLuvia({
    url: targetUrl,
    referer: tab?.url || info.pageUrl || "",
  });

  if (res.ok) {
    await chrome.action.setBadgeText({ text: "✓" });
    await chrome.action.setBadgeBackgroundColor({ color: "#7c3aed" });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: "" });
    }, 2000);
  }
});

chrome.downloads.onCreated.addListener(async (item) => {
  const cfg = await getConfig(false);
  if (!cfg.enabled || !cfg.token) return;

  const targetUrl = item.finalUrl || item.url;
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    return;
  }

  const filename = item.filename
    ? item.filename.split(/[\\/]/).pop()
    : undefined;

  const res = await sendToLuvia({
    url: targetUrl,
    filename,
    referer: item.referrer || "",
  });

  // Only cancel browser download if Luvia successfully accepted the task
  if (res.ok) {
    try {
      await chrome.downloads.cancel(item.id);
      await chrome.downloads.erase({ id: item.id });
    } catch {
      // Ignore if already cancelled
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "AUTO_PAIR") {
    (async () => {
      const port = Number(msg.port) || 17890;
      const token = String(msg.token || "").trim();
      if (!token) {
        sendResponse({ ok: false });
        return;
      }
      await chrome.storage.local.set({ enabled: true, port, token });
      await chrome.action.setBadgeText({ text: "✓" });
      await chrome.action.setBadgeBackgroundColor({ color: "#10b981" });
      setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2500);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg?.type === "TEST_CONNECTION") {
    (async () => {
      let cfg = await getConfig(false);
      const port = Number(msg.port) || cfg.port;
      let token = typeof msg.token === "string" && msg.token.trim()
        ? msg.token.trim()
        : cfg.token;

      try {
        let res = await fetch(`http://127.0.0.1:${port}/api/ping`, {
          headers: { "X-Luvia-Token": token },
        });
        if (res.status === 401) {
          cfg = await getConfig(true);
          token = cfg.token;
          res = await fetch(`http://127.0.0.1:${cfg.port}/api/ping`, {
            headers: { "X-Luvia-Token": token },
          });
        }

        if (res.ok) {
          sendResponse({ ok: true, status: "connected", port, token });
        } else if (res.status === 401) {
          sendResponse({ ok: false, status: "unauthorized" });
        } else {
          sendResponse({ ok: false, status: `HTTP ${res.status}` });
        }
      } catch {
        sendResponse({ ok: false, status: "offline" });
      }
    })();
    return true;
  }

  return false;
});
