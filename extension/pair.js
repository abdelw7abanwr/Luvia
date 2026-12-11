(() => {
  const root = document.getElementById("luvia-pair-root");
  if (!root) return;

  const port = Number(root.getAttribute("data-luvia-port")) || 17890;
  const token = (root.getAttribute("data-luvia-token") || "").trim();
  if (!token) return;

  chrome.runtime.sendMessage({ type: "AUTO_PAIR", port, token }, (res) => {
    const pill = document.getElementById("pair-status");
    if (pill && res?.ok) {
      pill.textContent = "✓ تم الربط تلقائياً مع Luvia! · Paired Automatically";
    }
  });
})();
