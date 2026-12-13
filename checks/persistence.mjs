// Persistence: domains, addresses, mail and attachments survive a restart.
import { start, deliver, mime, addDomain, createAddress, addressId, expect } from "./lib.mjs";

const runtime = await start();
try {
  let page = await (await runtime.context("owner")).newPage();
  await addDomain(page, "keep.example.org");
  await createAddress(page, "archive", "keep.example.org");
  const id = await addressId(runtime, "archive@keep.example.org");
  const result = await deliver(runtime, { from: "office@sender.example.com", to: "archive@keep.example.org",
    raw: mime({ from: "office@sender.example.com", to: "archive@keep.example.org", subject: "Lease renewal",
      text: "Please sign by Friday.", attachments: [{ filename: "lease.pdf", type: "application/pdf", content: "lease contents" }] }) });
  expect(result.rejected).toBeNull();

  await runtime.restart();

  page = await (await runtime.context("owner")).newPage();
  await page.goto("/");
  await expect(page.locator('[data-address="archive@keep.example.org"]')).toBeVisible();
  await page.goto(`/inbox/${id}`);
  await page.getByTestId("message-row").filter({ hasText: "Lease renewal" }).click();
  await expect(page.getByTestId("message-text")).toContainText("Please sign by Friday.");
  const href = await page.getByTestId("attachment-download").getAttribute("href");
  const file = await runtime.fetch(href, { role: "owner" });
  expect(file.status).toBe(200);
  expect(await file.text()).toBe("lease contents");
  await page.goto("/domains");
  await expect(page.locator('[data-testid="domain-row"][data-domain="keep.example.org"]')).toBeVisible();
} finally {
  await runtime.close();
}
console.log("persistence: ok");
