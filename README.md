# Throwaway Inbox

Make as many receive-only email addresses as you like on your organization's own domains, and read what arrives in each one, live, with its attachments. Every address and its mail belong to the member who made it.

Inspired by https://generator.email

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Admins add receiving domains, switch them on or off, and remove them.
- Create an address with any name, or generate a random one, and copy it in one click.
- Receive real mail from anywhere at your addresses.
- Read each inbox at its own URL, with new mail appearing live, and delete messages or empty the inbox.
- See each message's attachments with type, size and risk marks, and download them.

Left out: accounts and sign-in, which your Gateway handles; anonymous public mailboxes; wildcard subdomain addresses; a shared pool of public domains; sending or replying; notification sounds and side tools.

## Setup

```sh
pnpm install
pnpm dev                 # run locally
pnpm test                # unit tests
pnpm run deploy          # deploy behind your Gateway
```

There are no secrets or settings. After the first deploy, route each domain's mail to the app and add the same domain on the Domains page:

```sh
pnpm everyapp email set --inbound '*@mail.example.com'
```

The domain must be a zone in your Gateway's Cloudflare account with Email Routing turned on (`--enable-email-routing`), and R2 must be enabled on the account. The release checks in `checks/` run against a packaged build with the oss.new runtime; real Email Routing and a real deployment were not part of them.

## Limitations

- Mail is received only on domains routed with `everyapp email set --inbound`; a catch-all covers one domain, not its subdomains.
- Messages over 10 MB are refused.
- Mail is kept until its owner deletes it or the address.
