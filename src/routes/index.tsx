import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Shuffle, Trash2 } from "lucide-react";
import { useState } from "react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmButton } from "@/client/components/ConfirmButton";
import { CopyButton } from "@/client/components/CopyButton";
import { PageHeader } from "@/client/components/PageHeader";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { Input } from "@/client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import { usePolling } from "@/client/hooks/usePolling";
import {
  claimAddress,
  deleteAddress,
  generateAddress,
  getHome,
} from "@/serverFunctions/inbox";

export const Route = createFileRoute("/")({
  loader: () => getHome(),
  head: () => ({ meta: [{ title: "Throwaway Inbox" }] }),
  component: Home,
});

function Home() {
  const { addresses, domains, admin } = Route.useLoaderData();
  const router = useRouter();
  usePolling(Route.id);

  const [localPart, setLocalPart] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const domainId =
    picked && domains.some((d) => d.id === picked) ? picked : (domains[0]?.id ?? null);

  async function run(work: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    setBusy(true);
    try {
      const result = await work();
      if (!result.ok) setError(result.error);
      else setLocalPart("");
      await router.invalidate();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader title="Addresses" />

      {domains.length === 0 ? (
        <Empty className="border border-dashed" data-testid="no-domains">
          <EmptyHeader>
            <EmptyTitle>No domains to receive mail on yet</EmptyTitle>
            <EmptyDescription>
              {admin
                ? "Add a domain whose mail is routed to this app at install."
                : "An admin needs to add one."}
            </EmptyDescription>
          </EmptyHeader>
          {admin ? (
            <EmptyContent>
              <Button nativeButton={false} render={<Link to="/domains" />}>Add a domain</Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <section className="space-y-3">
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
            onSubmit={(event) => {
              event.preventDefault();
              if (!domainId) return;
              void run(() => claimAddress({ data: { localPart, domainId } }));
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Input
                value={localPart}
                onChange={(event) => setLocalPart(event.target.value)}
                placeholder="name"
                aria-label="Name before the @"
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-card"
                data-testid="local-part-input"
              />
              <span className="text-muted-foreground">@</span>
              <Select
                items={domains.map((d) => ({ value: d.id, label: d.name }))}
                value={domainId}
                onValueChange={(value) => setPicked(value)}
              >
                <SelectTrigger
                  className="min-w-40 bg-card"
                  aria-label="Domain"
                  data-testid="domain-select"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {domains.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy} data-testid="create-address">
                Create
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                data-testid="generate-address"
                onClick={() => void run(() => generateAddress())}
              >
                <Shuffle aria-hidden />
                Generate
              </Button>
            </div>
          </form>
          {error ? (
            <Alert variant="destructive" data-testid="create-error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </section>
      )}

      {addresses.length === 0 ? (
        domains.length > 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="no-addresses">
            No addresses yet. Create one above and its mail will arrive here.
          </p>
        ) : null
      ) : (
        <ul
          className="divide-y divide-border rounded-lg border border-border bg-card"
          data-testid="address-list"
        >
          {addresses.map((address) => (
            <li
              key={address.id}
              data-testid="address-row"
              data-address={address.address}
              className="flex items-center gap-3 px-4 py-3"
            >
              <Link
                to="/inbox/$addressId"
                params={{ addressId: address.id }}
                className="flex min-w-0 flex-1 items-center gap-2 hover:underline"
              >
                {address.unread > 0 ? (
                  <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
                ) : null}
                <span className={`truncate ${address.unread > 0 ? "font-semibold" : ""}`}>
                  {address.address}
                </span>
              </Link>
              {!address.domainActive ? (
                <Badge variant="secondary" data-testid="domain-off-badge">
                  Domain off
                </Badge>
              ) : null}
              {address.unread > 0 ? (
                <Badge aria-label={`${address.unread} unread`} data-testid="unread-count">
                  {address.unread}
                </Badge>
              ) : null}
              <CopyButton
                value={address.address}
                successMessage="Copied."
                label={`Copy ${address.address}`}
                size="icon-sm"
                variant="ghost"
                testId="copy-address"
              />
              <ConfirmButton
                variant="ghost"
                size="icon-sm"
                label={`Delete ${address.address}`}
                testId="delete-address"
                confirmTestId="confirm-delete"
                title={`Delete ${address.address}?`}
                description="All of its mail is deleted, and anyone can claim the address afterwards."
                confirmLabel="Delete"
                onConfirm={async () => {
                  await deleteAddress({ data: { id: address.id } });
                  await router.invalidate();
                }}
              >
                <Trash2 aria-hidden />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
