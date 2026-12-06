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