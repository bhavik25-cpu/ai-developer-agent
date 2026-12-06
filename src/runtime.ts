import { WebContainer, type FileSystemTree } from "@webcontainer/api";
import type { ProjectFile } from "./types";

let bootPromise: Promise<WebContainer> | null = null;
let activeProcess: { kill: () => void } | null = null;

async function getRuntime() {
  if (!window.isSecureContext) {
    throw new Error("Forge must be opened over HTTPS or localhost to start the browser runtime.");
  }
  if (!window.crossOriginIsolated) {
    throw new Error("Browser runtime is blocked because this page is not cross-origin isolated. The site must send Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp. A new deployment is being configured; after it is READY, open the live URL directly and press Ctrl+Shift+R. Do not open Forge inside an embedded preview.");
  }
  if (!bootPromise) bootPromise = WebContainer.boot({ coep: "require-corp", forwardPreviewErrors: true });
  return bootPromise;
}

function toTree(files: ProjectFile[]): FileSystemTree {
  const root: Record<string, unknown> = {};
  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    let current = root;
    parts.forEach((part, index) => {
      if (index === parts.length - 1) current[part] = { file: { contents: file.content } };
      else {
        if (!current[part]) current[part] = { directory: {} };
        current = (current[part] as { directory: Record<string, unknown> }).directory;
      }
    });
  }
  return root as FileSystemTree;
}

function ensureBrowserEntry(files: ProjectFile[]): ProjectFile[] {
  const index = files.find(file => file.path.toLowerCase() === "index.html");
  if (index?.content.trim()) return files;
  const entry = files.find(file => /^src\/(main|index)\.(tsx|jsx|ts|js)$/.test(file.path));
  if (!entry) return files;
  const html = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '  <meta name="theme-color" content="#0b1020" />',
    "  <title>Generated application</title>",
    "</head>",
    "<body>",
    '  <div id="root"></div>',
    '  <script type="module" src="/' + entry.path + '"></script>',
    "</body>",
    "</html>"
  ].join("\n");
  const generated: ProjectFile = { path: "index.html", language: "html", content: html, updatedAt: Date.now() };
  return index ? files.map(file => file.path === "index.html" ? generated : file) : [...files, generated];
}

function withRunnablePackage(files: ProjectFile[]): ProjectFile[] {
  const packageFile = files.find(file => file.path === "package.json");
  if (!packageFile) {
    return [...files, {
      path: "package.json",
      language: "json",
      updatedAt: Date.now(),
      content: JSON.stringify({ name: "forge-generated-app", private: true, version: "1.0.0", type: "module", scripts: { dev: "vite --host 0.0.0.0", build: "vite build" }, devDependencies: { vite: "^6.4.1" } }, null, 2)
    }];
  }
  try {
    const data = JSON.parse(packageFile.content) as { scripts?: Record<string, string>; devDependencies?: Record<string, string>; dependencies?: Record<string, string> };
    data.scripts ||= {};
    if (!data.scripts.dev) data.scripts.dev = data.scripts.start || "vite --host 0.0.0.0";
    if (!data.dependencies?.vite && !data.devDependencies?.vite && !data.scripts.dev?.includes("next")) {
      data.devDependencies ||= {};
      data.devDependencies.vite = "^6.4.1";
    }
    return files.map(file => file.path === "package.json" ? { ...file, content: JSON.stringify(data, null, 2) } : file);
  } catch {
    throw new Error("Generated package.json is invalid. Ask Forge to repair it before running.");
  }
}

export async function runProject(files: ProjectFile[], onOutput: (line: string) => void, onReady: (url: string) => void) {
  const runtime = await getRuntime();
  activeProcess?.kill();
  const runnableFiles = withRunnablePackage(ensureBrowserEntry(files));
  await runtime.mount(toTree(runnableFiles));
  onOutput("$ npm install");
  const install = await runtime.spawn("npm", ["install"]);
  const installLogs = install.output.pipeTo(new WritableStream({ write(data) { onOutput(data); } }));
  const installExit = await install.exit;
  await installLogs;
  if (installExit !== 0) throw new Error("Dependency installation failed. Check the terminal output and ask Forge to fix the project.");
  onOutput("$ npm run dev -- --host 0.0.0.0");
  const serverReady = new Promise<string>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error("The preview server did not become ready. Check the terminal output.")), 90000);
    runtime.on("server-ready", (_port, url) => {
      window.clearTimeout(timeout);
      onReady(url);
      resolve(url);
    });
  });
  const devScript = (JSON.parse(runnableFiles.find(file => file.path === "package.json")!.content) as { scripts: { dev: string } }).scripts.dev;
  const hostArgs = devScript.includes("next") ? ["--hostname", "0.0.0.0"] : ["--host", "0.0.0.0"];
  activeProcess = await runtime.spawn("npm", ["run", "dev", "--", ...hostArgs]);
  void activeProcess;
  const process = activeProcess as unknown as { output: ReadableStream<string> };
  void process.output.pipeTo(new WritableStream({ write(data) { onOutput(data); } })).catch(() => undefined);
  return serverReady;
}

export async function writeRuntimeFile(path: string, content: string) {
  if (!bootPromise) return;
  const runtime = await bootPromise;
  const parent = path.split("/").slice(0, -1).join("/");
  if (parent) await runtime.fs.mkdir(parent, { recursive: true });
  await runtime.fs.writeFile(path, content);
}
