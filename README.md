# Forge — Prompt-First AI Developer Workspace

Forge is a chat-first AI software workspace. Describe what you want in natural language, attach screenshots/files/folders, and Forge generates the project files for the programming stack you request.

## User experience
- No terminal panel, command prompt, or manual Run button in the workspace.
- Supported browser projects start their preview automatically after generation.
- Static HTML/CSS/JavaScript projects preview directly in an isolated iframe.
- Supported Node-based frontend projects are prepared in the background by the browser runtime.
- Chat accepts screenshots, pasted images, drag-and-drop files and folder selection.
- Monaco code editor, project explorer, local IndexedDB persistence, ZIP export and folder export.
- OpenRouter model selection using your own API key.

## Supported project generation
Forge can generate source code and configuration for stacks such as React, Vue, Angular, Svelte, Next.js, Node.js, NestJS, Python, FastAPI, Django, Flask, Java/Spring Boot, .NET, PHP/Laravel, Go, Rust, Ruby, SQL databases, mobile and infrastructure projects, according to the model's capabilities.

**Runtime limitation:** generating code for a technology is not the same as executing it. Static browser projects can preview directly. Some supported Node frontend projects can preview in WebContainers. Python/Java/.NET/Go/Rust services, databases, native/mobile apps, Docker and cloud infrastructure require an external runtime or hosting provider. Forge generates the source, manifests, environment examples and provider setup guide; it does not pretend those services are running in the browser.

## Setup
1. Open Forge.
2. Open Settings.
3. Add an OpenRouter API key from https://openrouter.ai/keys.
4. Choose a model that supports code generation. Choose a vision-capable model when attaching screenshots.
5. Describe the application in chat.

No Vercel environment variable is needed for the personal-key browser prototype. The key is saved in this browser's local storage and sent directly to OpenRouter. Never use a shared production API key in a public frontend.

## Manual provider configuration
For a backend or external service, use the generated `.env.example` as a checklist and add the required secrets/variables in the chosen hosting provider's dashboard. Never commit real API keys or passwords. The required provider and variable names are described in the generated project's README.

## Browser runtime
WebContainers need HTTPS plus cross-origin isolation response headers:
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: require-corp`

Forge starts eligible browser runtimes automatically in the background. No terminal is exposed to the user. Some dependencies or native modules may not work in a browser runtime.

## Playwright
The repository includes Playwright tests for the Forge UI and attachment workflow. CI runs the browser tests. Playwright is a test framework for browser automation; it does not provide a general-purpose runtime for every programming language.

## Data and security
Projects are stored in IndexedDB in the current browser profile and are not automatically synced across devices. Export ZIP backups. Attachments are sent to the selected AI model when you submit a prompt. Do not upload secrets or confidential files unless you are authorized to do so.

## Development checks
Maintainers can run typecheck/build/browser tests in CI. End users do not need to enter commands in the Forge workspace.
