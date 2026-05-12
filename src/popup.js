const statusEl = document.querySelector("#status");
const openOptionsButton = document.querySelector("#open-options");

init();

openOptionsButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

async function init() {
  const settings = await chrome.storage.local.get({
    provider: "anthropic",
    anthropicApiKey: "",
    openaiApiKey: ""
  });
  const hasKey = settings.provider === "openai"
    ? Boolean(settings.openaiApiKey)
    : Boolean(settings.anthropicApiKey);
  const providerName = settings.provider === "openai" ? "OpenAI" : "Anthropic";

  statusEl.textContent = hasKey
    ? `Ready in Gmail compose windows using ${providerName}.`
    : `Save your ${providerName} API key before using Mail Agent.`;
}
