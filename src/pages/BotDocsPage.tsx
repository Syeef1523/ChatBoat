import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  KeyRound,
  Link2,
  Menu,
  Send,
  Sparkles,
  Webhook,
} from 'lucide-react';
import { ChatBoatLogo } from '../components/ChatBoatLogo';
import { useToast } from '../contexts/ToastContext';
import { copyTextToClipboard } from '../lib/share';
import { getApiBaseUrl } from '../lib/api';

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopied(true);
      showToast('Copied to clipboard!', 'success');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100">
      <div className="px-3.5 py-2 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
          {label || 'JSON'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono leading-relaxed overflow-x-auto">{code}</pre>
    </div>
  );
}

const BOTMOTHER_COMMANDS = [
  { cmd: '/newbot', desc: 'Create a new bot (name + username ending in bot or _bot)' },
  { cmd: '/mybots', desc: 'Open inline management dashboard for all your bots' },
  { cmd: '/token', desc: 'View & copy a bot API token' },
  { cmd: '/revoke', desc: 'Invalidate old token and generate a fresh 26-char secret' },
  { cmd: '/setname', desc: 'Change bot display name' },
  { cmd: '/setabouttext', desc: 'Change bot bio / about text (profile screen)' },
  { cmd: '/setdescription', desc: 'Change welcome description ("What can this bot do?")' },
  { cmd: '/setuserpic', desc: 'Upload a new profile picture directly in chat' },
  { cmd: '/setcommands', desc: 'Configure the slash command list for the Menu (≡) button' },
  { cmd: '/setwebhook', desc: 'Set or remove a webhook HTTPS/HTTP endpoint' },
  { cmd: '/deletebot', desc: 'Permanently delete a bot and revoke its token' },
  { cmd: '/cancel', desc: 'Abort any active multi-step BotMother wizard' },
];

const API_METHODS = [
  { method: 'getMe', desc: 'Returns bot profile info, id, username, about, and description.' },
  { method: 'getChat', desc: 'Inspects a private chat, group, or channel by chat_id / @username / numeric ID.' },
  { method: 'sendMessage', desc: 'Sends a text message with optional reply_to_message_id and reply_markup.' },
  { method: 'sendPhoto', desc: 'Sends a photo via server side client.' },
  { method: 'editMessageText', desc: 'Edits text and/or inline_keyboard of an existing bot message.' },
  { method: 'editMessageReplyMarkup', desc: 'Updates only the inline keyboard buttons of a bot message.' },
  { method: 'deleteMessage', desc: 'Deletes a message previously sent by the bot.' },
  { method: 'answerCallbackQuery', desc: 'Responds to an inline button press with a toast or alert modal (show_alert: true).' },
  { method: 'getUpdates', desc: 'Long polling endpoint (offset, limit, timeout up to 25s) to receive BotUpdate[] events.' },
  { method: 'setWebhook', desc: 'Registers a public HTTPS/HTTP webhook URL with optional secret_token header.' },
  { method: 'deleteWebhook', desc: 'Clears the configured webhook (optionally drop_pending_updates).' },
  { method: 'getWebhookInfo', desc: 'Returns current webhook URL, secret status, and pending update count.' },
  { method: 'setMyCommands', desc: 'Updates the bot Menu (≡) command list array ({ command, description }[]).'},
  { method: 'getMyCommands', desc: 'Returns the bot’s configured command list.' },
  { method: 'deleteMyCommands', desc: 'Clears all configured bot commands.' },
  { method: 'setMyName / getMyName', desc: 'Reads or updates the bot display name.' },
  { method: 'setMyDescription / getMyDescription', desc: 'Reads or updates the welcome description.' },
  { method: 'setMyShortDescription / getMyShortDescription', desc: 'Reads or updates the short about/bio text.' },
];

export function BotDocsPage() {
  const { showToast } = useToast();
  const [promptCopied, setPromptCopied] = useState(false);
  const [copiedCard, setCopiedCard] = useState<'endpoint' | 'deeplink' | null>(null);
  const [lang, setLang] = useState<'python' | 'node'>('python');

  const origin = useMemo(() => {
    const apiBase = getApiBaseUrl();
    if (apiBase) return apiBase;
    if (typeof window !== 'undefined' && window.location.hostname !== 'appassets.androidplatform.net') {
      return window.location.origin;
    }
    return 'https://chatboat.orgs.bd';
  }, []);

  const aiPrompt = useMemo(() => {
    const isPython = lang === 'python';
    const envVarLine = isPython
      ? 'Never hardcode secrets; read token from `os.environ["CHATBOAT_BOT_TOKEN"]`.'
      : 'Never hardcode secrets; read token from `process.env.CHATBOAT_BOT_TOKEN`.';
    const taskSection = isPython
      ? `### 6. Python Implementation Requirements
- Language & Libraries: Write clean, production-ready **Python 3.10+** bot code using \`requests\` (sync Long Polling) or \`httpx\` / \`aiohttp\` (async), and **FastAPI** or **Flask** if Webhook mode is requested.
- Auth & Config: Read \`CHATBOAT_BOT_TOKEN = os.environ["CHATBOAT_BOT_TOKEN"]\` and \`CHATBOAT_API_BASE = os.environ.get("CHATBOAT_API_BASE", "${origin}")\`. Build endpoints as \`f"{CHATBOAT_API_BASE}/bot{CHATBOAT_BOT_TOKEN}/{method}"\`.
- Long Polling Loop: Keep track of \`offset\` (\`update["update_id"] + 1\`), pass \`timeout=20\` to \`getUpdates\`, use \`timeout=30\` on the HTTP client request so it doesn't time out before the 20s server hold, and wrap the loop in \`try/except\` with retry backoff.
- Startup: Register bot menu commands on startup via \`setMyCommands\`.
- Uploads: For \`sendPhoto\`, pass a public URL/data URL via JSON, or upload a local file with \`files={"photo": open(..., "rb")}\` and \`data={"chat_id": ...}\`.
- Callbacks: Always call \`answerCallbackQuery\` immediately after handling \`update.get("callback_query")\`.

Now build the Python ChatBoat bot the user describes next!`
      : `### 6. Your Task
Write clean, production-ready **Node.js / TypeScript** bot code targeting the exact ChatBoat Bot API above, using \`process.env.CHATBOAT_BOT_TOKEN\`, proper error handling, \`setMyCommands\` on startup, and Long Polling (or Webhook when requested). Now build the bot the user describes next!`;

    return `You are an expert ${isPython ? 'Python ' : ''}bot developer building a bot for **ChatBoat** using the official **ChatBoat Bot API** (created via @botmother).

### 1. Platform Overview & Auth
- Bot creator/manager: **@botmother** (supports both slash commands and inline button management)
- Token format: \`[10_digit_bot_id]:[26_alphanumeric_chars_A-Z_a-z_0-9]\` (${envVarLine})
- Base API URL:
  - \`${origin}/bot<TOKEN>/<METHOD>\`
- Deep link format: \`${origin}/b/<bot_username>?start=<payload>\`
- Response envelope: \`{ "ok": true, "result": ... }\` or \`{ "ok": false, "error_code": 4xx, "description": "..." }\`
- Live machine-readable spec: \`GET ${origin}/api/docs/bots\`

### 2. Core HTTP Methods (POST JSON or GET query)
- \`getMe\` — returns bot id, username, first_name, about, description
- \`getChat\` — params: \`{ chat_id }\` (accepts chat_.../grp_.../chn_..., @username, or 8/10-digit numeric ID)
- \`sendMessage\` — params: \`{ chat_id, text, reply_to_message_id?, reply_markup? }\`
- \`sendPhoto\` — params: \`{ chat_id, photo (multipart file | base64 data URL | public image URL), caption?, reply_markup? }\`
- \`editMessageText\` — params: \`{ chat_id, message_id, text, reply_markup? }\`
- \`editMessageReplyMarkup\` — params: \`{ chat_id, message_id, reply_markup }\`
- \`deleteMessage\` — params: \`{ chat_id, message_id }\`
- \`answerCallbackQuery\` — params: \`{ callback_query_id, text?, show_alert? }\`
- \`getUpdates\` — Long Polling params: \`{ offset?, limit?, timeout? (max 25s) }\`
- \`setWebhook\` — params: \`{ url, secret_token?, drop_pending_updates? }\` (dispatches header \`X-ChatBoat-Bot-Api-Secret-Token\`)
- \`deleteWebhook\`, \`getWebhookInfo\`
- \`setMyCommands\` (\`{ commands: [{ command, description }] }\`), \`getMyCommands\`, \`deleteMyCommands\`
- \`setMyName\`, \`getMyName\`, \`setMyDescription\`, \`getMyDescription\`, \`setMyShortDescription\`, \`getMyShortDescription\`

### 3. Supported Keyboards & UI (` + '`reply_markup`' + `)
1) **Inline Keyboard** (attached below message):
\`\`\`json
{
  "inline_keyboard": [
    [
      { "text": "Confirm", "callback_data": "action:confirm" },
      { "text": "Open Docs", "url": "https://example.com" }
    ],
    [
      { "text": "Copy Code", "copy_text": { "text": "SAVE20" } }
    ]
  ]
}
\`\`\`
2) **Custom Reply Keyboard** (below composer, toggleable with keyboard icon):
\`\`\`json
{
  "keyboard": [
    [{ "text": "Menu" }, { "text": "Help" }],
    [{ "text": "Share Contact", "request_contact": true }]
  ],
  "resize_keyboard": true,
  "one_time_keyboard": false,
  "input_field_placeholder": "Choose an option..."
}
\`\`\`
3) **Remove Reply Keyboard**: \`{ "remove_keyboard": true }\`

### 4. Incoming Update Shapes (Webhook POST or \`getUpdates\`)
- Message update: \`{ update_id, message: { message_id, date, text?, caption?, photo?, from: { id, is_bot, first_name, username }, chat: { id, type, title?, username? }, reply_to_message? } }\`
- Callback query update: \`{ update_id, callback_query: { id, from, message: { message_id, date, text, chat }, data } }\`
- Always call \`answerCallbackQuery\` after handling a button click!
- Group chats: bots added to groups receive group messages automatically (\`chat.type == "group"\`).

### 5. Rich Text Formatting Supported in Messages
- Bold \`**text**\`, Italic \`*text*\`, Underline \`__text__\`, Strike \`~~text~~\`, Spoiler \`||text||\`, Mono (tap-to-copy) \`\\\`code\\\`\`, Quote \`> text\`, Link \`[Label](https://url)\`.

${taskSection}`;
  }, [origin, lang]);

  const pythonExample = `import os
import time
import requests

TOKEN = os.environ["CHATBOAT_BOT_TOKEN"]
BASE_URL = os.environ.get("CHATBOAT_API_BASE", "${origin}").rstrip("/")
API = f"{BASE_URL}/bot{TOKEN}"


def call_api(method: str, payload: dict | None = None, req_timeout: int = 15) -> dict:
    res = requests.post(f"{API}/{method}", json=payload or {}, timeout=req_timeout)
    res.raise_for_status()
    return res.json()


def main() -> None:
    call_api("setMyCommands", {
        "commands": [
            {"command": "start", "description": "Open main menu"},
            {"command": "help", "description": "Show help info"},
        ]
    })

    offset = 0
    print("ChatBoat Python bot started...")
    while True:
        try:
            data = call_api("getUpdates", {"offset": offset, "timeout": 20}, req_timeout=30)
            if not data.get("ok"):
                time.sleep(2)
                continue

            for update in data.get("result", []):
                offset = update["update_id"] + 1

                msg = update.get("message")
                if msg:
                    chat_id = msg["chat"]["id"]
                    text = (msg.get("text") or "").strip()
                    if text.startswith("/start"):
                        call_api("sendMessage", {
                            "chat_id": chat_id,
                            "text": "Welcome to my **ChatBoat Python Bot**!",
                            "reply_markup": {
                                "inline_keyboard": [[
                                    {"text": "Say Hi", "callback_data": "hi"},
                                    {"text": "Bot Docs", "url": "${origin}/docs/bots"},
                                ]]
                            },
                        })
                    elif text:
                        call_api("sendMessage", {
                            "chat_id": chat_id,
                            "text": f"Echo: {text}",
                            "reply_to_message_id": msg["message_id"],
                        })

                cb = update.get("callback_query")
                if cb and cb.get("data") == "hi":
                    call_api("answerCallbackQuery", {
                        "callback_query_id": cb["id"],
                        "text": "Hello from Python!",
                        "show_alert": False,
                    })
        except Exception as err:
            print(f"Polling error: {err}")
            time.sleep(3)


if __name__ == "__main__":
    main()`;

  const nodeExample = `const TOKEN = process.env.CHATBOAT_BOT_TOKEN;
const API = \`${origin}/bot\${TOKEN}\`;

async function callApi(method, body = {}) {
  const res = await fetch(\`\${API}/\${method}\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function poll() {
  let offset = 0;
  await callApi('setMyCommands', {
    commands: [
      { command: 'start', description: 'Open main menu' },
      { command: 'photo', description: 'Send a sample photo' },
    ],
  });

  while (true) {
    const data = await callApi('getUpdates', { offset, timeout: 20 });
    if (!data.ok) continue;

    for (const update of data.result) {
      offset = update.update_id + 1;

      if (update.message?.text === '/start') {
        await callApi('sendMessage', {
          chat_id: update.message.chat.id,
          text: 'Welcome to my **ChatBoat Bot**!',
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Say Hi', callback_data: 'hi' },
                { text: 'Bot Docs', url: '${origin}/docs/bots' },
              ],
            ],
          },
        });
      }

      if (update.callback_query?.data === 'hi') {
        await callApi('answerCallbackQuery', {
          callback_query_id: update.callback_query.id,
          text: 'Hello from ChatBoat!',
          show_alert: false,
        });
      }
    }
  }
}

poll();`;

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(aiPrompt);
    if (ok) {
      setPromptCopied(true);
      showToast('Full AI prompt copied! Paste it into any AI to build ChatBoat bots.', 'success');
      setTimeout(() => setPromptCopied(false), 2200);
    }
  };

  const apiEndpointUrl = `${origin}/bot<TOKEN>/<METHOD>`;
  const deepLinkUrl = `${origin}/b/<username>?start=ref123`;

  const handleCopyCard = async (key: 'endpoint' | 'deeplink', value: string, label: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedCard(key);
      showToast(`${label} copied!`, 'success');
      setTimeout(() => setCopiedCard((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2 shrink-0">
              <ChatBoatLogo size={28} />
              <span className="font-display font-bold text-slate-900 dark:text-white">ChatBoat</span>
            </Link>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="text-sm font-semibold text-sky-600 dark:text-sky-400 truncate">
              Bot API Docs
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 py-10 space-y-10">
        {/* Intro */}
        <section className="space-y-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-sky-600 dark:hover:text-sky-400"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            ChatBoat Bot API & BotMother
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            Build interactive bots with Telegram-style slash command menus, inline keyboards, custom reply keyboards,
            secure photo messaging, real-time webhooks, and long polling. Create and manage your bots directly inside
            ChatBoat with <Link to="/b/botmother" className="font-mono text-sky-600 dark:text-sky-400 hover:underline">@botmother</Link>.
          </p>

          <div className="grid sm:grid-cols-3 gap-3 pt-2">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Token Format</span>
              </div>
              <p className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200 break-all">
                [bot_id]:[26_chars_A-Za-z0-9]
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                  <Send className="w-3.5 h-3.5" />
                  <span>API Endpoint</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCard('endpoint', apiEndpointUrl, 'API Endpoint')}
                  aria-label="Copy API Endpoint"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-sky-950/60 dark:hover:text-sky-400 transition-colors shrink-0"
                >
                  {copiedCard === 'endpoint' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200 break-all">
                {apiEndpointUrl}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Bot Deep Link</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCard('deeplink', deepLinkUrl, 'Bot Deep Link')}
                  aria-label="Copy Bot Deep Link"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-sky-950/60 dark:hover:text-sky-400 transition-colors shrink-0"
                >
                  {copiedCard === 'deeplink' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="font-mono text-[11.5px] text-slate-800 dark:text-slate-200 break-all">
                {deepLinkUrl}
              </p>
            </div>
          </div>
        </section>

        {/* Ready-to-copy AI Developer Prompt */}
        <section className="rounded-2xl border border-sky-200 dark:border-sky-900/70 bg-gradient-to-br from-sky-50 to-white dark:from-sky-950/40 dark:to-slate-900 p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <span>AI Bot Builder Prompt</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Paste this prompt into any AI assistant so it immediately understands the full ChatBoat Bot API and builds working {lang === 'python' ? 'Python' : 'Node.js'} bots for you.
            </p>
          </div>
          <div className="w-full grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 dark:bg-slate-800 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLang('python')}
              className={`w-full py-2 rounded-lg transition-colors cursor-pointer text-center ${
                lang === 'python'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Python
            </button>
            <button
              type="button"
              onClick={() => setLang('node')}
              className={`w-full py-2 rounded-lg transition-colors cursor-pointer text-center ${
                lang === 'node'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Node.js
            </button>
          </div>
          <pre className="w-full max-h-64 overflow-y-auto p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11.5px] font-mono leading-relaxed whitespace-pre-wrap break-words border border-slate-800">
            {aiPrompt}
          </pre>
          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="w-full px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {promptCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{promptCopied ? 'Copied!' : `Copy ${lang === 'python' ? 'Python' : 'Node.js'} Prompt`}</span>
          </button>
        </section>

        {/* BotMother Commands */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Menu className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">BotMother (@botmother) Commands</h2>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {BOTMOTHER_COMMANDS.map((row) => (
              <div key={row.cmd} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                <code className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400 sm:w-44 shrink-0">
                  {row.cmd}
                </code>
                <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{row.desc}</span>
              </div>
            ))}
          </div>
        </section>

        {/* HTTP Bot API Methods */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Code2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">HTTP Bot API Methods</h2>
            </div>
            <a
              href={`${origin}/api/docs/bots`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono text-sky-600 dark:text-sky-400 hover:underline"
            >
              GET /api/docs/bots (JSON Spec)
            </a>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {API_METHODS.map((item) => (
              <div key={item.method} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 sm:w-64 shrink-0">
                  {item.method}
                </code>
                <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{item.desc}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Inline & Reply Keyboards */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Inline Keyboards & Reply Keyboards</h2>
          <div className="grid md:grid-cols-2 gap-4">
            <CodeBlock
              label="Inline Keyboard (callback / url / copy_text)"
              code={JSON.stringify(
                {
                  chat_id: '@username',
                  text: 'Choose an action:',
                  reply_markup: {
                    inline_keyboard: [
                      [
                        { text: 'Confirm', callback_data: 'order:confirm' },
                        { text: 'Open Link', url: origin },
                      ],
                      [{ text: 'Copy Token', copy_text: { text: 'DEMO-1234' } }],
                    ],
                  },
                },
                null,
                2
              )}
            />
            <CodeBlock
              label="Custom Reply Keyboard + Remove"
              code={JSON.stringify(
                {
                  chat_id: '@username',
                  text: 'Pick a quick reply:',
                  reply_markup: {
                    keyboard: [
                      [{ text: 'Status' }, { text: 'Pricing' }],
                      [{ text: 'Share Contact', request_contact: true }],
                    ],
                    resize_keyboard: true,
                    one_time_keyboard: true,
                    input_field_placeholder: 'Tap a button...',
                  },
                },
                null,
                2
              )}
            />
          </div>
        </section>

        {/* Updates Delivery: Webhook vs Long Polling */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Webhook className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Updates Delivery (Webhook & Long Polling)</h2>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Webhook</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Call <code className="font-mono text-xs">setWebhook</code> with your public HTTPS URL (and optional{' '}
                <code className="font-mono text-xs">secret_token</code>). ChatBoat POSTs each <code className="font-mono text-xs">BotUpdate</code> JSON
                with the header <code className="font-mono text-xs">X-ChatBoat-Bot-Api-Secret-Token</code>.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Long Polling</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Poll <code className="font-mono text-xs">getUpdates</code> with <code className="font-mono text-xs">offset</code> and{' '}
                <code className="font-mono text-xs">timeout</code> (up to 25 seconds). The server holds the request open and returns immediately as soon as a message or button click arrives.
              </p>
            </div>
          </div>

          <CodeBlock
            label={lang === 'python' ? 'Python Quick Start (pip install requests)' : 'Node.js Quick Start (Long Polling)'}
            code={lang === 'python' ? pythonExample : nodeExample}
          />
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
        ChatBoat Bot API · Powered by @botmother
      </footer>
    </div>
  );
}
