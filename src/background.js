const ANTHROPIC_ENDPOINT = "https://api.anthropic.com/v1/messages";
const OPENAI_ENDPOINT = "https://api.openai.com/v1/responses";
const DEFAULT_PROVIDER = "anthropic";
const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-20250514";
const DEFAULT_OPENAI_MODEL = "gpt-5.5";
const DEFAULT_REPLY_TONE = "clear, concise, and helpful";
const DEFAULT_MAX_OUTPUT_TOKENS = 700;

const ANTHROPIC_ERROR_MESSAGES_BY_STATUS = {
  401: "Anthropic API key is invalid. Check the key in extension options.",
  403: "Anthropic rejected this request. Check API key permissions and browser access settings.",
  429: "Anthropic rate limit reached. Try again later.",
  500: "Anthropic is temporarily unavailable. Try again later.",
  529: "Anthropic is overloaded. Try again later."
};

const OPENAI_ERROR_MESSAGES_BY_STATUS = {
  401: "OpenAI API key is invalid. Check the key in extension options.",
  403: "OpenAI rejected this request. Check API key permissions.",
  429: "OpenAI rate limit reached. Try again later.",
  500: "OpenAI is temporarily unavailable. Try again later.",
  503: "OpenAI is temporarily unavailable. Try again later."
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "MAIL_AGENT_GENERATE_REPLY") {
    return false;
  }

  generateReply(message.payload)
    .then((reply) => sendResponse({ ok: true, reply }))
    .catch((error) => {
      console.error("Mail Agent generation failed", error);
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Unknown error"
      });
    });

  return true;
});

async function generateReply(payload) {
  const settings = await chrome.storage.local.get({
    provider: DEFAULT_PROVIDER,
    anthropicApiKey: "",
    anthropicModel: DEFAULT_ANTHROPIC_MODEL,
    openaiApiKey: "",
    openaiModel: DEFAULT_OPENAI_MODEL,
    replyTone: DEFAULT_REPLY_TONE,
    maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS
  });

  if (settings.provider === "openai") {
    return generateWithOpenAI(payload, settings);
  }

  return generateWithAnthropic(payload, settings);
}

async function generateWithAnthropic(payload, settings) {
  if (!settings.anthropicApiKey) {
    throw new Error("Anthropic API key is missing. Open the extension options and save your key.");
  }

  const prompt = buildUserPrompt(payload, settings);

  const response = await fetch(ANTHROPIC_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": settings.anthropicApiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model: settings.anthropicModel || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: readMaxOutputTokens(settings),
      system: buildSystemPrompt(settings),
      messages: [
        {
          role: "user",
          content: prompt
        }
      ]
    })
  });

  if (!response.ok) {
    await throwProviderError(response, ANTHROPIC_ERROR_MESSAGES_BY_STATUS, "Anthropic API request failed.");
  }

  const data = await response.json();
  const textBlock = Array.isArray(data.content)
    ? data.content.find((block) => block.type === "text")
    : null;

  if (!textBlock?.text) {
    throw new Error("Anthropic API returned an empty response.");
  }

  return textBlock.text.trim();
}

async function generateWithOpenAI(payload, settings) {
  if (!settings.openaiApiKey) {
    throw new Error("OpenAI API key is missing. Open the extension options and save your key.");
  }

  const response = await fetch(OPENAI_ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": `Bearer ${settings.openaiApiKey}`
    },
    body: JSON.stringify({
      model: settings.openaiModel || DEFAULT_OPENAI_MODEL,
      instructions: buildSystemPrompt(settings),
      input: buildUserPrompt(payload, settings),
      max_output_tokens: readMaxOutputTokens(settings)
    })
  });

  if (!response.ok) {
    await throwProviderError(response, OPENAI_ERROR_MESSAGES_BY_STATUS, "OpenAI API request failed.");
  }

  const data = await response.json();
  const reply = extractOpenAIText(data);

  if (!reply) {
    throw new Error("OpenAI API returned an empty response.");
  }

  return reply;
}

function buildSystemPrompt(settings) {
  return [
    "You are helping write an email.",
    `Tone: ${settings.replyTone || DEFAULT_REPLY_TONE}`,
    "Do not copy an existing signature, footer, or quoted boilerplate unless the user explicitly asks for it.",
    "Write only the email body.",
    "Do not include a subject line or markdown."
  ].join(" ");
}

function buildUserPrompt(payload) {
  const subject = payload?.subject || "No subject";
  const threadText = payload?.threadText || "";
  const draftText = payload?.draftText || "";
  const selectedText = payload?.selectedText || "";
  const userInstruction = payload?.userInstruction || "";

  return [
    `Subject: ${subject}`,
    userInstruction ? `User instruction:\n${userInstruction}` : "",
    selectedText ? `Selected text:\n${selectedText}` : "",
    threadText ? `Email thread:\n${threadText}` : "",
    draftText ? `Existing draft:\n${draftText}` : ""
  ]
    .filter(Boolean)
    .join("\n\n");
}

function extractOpenAIText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (!Array.isArray(data.output)) {
    return "";
  }

  return data.output
    .flatMap((item) => Array.isArray(item.content) ? item.content : [])
    .map((content) => content.text || content.output_text || "")
    .filter(Boolean)
    .join("\n")
    .trim();
}

function readMaxOutputTokens(settings) {
  const value = Number(settings.maxOutputTokens);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_OUTPUT_TOKENS;
}

async function throwProviderError(response, messagesByStatus, fallbackMessage) {
  const body = await response.text();
  const message = messagesByStatus[response.status] || fallbackMessage;
  throw new Error(`${message} (${response.status}) ${body}`);
}
