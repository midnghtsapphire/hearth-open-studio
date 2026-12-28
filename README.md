# Hearth — your own open-model AI studio

Hearth is a personal AI studio that runs **open models** through **Nebius Token Factory**. It is built for people who want an AI assistant they control: open-weight models, a direct connection to one inference provider, and conversations and documents that stay in the user's own browser.

Hearth is a new project, created in December 2026 for the Nebius AI Builder Hackathon.

## What it does

- **Chat with open models.** Streaming answers from Nebius Token Factory. The default model is **NVIDIA Nemotron 3.5 Super VL**; DeepSeek R1 is one click away, the full model list from your Token Factory account is loaded automatically, and any other Token Factory model id can be typed in.
- **Understand images.** Attach a picture and ask about it (uses the multimodal Nemotron model).
- **Ask about your own documents.** Add `.txt`, `.md`, `.csv` or `.json` files. They are stored only in your browser and sent with your question when "Use my documents" is checked.
- **Personas.** Helpful assistant, plain-language explainer, careful writer and editor, coding partner, careful researcher, or your own custom instructions. Creativity (temperature) is adjustable.
- **Keep your history.** Multiple conversations, saved in the browser's local storage, with export to Markdown or JSON.
- **Private by design.** The Nebius API key lives only on the server, in the `NEBIUS_API_KEY` environment variable. The browser never sees it.

## How it uses Nebius

Hearth's server calls the Nebius Token Factory inference API **directly** at `https://api.tokenfactory.nebius.com/v1/chat/completions` (OpenAI-compatible), with streaming enabled. No third-party router or gateway sits in between. The model list comes from `https://api.tokenfactory.nebius.com/v1/models`.

```
Browser (Hearth UI) ──► Hearth server (Node.js) ──► Nebius Token Factory ──► open model (e.g. NVIDIA Nemotron 3.5 Super VL)
                         holds NEBIUS_API_KEY
```

## Requirements

- Node.js 18 or newer (no npm packages to install)
- A Nebius Token Factory API key

## Get a Nebius Token Factory API key

1. Join the free Nebius Builder Program at https://dev.nebius.com/builders (new eligible members receive Token Factory credits; approval can take up to 2 business days), or go straight to https://tokenfactory.nebius.com.
2. Sign in with Google or GitHub.
3. Create an API key in Token Factory.

## Setup and run

```bash
git clone https://github.com/midnghtsapphire/hearth-open-studio.git
cd hearth-open-studio
export NEBIUS_API_KEY="your-token-factory-key"
npm start
```

Then open http://localhost:8787.

On Windows PowerShell use `$env:NEBIUS_API_KEY="your-token-factory-key"` before `npm start`.

If the key is missing, the page still loads and shows "Nebius key not set on server"; sending a message explains what to set.

### Options

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEBIUS_API_KEY` | (none) | Token Factory API key. Required for chat. |
| `PORT` | `8787` | Port for the web app. |
| `HOST` | `0.0.0.0` | Bind address. |
| `HEARTH_MODEL` | `nvidia/Nemotron-3.5-Super-VL` | Default model id. |

## Tests

```bash
npm test
```

The tests start Hearth and a local stand-in that speaks the Token Factory streaming format, and check the UI, health, streaming, image messages, model listing, error handling, and path safety. `NEBIUS_BASE_URL` exists only so the tests can point at that local stand-in.

## Project layout

```
server.mjs          Zero-dependency Node.js server and Token Factory proxy
public/             Web UI (index.html, app.js, styles.css, favicon.svg)
test/               Automated tests and the local Token Factory stand-in
docs/screenshots/   Screenshots of the app
Library/            Source references used by this project
CHANGELOG.md        Change history
LEDGER.md           Project ledger
LICENSE             MIT license
```

## Deploying

Hearth is a small Node.js server, so it runs on any host that supports Node.js 18+ (a VM, container, or Node hosting service). Set `NEBIUS_API_KEY` as a secret on the host, never in the repository. If the hosted app is reachable by the public, put it behind access control or a usage limit so strangers cannot spend your Token Factory credits.

## License

MIT — see [LICENSE](LICENSE).

![Hearth answering a question](docs/screenshots/hearth-chat.png)
