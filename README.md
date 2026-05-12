# Mail Agent

Manifest V3 Chrome extension scaffold using vanilla JavaScript, `chrome.storage.local`, a Gmail `MutationObserver`, Anthropic's `/v1/messages` API, and OpenAI's `/v1/responses` API.

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click **Load unpacked** and select this project folder.
4. Open the extension options page, choose Anthropic or OpenAI, and save the matching API key.
5. Open Gmail, start a reply, and click **AI Reply** in the compose toolbar.

## Project Structure

- `manifest.json`: MV3 extension manifest.
- `src/background.js`: Service worker that calls Anthropic `/v1/messages` or OpenAI `/v1/responses`.
- `src/content.js`: Gmail DOM integration with `MutationObserver`.
- `src/content.css`: Gmail-injected button styles.
- `src/options.*`: Settings UI backed by `chrome.storage.local`.
- `src/popup.*`: Small status popup.

## Notes

This scaffold calls the selected AI provider directly from the extension service worker. Anthropic browser calls use the `anthropic-dangerous-direct-browser-access` header. For production, prefer routing requests through your own backend so API keys are not stored client-side.
# mail_agent
