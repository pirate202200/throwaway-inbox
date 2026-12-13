// Shared helpers for the release checks. Mail is delivered the way Email
// Routing does it: a small local Worker calls the app Worker's email() handler.
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";

const MAIL_RELAY = `
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const raw = new Uint8Array(await request.arrayBuffer());
    let rejected = null;
    const message = {
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      raw: new Response(raw).body,
      rawSize: raw.byteLength,
      headers: new Headers(),
      setReject(reason) { rejected = String(reason); },
      async forward() {},
      async reply() {},
    };
    let error = null;
    try { await env.APP.email(message); } catch (cause) { error = String(cause); }
    await new Promise((resolve) => setTimeout(resolve, 50));
    return Response.json({ rejected, error });
  },
};`;

export async function start() {
  return startRuntime({
    workers: [
      {
        config: {
          name: "mail-relay",
          compatibilityDate: "2026-06-01",
          compatibilityFlags: ["experimental", "service_binding_extra_handlers"],
          manifest: { mainModule: "relay.mjs", modules: { "relay.mjs": { type: "esm", contents: MAIL_RELAY } } },
          env: { APP: { type: "worker", worker: "validation-app" } },
        },
      },
    ],
  });
}

/** Delivers a raw message to the app. Resolves to { rejected, error }. */
export async function deliver(runtime, { from, to, raw }) {
  const relay = await runtime.mf.getWorker("mail-relay");
  const url = `http://relay/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const response = await relay.fetch(url, { method: "POST", body: raw });
  return response.json();
}

// A 1x1 PNG, used as an inline image in HTML mail.
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function b64(text) {
  return Buffer.from(text).toString("base64").replace(/(.{76})/g, "$1\r\n");
}

/**
 * Builds a MIME message. `attachments` are { filename, type, content }.
 * With `html`, the message carries an inline image referenced by cid.
 */
export function mime({ from, to, subject, text, html, attachments = [], id = crypto.randomUUID() }) {
  const lines = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Message-ID: <${id}@sender.example.com>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
  ];
  if (!html && attachments.length === 0) {
    lines.push("Content-Type: text/plain; charset=utf-8", "", text ?? "");
    return lines.join("\r\n");
  }
  const outer = "outer-" + id;
  lines.push(`Content-Type: multipart/mixed; boundary="${outer}"`, "");
  if (html) {
    const related = "rel-" + id;
    lines.push(`--${outer}`, `Content-Type: multipart/related; boundary="${related}"`, "");
    lines.push(`--${related}`, "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(html));
    lines.push(`--${related}`, "Content-Type: image/png", "Content-Transfer-Encoding: base64",
      "Content-ID: <logo@sender>", 'Content-Disposition: inline; filename="logo.png"', "", PIXEL);
    lines.push(`--${related}--`);
  } else {
    lines.push(`--${outer}`, "Content-Type: text/plain; charset=utf-8", "", text ?? "");
  }
  for (const file of attachments) {
    lines.push(`--${outer}`, `Content-Type: ${file.type}; name="${file.filename}"`, "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${file.filename}"`, "", b64(file.content));
  }
  lines.push(`--${outer}--`, "");
  return lines.join("\r\n");
}

/** Signs in as the owner (an admin) and adds a receiving domain on /domains. */
export async function addDomain(page, name) {
  await page.goto("/domains");
  await page.getByTestId("domain-input").fill(name);
  await page.getByTestId("add-domain").click();
  await expect(page.locator(`[data-testid="domain-row"][data-domain="${name}"]`)).toBeVisible();
}

/** Creates a custom address on the home page and returns its row. */
export async function createAddress(page, localPart, domain) {
  await page.goto("/");
  await page.getByTestId("local-part-input").fill(localPart);
  await page.getByTestId("domain-select").click();
  await page.getByRole("option", { name: domain, exact: true }).click();
  await page.getByTestId("create-address").click();
  const row = page.locator(`[data-testid="address-row"][data-address="${localPart}@${domain}"]`);
  await expect(row).toBeVisible();
  return row;
}

export async function addressId(runtime, full) {
  const [local, domain] = full.split("@");
  const db = await runtime.database();
  const row = await db
    .prepare("SELECT a.id FROM addresses a JOIN domains d ON d.id = a.domain_id WHERE a.local_part = ? AND d.name = ?")
    .bind(local, domain)
    .first();
  return row?.id ?? null;
}

export { expect };
