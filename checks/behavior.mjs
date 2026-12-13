// Behavior: every frozen feature's main path, in a browser and at the request level.
import { start, deliver, mime, addDomain, createAddress, addressId, expect } from "./lib.mjs";

const runtime = await start();
try {
  const owner = await runtime.context("owner");
  const page = await owner.newPage();

  // F001: the home page's empty state before any domain exists.
  await page.goto("/");
  await expect(page.getByTestId("no-domains")).toBeVisible();
  await runtime.assertBackLink(page);

  // F001: an admin adds domains; names are lowercased and unique.
  await addDomain(page, "inbox.example.org");
  await page.getByTestId("domain-input").fill("Relay.Example.NET");
  await page.getByTestId("add-domain").click();
  await expect(page.locator('[data-testid="domain-row"][data-domain="relay.example.net"]')).toBeVisible();
  await page.getByTestId("domain-input").fill("inbox.example.org");
  await page.getByTestId("add-domain").click();
  await expect(page.getByTestId("domain-error")).toBeVisible();
  await page.getByTestId("domain-input").fill("not a domain");
  await page.getByTestId("add-domain").click();
  await expect(page.getByTestId("domain-error")).toBeVisible();

  // F002: a custom address; the local part is lowercased.
  await page.goto("/");
  await page.getByTestId("local-part-input").fill("Orders");
  await page.getByTestId("domain-select").click();
  await page.getByRole("option", { name: "inbox.example.org", exact: true }).click();
  await page.getByTestId("create-address").click();
  await expect(page.locator('[data-testid="address-row"][data-address="orders@inbox.example.org"]')).toBeVisible();

  // F002: invalid local parts are refused with a message.
  await page.getByTestId("local-part-input").fill("no spaces here");
  await page.getByTestId("create-address").click();
  await expect(page.getByTestId("create-error")).toBeVisible();

  // F002: an address already held is refused with a clear message.
  await page.getByTestId("local-part-input").fill("orders");
  await page.getByTestId("create-address").click();
  await expect(page.getByTestId("create-error")).toContainText(/taken/i);

  // F002: Generate makes a random readable address on an active domain.
  const before = await page.getByTestId("address-row").count();
  await page.getByTestId("generate-address").click();
  await expect(page.getByTestId("address-row")).toHaveCount(before + 1);
  const generated = await page.getByTestId("address-row").first().getAttribute("data-address");
  expect(generated).toMatch(/^[a-z0-9._-]+@(inbox\.example\.org|relay\.example\.net)$/);

  // F002: newest first, and there is a copy button per address.
  await createAddress(page, "newsletters", "relay.example.net");
  await expect(page.getByTestId("address-row").first()).toHaveAttribute("data-address", "newsletters@relay.example.net");
  await expect(page.locator('[data-address="newsletters@relay.example.net"] [data-testid="copy-address"]')).toBeVisible();

  // F003: mail to an unknown address, an unknown domain or over the size limit is rejected.
  const unknown = await deliver(runtime, { from: "a@sender.example.com", to: "nobody@inbox.example.org",
    raw: mime({ from: "a@sender.example.com", to: "nobody@inbox.example.org", subject: "Hi", text: "x" }) });
  expect(unknown.rejected).toBeTruthy();
  const otherDomain = await deliver(runtime, { from: "a@sender.example.com", to: "orders@elsewhere.example.com",
    raw: mime({ from: "a@sender.example.com", to: "orders@elsewhere.example.com", subject: "Hi", text: "x" }) });
  expect(otherDomain.rejected).toBeTruthy();
  const huge = await deliver(runtime, { from: "a@sender.example.com", to: "orders@inbox.example.org",
    raw: mime({ from: "a@sender.example.com", to: "orders@inbox.example.org", subject: "Big", text: "x".repeat(11 * 1024 * 1024) }) });
  expect(huge.rejected).toBeTruthy();

  // F004: each address opens at its own URL; an empty mailbox has an empty state.
  const ordersId = await addressId(runtime, "orders@inbox.example.org");
  expect(ordersId).toBeTruthy();
  const inbox = await owner.newPage();
  await inbox.goto(`/inbox/${ordersId}`);
  await expect(inbox.getByTestId("inbox-address")).toHaveText("orders@inbox.example.org");
  await expect(inbox.getByTestId("inbox-empty")).toBeVisible();

  // F003 + F004: real mail arrives and shows without a reload.
  const plain = await deliver(runtime, { from: "billing@sender.example.com", to: "orders@inbox.example.org",
    raw: mime({ from: "Billing Desk <billing@sender.example.com>", to: "orders@inbox.example.org",
      subject: "Your receipt for order 4471", text: "Thanks for your order.\nTotal: 42.00 EUR" }) });
  expect(plain.rejected).toBeNull();
  expect(plain.error).toBeNull();
  const plainRow = inbox.getByTestId("message-row").filter({ hasText: "Your receipt for order 4471" });
  await expect(plainRow).toBeVisible({ timeout: 10000 });
  await expect(plainRow).toHaveAttribute("data-unread", "true");
  await expect(plainRow).toContainText("billing@sender.example.com");
  await expect(plainRow).toContainText("UTC");

  // F004: the home list marks the unread address, live.
  await expect(page.locator('[data-address="orders@inbox.example.org"] [data-testid="unread-count"]')).toHaveText("1", { timeout: 10000 });

  // F004: opening a plain message shows its parts and marks it read.
  await plainRow.click();
  await expect(inbox.getByTestId("message-subject")).toHaveText("Your receipt for order 4471");
  await expect(inbox.getByTestId("message-from")).toContainText("billing@sender.example.com");
  await expect(inbox.getByTestId("message-time")).toContainText("UTC");
  await expect(inbox.getByTestId("message-text")).toContainText("Total: 42.00 EUR");
  await inbox.goto(`/inbox/${ordersId}`);
  await expect(inbox.getByTestId("message-row").filter({ hasText: "Your receipt for order 4471" })).toHaveAttribute("data-unread", "false");

  // F004: delete one message after confirming.
  await inbox.getByTestId("message-row").filter({ hasText: "Your receipt for order 4471" }).click();
  await inbox.getByTestId("delete-message").click();
  await inbox.getByTestId("confirm-delete-message").click();
  await expect(inbox.getByTestId("inbox-empty")).toBeVisible();

  // F004: empty the mailbox after confirming.
  for (const subject of ["Weekly digest", "Shipping update"]) {
    const result = await deliver(runtime, { from: "news@sender.example.com", to: "orders@inbox.example.org",
      raw: mime({ from: "news@sender.example.com", to: "orders@inbox.example.org", subject, text: subject }) });
    expect(result.rejected).toBeNull();
  }
  await expect(inbox.getByTestId("message-row")).toHaveCount(2, { timeout: 10000 });
  await expect(inbox.getByTestId("message-row").first()).toContainText("Shipping update");
  await inbox.getByTestId("empty-mailbox").click();
  await inbox.getByTestId("confirm-empty").click();
  await expect(inbox.getByTestId("inbox-empty")).toBeVisible();

  // F001: a switched-off domain is not offered, its mail is rejected, and its addresses show a badge.
  await page.goto("/domains");
  await page.locator('[data-domain="relay.example.net"] [data-testid="domain-active"]').click();
  await expect(page.locator('[data-domain="relay.example.net"] [data-testid="domain-active"]')).toHaveAttribute("aria-checked", "false");
  const off = await deliver(runtime, { from: "a@sender.example.com", to: "newsletters@relay.example.net",
    raw: mime({ from: "a@sender.example.com", to: "newsletters@relay.example.net", subject: "Hi", text: "x" }) });
  expect(off.rejected).toBeTruthy();
  await page.goto("/");
  await expect(page.locator('[data-address="newsletters@relay.example.net"] [data-testid="domain-off-badge"]')).toBeVisible();
  await page.getByTestId("domain-select").click();
  await expect(page.getByRole("option", { name: "inbox.example.org", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "relay.example.net", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // F002: deleting an address frees it and removes its mail.
  const newsId = await addressId(runtime, "newsletters@relay.example.net");
  await page.locator('[data-address="newsletters@relay.example.net"] [data-testid="delete-address"]').click();
  await page.getByTestId("confirm-delete").click();
  await expect(page.locator('[data-address="newsletters@relay.example.net"]')).toHaveCount(0);
  expect(await addressId(runtime, "newsletters@relay.example.net")).toBeNull();
  const gone = await runtime.fetch(`/inbox/${newsId}`, { role: "owner" });
  expect(await gone.text()).not.toContain("newsletters@relay.example.net");

  // F002: no cap: a member keeps several addresses, each in its own tab.
  const member = await runtime.context("member");
  const memberPage = await member.newPage();
  const support = await createAddress(memberPage, "support-desk", "inbox.example.org");
  await createAddress(memberPage, "signups", "inbox.example.org");
  await createAddress(memberPage, "trials", "inbox.example.org");
  await expect(memberPage.getByTestId("address-row")).toHaveCount(3);
  await expect(support).toBeVisible();

  // F003 + F005: HTML mail with an inline image and attachments.
  const html = `<html><body><img src="cid:logo@sender" alt="Northwind logo"><h1>Your trip to Lisbon is booked</h1>
    <p>Flight NW 218 departs Friday at 09:40. Your boarding passes and the hotel invoice are attached.</p>
    <script>document.body.innerHTML = "script ran"</script></body></html>`;
  const sent = await deliver(runtime, { from: "trips@northwind-travel.example.com", to: "orders@inbox.example.org",
    raw: mime({ from: "Northwind Travel <trips@northwind-travel.example.com>", to: "orders@inbox.example.org",
      subject: "Booking confirmed: Lisbon, 14-18 March", html,
      attachments: [
        { filename: "hotel-invoice.pdf", type: "application/pdf", content: "%PDF-1.4 invoice 2291" },
        { filename: "checkin-helper.exe", type: "application/octet-stream", content: "MZ not really a program" },
        { filename: "itinerary.docm", type: "application/vnd.ms-word.document.macroEnabled.12", content: "macro doc" },
      ] }) });
  expect(sent.rejected).toBeNull();
  expect(sent.error).toBeNull();
  const row = inbox.getByTestId("message-row").filter({ hasText: "Booking confirmed: Lisbon" });
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.click();
  await expect(inbox.getByTestId("message-subject")).toHaveText("Booking confirmed: Lisbon, 14-18 March");
  const frame = inbox.frameLocator('[data-testid="message-html"]');
  await expect(frame.getByRole("heading", { name: "Your trip to Lisbon is booked" })).toBeVisible();
  await expect(frame.locator("body")).not.toContainText("script ran");
  await expect(inbox.getByTestId("message-html")).toHaveAttribute("sandbox", /^(?!.*allow-scripts).*$/);
  const logoSrc = await frame.locator("img").getAttribute("src");
  expect(logoSrc).toMatch(/^data:image\/png;base64,/);

  // F005: attachments with name, type, size and marks; inline images are not listed.
  const files = inbox.getByTestId("attachment-row");
  await expect(files).toHaveCount(3);
  await expect(files.filter({ hasText: "logo.png" })).toHaveCount(0);
  const exe = files.filter({ hasText: "checkin-helper.exe" });
  await expect(exe.getByTestId("attachment-warning")).toBeVisible();
  await expect(files.filter({ hasText: "itinerary.docm" }).getByTestId("attachment-info")).toBeVisible();
  const pdf = files.filter({ hasText: "hotel-invoice.pdf" });
  await expect(pdf).toContainText("application/pdf");
  await expect(pdf).toContainText(/\d+ B/);
  await expect(pdf.getByTestId("attachment-warning")).toHaveCount(0);
  await expect(pdf.getByTestId("attachment-info")).toHaveCount(0);

  // F005: one click downloads it, always as a download.
  const href = await pdf.getByTestId("attachment-download").getAttribute("href");
  expect(href).toMatch(/^\/files\//);
  const [download] = await Promise.all([inbox.waitForEvent("download"), pdf.getByTestId("attachment-download").click()]);
  expect(download.suggestedFilename()).toBe("hotel-invoice.pdf");
  const file = await runtime.fetch(href, { role: "owner" });
  expect(file.status).toBe(200);
  expect(file.headers.get("content-disposition")).toMatch(/^attachment;/);
  expect(file.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await file.text()).toBe("%PDF-1.4 invoice 2291");
  const missing = await runtime.fetch("/files/does-not-exist", { role: "owner" });
  expect(missing.status).toBe(404);

  // Phone-sized smoke.
  const phone = await runtime.context("owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phonePage = await phone.newPage();
  await phonePage.goto("/");
  await expect(phonePage.getByTestId("generate-address")).toBeVisible();
  await expect(phonePage.locator('[data-address="orders@inbox.example.org"]')).toBeVisible();
  await phone.close();

  await runtime.assertBackLink(inbox);
  await runtime.screenshot(inbox);
} finally {
  await runtime.close();
}
console.log("behavior: ok");
