// Rules shared by the pages, the server functions and the mail handler.

/** Messages larger than this are refused at delivery. */
export const MAX_MESSAGE_BYTES = 10 * 1024 * 1024;

const LOCAL_PART = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/;
const DOMAIN =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

type Checked = { ok: true; value: string } | { ok: false; error: string };

/** Lowercases and checks the part of an address before the @. */
export function checkLocalPart(input: string): Checked {
  const value = input.trim().toLowerCase();
  if (!value) return { ok: false, error: "Enter a name before the @." };
  if (value.length > 64)
    return { ok: false, error: "Use at most 64 characters before the @." };
  if (!LOCAL_PART.test(value) || value.includes(".."))
    return {
      ok: false,
      error:
        "Use letters, digits, dots, dashes, underscores or plus signs, starting and ending with a letter or digit.",
    };
  return { ok: true, value };
}

/** Lowercases and checks a domain name such as mail.example.com. */
export function checkDomain(input: string): Checked {
  const value = input.trim().toLowerCase().replace(/^@/, "").replace(/\.$/, "");
  if (!DOMAIN.test(value))
    return { ok: false, error: "Enter a domain name such as mail.example.com." };
  return { ok: true, value };
}

/** Splits a recipient into its lowercased local part and domain. */
export function splitAddress(
  address: string,
): { localPart: string; domain: string } | null {
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return null;
  return {
    localPart: address.slice(0, at).trim().toLowerCase(),
    domain: address.slice(at + 1).trim().toLowerCase(),
  };
}

const ADJECTIVES = [
  "amber", "bold", "brisk", "calm", "clever", "cosy", "crisp", "dusty",
  "eager", "fancy", "gentle", "glad", "golden", "happy", "hazel", "jolly",
  "keen", "lucky", "mellow", "merry", "misty", "noble", "plain", "proud",
  "quick", "quiet", "rapid", "rosy", "sandy", "silver", "sleepy", "sunny",
  "swift", "tidy", "witty", "young",
];
const NOUNS = [
  "badger", "beacon", "birch", "canyon", "cedar", "comet", "falcon", "fern",
  "harbor", "heron", "island", "lantern", "maple", "meadow", "otter", "panda",
  "pebble", "pine", "river", "robin", "sparrow", "summit", "thistle", "tiger",
  "valley", "walrus", "willow", "wren",
];

function pick<T>(list: readonly T[]): T {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return list[n! % list.length]!;
}

/** A random, readable local part such as "quiet.otter42". */
export function randomLocalPart(): string {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return `${pick(ADJECTIVES)}.${pick(NOUNS)}${n! % 100}`;
}

/** Picks one item at random. */
export function randomItem<T>(list: readonly T[]): T {
  return pick(list);
}

export type AttachmentRisk = "warning" | "info" | null;

const RUNNABLE = new Set([
  "exe", "com", "scr", "msi", "msp", "bat", "cmd", "ps1", "psm1", "vbs", "vbe",
  "js", "jse", "wsf", "wsh", "hta", "cpl", "jar", "lnk", "reg", "sh", "app",
  "dmg", "pkg", "apk", "deb", "rpm", "dll", "pif", "iso",
]);
const CAUTION = new Set([
  "docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "potm", "ppam", "ppsm",
  "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "cab", "html", "htm",
  "xhtml", "svg", "mht", "mhtml",
]);
const RUNNABLE_TYPES = [
  "application/x-msdownload", "application/x-msdos-program",
  "application/x-executable", "application/x-sh", "application/javascript",
  "text/javascript", "application/x-ms-installer", "application/vnd.microsoft.portable-executable",
];

/** "warning" for programs and scripts, "info" for macro documents, archives and web pages. */
export function attachmentRisk(filename: string, contentType: string): AttachmentRisk {
  const extension = filename.toLowerCase().split(".").pop() ?? "";
  const type = contentType.toLowerCase();
  if (RUNNABLE.has(extension) || RUNNABLE_TYPES.includes(type)) return "warning";
  if (
    CAUTION.has(extension) ||
    type.includes("macroenabled") ||
    type.includes("zip") ||
    type === "text/html"
  )
    return "info";
  return null;
}

/** "2026-03-14 09:40 UTC". */
export function formatUtc(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/** "512 B", "14.2 KB", "3.1 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
