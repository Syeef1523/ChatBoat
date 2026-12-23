<p align="center">
  <img src="public/chatboat-logo.svg" width="100" height="100" alt="ChatBoat Logo" />
</p>

<h1 align="center">ChatBoat</h1>

<p align="center">
  <strong>A modern, Telegram-inspired messaging platform & bot ecosystem with real-time sync, BotMother, channels, groups, and ephemeral stories.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Netlify-Ready-00C7B7?style=flat-square&logo=netlify&logoColor=white" alt="Netlify" />
  <img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License" />
</p>

---

## 📑 Table of Contents

- [✨ Features](#-features)
- [🤖 Bot Platform & Bot API](#-bot-platform--bot-api)
- [🚀 Quick Start (Local Development)](#-quick-start-local-development)
- [🌐 Deployment Options](#-deployment-options)
  - [1. Netlify (Serverless + Web App)](#1-netlify-serverless--web-app)
  - [2. Node.js Production Server (`backend.js`)](#2-nodejs-production-server-backendjs)
  - [3. Pure Static HTML App (`app/`)](#3-pure-static-html-app-app)
- [🐍 Writing a Bot (Python & Node.js)](#-writing-a-bot-python--nodejs)
  - [Python Example (`cb-bot.py`)](#python-example-cb-botpy)
  - [Running on Termux](#running-on-termux)
- [⚙️ Environment Variables](#️-environment-variables)
- [📁 Project Structure](#-project-structure)
- [📄 License](#-license)

---

## ✨ Features

- 💬 **Private 1-on-1 Chats** — Fast real-time messaging, photos, quote replies, message forwards, emoji reactions, and message search.
- 📢 **Public Channels** — Broadcast updates to subscribers with view count counters, reactions, and admin controls.
- 👥 **Community Groups** — Multi-user groups with owner/admin roles, member permissions, invite links, and pinned announcements.
- 📸 **24-Hour Stories** — Ephemeral status stories with photo composer, view tracking, and like counters.
- 🤖 **BotMother (`@botmother`)** — Built-in bot manager inspired by Telegram's BotFather:
  - Generate API tokens with constant-time verification.
  - Set bot display name, username (minimum 6 characters), about bio, and description.
  - Configure profile pictures (`/setuserpic`) and command lists (`/setcommands`).
  - Toggle between **Long Polling** and **Webhooks** right from the chat.
- 🛡️ **Account Safety & Verification** — Verified badges, Official organization badges, and granular privacy preferences (show/hide phone number, online status, and last seen).
- 👻 **Deleted Account Protection** — Graceful "Deleted User" state across chat history, member rosters, and search with direct chat-clearing actions.
- 📁 **Chat Folders & Categories** — Organize conversations into custom categories, unread tabs, and archived views.

---

## 🤖 Bot Platform & Bot API

ChatBoat provides a Telegram-compatible REST Bot API mounted directly at:

```http
https://<YOUR-DOMAIN>/bot<TOKEN>/<METHOD>
```

### Supported HTTP Methods

| Method | Description |
| :--- | :--- |
| `getMe` | Returns bot identity (`id`, `username`, `first_name`, `about`, `description`). |
| `getChat` | Inspects chat details, user verification status, profile picture, and phone numbers. |
| `sendMessage` | Sends text messages with optional `reply_to_message_id` and `reply_markup`. |
| `sendPhoto` | Sends images via file upload, Base64 data URL, or public URL with caption. |
| `editMessageText` | Edits an existing message sent by the bot. |
| `editMessageReplyMarkup` | Updates or removes inline button keyboards. |
| `deleteMessage` | Deletes a message in a private chat or group. |
| `answerCallbackQuery` | Acknowledges inline button clicks with optional alert popups. |
| `getUpdates` | Long-polling endpoint for updates with `offset`, `limit`, and `timeout`. |
| `setWebhook` | Registers an HTTPS webhook URL with optional `secret_token` header. |
| `deleteWebhook` | Removes the active webhook and returns the bot to long-polling mode. |
| `getWebhookInfo` | Returns current webhook status and pending update counts. |
| `setMyCommands` | Sets custom slash command suggestions for the bot. |
| `setMyName` / `setMyDescription` | Dynamically updates bot profile details via API. |

---

## 🚀 Quick Start (Local Development)

### Prerequisites

- [Node.js](https://nodejs.org/) v20+ or [Bun](https://bun.sh/)
- npm v10+

### Installation & Run

```bash
# 1. Clone repository
git clone https://github.com/your-username/chatboat.git
cd chatboat

# 2. Install dependencies
npm install

# 3. Start full-stack development server (Express + Vite)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🌐 Deployment Options

### 1. Netlify (Serverless + Web App)

ChatBoat includes a zero-config `netlify.toml` and serverless API gateway (`netlify/functions/api.ts`).

1. Push your repository to **GitHub**.
2. Go to [Netlify](https://www.netlify.com) &rarr; **Add new site** &rarr; **Import an existing project**.
3. Select your repository. Build settings are auto-detected:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
4. Click **Deploy**. Your web app and Bot API (`/bot<TOKEN>/<METHOD>`) will be live immediately!

### 2. Node.js Production Server (`backend.js`)

For cPanel Node.js Selector, Render, Railway, Fly.io, or VPS:

```bash
# 1. Compile production frontend & backend.js bundle
npm run build && npm run build:backend

# 2. Start standalone production server
npm start
# or: node backend.js
```

`backend.js` is a single bundled JavaScript file that serves both the compiled SPA (`dist/`) and all API/WebSocket endpoints.

### 3. Pure Static HTML App (`app/`)

The `app/` folder contains a pure frontend build (no Node server dependencies) for hosting on Cloudflare Pages, GitHub Pages, or embedding inside an Android WebView / HopWeb app:

```bash
cd app
npm install
npm run build
```
Output files will be generated in `app/dist/`.

---

## 🐍 Writing a Bot (Python & Node.js)

### Python Example (`cb-bot.py`)

```python
import os
import time
import requests

TOKEN = os.environ.get("CHATBOAT_BOT_TOKEN", "YOUR_BOT_TOKEN").strip()
BASE_URL = os.environ.get("CHATBOAT_API_BASE", "https://your-site.netlify.app").rstrip("/")
API = f"{BASE_URL}/bot{TOKEN}"

def api_call(method, payload=None, timeout=35):
    try:
        res = requests.post(f"{API}/{method}", json=payload or {}, timeout=timeout)
        return res.json()
    except Exception as e:
        return {"ok": False, "description": str(e)}

def handle_start(chat_id, sender):
    chat = api_call("getChat", {"chat_id": chat_id}, timeout=15)
    info = chat.get("result") if chat.get("ok") else (sender or {})
    
    verified = "Yes (Official)" if info.get("is_official") else ("Yes (Verified)" if info.get("is_verified") else "No")
    caption = (
        f"Name: {info.get('first_name') or 'Unknown'}\n"
        f"Verified: {verified}\n"
        f"Mobile: {info.get('phone_number') or 'Hidden'}\n"
        f"Username: @{info.get('username') or 'N/A'}\n"
        f"User ID: {info.get('user_id') or info.get('id') or 'N/A'}"
    )
    
    photo = (info.get("photo_url") or (sender or {}).get("photo_url") or "").strip()
    if photo:
        r = api_call("sendPhoto", {"chat_id": chat_id, "photo": photo, "caption": caption}, timeout=25)
        if r.get("ok"):
            return
            
    api_call("sendMessage", {"chat_id": chat_id, "text": caption}, timeout=15)

def main():
    me = api_call("getMe", timeout=15)
    if not me.get("ok"):
        print("Bot startup failed:", me.get("description"))
        return
        
    print(f"Bot running: @{me['result']['username']} on {BASE_URL}")
    api_call("setMyCommands", {"commands": [{"command": "start", "description": "Show my profile info"}]})
    api_call("deleteWebhook")

    offset = 0
    while True:
        data = api_call("getUpdates", {"offset": offset, "limit": 20, "timeout": 5}, timeout=15)
        if not data.get("ok"):
            time.sleep(2)
            continue
            
        for u in data.get("result", []):
            offset = u["update_id"] + 1
            msg = u.get("message") or {}
            text = (msg.get("text") or "").strip()
            if text.startswith("/") and text.split()[0].split("@")[0].lower() == "/start":
                handle_start(msg["chat"]["id"], msg.get("from") or {})

if __name__ == "__main__":
    main()
```

### Running on Termux

```bash
pkg update && pkg install python -y
pip install requests
export CHATBOAT_API_BASE="https://your-site.netlify.app"
export CHATBOAT_BOT_TOKEN="your_bot_token_from_botmother"
python cb-bot.py
```

---

## ⚙️ Environment Variables

Create a `.env` file in the root directory (based on `.env.example`):

| Variable | Description |
| :--- | :--- |
| `PORT` | Local server port (defaults to `3000`). |
| `SESSION_SECRET` | Secret key used to sign HTTP-only auth cookies. |
| `OWNER_EMAIL` | Admin account email bootstrapped with owner privileges. |
| `IMGBB_API_KEY` | *(Optional)* ImgBB API key for external photo hosting. |
| `FIREBASE_DATABASE_URL` | *(Optional)* Custom Firebase RTDB URL for persistence. |
| `CHATBOAT_RTDB_KEY` | *(Optional)* Database root partition key. |

---

## 📁 Project Structure

```text
chatboat/
├── public/                 # Static assets (favicons, official logos, redirects)
│   ├── chatboat-logo.svg   # Official ChatBoat badge logo
│   └── favicon.svg         # Browser tab icon
├── src/                    # Frontend React SPA
│   ├── components/         # Reusable UI widgets (Avatar, Modals, StoriesUI)
│   ├── contexts/           # AuthContext, ToastContext
│   ├── lib/                # API client, share helpers, notifications
│   └── pages/              # PrivateChat, GroupChat, Channel, BotDocs
├── server/                 # Full-stack backend engine
│   ├── app.ts              # Express application factory & routes
│   ├── bots.ts             # BotMother logic & Telegram-compatible Bot API
│   ├── routes.ts           # REST API endpoints (auth, chats, stories, groups)
│   ├── store.ts            # State schemas & in-memory caching
│   ├── rtdb.ts             # Firebase RTDB persistence & sync
│   └── ws.ts               # Real-time WebSocket server
├── netlify/                # Serverless deployment
│   └── functions/api.ts    # Netlify Serverless HTTP function
├── app/                    # Pure static frontend HTML build (no Node dependencies)
├── netlify.toml            # Netlify build & redirect configuration
├── package.json            # Scripts & dependencies
└── tsconfig.json           # TypeScript configuration
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
