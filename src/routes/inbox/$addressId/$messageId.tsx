import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ChevronLeft, Download, Info, Paperclip, Trash2, TriangleAlert } from "lucide-react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmButton } from "@/client/components/ConfirmButton";
import { NotFound } from "@/client/components/NotFound";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { formatSize, formatUtc } from "@/shared/rules";
import { deleteMessage, openMessage } from "@/serverFunctions/inbox";

const ID = /^[0-9a-f-]{36}$/;

export const Route = createFileRoute("/inbox/$addressId/$messageId")({
  loader: ({ params }) =>
    ID.test(params.addressId) && ID.test(params.messageId)
      ? openMessage({ data: { addressId: params.addressId, messageId: params.messageId } })
      : null,
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? loaderData.message.subject || "(no subject)" : "Not found" }],
  }),
  component: MessageView,
});

/** Shown inside a sandbox without scripts; links open in a new tab. */
function srcDoc(html: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light"><base target="_blank"><style>html{background:Canvas;color:CanvasText}body{margin:16px}</style></head><body>${html}</body></html>`;
}

function MessageView() {
  const data = Route.useLoaderData();
  const router = useRouter();
  if (!data) {
    return (
      <AppShell nav={<AppNav />}>
        <NotFound what="Message" />
      </AppShell>
    );
  }
  const { address, message } = data;
  const back = (
    <Link
      to="/inbox/$addressId"
      params={{ addressId: address.id }}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ChevronLeft className="size-4" aria-hidden />
      {address.address}
    </Link>
  );

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader
        backLink={back}
        title={<span data-testid="message-subject">{message.subject || "(no subject)"}</span>}
        description={
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            <dt>From</dt>
            <dd data-testid="message-from" className="min-w-0 truncate text-foreground">
              {message.fromName ? `${message.fromName} <${message.fromAddress}>` : message.fromAddress}
            </dd>
            <dt>Received</dt>
            <dd data-testid="message-time" className="tabular-nums">
              {formatUtc(message.receivedAt)}
            </dd>
          </dl>
        }
        actions={
          <ConfirmButton
            testId="delete-message"
            confirmTestId="confirm-delete-message"
            title="Delete this message?"
            confirmLabel="Delete"
            onConfirm={async () => {
              await deleteMessage({ data: { addressId: address.id, messageId: message.id } });
              await router.navigate({ to: "/inbox/$addressId", params: { addressId: address.id } });
            }}
          >
            <Trash2 aria-hidden />
            Delete
          </ConfirmButton>
        }
      />

      {message.html ? (
        <iframe
          title="Message body"
          data-testid="message-html"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={srcDoc(message.html)}
          className="h-96 w-full rounded-lg border border-border"
        />
      ) : (
        <pre
          data-testid="message-text"
          className="rounded-lg border border-border bg-card p-4 font-sans text-sm whitespace-pre-wrap break-words"
        >
          {message.text || "(empty message)"}
        </pre>
      )}

      {message.attachments.length > 0 ? (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Paperclip className="size-4" aria-hidden />
            {message.attachments.length === 1 ? "1 attachment" : `${message.attachments.length} attachments`}
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {message.attachments.map((file) => (
              <li
                key={file.id}
                data-testid="attachment-row"
                className="flex items-center gap-3 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <span className="truncate font-medium">{file.filename}</span>
                    {file.risk === "warning" ? (
                      <Badge variant="warning" data-testid="attachment-warning">
                        <TriangleAlert aria-hidden />
                        Program or script
                      </Badge>
                    ) : file.risk === "info" ? (
                      <Badge variant="info" data-testid="attachment-info">
                        <Info aria-hidden />
                        May contain code
                      </Badge>
                    ) : null}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {file.contentType} · {formatSize(file.size)}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<a href={`/files/${file.id}`} download={file.filename} />}
                  data-testid="attachment-download"
                  aria-label={`Download ${file.filename}`}
                >
                  <Download aria-hidden />
                  Download
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </AppShell>
  );
}
