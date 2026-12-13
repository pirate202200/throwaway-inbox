import { describe, expect, it } from "vitest";
import {
  attachmentRisk,
  checkDomain,
  checkLocalPart,
  formatSize,
  formatUtc,
  randomLocalPart,
  splitAddress,
} from "./rules";

describe("local parts", () => {
  it("are lowercased", () => {
    expect(checkLocalPart(" Orders.2026 ")).toEqual({ ok: true, value: "orders.2026" });
  });
  it("refuse spaces, empty names and bad edges", () => {
    for (const bad of ["", "two words", ".start", "end-", "a..b", "x".repeat(65), "na@me"]) {
      expect(checkLocalPart(bad).ok).toBe(false);
    }
  });
  it("random ones are valid", () => {
    for (let i = 0; i < 50; i++) expect(checkLocalPart(randomLocalPart()).ok).toBe(true);
  });
});

describe("domains", () => {
  it("are lowercased and checked", () => {
    expect(checkDomain("Mail.Example.COM")).toEqual({ ok: true, value: "mail.example.com" });
    expect(checkDomain("@example.org")).toEqual({ ok: true, value: "example.org" });
    for (const bad of ["localhost", "not a domain", "-x.com", "a.b"]) {
      expect(checkDomain(bad).ok).toBe(false);
    }
  });
});

describe("recipients", () => {
  it("split at the last @", () => {
    expect(splitAddress("Box@Mail.Example.com")).toEqual({ localPart: "box", domain: "mail.example.com" });
    expect(splitAddress("nope")).toBeNull();
  });
});

describe("attachment marks", () => {
  it("warn on programs and scripts", () => {
    expect(attachmentRisk("setup.EXE", "application/octet-stream")).toBe("warning");
    expect(attachmentRisk("run.ps1", "text/plain")).toBe("warning");
  });
  it("note macro documents, archives and web pages", () => {
    expect(attachmentRisk("plan.docm", "application/octet-stream")).toBe("info");
    expect(attachmentRisk("photos.zip", "application/zip")).toBe("info");
    expect(attachmentRisk("page.html", "text/html")).toBe("info");
  });
  it("leave ordinary files alone", () => {
    expect(attachmentRisk("invoice.pdf", "application/pdf")).toBeNull();
  });
});

describe("formatting", () => {
  it("shows UTC times and sizes", () => {
    expect(formatUtc("2026-03-14T09:40:12.000Z")).toBe("2026-03-14 09:40 UTC");
    expect(formatSize(512)).toBe("512 B");
    expect(formatSize(2048)).toBe("2.0 KB");
  });
});
