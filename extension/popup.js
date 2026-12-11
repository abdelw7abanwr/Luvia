const enabledInput = document.getElementById("enabledInput");
const portInput = document.getElementById("portInput");
const tokenInput = document.getElementById("tokenInput");
const statusBadge = document.getElementById("statusBadge");
const saveBtn = document.getElementById("saveBtn");
const testBtn = document.getElementById("testBtn");

function setBadge(text, state) {
  statusBadge.textContent = text;
  statusBadge.className = "badge" + (state ? ` ${state}` : "");
}

async function testConnection() {
  setBadge("Checking...", "");
  const port = Number(portInput.value) || 17890;
  const token = tokenInput.value.trim();

  const res = await chrome.runtime.sendMessage({
    type: "TEST_CONNECTION",
    port,
    token,
  });

  if (res?.ok) {
    if (res.token && !tokenInput.value.trim()) {
      tokenInput.value = res.token;
    }
    setBadge("Connected", "ok");
  } else if (res?.status === "unauthorized") {
    setBadge("Invalid Token", "err");
  } else {
    setBadge("Luvia Offline", "err");
  }
}

async function loadConfig() {
  const cfg = await chrome.storage.local.get({
    enabled: true,
    port: 17890,
    token: "",
  });
  enabledInput.checked = Boolean(cfg.enabled);
  portInput.value = String(cfg.port || 17890);
  tokenInput.value = String(cfg.token || "");
  await testConnection();
}

saveBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({
    enabled: enabledInput.checked,
    port: Number(portInput.value) || 17890,
    token: tokenInput.value.trim(),
  });
  await testConnection();
});

testBtn.addEventListener("click", testConnection);

loadConfig();
