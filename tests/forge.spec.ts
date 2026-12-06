import { test, expect } from "@playwright/test";

test("Forge workspace opens and starts a project", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("YOUR AI DEVELOPMENT STUDIO")).toBeVisible();
  await page.getByRole("button", { name: /Create your first project/i }).click();
  await expect(page.getByText("Untitled project").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview", exact: true })).toBeVisible();
});

test("chat accepts an image attachment", async ({ page }) => {
  await page.goto("/");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pXcAAAAASUVORK5CYII=", "base64");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "reference.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("reference.png")).toBeVisible();
  await expect(page.locator(".attachment-tray img")).toBeVisible();
});

test("chat accepts a pasted screenshot", async ({ page }) => {
  await page.goto("/");
  await page.locator("textarea").evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["image"], "pasted-reference.png", { type: "image/png" }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true }));
  });
  await expect(page.getByText("pasted-reference.png")).toBeVisible();
});

test("a generated website can be smoke-tested by setting BASE_URL", async ({ page }) => {
  test.skip(!process.env.BASE_URL, "Set BASE_URL to the generated site's local or deployed URL.");
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page.locator("body")).toBeVisible();
  await expect(page.locator("body")).not.toBeEmpty();
  expect(pageErrors).toEqual([]);
});
test("streams project files into the explorer and editor", async ({ page }) => {
  await page.addInitScript(() => {
    const defaults = {
      openrouter: { enabled: false, apiKey: "", model: "openrouter/free", models: ["openrouter/free"] },
      nvidia: { enabled: false, apiKey: "", model: "deepseek-ai/deepseek-v4-flash", models: ["deepseek-ai/deepseek-v4-flash"] },
      freemodel: { enabled: true, apiKey: "test-key", model: "deepseek-v4.1-flash", models: ["deepseek-v4.1-flash"] }
    };
    localStorage.setItem("forge-provider-settings", JSON.stringify(defaults));
    localStorage.setItem("forge-active-provider", "freemodel");
  });
  const records = [
    { type: "project", name: "Streaming Demo", summary: "A streamed demo project" },
    { type: "file_start", path: "index.html", language: "html" },
    { type: "file_chunk", content: "<!doctype html><html><body><h1>Streaming works</h1></body></html>" },
    { type: "file_end" },
    { type: "file_start", path: "src/App.tsx", language: "typescript" },
    { type: "file_chunk", content: "export default function App(){ return <h1>Live code</h1> }" },
    { type: "file_end" },
    { type: "done" }
  ].map(record => JSON.stringify(record) + "\n").join("");
  const sse = records.split("\n").filter(Boolean).map(line =>
    "data: " + JSON.stringify({ choices: [{ delta: { content: line + "\n" } }] }) + "\n\n"
  ).join("") + "data: [DONE]\n\n";
  await page.route("https://freemodel.in/v1/chat/completions", route =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: sse })
  );
  await page.goto("/");
  await page.locator("textarea").fill("Create a small React page");
  await page.locator(".send-button").click();
  await expect(page.getByText("index.html", { exact: true })).toBeVisible();
  await expect(page.getByText("src/App.tsx", { exact: true })).toBeVisible();
  await expect(page.locator(".monaco-editor")).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("Streaming works");
  await expect(page.getByText(/Streaming Demo is ready/)).toBeVisible();
});
