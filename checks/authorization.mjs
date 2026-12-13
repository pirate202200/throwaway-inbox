// Authorization: who may reach what.
import { start, deliver, mime, addDomain, createAddress, addressId, expect } from "./lib.mjs";

/** The headers a server call needs, without the browser's transport ones. */
async function callHeaders(request) {
  const all = await request.allHeaders();
  return Object.fromEntries(Object.entries(all).filter(([name]) => /^(content-type|accept|x-tsr)/i.test(name)));
}

const runtime = await start();
try {
  const ownerContext = await runtime.context("owner");
  const owner = await ownerContext.newPage();

  // Capture the add-domain server call so a non-admin can replay it.
  let addCall = null;
  owner.on("request", (request) => {
    if (request.method() === "POST" && request.postData()?.includes("first.example.org")) addCall = request;
  });
  await addDomain(owner, "first.example.org");
  expect(addCall).not.toBeNull();
  await addDomain(owner, "second.example.org");

  const ownerRow = await createAddress(owner, "private-box", "first.example.org");
  await expect(ownerRow).toBeVisible();
  const ownerAddress = await addressId(runtime, "private-box@first.example.org");
  const result = await deliver(runtime, { from: "bank@sender.example.com", to: "private-box@first.example.org",
    raw: mime({ from: "bank@sender.example.com", to: "private-box@first.example.org", subject: "Statement secret-7781",
      html: "<p>Balance secret-7781</p>", attachments: [{ filename: "statement.pdf", type: "application/pdf", content: "statement bytes" }] }) });
  expect(result.rejected).toBeNull();
  const db = await runtime.database();
  const message = await db.prepare("SELECT id FROM messages WHERE address_id = ?").bind(ownerAddress).first();
  const attachment = await db.prepare("SELECT id FROM attachments WHERE message_id = ?").bind(message.id).first();
  expect(attachment?.id).toBeTruthy();

  // Anonymous and outsiders are refused everywhere; members get in.
  await runtime.assertPrivateAccess(["/", "/domains"]);
  for (const path of [`/inbox/${ownerAddress}`, `/inbox/${ownerAddress}/${message.id}`, `/files/${attachment.id}`]) {
    for (const role of [undefined, "outsider"]) {
      const response = await runtime.fetch(path, role ? { role } : {});
      expect([401, 403, 302, 303, 307, 404]).toContain(response.status);
      expect(await response.text()).not.toContain("secret-7781");
    }
  }

  // The owner's own download works.
  const ownFile = await runtime.fetch(`/files/${attachment.id}`, { role: "owner" });
  expect(ownFile.status).toBe(200);

  // Another member cannot read the owner's mailbox, message or attachment.
  const memberContext = await runtime.context("member");
  const member = await memberContext.newPage();
  const file = await runtime.fetch(`/files/${attachment.id}`, { role: "member" });
  expect(file.status).toBe(404);
  expect(await file.text()).not.toContain("statement bytes");
  await member.goto(`/inbox/${ownerAddress}`);
  await expect(member.getByTestId("not-found")).toBeVisible();
  await expect(member.locator("body")).not.toContainText("private-box@first.example.org");
  await member.goto(`/inbox/${ownerAddress}/${message.id}`);
  await expect(member.getByTestId("not-found")).toBeVisible();
  await expect(member.locator("body")).not.toContainText("secret-7781");
  const memberHtml = await (await runtime.fetch(`/inbox/${ownerAddress}/${message.id}`, { role: "member" })).text();
  expect(memberHtml).not.toContain("secret-7781");

  // A member's home lists only their own addresses, and cannot claim one already held.
  await member.goto("/");
  await expect(member.locator('[data-address="private-box@first.example.org"]')).toHaveCount(0);
  await member.getByTestId("local-part-input").fill("private-box");
  await member.getByTestId("domain-select").click();
  await member.getByRole("option", { name: "first.example.org", exact: true }).click();
  await member.getByTestId("create-address").click();
  await expect(member.getByTestId("create-error")).toContainText(/taken/i);
  const owners = await db.prepare("SELECT owner_id FROM addresses WHERE id = ?").bind(ownerAddress).first();
  expect(owners.owner_id).toBe("owner");

  // Server calls that act on the owner's objects do nothing for the member.
  await createAddress(member, "member-box", "first.example.org");
  const memberAddress = await addressId(runtime, "member-box@first.example.org");
  // Capture the member's own delete-address call, then replay it against the owner's id.
  let deleteCall = null;
  member.on("request", (request) => {
    if (request.method() === "POST" && request.postData()?.includes(memberAddress)) deleteCall = request;
  });
  await member.locator('[data-address="member-box@first.example.org"] [data-testid="delete-address"]').click();
  await member.getByTestId("confirm-delete").click();
  await expect(member.locator('[data-address="member-box@first.example.org"]')).toHaveCount(0);
  expect(deleteCall).not.toBeNull();
  await runtime.fetch(new URL(deleteCall.url()).pathname + new URL(deleteCall.url()).search, {
    role: "member", method: "POST", headers: await callHeaders(deleteCall),
    body: deleteCall.postData().replaceAll(memberAddress, ownerAddress),
  });
  expect(await addressId(runtime, "private-box@first.example.org")).toBe(ownerAddress);
  const stillThere = await db.prepare("SELECT count(*) AS n FROM messages WHERE address_id = ?").bind(ownerAddress).first();
  expect(stillThere.n).toBe(1);

  // Admin-only: a member sees no domain controls, and the add call is refused.
  await member.goto("/domains");
  await expect(member.getByTestId("domain-input")).toHaveCount(0);
  await expect(member.getByTestId("domain-active")).toHaveCount(0);
  await expect(member.getByTestId("remove-domain")).toHaveCount(0);
  const replay = await runtime.fetch(new URL(addCall.url()).pathname + new URL(addCall.url()).search, {
    role: "member", method: "POST", headers: await callHeaders(addCall),
    body: addCall.postData().replace("first.example.org", "member-made.example.org"),
  });
  expect(await replay.text()).toContain("Only admins can change domains.");
  const made = await db.prepare("SELECT count(*) AS n FROM domains WHERE name = ?").bind("member-made.example.org").first();
  expect(made.n).toBe(0);

  // The app serves no sign-in page or session of its own.
  for (const path of ["/login", "/signin", "/sign-in", "/signup", "/logout"]) {
    const response = await runtime.fetch(path, { role: "member" });
    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
  }
  const home = await runtime.fetch("/", { role: "member" });
  expect(home.headers.get("set-cookie")).toBeNull();
  expect((await home.text()).toLowerCase()).not.toMatch(/type="password"/);
} finally {
  await runtime.close();
}
console.log("authorization: ok");
