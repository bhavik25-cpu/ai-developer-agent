import { test, expect } from "@playwright/test";

test("Forge workspace opens and starts a project", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("YOUR AI DEVELOPMENT STUDIO")).toBeVisible();
  await page.getByRole("button", { name: /Create your first project/i }).click();
  await expect(page.getByText("Untitled project").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Preview/i })).toBeVisible();
});

test("chat accepts an image attachment", async ({ page }) => {
  await page.goto("/");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pXcAAAAASUVORK5CYII=", "base64");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "reference.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("reference.png")).toBeVisible();
  await expect(page.locator(".attachment-tray img")).toBeVisible();
});