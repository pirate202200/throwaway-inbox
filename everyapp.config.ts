import { defineEveryApp } from "@every-app/sdk";

// defineEveryApp types the manifest. The Gateway keeps it; the Worker gets
// the bindings it lists (env.DB, env.files), never the file.
export default defineEveryApp({
  id: "throwaway-inbox",
  name: "Throwaway Inbox",
  description:
    "Make as many receive-only email addresses as you like on your own domains and read what arrives, live.",
  icon: "/icon.svg",
  access: "everyone",
  resources: {
    // Domains, addresses and message lists.
    d1: ["DB"],
    // Message bodies and attachments.
    r2: ["files"],
  },
  // The Worker exports email(). Route a domain to it after the first deploy:
  // everyapp email set --inbound '*@<domain>'
  email: { inbound: true },
});
