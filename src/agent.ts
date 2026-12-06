import type { ProjectFile } from "./types";
export type AgentAttachment = { name: string; type: string; dataUrl: string; text?: string };
export type AIProvider = "openrouter" | "nvidia" | "freemodel";
export type ProviderConfig = { enabled: boolean; apiKey: string; model: string; models: string[] };
export type ProviderSettings = Record<AIProvider, ProviderConfig>;
export const PROVIDER_META: Record<AIProvider, {label:string;baseUrl:string;defaultModel:string;keyHint:string}> = {
 openrouter:{label:"OpenRouter",baseUrl:"https://openrouter.ai/api/v1",defaultModel:"openrouter/free",keyHint:"sk-or-v1-…"},
 nvidia:{label:"NVIDIA NIM",baseUrl:"https://integrate.api.nvidia.com/v1",defaultModel:"deepseek-ai/deepseek-v4-flash",keyHint:"nvapi-…"},
 freemodel:{label:"FreeModel",baseUrl:"https://freemodel.in/v1",defaultModel:"deepseek-v4.1-flash",keyHint:"fm_…"}
};
export const DEFAULT_PROVIDER_SETTINGS:ProviderSettings={
 openrouter:{enabled:true,apiKey:"",model:"openrouter/free",models:["openrouter/free"]},
 nvidia:{enabled:false,apiKey:"",model:"deepseek-ai/deepseek-v4-flash",models:["deepseek-ai/deepseek-v4-flash"]},
 freemodel:{enabled:false,apiKey:"",model:"deepseek-v4.1-flash",models:["deepseek-v4.1-flash"]}
};
const SYSTEM = "You are Forge, a senior full-stack software engineer. Build the requested project using the user's chosen stack. Stream NDJSON records only, one JSON object per line, no Markdown fences. Begin immediately with {\"type\":\"project\",\"name\":\"Project Name\",\"summary\":\"short summary\"}. For each file emit {\"type\":\"file_start\",\"path\":\"relative/path\",\"language\":\"typescript\"}, then one or more {\"type\":\"file_chunk\",\"content\":\"JSON-escaped source text\"} records, then {\"type\":\"file_end\"}. Finish with {\"type\":\"done\"}. Never emit empty files. Generate 4-8 complete, useful files for a website MVP; include a real index.html and stylesheet for a plain browser site, or proper entry points for a framework. Keep files compact but complete. For an existing project, emit complete changed/new files only. Include config and README where relevant. Never include secrets. Do not claim backend/native services are running in this browser. Start code output immediately; no explanations outside records.";
function safePath(path:string){const p=path.replace(/\\/g,"/").replace(/^\/+/,"");if(!p||p.split("/").some(x=>x===".."||x==="."))throw new Error("Unsafe generated file path");if(p.startsWith(".env")||p.includes("node_modules/"))throw new Error("Generated path is not allowed");return p;}
function toFile(input:{path:string;content:string;language?:string}):ProjectFile{const path=safePath(input.path);return {path,content:input.content,language:input.language||languageFor(path),updatedAt:Date.now()};}
function extractJsonObject(raw:string):any{
 const text=raw.replace(/^\uFEFF/,"").trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,"").trim();
 try{return JSON.parse(text);}catch{}
 const start=text.indexOf("{");if(start<0)throw new Error("No JSON object found");
 let depth=0,quoted=false,escaped=false;
 for(let i=start;i<text.length;i++){const ch=text[i];if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue;}if(ch==='"')quoted=true;else if(ch==="{")depth++;else if(ch==="}"&&--depth===0)return JSON.parse(text.slice(start,i+1));}
 throw new Error("Incomplete JSON response");
}
export async function fetchProviderModels(provider:AIProvider,apiKey:string):Promise<string[]>{if(!apiKey.trim())throw new Error("Add the provider API key first.");const r=await fetch(PROVIDER_META[provider].baseUrl+"/models",{headers:{Authorization:"Bearer "+apiKey}});if(!r.ok)throw new Error("Model list request failed ("+r.status+"): "+(await r.text()).slice(0,350));const data=await r.json() as {data?:Array<{id?:string}>};const ids=(data.data||[]).map(x=>x.id).filter((x):x is string=>Boolean(x));if(!ids.length)throw new Error("No model IDs returned. Enter a model ID manually.");return ids;}
function recoverFilesFromText(raw:string):ProjectFile[] {
 const clean=raw.replace(/^\uFEFF/,"").trim();
 const recovered:ProjectFile[]=[];
 try {
  const parsed=extractJsonObject(clean);
  const candidates=parsed.files||parsed.project?.files||parsed.data?.files;
  if(Array.isArray(candidates)) for(const item of candidates) if(typeof item?.path==="string"&&typeof item?.content==="string"&&item.content.trim()) recovered.push(toFile(item));
 } catch {}
 if(recovered.length) return recovered;
 const fence=/\x60{3}([\w.+-]*)[ \t]*\n([\s\S]*?)\n\x60{3}/g;
 let match:RegExpExecArray|null;
 while((match=fence.exec(clean))) {
  const before=clean.slice(0,match.index).trimEnd().split(/\r?\n/).pop()||"";
  const label=before.match(/(?:^|\s)([\w./-]+\.(?:tsx?|jsx?|html|css|json|py|md|vue|svelte|go|rs|java|php|sql|yml|yaml))\s*[:：]?\s*$/i)?.[1];
  const language=match[1].toLowerCase();
  const ext=({typescript:"tsx",javascript:"js",python:"py",html:"html",css:"css",json:"json",tsx:"tsx",jsx:"jsx",vue:"vue",svelte:"svelte",go:"go",rust:"rs",java:"java",php:"php",sql:"sql",yaml:"yml",markdown:"md"} as Record<string,string>)[language];
  const path=label||(ext?"src/generated-"+(recovered.length+1)+"."+ext:"");
  if(path&&match[2].trim()) try { recovered.push(toFile({path,content:match[2],language:language||undefined})); } catch {}
 }
 return recovered;
}
export async function generateProject(prompt:string,provider:AIProvider,config:ProviderConfig,onStatus:(s:string)=>void,attachments:AgentAttachment[]=[],onFile?:(f:ProjectFile)=>Promise<void>|void,onProject?:(n:string,s:string)=>void){
 if(!config.enabled)throw new Error("Enable this AI provider in Settings first.");if(!config.apiKey.trim())throw new Error("Add this provider API key in Settings first.");if(!config.model.trim())throw new Error("Select a model ID.");
 const images=attachments.filter(x=>x.type.startsWith("image/"));const texts=attachments.filter(x=>x.text!==undefined);const context=texts.map(x=>"ATTACHED FILE "+x.name+":\n"+(x.text||"").slice(0,8000)).join("\n\n");const brief=[prompt,context,attachments.length?"Attached files: "+attachments.map(x=>x.name).join(", "):""].filter(Boolean).join("\n\n");const userContent:Array<Record<string,unknown>>=[{type:"text",text:brief}];for(const img of images)userContent.push({type:"image_url",image_url:{url:img.dataUrl}});
 onStatus("Connecting to "+PROVIDER_META[provider].label+"…");const headers:Record<string,string>={Authorization:"Bearer "+config.apiKey,"Content-Type":"application/json"};if(provider==="openrouter"){headers["HTTP-Referer"]=window.location.origin;headers["X-Title"]="Forge AI Developer Agent";}
 const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),180000);let response:Response;
 try{response=await fetch(PROVIDER_META[provider].baseUrl+"/chat/completions",{method:"POST",headers,signal:controller.signal,body:JSON.stringify({model:config.model,temperature:0.15,max_tokens:10000,stream:true,messages:[{role:"system",content:SYSTEM},{role:"user",content:images.length?userContent:brief}]})});}
 catch(error){window.clearTimeout(timeout);if(error instanceof Error&&error.name==="AbortError")throw new Error("The model timed out after 3 minutes. Try a faster coding model or a shorter request.");throw new Error("Network request failed. Check the provider API key, model access and browser connection.");}
 if(!response.ok){window.clearTimeout(timeout);throw new Error(PROVIDER_META[provider].label+" error ("+response.status+"): "+(await response.text()).slice(0,700));}
 let responseBody=response.body;
 if(response.headers.get("content-type")?.includes("application/json")){
  const payload=await response.json() as {choices?:Array<{message?:{content?:string};delta?:{content?:string}}>};
  const modelText=payload.choices?.[0]?.message?.content??payload.choices?.[0]?.delta?.content;
  if(typeof modelText!=="string"){window.clearTimeout(timeout);throw new Error("The provider returned JSON without a chat completion. Check the model ID and API key permissions.");}
  responseBody=new Response("data: "+JSON.stringify({choices:[{delta:{content:modelText}}]})+"\n\n").body;
 }
 const reader=responseBody?.getReader();if(!reader){window.clearTimeout(timeout);throw new Error("The provider returned an empty response stream.");}
 const decoder=new TextDecoder();let rawOutput="",ndjsonBuffer="",sseBuffer="",name="Generated Project",summary="Generated from your prompt.";let activeFile:ProjectFile|null=null;const files=new Map<string,ProjectFile>();let parseErrors=0;
 const publish=async(file:ProjectFile)=>{files.set(file.path,{...file});await onFile?.({...file});};
 const processRecord=async(raw:string)=>{const t=raw.trim();if(!t||t==="[DONE]")return;let ev:any;try{ev=JSON.parse(t);}catch{parseErrors++;return;}
  if(ev.type==="project"){if(typeof ev.name==="string")name=ev.name;if(typeof ev.summary==="string")summary=ev.summary;onProject?.(name,summary);onStatus("Building "+name+"…");}
  else if(ev.type==="file_start"&&typeof ev.path==="string"){if(activeFile?.content.trim())await publish(activeFile);const path=safePath(ev.path);activeFile={path,content:"",language:ev.language||languageFor(path),updatedAt:Date.now()};await publish(activeFile);onStatus("Creating "+path+"…");}
  else if(ev.type==="file_chunk"&&activeFile&&typeof ev.content==="string"){activeFile.content+=ev.content;activeFile.updatedAt=Date.now();await publish(activeFile);onStatus("Writing "+activeFile.path+"…");}
  else if(ev.type==="file_end"&&activeFile){if(!activeFile.content.trim()){files.delete(activeFile.path);throw new Error("The model started "+activeFile.path+" but returned an empty file. Try another coding model.");}await publish(activeFile);onStatus("Finished "+activeFile.path);activeFile=null;}
  else if(ev.type==="file"&&typeof ev.path==="string"&&typeof ev.content==="string"){const file=toFile(ev);if(!file.content.trim())throw new Error("The model returned an empty file: "+file.path);await publish(file);}
  else if(ev.type==="done"&&activeFile){if(!activeFile.content.trim())throw new Error("The model returned an empty file: "+activeFile.path);await publish(activeFile);activeFile=null;}
 };
 const consume=async(text:string)=>{rawOutput+=text;ndjsonBuffer+=text;let i=ndjsonBuffer.indexOf("\n");while(i>=0){const rec=ndjsonBuffer.slice(0,i).replace(/\r$/,"");ndjsonBuffer=ndjsonBuffer.slice(i+1);await processRecord(rec);i=ndjsonBuffer.indexOf("\n");}};
 const readDelta=async(packet:any)=>{const delta=packet.choices?.[0]?.delta?.content??packet.choices?.[0]?.message?.content;if(typeof delta==="string")await consume(delta);else if(Array.isArray(delta)){for(const part of delta)if(typeof part.text==="string")await consume(part.text);}else if(typeof packet.output_text==="string")await consume(packet.output_text);};
 onStatus("Waiting for "+PROVIDER_META[provider].label+"…");
 try{
  while(true){const {value,done}=await reader.read();if(done)break;sseBuffer+=decoder.decode(value,{stream:true});const blocks=sseBuffer.split(/\r?\n\r?\n/);sseBuffer=blocks.pop()||"";
   for(const block of blocks){const lines=block.split(/\r?\n/);const data=lines.filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trim());if(!data.length){await consume(block+"\n");continue;}const payload=data.join("\n");if(payload==="[DONE]")continue;try{await readDelta(JSON.parse(payload));}catch(error){if(error instanceof Error&&error.message.includes("empty file"))throw error;}}
  }
  if(sseBuffer.trim()){const lines=sseBuffer.split(/\r?\n/);const data=lines.filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trim());if(data.length){const payload=data.join("\n");if(payload!=="[DONE]")try{await readDelta(JSON.parse(payload));}catch{}}else await consume(sseBuffer+"\n");}
  if(ndjsonBuffer.trim())await processRecord(ndjsonBuffer);
 }catch(error){await reader.cancel().catch(()=>undefined);const partial=Array.from(files.values()).filter(f=>f.content.trim());if(partial.length){onStatus("Stopped early — saved "+partial.length+" non-empty file(s)");return {name,summary:summary+" (Generation stopped early; partial files are saved.)",files:partial};}throw error;}
 finally{window.clearTimeout(timeout);}
 let result=Array.from(files.values()).filter(f=>f.content.trim());
 if(!result.length){const recovered=recoverFilesFromText(rawOutput);for(const file of recovered)await publish(file);result=Array.from(files.values()).filter(f=>f.content.trim());}
 if(!result.length){const sample=rawOutput.trim().slice(0,260).replace(/\s+/g," ");throw new Error("The model response could not be converted into project files."+(parseErrors?" The response did not follow Forge streaming file format.":"")+" Try a coding/agent model, choose a larger output limit if available, or ask for a smaller first version. Response preview: "+(sample||"empty response"));}

 onStatus("Saved "+result.length+" non-empty file(s).");return {name,summary,files:result};
}
export function languageFor(path:string){const ext=path.split(".").pop()?.toLowerCase();return ({html:"html",css:"css",js:"javascript",jsx:"javascript",ts:"typescript",tsx:"typescript",json:"json",md:"markdown",py:"python",svg:"xml",yml:"yaml",yaml:"yaml",txt:"plaintext"} as Record<string,string>)[ext||""]||"plaintext";}
