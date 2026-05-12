const form = document.querySelector("#settings-form");
const providerInput = document.querySelector("#provider");
const anthropicApiKeyInput = document.querySelector("#anthropic-api-key");
const anthropicModelInput = document.querySelector("#anthropic-model");
const openaiApiKeyInput = document.querySelector("#openai-api-key");
const openaiModelInput = document.querySelector("#openai-model");
const toneInput = document.querySelector("#tone");
const statusEl = document.querySelector("#status");
const DEFAULT_PROVIDER = "anthropic";
const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-20250514";
const DEFAULT_OPENAI_MODEL = "gpt-5.5";
const LEGACY_OPENAI_MODELS = new Set(["gpt-5", "gpt-4.1", "gpt-4.1-mini"]);
const DEFAULT_REPLY_TONE = "clear, concise, and helpful";

restoreSettings();

providerInput.addEventListener("change", syncProviderFields);

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  await chrome.storage.local.set({
    provider: providerInput.value || DEFAULT_PROVIDER,
    anthropicApiKey: anthropicApiKeyInput.value.trim(),
    anthropicModel: anthropicModelInput.value || DEFAULT_ANTHROPIC_MODEL,
    openaiApiKey: openaiApiKeyInput.value.trim(),
    openaiModel: openaiModelInput.value || DEFAULT_OPENAI_MODEL,
    replyTone: toneInput.value.trim() || DEFAULT_REPLY_TONE
  });

  showStatus("Saved");
});

async function restoreSettings() {
  const settings = await chrome.storage.local.get({
    provider: DEFAULT_PROVIDER,
    anthropicApiKey: "",
    anthropicModel: DEFAULT_ANTHROPIC_MODEL,
    openaiApiKey: "",
    openaiModel: DEFAULT_OPENAI_MODEL,
    replyTone: DEFAULT_REPLY_TONE
  });

  providerInput.value = settings.provider;
  anthropicApiKeyInput.value = settings.anthropicApiKey;
  anthropicModelInput.value = settings.anthropicModel;
  openaiApiKeyInput.value = settings.openaiApiKey;
  const openaiModel = LEGACY_OPENAI_MODELS.has(settings.openaiModel)
    ? DEFAULT_OPENAI_MODEL
    : settings.openaiModel;
  openaiModelInput.value = hasOption(openaiModelInput, openaiModel)
    ? openaiModel
    : DEFAULT_OPENAI_MODEL;
  toneInput.value = settings.replyTone;
  syncProviderFields();
}

function showStatus(message) {
  statusEl.textContent = message;
  window.setTimeout(() => {
    statusEl.textContent = "";
  }, 2500);
}

function syncProviderFields() {
  const provider = providerInput.value;

  document.body.dataset.provider = provider;
  anthropicApiKeyInput.disabled = provider !== "anthropic";
  anthropicModelInput.disabled = provider !== "anthropic";
  openaiApiKeyInput.disabled = provider !== "openai";
  openaiModelInput.disabled = provider !== "openai";
}

function hasOption(select, value) {
  return Array.from(select.options).some((option) => option.value === value);
}
