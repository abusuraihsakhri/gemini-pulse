# Gemini Pulse

A minimal browser extension that shows precise usage bars, reset timers, and token count estimates perfectly integrated into the Google Gemini (`gemini.google.com`) chat interface. 

Inspired by [Claude Counter](https://github.com/she-llac/claude-counter).

## Architecture

Unlike extensions that rely on fragile client-side estimations, **Gemini Pulse uses a Hidden Iframe Scraping architecture**. 
It securely and invisibly loads your official `gemini.google.com/usage` page in the background, scrapes the exact official percentages and reset timers, and beams those numbers straight into your chat interface. This guarantees **100% perfect accuracy** directly from Google's backend.

## Features

- **Perfect Accuracy** — Pulls official session and weekly percentages straight from your Gemini usage page.
- **Token Count** — Approximate token count for the current conversation.
- **Cache / Reset Timers** — Exact countdown timers for when your session or weekly limits reset.
- **Premium UI** — Glassmorphism UI that integrates flawlessly below the chat input box.
- **Real-Time Sync** — The stats automatically refresh shortly after every message you send.

## Installation

### Chrome / Edge / Chromium

1. Open your browser and go to `chrome://extensions/` (or `edge://extensions/`)
2. Enable **Developer mode** in the top right.
3. Click **Load unpacked**.
4. Select the directory containing the extension files.

### Firefox

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Select the `manifest.json` file.

## Privacy & Security

Gemini Pulse processes all data locally on your machine. It does not send any data to external servers. It only scrapes the usage data locally using your active login session to display it back to you.

## License

MIT
