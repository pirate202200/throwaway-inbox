import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { receiveMail, type IncomingMail } from "./server/inbound";
import { tools } from "./tools";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401), and serves the tools.
// email() takes the mail Email Routing delivers for the installation's domains.
export default {
  ...everyApp<Env>(async (request) => tanstackEntry.fetch(request), {
    tools,
  }),
  async email(message: IncomingMail) {
    await receiveMail(message);
  },
};
