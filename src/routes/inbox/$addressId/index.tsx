import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmButton } from "@/client/components/ConfirmButton";
import { CopyButton } from "@/client/components/CopyButton";
import { NotFound } from "@/client/components/NotFound";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { usePolling } from "@/client/hooks/usePolling";
import { formatUtc } from "@/shared/rules";
import { clearMailbox, getMailbox } from "@/serverFunctions/inbox";

export const Route = createFileRoute("/inbox/$addressId/")({
  loader: ({ params }) =>
    /^[0-9a-f-]{36}$/.test(params.addressId)
      ? getMailbox({ data: { id: params.addressId } })
      : null,
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? loaderData.address.address : "Not found" }],
  }),
  component: Mailbox,
});

function Mailbox() {
  const data = Route.useLoaderData();
  const router = useRouter();
  usePolling(Route.id);

  if (!data) {
    return (
      <AppShell nav={<AppNav />}>
        <NotFound what="Address" />
      </AppShell>
    );
  }
  const { address, messages } = data;

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader
        title={<span data-testid="inbox-address">{address.address}</span>}
        description={
          !address.domainActive ? (
            <Badge variant="secondary">Domain off: no new mail arrives</Badge>
          ) : undefined
        }
        actions={
          <>
            <CopyButton
              value={address.address}
              successMessage="Copied."
              size="sm"
              testId="copy-address"
            />
            {messages.length > 0 ? (
              <ConfirmButton
                testId="empty-mailbox"
                confirmTestId="confirm-empty"
                title="Delete all mail?"
                description={`All ${messages.length === 1 ? "1 message" : `${messages.length} messages`} and their attachments are deleted.`}
                confirmLabel="Delete all"
                onConfirm={async () => {
                  await clearMailbox({ data: { id: address.id } });
                  await router.invalidate();
                }}
              >
                <Trash2 aria-hidden />
                Empty
              </ConfirmButton>
            ) : null}
          </>
        }
      />

      {messages.length === 0 ? (
        <Empty className="border border-dashed" data-testid="inbox-empty">
          <EmptyHeader>
            <EmptyTitle>No mail yet</EmptyTitle>
            <EmptyDescription>New messages show up here as they arrive.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {messages.map((message) => (
            <li key={message.id}>
              <Link
                to="/inbox/$addressId/$messageId"
                params={{ addressId: address.id, messageId: message.id }}
                data-testid="message-row"
                data-unread={message.unread ? "true" : "false"}
                className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted"
              >
                <span
                  className={`mt-2 size-2 shrink-0 rounded-full ${message.unread ? "bg-primary" : ""}`}
                  aria-label={message.unread ? "Unread" : undefined}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={`truncate ${message.unread ? "font-semibold" : ""}`}>
                      {message.fromName ? `${message.fromName} ` : ""}
                      <span className="text-muted-foreground">{message.fromName ? `<${message.fromAddress}>` : message.fromAddress}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formatUtc(message.receivedAt)}
                    </span>
                  </span>
                  <span className={`block truncate text-sm ${message.unread ? "font-medium" : "text-muted-foreground"}`}>
                    {message.subject || "(no subject)"}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
