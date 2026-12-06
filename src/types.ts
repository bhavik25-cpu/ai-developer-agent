export type ProjectFile = { path: string; content: string; language: string; updatedAt: number };
export type Project = { id: string; name: string; files: ProjectFile[]; createdAt: number; updatedAt: number };
export type ChatMessage = { id: string; role: "user" | "assistant" | "system"; content: string; createdAt: number };
export type AgentEvent = { id: string; label: string; detail: string; status: "done" | "active" | "error" };