const BUTTON_CLASS = "mail-agent-button";
const STATUS_CLASS = "mail-agent-status";
const INJECTED_ATTRIBUTE = "data-mail-agent-injected";
const BODY_SELECTOR = [
  "div[aria-label='Message Body'][contenteditable='true']",
  "div[role='textbox'][contenteditable='true']",
  "div.Am.Al.editable[contenteditable='true']"
].join(",");
const COMPOSE_ROOT_SELECTOR = [
  "div[role='dialog']",
  ".AD",
  ".M9",
  ".nH.Hd"
].join(",");
const TOOLBAR_SELECTOR = [
  ".gU.Up",
  ".btC",
  "div[role='toolbar']:not([aria-label*='서식']):not([aria-label*='format'])"
].join(",");

let observer;
let retryTimer;

init();

function init() {
  console.info("Mail Agent content script loaded", location.href);
  observeMailApps();
  decorateComposeAreas();
  decorateDaouComposeAreas();
  startDaouRetryLoop();
}

function observeMailApps() {
  observer = new MutationObserver(() => {
    decorateComposeAreas();
    decorateDaouComposeAreas();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

function startDaouRetryLoop() {
  window.clearInterval(retryTimer);
  retryTimer = window.setInterval(() => {
    decorateDaouComposeAreas();

    if (document.querySelector(".mail-agent-daou-button")) {
      window.clearInterval(retryTimer);
    }
  }, 1000);
}

function decorateDaouComposeAreas() {
  const toolbar = document.querySelector("#write_toolbar_wrap .critical");
  const composeRoot = document.querySelector("#mailWriteArea")
    || document.querySelector("#mainContentWrap")
    || toolbar?.closest("#write_toolbar_wrap")
    || toolbar;

  if (!toolbar || !composeRoot) {
    return;
  }

  if (toolbar.getAttribute(INJECTED_ATTRIBUTE) === "true" && toolbar.querySelector(".mail-agent-daou-button")) {
    return;
  }

  toolbar.removeAttribute(INJECTED_ATTRIBUTE);
  toolbar.querySelectorAll(".mail-agent-daou-button, .mail-agent-daou-status").forEach((node) => node.remove());

  const button = document.createElement("a");
  button.className = `${BUTTON_CLASS} mail-agent-daou-button btn_tool`;
  button.setAttribute("data-role", "button");
  button.setAttribute("role", "button");
  button.setAttribute("tabindex", "0");
  button.title = "Draft mail with Mail Agent";
  button.innerHTML = '<span class="txt">AI Reply</span>';
  button.addEventListener("click", (event) => {
    event.preventDefault();
    handleDaouGenerateClick(composeRoot, button);
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleDaouGenerateClick(composeRoot, button);
    }
  });

  const status = document.createElement("span");
  status.className = `${STATUS_CLASS} mail-agent-daou-status`;
  status.setAttribute("aria-live", "polite");

  toolbar.setAttribute(INJECTED_ATTRIBUTE, "true");
  toolbar.append(button, status);
  console.info("Mail Agent Daou button injected", toolbar);
}

async function handleDaouGenerateClick(composeRoot, button) {
  const status = composeRoot.querySelector(`.${STATUS_CLASS}`) || document.querySelector("#write_toolbar_wrap .critical .mail-agent-status");
  setBusy(button, status, true, "Drafting...");

  try {
    const payload = collectDaouEmailContext();
    const response = await chrome.runtime.sendMessage({
      type: "MAIL_AGENT_GENERATE_REPLY",
      payload
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Failed to generate reply.");
    }

    insertTextIntoDaouEditor(response.reply);
    setBusy(button, status, false, "Inserted");
  } catch (error) {
    console.error("Mail Agent failed in Daou Office", error);
    setBusy(button, status, false, error instanceof Error ? error.message : "Failed");
  }
}

function collectDaouEmailContext() {
  return {
    subject: document.querySelector("#subject")?.value?.trim() || document.querySelector("#mail_header_msg .txt")?.textContent?.trim() || "No subject",
    selectedText: window.getSelection()?.toString().trim() || "",
    draftText: readDaouEditorText(),
    threadText: ""
  };
}

function readDaouEditorText() {
  const editorDocument = getDaouEditorDocument();
  if (editorDocument?.body?.innerText?.trim()) {
    return editorDocument.body.innerText.trim();
  }

  const textarea = document.querySelector("textarea[name='smartEditor']");
  return htmlToText(textarea?.value || "");
}

function insertTextIntoDaouEditor(text) {
  const editorDocument = getDaouEditorDocument();
  if (editorDocument?.body) {
    const body = editorDocument.body;
    body.focus();
    const paragraph = editorDocument.createElement("p");
    paragraph.textContent = text;
    body.insertBefore(paragraph, body.firstChild);
    body.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    syncDaouHiddenTextarea();
    return;
  }

  const textarea = document.querySelector("textarea[name='smartEditor']");
  if (textarea) {
    textarea.value = `${escapeHtml(text)}<br><br>${textarea.value || ""}`;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }

  const prompt = document.querySelector("#ai_draft_prompt");
  if (prompt) {
    prompt.value = text;
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function getDaouEditorDocument() {
  const iframe = document.querySelector("#dext_frame_smartEditor, #textContentFrame");
  try {
    return iframe?.contentDocument || iframe?.contentWindow?.document || null;
  } catch (error) {
    return null;
  }
}

function syncDaouHiddenTextarea() {
  const editorDocument = getDaouEditorDocument();
  const textarea = document.querySelector("textarea[name='smartEditor']");
  if (editorDocument?.body && textarea) {
    textarea.value = editorDocument.body.innerHTML;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

function htmlToText(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.textContent.trim();
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function decorateComposeAreas() {
  const bodies = document.querySelectorAll(BODY_SELECTOR);

  bodies.forEach((body) => {
    const composeRoot = findComposeRoot(body);
    if (!composeRoot) {
      return;
    }

    const toolbar = findToolbar(composeRoot, body);
    if (!toolbar) {
      return;
    }

    const existingButton = composeRoot.querySelector(`.${BUTTON_CLASS}`);
    if (body.getAttribute(INJECTED_ATTRIBUTE) === "true" && existingButton && toolbar.contains(existingButton)) {
      return;
    }

    if (existingButton) {
      const existingStatus = composeRoot.querySelector(`.${STATUS_CLASS}`);
      toolbar.append(existingButton);
      if (existingStatus) {
        toolbar.append(existingStatus);
      }
      body.setAttribute(INJECTED_ATTRIBUTE, "true");
      return;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.textContent = "AI Reply";
    button.title = "Draft a reply with Mail Agent";
    button.addEventListener("click", () => handleGenerateClick(composeRoot, body, button));

    const status = document.createElement("span");
    status.className = STATUS_CLASS;
    status.setAttribute("aria-live", "polite");

    body.setAttribute(INJECTED_ATTRIBUTE, "true");
    toolbar.append(button, status);
  });
}

function findComposeRoot(body) {
  const directRoot = body.closest(COMPOSE_ROOT_SELECTOR);
  if (directRoot) {
    return directRoot;
  }

  let current = body.parentElement;
  let depth = 0;

  while (current && current !== document.body && depth < 12) {
    if (current.querySelector(TOOLBAR_SELECTOR)) {
      return current;
    }

    current = current.parentElement;
    depth += 1;
  }

  return body.parentElement;
}

function findToolbar(composeRoot, body) {
  const toolbar = findFirstVisible(composeRoot, [".gU.Up", ".btC"])
    || findFirstVisible(body.closest("table"), [".gU.Up", ".btC"])
    || findFirstVisible(composeRoot, ["div[role='toolbar']:not([aria-label*='서식']):not([aria-label*='format'])"])
    || findFirstVisible(body.parentElement, [".gU.Up", ".btC"]);

  if (toolbar) {
    return toolbar;
  }

  const fallback = document.createElement("div");
  fallback.className = "mail-agent-toolbar";
  body.insertAdjacentElement("afterend", fallback);
  return fallback;
}

function findFirstVisible(root, selectors) {
  if (!root) {
    return null;
  }

  for (const selector of selectors) {
    const candidates = Array.from(root.querySelectorAll(selector));
    const visible = candidates.find((candidate) => {
      const style = window.getComputedStyle(candidate);
      const rect = candidate.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    });

    if (visible) {
      return visible;
    }
  }

  return null;
}

async function handleGenerateClick(composeRoot, body, button) {
  const status = composeRoot.querySelector(`.${STATUS_CLASS}`);
  setBusy(button, status, true, "Drafting...");

  try {
    const payload = collectEmailContext(composeRoot, body);
    const response = await chrome.runtime.sendMessage({
      type: "MAIL_AGENT_GENERATE_REPLY",
      payload
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Failed to generate reply.");
    }

    insertTextIntoEditable(body, response.reply);
    setBusy(button, status, false, "Inserted");
  } catch (error) {
    console.error("Mail Agent failed", error);
    setBusy(button, status, false, error instanceof Error ? error.message : "Failed");
  }
}

function collectEmailContext(composeRoot, body) {
  return {
    subject: readSubject(),
    selectedText: window.getSelection()?.toString().trim() || "",
    draftText: body.innerText.trim(),
    threadText: collectThreadText(composeRoot)
  };
}

function readSubject() {
  const subjectInput = document.querySelector("input[name='subjectbox']");
  if (subjectInput?.value) {
    return subjectInput.value.trim();
  }

  const title = document.querySelector("h2.hP, [data-thread-perm-id] h2");
  return title?.textContent?.trim() || document.title.replace(/ - Gmail$/, "").trim();
}

function collectThreadText(composeRoot) {
  const root = composeRoot.closest("div[role='main']") || document.querySelector("div[role='main']") || document.body;
  const candidates = root.querySelectorAll(".a3s, .ii.gt, [data-message-id]");
  const chunks = Array.from(candidates)
    .filter((node) => !composeRoot.contains(node))
    .map((node) => node.innerText?.trim())
    .filter(Boolean);

  return Array.from(new Set(chunks)).slice(-5).join("\n\n---\n\n").slice(0, 12000);
}

function insertTextIntoEditable(editable, text) {
  editable.focus();

  const currentText = editable.innerText.trim();
  const nextText = currentText ? `${currentText}\n\n${text}` : text;

  document.execCommand("selectAll", false);
  document.execCommand("insertText", false, nextText);
  editable.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
}

function setBusy(button, status, busy, message) {
  button.disabled = busy;
  button.textContent = busy ? "Drafting..." : "AI Reply";

  if (status) {
    status.textContent = message || "";
    if (!busy && message) {
      window.setTimeout(() => {
        status.textContent = "";
      }, 3500);
    }
  }
}
