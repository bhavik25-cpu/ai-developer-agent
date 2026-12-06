declare module "jszip" {
  export default class JSZip {
    file(path: string, content: string): this;
    generateAsync(options: { type: "blob" }): Promise<Blob>;
  }
}
