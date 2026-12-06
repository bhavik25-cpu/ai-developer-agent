export type ProjectFile={path:string;content:string;language:string;updatedAt:number};
export type Project={id:string;name:string;files:ProjectFile[];createdAt:number;updatedAt:number};
export type ChatAttachment={name:string;type:string;dataUrl:string};
export type ChatMessage={id:string;role:"user"|"assistant";content:string;createdAt:number;attachments?:ChatAttachment[]};
export type AgentEvent={id:string;label:string;detail:string;status:"done"|"active"|"error"};