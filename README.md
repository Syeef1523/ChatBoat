<p align="center">
  <img src="public/chatboat-banner.svg" alt="ChatBoat Banner" width="100%" />
</p>

<p align="center">
  <img src="public/chatboat-logo.svg" width="84" height="84" alt="ChatBoat Official Icon" />
</p>

<h1 align="center">ChatBoat</h1>

<p align="center">
  <strong>A fast, Telegram-inspired messaging platform &amp; bot ecosystem powered by React, Node.js, Firebase RTDB, and a clean cPanel deployment architecture.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&amp;logo=react&amp;logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&amp;logo=typescript&amp;logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&amp;logo=tailwind-css&amp;logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&amp;logo=node.js&amp;logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/cPanel-Ready-FF6C2C?style=for-the-badge&amp;logo=cpanel&amp;logoColor=white" alt="cPanel Ready" />
  <img src="https://img.shields.io/badge/Bot_API-%2Fbot-0284C7?style=for-the-badge" alt="Bot API" />
</p>

---

## Table of Contents

- [Features](#features)
- [Architecture](#architecture)
- [Bot API (`/bot`)](#bot-api-bot)
- [Local Development](#local-development)
- [Production Deployment (cPanel)](#production-deployment-cpanel)
- [Pure Frontend App (`app/`)](#pure-frontend-app-app)
- [Writing a Bot (Python Example)](#writing-a-bot-python-example)
- [Environment Variables](#environment-variables)
- [Project Structure](#project-structure)
- [Security Notes](#security-notes)

---

## Features

| Category | Highlights |
| :--- | :--- |
| **Private Chats** | Real-time 1-on-1 messaging, photos, quote replies, message forwarding, emoji reactions, read receipts, and search. |
| **Public Channels** | Broadcast updates with subscriber counts, reactions, comments, view counters, and admin tools. |
| **Community Groups** | Multi-user groups with owner/admin roles, granular permissions, invite links, and pinned messages. |
| **24-Hour Stories** | Ephemeral photo stories with composer, view tracking, and likes. |
| **BotMother (`@botmother`)** | Built-in bot manager to create bots, rotate API tokens, upload avatars, set slash commands, and configure webhooks or long polling. |
| **Verification & Safety** | Verified/Official badges, privacy controls (phone, online, last seen), and graceful **Deleted User** handling across chats and rosters. |
| **Smart Sync & Folders** | Custom chat folders, unread tabs, archived chats, WebSocket push with automatic visibility-aware HTTP polling fallback. |

---

## Architecture

ChatBoat ships as **two cleanly separated outputs** from a single repository:

1. **Full-Stack Web App + Node.js Backend (`/` → `dist/` + `backend.js`)**
   - `backend.js` — Single bundled Express + WebSocket + Bot API server compiled with `esbuild`.
   - `dist/api-proxy.php` + `dist/.htaccess` — Production cPanel reverse proxy that routes `/api/*` and `/bot<TOKEN>/<METHOD>` to `127.0.0.1:39281`, forwards `Authorization` and CORS headers, and automatically starts `backend.js` if cPanel stops it.
2. **Pure Static Frontend App (`app/` → `app/dist/`)**
   - Contains **zero Node backend files, server scripts, or shims**.
   - Designed for static hosting, Android WebView, or APK wrappers and connects directly to `https://chatboat.orgs.bd`.

---

## Bot API (`/bot`)

ChatBoat exposes its Telegram-compatible Bot API **exclusively** at:

```http
https://chatboat.orgs.bd/bot<TOKEN>/<METHOD>
```

*(Browser visits to `/bot` redirect to `/docs/bots`, and `/bot/<username>` redirects to `/b/<username>`.)*

### Core Methods

| Method | Purpose |
| :--- | :--- |
| `getMe` | Return bot profile (`id`, `username`, `first_name`, `about`, `description`). |
| `getChat` | Fetch chat or user metadata including verification status, photo, and public phone number. |
| `sendMessage` | Send text messages with optional `reply_to_message_id` and `reply_markup`. |
| `sendPhoto` | Send images via multipart upload, Base64 data URL, or public URL with caption. |
| `editMessageText` | Edit text and inline buttons on a bot message. |
| `editMessageReplyMarkup` | Update or clear inline keyboards. |
| `deleteMessage` | Delete a message in a private chat or group. |
| `answerCallbackQuery` | Acknowledge inline keyboard button presses with toast or alert text. |
| `getUpdates` | Long-polling endpoint supporting `offset`, `limit`, and `timeout` (up to 25s). |
| `setWebhook` / `deleteWebhook` / `getWebhookInfo` | Manage HTTPS webhook delivery with optional `X-ChatBoat-Bot-Api-Secret-Token`. |
| `setMyCommands` / `getMyCommands` / `deleteMyCommands` | Register, inspect, or remove bot slash commands. |
| `setMyName` / `setMyDescription` / `setMyShortDescription` | Programmatically update bot profile info. |

Live machine-readable spec: `GET https://chatboat.orgs.bd/api/docs/bots`

---

## Local Development

```bash
# Install dependencies
npm install

# Run full-stack dev server (Express + Vite + WebSocket on port 3000)
npm run dev
```

Open `http://localhost:3000`.

---

## Production Deployment (cPanel)

```bash
# Build frontend into dist/ (auto-copies api-proxy.php & .htaccess) and bundle backend.js
npm run build
```

Upload the generated artifacts to cPanel:

| Artifact | cPanel Destination |
| :--- | :--- |
| Contents of `dist/` *(includes `index.html`, `assets/`, `.htaccess`, `api-proxy.php`)* | `/home2/kelvin/public_html/` |
| `backend.js` | `/home2/kelvin/chatboat-backend/backend.js` |

### How `api-proxy.php` Works
- Forwards `/api/*` and `/bot<TOKEN>/<METHOD>` requests to `http://127.0.0.1:39281`.
- Automatically spawns `/home2/kelvin/nodeapp/node-v22.14.0-linux-x64/bin/node backend.js` with file locking if the process is down.
- Preserves cookies, `Authorization: Bearer` tokens (via `.htaccess` pass-through), and full CORS headers including `OPTIONS` preflight for cross-origin apps (`app/` / WebView).
- Health check endpoint: `https://chatboat.orgs.bd/api/health`

---

## Pure Frontend App (`app/`)

`app/` is strictly HTML/CSS/JS with no backend code:

```bash
cd app
npm install
npm run build
```

Configure `app/.env` if connecting to a different backend URL:

```env
VITE_API_BASE_URL="https://chatboat.orgs.bd"
```

---

## Writing a Bot (Python Example)

```python
import os
import time
import requests

BASE_URL = os.environ.get("CHATBOAT_API_BASE", "https://chatboat.orgs.bd").rstrip("/")
TOKEN = os.environ["CHATBOAT_BOT_TOKEN"].strip()
API = f"{BASE_URL}/bot{TOKEN}"

def call(method, payload=None, timeout=35):
    res = requests.post(f"{API}/{method}", json=payload or {}, timeout=timeout)
    return res.json()

def main():
    me = call("getMe", timeout=15)
    if not me.get("ok"):
        raise RuntimeError(me.get("description", "Invalid token"))

    print(f"Bot online: @{me['result']['username']}")
    call("deleteWebhook")
    call("setMyCommands", {"commands": [{"command": "start", "description": "Start bot"}]})

    offset = 0
    while True:
        try:
            updates = call("getUpdates", {"offset": offset, "timeout": 20}, timeout=30)
            for u in updates.get("result", []):
                offset = u["update_id"] + 1
                msg = u.get("message") or {}
                text = (msg.get("text") or "").strip()
                if text.startswith("/start"):
                    call("sendMessage", {
                        "chat_id": msg["chat"]["id"],
                        "text": f"Hello from @{me['result']['username']}!",
                    })
        except Exception as err:
            print("Polling error:", err)
            time.sleep(2)

if __name__ == "__main__":
    main()
```

### Run on Termux

```bash
pkg update && pkg install python -y
pip install requests
export CHATBOAT_API_BASE="https://chatboat.orgs.bd"
export CHATBOAT_BOT_TOKEN="YOUR_TOKEN_FROM_BOTMOTHER"
python bot.py
```

---

## Environment Variables

Copy `.env.example` to `.env` for the backend server:

| Variable | Description |
| :--- | :--- |
| `PORT` | Backend listening port (set to `39281` on cPanel, defaults to `3000` locally). |
| `SESSION_SECRET` | Secret used to sign HTTP-only session cookies. |
| `OWNER_EMAIL` | Email bootstrapped with platform owner permissions. |
| `IMGBB_API_KEY` | *(Optional)* Server-side ImgBB API key for image hosting. |
| `FIREBASE_DATABASE_URL` | *(Optional)* Custom Firebase RTDB URL for persistence. |
| `CHATBOAT_RTDB_KEY` | *(Optional)* Root database partition key. |

---

## Project Structure

```text
chatboat/
├── public/
│   ├── chatboat-banner.svg   # Premium README horizontal brand banner
│   ├── chatboat-logo.svg     # Premium rounded ChatBoat app icon
│   ├── api-proxy.php         # cPanel reverse proxy + Node auto-launcher (CORS ready)
│   ├── .htaccess             # Apache/LiteSpeed routing for /api, /bot & SPA
│   └── favicon.svg           # Browser tab favicon
├── src/                      # Main React SPA frontend
│   ├── components/           # ChatBoatLogo, AppShell, StoriesUI, modals
│   ├── contexts/             # AuthContext, ThemeContext, ToastContext
│   ├── lib/                  # API client, share helpers, notifications
│   └── pages/                # Chats, Groups, Channels, BotDocs, Admin
├── server/                   # Node.js / Express backend engine
│   ├── app.ts                # Express app factory, CORS & /bot mounting
│   ├── bots.ts               # BotMother & Telegram-style Bot API
│   ├── prodEntry.ts          # Production entry point bundled into backend.js
│   ├── routes.ts             # REST API routes
│   ├── rtdb.ts               # Firebase RTDB persistence
│   ├── store.ts              # Schemas & runtime state
│   └── ws.ts                 # Real-time WebSocket server
├── app/                      # Pure static HTML/CSS/JS frontend (no backend files)
│   ├── public/
│   │   ├── chatboat-logo.svg # Official app icon
│   │   └── .htaccess         # Static SPA fallback
│   ├── .env.example          # Points directly to https://chatboat.orgs.bd
│   └── src/                  # Frontend UI synced to production backend
├── backend.js                # Bundled standalone Node.js backend output
├── package.json              # Scripts & dependencies
└── README.md                 # Project documentation
```

---

## Security Notes

- Never commit `.env` files, private API keys, or real bot tokens to public repositories.
- If a bot token is accidentally exposed, immediately regenerate it in `@botmother` using `/revoke`.
