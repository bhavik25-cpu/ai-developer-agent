import { openDB } from "idb";
import type { Project } from "./types";
const dbPromise = openDB("forge-local-projects", 1, {
  upgrade(db) { if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" }); }
});
export async function saveProject(project: Project) {
  const db = await dbPromise; await db.put("projects", project);
}
export async function getProjects(): Promise<Project[]> {
  const db = await dbPromise; return db.getAll("projects");
}
export async function deleteProject(id: string) {
  const db = await dbPromise; await db.delete("projects", id);
}