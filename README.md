# Forge — AI Developer Agent

A local-first AI coding workspace prototype. Describe a website, generate a project plan and files with OpenRouter, edit files, preview static web projects, and export a ZIP.

## Current capabilities
- React + TypeScript + Vite workspace
- OpenRouter chat completion integration (bring your own key)
- AI-generated file manifest with JSON validation and retry-friendly errors
- Local browser project persistence using IndexedDB
- Monaco code editor, file tree, preview iframe and ZIP export
- Download project files and open/save a folder through the browser File System Access API where supported

## Important MVP limitations
- This is a browser-based starter, not a Claude Code-equivalent autonomous agent yet.
- It does not execute arbitrary shell commands, install project dependencies, or run Docker.
- Preview currently renders generated HTML/CSS/JS in a sandboxed iframe; frameworks requiring a build step need a future isolated execution service.
- Publicly deployed client-side BYO API keys can be exposed to the browser. For production, route model calls through an authenticated backend and never embed a shared secret in Vite environment variables.

## Setup
```bash
npm install
cp .env.example .env
# Or enter an OpenRouter key in Settings within the app.
npm run dev
```

## OpenRouter
Create a key at https://openrouter.ai/keys. The browser UI supports entering a personal key locally. The app uses https://openrouter.ai/api/v1/chat/completions and defaults to `openrouter/free`. Free model availability, tool support, response formats and quotas vary; generated file output is validated before being saved.

## Build
```bash
npm run typecheck
npm run build
```

## Local storage and privacy
Projects are stored in IndexedDB in the current browser profile. They are not synced between devices and may be removed by clearing browser data. Export ZIP regularly. The app does not upload project file contents to a project-storage service; when you submit a prompt to an external model, the prompt and selected context are sent to OpenRouter.

## Security roadmap before public production use
1. Add backend authentication, per-user rate limits and server-side model routing.
2. Add isolated per-project sandbox execution with resource, network and filesystem restrictions.
3. Add approval gates for destructive commands, dependency installation and external network access.
4. Add durable project storage and audit logs only with explicit opt-in.
5. Add Playwright tests inside disposable sandboxes.


## Run generated Node/React projects in the browser
The workspace uses StackBlitz WebContainers to run generated Node.js projects inside the browser tab. Press **Run app** to install project dependencies and start its development server; the preview pane switches to the live server URL. This requires a supported browser and cross-origin isolation headers. Vercel and Vite are configured with COOP/COEP headers. The browser runtime is not a full operating-system VM and does not support every native package or arbitrary system service.

WebContainers documentation: https://webcontainers.io/guides/quickstart
