# Forge — AI Developer Agent

Forge is a browser-based AI coding workspace. Describe an app, attach design references or source files, generate project files with OpenRouter, edit code, run supported Node projects in WebContainers, and export your work.

## Features
- React + TypeScript + Vite workspace with project explorer, Monaco editor, preview, activity and terminal panels.
- OpenRouter bring-your-own-key integration.
- Multimodal chat: attach images, paste screenshots from the clipboard, drag and drop files, and select a folder.
- Image references are sent as OpenAI-compatible image inputs. Use a vision-capable OpenRouter model for screenshot/design understanding.
- Text and source files in selected folders are included as project context. Supported attachments: images and readable text/code files up to 5 MB each; up to 12 attachments per prompt.
- IndexedDB project storage, ZIP export and folder export in supported browsers.
- WebContainer runtime for supported Node.js development servers.
- Playwright end-to-end tests for the Forge workspace, run in GitHub Actions.

## Setup
```bash
npm install
npm run dev
```
Open Settings in Forge, add a personal OpenRouter API key from https://openrouter.ai/keys, and choose a model. For image understanding, select a model that supports image/vision input. The free model alias may not support vision or stable JSON output.

## Playwright
```bash
npx playwright install chromium
npm run test:e2e
```
CI installs Chromium and runs the smoke tests on every push and pull request to main. These tests validate Forge's own UI and attachment flow. To smoke-test a generated app, start that app locally and set BASE_URL before running the generated-site test. On Windows PowerShell: `$env:BASE_URL='http://localhost:5173'; npm run test:generated`. On macOS/Linux: `BASE_URL=http://localhost:5173 npm run test:generated`. The test checks that the page loads, renders a body, and has no uncaught page errors.

## Running generated projects
Click **Run app** to install dependencies and start a supported project inside WebContainers. This is a browser Node.js runtime, not a full virtual machine; native binaries, Docker and arbitrary system services may not work. WebContainers require cross-origin isolation headers, configured in Vite and Vercel.

## Attachment behavior and limits
- Image files are passed to the selected model as image inputs; model vision support is required.
- Text/code files are read locally and included in the model prompt.
- Folder selection recursively attaches supported files using the browser directory picker.
- Clipboard image paste and drag/drop are supported in the chat composer.
- Attachments are sent to OpenRouter when you submit a prompt. Avoid sending secrets or confidential files.
- Unsupported binary documents are skipped; PDF/DOCX parsing is not included yet.

## Security and deployment notes
This is a personal-key prototype. The OpenRouter key is stored in the current browser's local storage and requests are sent directly from the browser. Do not put a shared API key in a public frontend or use this design for a multi-user SaaS. A production service needs authenticated server-side model routing, rate limits, project isolation and audit controls.

Projects are stored in IndexedDB in this browser profile, not synced across devices. Export ZIP backups regularly.

## Build and checks
```bash
npm run typecheck
npm run build
npm run test:e2e
```
