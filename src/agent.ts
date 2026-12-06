import type { ProjectFile } from "./types";
const SYSTEM = `You are Forge, an expert software engineer and file-generating coding agent.
Return ONLY valid JSON: {"projectName":"short name","summary":"what built","files":[{"path":"relative/path","content":"complete file content","language":"typescript"}]}.
Generate polished responsive browser websites using HTML/CSS/JS unless user asks otherwise. Include index.html, styles.css, script.js. Complete files only. No secrets, shell commands or server-side code. Use safe relative paths. Produce a coherent first version for large requests.`;
function stripFence(s:string){return s.replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"").trim();}
function safePath(path:string){
 const normalized=path.replace(/\\/g,"/").replace(/^\/+/,"");
 if(!normalized||normalized.split("/").some(p=>p===".."||p==="."))throw new Error("Unsafe generated file path");
 if(normalized.startsWith(".env")||normalized.includes("node_modules/"))throw new Error("Generated path is not allowed");
 return normalized;
}
export async function generateProject(prompt:string,apiKey:string,model:string,onStatus:(s:string)=>void){
 if(!apiKey)throw new Error("Add your OpenRouter API key in Settings first.");
 onStatus("Sending your brief to OpenRouter…");
 const response=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${apiKey}`,"Content-Type":"application/json","HTTP-Referer":window.location.origin,"X-Title":"Forge AI Developer Agent"},body:JSON.stringify({model,temperature:0.2,max_tokens:12000,messages:[{role:"system",content:SYSTEM},{role:"user",content:prompt}]})});
 if(!response.ok)throw new Error(`OpenRouter error (${response.status}): ${(await response.text()).slice(0,700)}`);
 const data=await response.json() as {choices?:Array<{message?:{content?:string}}>};
 const raw=data.choices?.[0]?.message?.content;
 if(!raw)throw new Error("The selected model returned an empty response. Try another model or simplify your prompt.");
 let parsed:{projectName?:string;summary?:string;files?:Array<{path:string;content:string;language?:string}>};
 try{parsed=JSON.parse(stripFence(raw));}catch{throw new Error("The model did not return valid project JSON. Try another model or simplify the request.");}
 if(!Array.isArray(parsed.files)||!parsed.files.length)throw new Error("The model returned no files.");
 const files:ProjectFile[]=parsed.files.map(f=>{if(typeof f.path!=="string"||typeof f.content!=="string")throw new Error("A generated file is missing path/content.");const path=safePath(f.path);return{path,content:f.content,language:f.language||languageFor(path),updatedAt:Date.now()};});
 if(files.length>35)throw new Error("Maximum 35 generated files allowed in this MVP.");
 const seen=new Set<string>();for(const f of files){if(seen.has(f.path))throw new Error("Duplicate generated path: "+f.path);seen.add(f.path);}
 onStatus(`Validated ${files.length} generated files.`);
 return{name:parsed.projectName||"Generated Project",summary:parsed.summary||"Generated from your brief.",files};
}
export function languageFor(path:string){const ext=path.split(".").pop()?.toLowerCase();return({html:"html",css:"css",js:"javascript",jsx:"javascript",ts:"typescript",tsx:"typescript",json:"json",md:"markdown",py:"python"} as Record<string,string>)[ext||""]||"plaintext";}
