import { useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, InputHTMLAttributes } from "react";
import Editor from "@monaco-editor/react";
import JSZip from "jszip";
import { Activity, ArrowDown, ArrowUp, Bot, Check, ChevronDown, ChevronRight, Code2, Download, ExternalLink, FileCode2, FilePlus2, Folder, FolderOpen, Globe2, KeyRound, LoaderCircle, Monitor, PanelLeftClose, PanelRightClose, Plus, RefreshCw, Send, Settings2, Sparkles, Trash2, WandSparkles, X, Paperclip, ImagePlus, FolderUp } from "lucide-react";
import { generateProject, languageFor, fetchProviderModels, PROVIDER_META, DEFAULT_PROVIDER_SETTINGS, type AIProvider, type ProviderSettings, type AgentAttachment } from "./agent";
import { runProject, writeRuntimeFile } from "./runtime";
import { deleteProject, getProjects, saveProject } from "./storage";
import type { AgentEvent, ChatAttachment, ChatMessage, Project, ProjectFile } from "./types";

const uid = () => crypto.randomUUID();
const starterFiles: ProjectFile[] = [
  { path: "index.html", language: "html", updatedAt: Date.now(), content: `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>My first project</title><link rel="stylesheet" href="styles.css"></head>
<body><main class="hero"><span class="eyebrow">YOUR CREATIVE SPACE</span><h1>Build something<br><em>remarkable.</em></h1><p>Describe an idea in the chat and let Forge turn it into a working browser project.</p><a class="cta" href="#start">Explore the preview ↗</a></main><script src="script.js"></script></body></html>` },
  { path: "styles.css", language: "css", updatedAt: Date.now(), content: `@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap');
*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#f5f6fa;font-family:'DM Sans',sans-serif}.hero{min-height:100vh;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding:12%;background:radial-gradient(ellipse at 75% 25%,#33306a 0,transparent 40%),linear-gradient(140deg,#101b32,#0b1020)}.eyebrow{font-size:11px;letter-spacing:.22em;color:#9e9afc;font-weight:700}h1{font:800 clamp(48px,8vw,100px)/1.02 Manrope,sans-serif;letter-spacing:-.07em;margin:26px 0}h1 em{color:#aaa5ff;font-style:normal}p{max-width:510px;color:#a9b2c7;line-height:1.8;font-size:17px}.cta{margin-top:24px;background:#aaa5ff;color:#15142d;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:700}` },
  { path: "script.js", language: "javascript", updatedAt: Date.now(), content: `console.log("Welcome to your Forge project!");` }
];
function loadProviderSettings(): ProviderSettings {
  try {
    const raw = localStorage.getItem("forge-provider-settings");
    const parsed = raw ? JSON.parse(raw) as Partial<ProviderSettings> : {};
    const settings = { ...DEFAULT_PROVIDER_SETTINGS, ...parsed } as ProviderSettings;
    for (const id of Object.keys(DEFAULT_PROVIDER_SETTINGS) as AIProvider[]) settings[id] = { ...DEFAULT_PROVIDER_SETTINGS[id], ...(parsed[id] || {}) };
    if (settings.freemodel.model === "deepseek-v4.1-flash-1017") settings.freemodel.model = "deepseek-v4.1-flash";
    settings.freemodel.models = Array.from(new Set([...settings.freemodel.models.filter(id => id !== "deepseek-v4.1-flash-1017"), "deepseek-v4.1-flash"]));
    return settings;
  } catch { return DEFAULT_PROVIDER_SETTINGS; }
}

function ensureProjectHtmlEntry(files: ProjectFile[]): ProjectFile[] {
  const entry = files.find(file => /^src\/(main|index)\.(tsx|jsx|ts|js)$/.test(file.path) && file.content.trim());
  if (!entry) return files;
  const existing = files.find(file => file.path.toLowerCase() === "index.html");
  if (existing?.content.trim()) return files;
  const content = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    "  <title>Forge generated application</title>",
    "</head>",
    "<body>",
    '  <div id="root"></div>',
    '  <script type="module" src="/' + entry.path + '"></script>',
    "</body>",
    "</html>"
  ].join("\n");
  const repaired: ProjectFile = { path: "index.html", language: "html", content, updatedAt: Date.now() };
  return existing ? files.map(file => file.path === existing.path ? repaired : file) : [...files, repaired];
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [activePath, setActivePath] = useState("index.html");
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: uid(), role: "assistant", content: "Hi! I'm Forge. Describe a website or app and I'll create its project files. Your projects stay in this browser until you export them.", createdAt: Date.now() }]);
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [providerSettings, setProviderSettings] = useState<ProviderSettings>(loadProviderSettings);
  const [activeProvider, setActiveProvider] = useState<AIProvider>(() => (localStorage.getItem("forge-active-provider") as AIProvider)||"openrouter");
  const [providerDrafts, setProviderDrafts] = useState<ProviderSettings>(loadProviderSettings);
  const [modelFetchBusy, setModelFetchBusy] = useState<AIProvider|"">("");

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Ready");
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [tab, setTab] = useState<"preview" | "code" | "activity" | "terminal">("preview");
  const [leftOpen, setLeftOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [showMobileWorkspace,setShowMobileWorkspace] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [treeOpen, setTreeOpen] = useState(true);
  const [storageReady, setStorageReady] = useState(false);
  const [runtimeUrl, setRuntimeUrl] = useState("");
  const [runtimeBusy, setRuntimeBusy] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState<string[]>([]);
  const chatEnd = useRef<HTMLDivElement>(null);
  const currentFile = project?.files.find(f => f.path === activePath) || null;
  const fileCount = project?.files.length || 0;
  const htmlPreview = useMemo(() => {
     if (!project) return "";
     const entry = project.files.find(f => f.path.toLowerCase() === "index.html");
     const html = entry?.content?.trim();
     if (!html) return "<!doctype html><html><body style='font:16px system-ui;padding:32px;color:#202536'><h2>Preview unavailable</h2><p>The project has an empty index.html file. Ask Forge to repair the project entry file, or open Code to inspect it.</p></body></html>";
     const css = project.files.filter(f => f.path.toLowerCase().endsWith(".css")).map(f => f.content).join("\n");
     const js = project.files.filter(f => f.path.toLowerCase().endsWith(".js")).map(f => f.content).join("\n");
     const safeHtml = html.replace(/<script\b[^>]*src=["'][^"']*script\.js["'][^>]*><\/script>/gi, "");
     return safeHtml.replace("</head>", "<style>" + css.replace(/<\/style/gi, "<\\/style") + "</style></head>").replace("</body>", "<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script></body>");
   }, [project, previewNonce]);
  useEffect(() => { getProjects().then(items => { setProjects(items.sort((a,b)=>b.updatedAt-a.updatedAt)); setStorageReady(true); }).catch(()=>setStorageReady(true)); }, []);
  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);
  async function persist(next: Project) {
    await saveProject(next);
    setProject(next);
    setProjects(old => [next, ...old.filter(p => p.id !== next.id)].sort((a,b)=>b.updatedAt-a.updatedAt));
  }
  async function newProject() {
    const next: Project = { id: uid(), name: "Untitled project", files: starterFiles.map(f=>({...f,updatedAt:Date.now()})), createdAt: Date.now(), updatedAt: Date.now() };
    await persist(next); setRuntimeUrl(""); setTerminalOutput([]); setActivePath("index.html"); setMessages([{id:uid(),role:"assistant",content:"New project created. Tell me what you want to build.",createdAt:Date.now()}]); setTab("preview");
  }
  async function openProject(p: Project) {
    const repaired = { ...p, files: ensureProjectHtmlEntry(p.files) };
    setProject(repaired); setRuntimeUrl(""); setTerminalOutput([]); setActivePath(repaired.files.find(f=>f.path==="index.html")?.path || repaired.files[0]?.path || "");
    if (repaired.files !== p.files) { await persist(repaired); setProjects(old => old.map(item => item.id === repaired.id ? repaired : item)); }
    setMessages([{id:uid(),role:"assistant",content:`Opened **${p.name}**. Ask me to improve or change this project.`,createdAt:Date.now()}]); setTab("preview");
    const needsRuntime = repaired.files.some(f => f.path === "package.json") || repaired.files.some(f => /^src\/(main|index)\.(tsx|jsx|ts|js)$/.test(f.path));
    if (needsRuntime) void autoStartProject(repaired.files);
  }
  async function removeProject(id: string) {
    await deleteProject(id); setProjects(old=>old.filter(p=>p.id!==id)); if(project?.id===id)setProject(null);
  }
  async function addFiles(fileList: FileList | File[]) {
    const accepted: AgentAttachment[] = [];
    for (const file of Array.from(fileList)) {
      if (file.size > 5 * 1024 * 1024) { setStatus("Skipped " + file.name + ": maximum attachment size is 5 MB."); continue; }
      const isImage = file.type.startsWith("image/");
      const ext = file.name.toLowerCase().split(".").pop() || "";
      const textLike = ["txt","md","json","js","jsx","ts","tsx","html","css","scss","py","yml","yaml","xml","csv","sql","sh","toml","svg"].includes(ext) || file.type.startsWith("text/") || file.type === "application/json";
      if (!isImage && !textLike) { setStatus("Skipped " + file.name + ": attach an image or readable text/code file."); continue; }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read " + file.name));
        reader.readAsDataURL(file);
      });
      const text = isImage ? undefined : await file.text();
      accepted.push({ name: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name, type: file.type || (isImage ? "image/png" : "text/plain"), dataUrl, text });
    }
    setAttachments(old => [...old, ...accepted].slice(0, 12));
    if (accepted.length) setStatus("Added " + accepted.length + " attachment(s)");
  }
  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const images = Array.from(event.clipboardData.items).filter(item => item.type.startsWith("image/")).map(item => item.getAsFile()).filter((file): file is File => Boolean(file));
    if (images.length) { event.preventDefault(); void addFiles(images); }
  }
  async function sendPrompt() {
    const value = prompt.trim();
    if ((!value && !attachments.length) || busy) return;
    const sentAttachments = attachments;
    const attachmentNames = sentAttachments.map(file => file.name).join(", ");
    const visibleAttachments: ChatAttachment[] = sentAttachments.map(({ name, type, dataUrl }) => ({ name, type, dataUrl }));
    const userMessage: ChatMessage = { id: uid(), role: "user", content: (value || "Please inspect these attachments and use them in my project.") + (attachmentNames ? "\n\nAttachments: " + attachmentNames : ""), createdAt: Date.now(), attachments: visibleAttachments };
    setMessages(old => [...old, userMessage]); setPrompt(""); setAttachments([]); setBusy(true); setStatus("Connecting to your AI model…");
    setEvents([{ id: uid(), label: "Request accepted", detail: "Waiting for the model to begin streaming", status: "active" }]);
    const shell: Project = { id: project?.id || uid(), name: project?.name || "Generating project…", files: project?.files || [], createdAt: project?.createdAt || Date.now(), updatedAt: Date.now() };
    let liveFiles: ProjectFile[] = [...(project?.files || [])];
    let liveName = shell.name;
    try {
      await persist(shell);
      const previous = project?.files.slice(0,8).map(file => "FILE: " + file.path + "\n" + file.content.slice(0,1800)).join("\n\n") || "";
      const request = project ? "Modify this existing project. Existing files:\n" + previous + "\n\nUser request: " + value : value || "Create a project based on the attached references.";
      const result = await generateProject(request, activeProvider, providerSettings[activeProvider], setStatus, sentAttachments, async file => {
        liveFiles = [...liveFiles.filter(item => item.path !== file.path), file];
        const partial: Project = { ...shell, name: liveName, files: liveFiles, updatedAt: Date.now() };
        await persist(partial);
        setActivePath(file.path);
        setTab("code");
        setEvents(old => [...old.filter(item => item.status !== "active"), { id: uid(), label: "Created " + file.path, detail: liveFiles.length + " file(s) available in the explorer", status: "done" }, { id: uid(), label: "Generating project", detail: "Streaming the next file…", status: "active" }]);
      }, (name, summary) => {
        liveName = name;
        setStatus("Building " + name + "…");
        setEvents([{ id: uid(), label: "Project plan ready", detail: summary, status: "done" }, { id: uid(), label: "Generating files", detail: "Files will appear in the explorer as they arrive", status: "active" }]);
      });
      const nonEmptyFiles = liveFiles.some(file => file.content.trim()) ? liveFiles.filter(file => file.content.trim()) : result.files.filter(file => file.content.trim());
       const next: Project = { id: shell.id, name: result.name || liveName, files: ensureProjectHtmlEntry(nonEmptyFiles), createdAt: shell.createdAt, updatedAt: Date.now() };
      await persist(next);
      setActivePath(next.files.find(file => file.path === "src/App.tsx")?.path || next.files.find(file => file.path === "index.html")?.path || next.files[0].path);
      setTab("code");
      setEvents([{ id: uid(), label: "Generate project files", detail: next.files.length + " files created and validated", status: "done" }, { id: uid(), label: "Save project locally", detail: "Stored in IndexedDB in this browser", status: "done" }, { id: uid(), label: "Project files ready", detail: "Select any file in the explorer to inspect its code", status: "done" }]);
      setMessages(old => [...old, { id: uid(), role: "assistant", content: "**" + result.name + " is ready.**\n\n" + result.summary + "\n\nCreated " + result.files.length + " files. The file tree and editor updated as the model generated each file. Switch to Preview to inspect the result.", createdAt: Date.now() }]);
      setStatus("Project generated — " + next.files.length + " files ready");
      void autoStartProject(next.files);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected error";
      liveFiles = liveFiles.filter(file => file.content.trim());
      if (liveFiles.length) await persist({ ...shell, name: liveName, files: liveFiles, updatedAt: Date.now() });
      setStatus(liveFiles.length ? "Generation stopped — partial files saved" : "Generation failed");
      setEvents(old => [...old.filter(item => item.status === "done"), { id: uid(), label: "Generation failed", detail: message, status: "error" }]);
      setMessages(old => [...old, { id: uid(), role: "assistant", content: "I couldn't finish the project. " + message + (liveFiles.length ? " I saved the " + liveFiles.length + " files already generated; you can continue by asking me to finish the project." : ""), createdAt: Date.now() }]);
    } finally { setBusy(false); }
  }
    async function autoStartProject(files: ProjectFile[]) {
    const packageFile = files.find(file => file.path === "package.json");
    const hasBrowserEntry = files.some(file => file.path.toLowerCase() === "index.html" && file.content.trim());
    const hasAppEntry = files.some(file => /^src\/(main|index)\.(tsx|jsx|ts|js)$/.test(file.path));
    if (!packageFile && !hasAppEntry) {
      setRuntimeUrl("");
      setTab("preview");
      setStatus(hasBrowserEntry ? "Static preview ready" : "Project entry file is missing or empty");
      return;
    }
    setRuntimeUrl("");
    setRuntimeBusy(true);
    setStatus("Preparing live preview automatically…");
    try {
      await runProject(files, line => setTerminalOutput(old => [...old.slice(-399), line]), url => { setRuntimeUrl(url); setTab("preview"); });
      setStatus("Live preview ready");
      setEvents(old => [...old, {id:uid(),label:"Live preview started automatically",detail:"Forge prepared the supported application in the background",status:"done"}]);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "This technology needs an external runtime";
      setRuntimeUrl("");
      setTab("preview");
      setStatus("Files generated — runtime setup needed");
      setEvents(old => [...old, {id:uid(),label:"Automatic preview needs configuration",detail:reason,status:"error"}]);
      setMessages(old => [...old, {id:uid(),role:"assistant",createdAt:Date.now(),content:"Your project files are ready. I could not start the live runtime automatically in this browser. You do not need to type commands in Forge. This stack needs a configured runtime or deployment provider. Open Settings to add the provider configuration when available, or export the project and deploy it to its matching host. Your source files are preserved."}]);
    } finally { setRuntimeBusy(false); }
  }
  async function refreshPreview() {
    setPreviewNonce(n => n + 1);
    if (!project) return;
    const needsRuntime = project.files.some(f => f.path === "package.json") || project.files.some(f => /^src\/(main|index)\.(tsx|jsx|ts|js)$/.test(f.path));
    if (needsRuntime) await autoStartProject(project.files);
  }
  async function updateCurrentFile(value: string) {
    if(!project || !currentFile)return;
    const files=project.files.map(f=>f.path===activePath?{...f,content:value,updatedAt:Date.now()}:f);
    await persist({...project,files,updatedAt:Date.now()}); setPreviewNonce(n=>n+1); void writeRuntimeFile(activePath, value).catch(() => undefined);
  }
  async function exportZip() {
    if(!project)return;
    const zip=new JSZip(); project.files.forEach(file=>zip.file(file.path,file.content));
    const blob=await zip.generateAsync({type:"blob"}); const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download=`${project.name.toLowerCase().replace(/[^a-z0-9]+/g,"-")||"project"}.zip`;a.click();URL.revokeObjectURL(url);
  }
  async function saveFolder() {
    if(!project)return;
    const picker=(window as Window & {showDirectoryPicker?:()=>Promise<FileSystemDirectoryHandle>}).showDirectoryPicker;
    if(!picker){await exportZip();return;}
    try {
      const root=await picker();
      for(const file of project.files){const parts=file.path.split("/");let dir=root;for(const part of parts.slice(0,-1))dir=await dir.getDirectoryHandle(part,{create:true});const handle=await dir.getFileHandle(parts.at(-1)!,{create:true});const writable=await handle.createWritable();await writable.write(file.content);await writable.close();}
      setStatus("Files saved to selected folder");
    } catch(error) { if(error instanceof Error && error.name!=="AbortError")setStatus("Folder save failed"); }
  }
  const fileTree = project?.files || [];
  return <div className={showMobileWorkspace ? "app-shell mobile-workspace" : "app-shell"}>
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><WandSparkles size={18}/></div><span>forge</span><span className="brand-tag">AI DEVELOPER</span></div>
      <div className="top-project">{project ? <><Folder size={14}/><span>{project.name}</span><span className="muted-dot">/</span><span className="muted">main</span></> : <span className="muted">No project open</span>}</div>
      <div className="top-actions"><span className="connection"><i/> Local workspace</span><button className="icon-button mobile-hide" title="Settings" onClick={()=>{setProviderDrafts(providerSettings);setSettingsOpen(true);}}><Settings2 size={16}/></button><button className="secondary-button" onClick={newProject}><Plus size={15}/> New project</button>{project&&<button className="primary-small" onClick={exportZip}><Download size={15}/> Export ZIP</button>}</div>
    </header>
    <div className="workspace">
      {leftOpen&&<aside className="sidebar files-sidebar">
        <div className="side-heading"><span>EXPLORER</span><div><button className="tiny-icon" onClick={()=>setTreeOpen(v=>!v)}><ChevronDown size={14}/></button><button className="tiny-icon" onClick={()=>setLeftOpen(false)}><PanelLeftClose size={14}/></button></div></div>
        <div className="project-heading"><span><FolderOpen size={14}/> PROJECTS</span><button className="tiny-icon" onClick={newProject}><Plus size={14}/></button></div>
        <div className="project-list">{projects.map(p=><div className={project?.id===p.id?"project-item selected":"project-item"} key={p.id}><button onClick={()=>openProject(p)}><Folder size={14}/><span>{p.name}</span></button><button title="Delete project" className="delete-project" onClick={()=>removeProject(p.id)}><Trash2 size={13}/></button></div>)}{projects.length===0&&<div className="empty-note">{storageReady?"No saved projects yet":"Loading local projects…"}</div>}</div>
        <div className="project-heading files-label"><span><ChevronDown size={13}/> FILES {project&&<small>{fileCount}</small>}</span><button className="tiny-icon" title="Save folder" onClick={saveFolder}><Download size={13}/></button></div>
        {treeOpen&&<div className="file-list">{fileTree.map(file=><button key={file.path} className={activePath===file.path?"file-item active":"file-item"} onClick={()=>{setActivePath(file.path);setTab("code");}}><FileCode2 size={14}/><span>{file.path}</span></button>)}{project&&<button className="file-item add-file" onClick={()=>{const path=window.prompt("New file path");if(!path)return; if(project.files.some(f=>f.path===path))return;const next={...project,files:[...project.files,{path,content:"",language:languageFor(path),updatedAt:Date.now()}],updatedAt:Date.now()};void persist(next);setActivePath(path);setTab("code");}}><FilePlus2 size={14}/> Add file</button>}</div>}
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><Folder size={15}/></div><div><strong>Local-first storage</strong><span>Saved in this browser</span></div><Check size={15} className="green"/></div><button className="settings-row" onClick={()=>setSettingsOpen(true)}><KeyRound size={15}/> AI provider settings <ChevronRight size={14}/></button></div>
      </aside>}
      <main className="main-area">
        <div className="panel-toolbar"><div className="toolbar-left"><button className="tiny-icon" onClick={()=>setLeftOpen(v=>!v)}><PanelLeftClose size={15}/></button><span className="breadcrumb">{project?.name || "Workspace"} <span>/</span> {activePath || "Start here"}</span></div><div className="view-tabs"><button className={tab==="preview"?"view-tab active":"view-tab"} onClick={()=>setTab("preview")}><Monitor size={14}/> Preview</button><button className={tab==="code"?"view-tab active":"view-tab"} onClick={()=>setTab("code")}><Code2 size={14}/> Code</button><button className={tab==="activity"?"view-tab active":"view-tab"} onClick={()=>setTab("activity")}><Activity size={14}/> Activity</button></div><div className="toolbar-right">{project&&runtimeBusy&&<span className="auto-running"><LoaderCircle size={13} className="spin"/> Preparing preview</span>}<button className="tiny-icon" onClick={()=>void refreshPreview()} title="Refresh / restart preview"><RefreshCw size={14}/></button><button className="tiny-icon" onClick={()=>setChatOpen(v=>!v)}><PanelRightClose size={15}/></button></div></div>
        <div className="canvas">
          {tab==="preview"&&<div className="preview-wrap"><div className="browser-bar"><div className="traffic"><i/><i/><i/></div><div className="address"><Globe2 size={12}/> preview.local/{project?.id.slice(0,8)||"welcome"}</div><button className="tiny-icon" title="Open preview in new tab" onClick={()=>{const w=window.open();if(w){w.document.open();w.document.write(htmlPreview);w.document.close();}}}><ExternalLink size={14}/></button></div><div className="preview-frame">{project?(runtimeUrl?<iframe title="Running generated application" src={runtimeUrl}/>:<iframe title="Generated website preview" sandbox="allow-scripts" srcDoc={htmlPreview}/>):<div className="welcome-preview"><div className="welcome-orb"><Sparkles size={28}/></div><span className="eyebrow">YOUR AI DEVELOPMENT STUDIO</span><h1>From idea to <span>interface.</span></h1><p>Describe what you want to build. Forge creates your files and brings your idea to life in the preview.</p><button className="primary-button" onClick={newProject}><Plus size={16}/> Create your first project</button><div className="preview-features"><span><Code2 size={14}/> Code generation</span><span><Monitor size={14}/> Live preview</span><span><Download size={14}/> ZIP export</span></div></div>}</div></div>}
          {tab==="code"&&<div className="editor-wrap">{currentFile?<><div className="editor-head"><div><FileCode2 size={14}/>{activePath}<span className="unsaved-dot">●</span></div><span>{currentFile.language}</span></div><Editor height="100%" theme="vs-dark" language={currentFile.language==="javascript"?"javascript":currentFile.language} value={currentFile.content} onChange={v=>{if(v!==undefined)void updateCurrentFile(v);}} options={{minimap:{enabled:false},fontSize:13,fontFamily:"'JetBrains Mono', monospace",scrollBeyondLastLine:false,automaticLayout:true,padding:{top:16}}}/></>:<div className="empty-state"><Code2 size={25}/><p>Select a file to edit</p></div>}</div>}
          {tab==="activity"&&<div className="activity-wrap"><div className="activity-title"><Activity size={17}/> Agent activity</div>{events.length?events.map(e=><div className="event-row" key={e.id}><div className={e.status==="error"?"event-icon error":e.status==="active"?"event-icon active":"event-icon"}>{e.status==="active"?<LoaderCircle size={15} className="spin"/>:e.status==="error"?<X size={15}/>:<Check size={15}/>}</div><div><strong>{e.label}</strong><p>{e.detail}</p></div></div>):<div className="empty-state"><Activity size={25}/><p>Agent actions will appear here</p></div>}</div>}
        </div>
        <div className="statusbar"><span><i className="status-dot"/> {status}</span><span>{fileCount} files <b>·</b> Browser workspace <b>·</b> {providerSettings[activeProvider].model}</span></div>
      </main>
      {chatOpen&&<aside className="chat-sidebar"><div className="chat-heading"><div><div className="agent-avatar"><Bot size={17}/></div><div><strong>Forge Agent</strong><span>AI software engineer</span></div></div><div className="chat-head-actions"><button className="mobile-files-toggle" onClick={()=>setShowMobileWorkspace(v=>!v)}><Code2 size={13}/> {showMobileWorkspace?"Chat":"Files & code"}</button><button className="tiny-icon" onClick={()=>setChatOpen(false)}><X size={15}/></button></div></div>
        <div className="chat-context"><span className="context-dot"/> {project?project.name:"No project selected"} <ChevronDown size={13}/></div>
        <div className="messages">{messages.map(m=><div key={m.id} className={m.role==="user"?"message user-message":"message assistant-message"}>{m.role==="assistant"&&<div className="message-avatar"><Sparkles size={13}/></div>}<div className="message-content">{m.content.split("\n").map((line,i)=><p key={i}>{line.startsWith("**")?line.replaceAll("**",""):line||" "}</p>)}{m.attachments?.length ? <div className="message-attachments">{m.attachments.map((a,i)=><div className="message-attachment" key={i}>{a.type.startsWith("image/")?<img src={a.dataUrl} alt={a.name}/>:<span>{a.name}</span>}</div>)}</div> : null}</div></div>)}{busy&&<div className="thinking"><span/><span/><span/> <small>{status}</small></div>}<div ref={chatEnd}/></div>
        <div className="composer-area" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void addFiles(e.dataTransfer.files);}}>
          <input ref={fileInput} type="file" multiple accept="image/*,.txt,.md,.json,.js,.jsx,.ts,.tsx,.html,.css,.scss,.py,.yml,.yaml,.xml,.csv,.sql,.sh,.toml,.svg" hidden onChange={e=>{if(e.target.files)void addFiles(e.target.files);e.target.value="";}}/>
          <input ref={folderInput} type="file" multiple hidden {...({webkitdirectory:"",directory:""} as unknown as InputHTMLAttributes<HTMLInputElement>)} onChange={e=>{if(e.target.files)void addFiles(e.target.files);e.target.value="";}}/>
          <div className="chat-model-row"><label>Model <select value={activeProvider+"::"+providerSettings[activeProvider].model} onChange={e=>{const [provider,model]=e.target.value.split("::") as [AIProvider,string];const next={...providerSettings,[provider]:{...providerSettings[provider],model}};setActiveProvider(provider);setProviderSettings(next);setProviderDrafts(old=>({...old,[provider]:{...old[provider],model}}));localStorage.setItem("forge-active-provider",provider);localStorage.setItem("forge-provider-settings",JSON.stringify(next));}}>{(Object.keys(PROVIDER_META) as AIProvider[]).filter(id=>providerSettings[id].enabled&&providerSettings[id].apiKey.trim()).flatMap(id=>Array.from(new Set([providerSettings[id].model,...providerSettings[id].models])).filter(Boolean).map(modelId=><option key={id+"::"+modelId} value={id+"::"+modelId}>{modelId}</option>))}</select></label></div><div className="suggestions"><button onClick={()=>setPrompt("Create a modern SaaS landing page with pricing, testimonials and a responsive navigation.")}>Build a landing page</button><button onClick={()=>setPrompt("Create a task management dashboard with a sidebar, task cards and filters.")}>Build a dashboard</button></div>
          {attachments.length>0&&<div className="attachment-tray">{attachments.map((a,i)=><div className="attachment-chip" key={i}>{a.type.startsWith("image/")?<img src={a.dataUrl} alt={a.name}/>:<span className="attachment-file-icon"><FileCode2 size={15}/></span>}<span title={a.name}>{a.name.split("/").pop()}</span><button title="Remove attachment" onClick={()=>setAttachments(old=>old.filter((_,n)=>n!==i))}><X size={12}/></button></div>)}</div>}
          <div className="composer"><textarea value={prompt} onChange={e=>setPrompt(e.target.value)} onPaste={handlePaste} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void sendPrompt();}}} placeholder="Describe what you want to build… paste an image or drop files here" rows={3}/>
            <div className="composer-footer"><div className="composer-tools"><button title="Attach files or images" onClick={()=>fileInput.current?.click()}><Paperclip size={15}/></button><button title="Attach a folder" onClick={()=>folderInput.current?.click()}><FolderUp size={15}/></button><button title="Add image" onClick={()=>fileInput.current?.click()}><ImagePlus size={15}/></button><span><Sparkles size={12}/> AI can make mistakes</span></div><button className="send-button" disabled={(!prompt.trim()&&!attachments.length)||busy} onClick={()=>void sendPrompt()}>{busy?<LoaderCircle size={16} className="spin"/>:<Send size={16}/>}</button></div>
          </div><div className="composer-hint">Enter to send · Shift + Enter for new line · Paste images or drag files here</div></div>
      </aside>}
    </div>
    {settingsOpen&&<div className="modal-backdrop" onClick={()=>setSettingsOpen(false)}><div className="settings-modal provider-settings-modal" onClick={e=>e.stopPropagation()}><div className="modal-title"><div><Settings2 size={18}/> AI model providers</div><button className="tiny-icon" onClick={()=>setSettingsOpen(false)}><X size={16}/></button></div><p className="modal-help">Add keys, enable or disable each provider, then choose the active provider and model above the chat box. Keys are saved in this browser profile.</p>
      {(Object.keys(PROVIDER_META) as AIProvider[]).map(id=><section className="provider-card" key={id}><div className="provider-card-head"><label className="provider-enable"><input type="checkbox" checked={providerDrafts[id].enabled} onChange={e=>setProviderDrafts(old=>({...old,[id]:{...old[id],enabled:e.target.checked}}))}/><strong>{PROVIDER_META[id].label}</strong></label><span className="provider-endpoint">{PROVIDER_META[id].baseUrl}</span></div><label>API key</label><input type="password" autoComplete="off" value={providerDrafts[id].apiKey} onChange={e=>setProviderDrafts(old=>({...old,[id]:{...old[id],apiKey:e.target.value}}))} placeholder={PROVIDER_META[id].keyHint}/><div className="provider-model-edit"><div><label>Default model ID</label><input value={providerDrafts[id].model} onChange={e=>setProviderDrafts(old=>({...old,[id]:{...old[id],model:e.target.value}}))} placeholder={PROVIDER_META[id].defaultModel}/></div><button className="secondary-button" disabled={modelFetchBusy===id||!providerDrafts[id].apiKey.trim()} onClick={async()=>{setModelFetchBusy(id);try{const models=await fetchProviderModels(id,providerDrafts[id].apiKey);setProviderDrafts(old=>({...old,[id]:{...old[id],models,model:models.includes(old[id].model)?old[id].model:models[0]}}));setStatus("Loaded "+models.length+" models from "+PROVIDER_META[id].label);}catch(error){setStatus(error instanceof Error?error.message:"Could not load models");}finally{setModelFetchBusy("");}}}>{modelFetchBusy===id?<LoaderCircle size={14} className="spin"/>:"Fetch models"}</button></div><div className="provider-model-chips">{providerDrafts[id].models.slice(0,8).map(modelId=><button key={modelId} onClick={()=>setProviderDrafts(old=>({...old,[id]:{...old[id],model:modelId}}))}>{modelId}</button>)}</div></section>)}
      <div className="modal-actions"><button className="secondary-button" onClick={()=>{setProviderDrafts(DEFAULT_PROVIDER_SETTINGS);setStatus("Provider drafts reset");}}>Reset</button><button className="primary-button" onClick={()=>{const enabled=(Object.keys(PROVIDER_META) as AIProvider[]).filter(id=>providerDrafts[id].enabled);if(!enabled.length){setStatus("Enable at least one provider before saving");return;}const nextActive=providerDrafts[activeProvider].enabled?activeProvider:enabled[0];setProviderSettings(providerDrafts);setActiveProvider(nextActive);localStorage.setItem("forge-provider-settings",JSON.stringify(providerDrafts));localStorage.setItem("forge-active-provider",nextActive);setSettingsOpen(false);setStatus("AI provider settings saved in this browser");}}>Save providers</button></div>
    </div></div>}
  </div>;
}