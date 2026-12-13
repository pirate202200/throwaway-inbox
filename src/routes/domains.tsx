import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { AppNav } from "@/client/components/AppNav";
import { AppShell } from "@/client/components/AppShell";
import { ConfirmButton } from "@/client/components/ConfirmButton";
import { PageHeader } from "@/client/components/PageHeader";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { Input } from "@/client/components/ui/input";
import { Switch } from "@/client/components/ui/switch";
import {
  addDomain,
  getDomains,
  removeDomain,
  setDomainActive,
} from "@/serverFunctions/inbox";

export const Route = createFileRoute("/domains")({
  loader: () => getDomains(),
  head: () => ({ meta: [{ title: "Domains · Throwaway Inbox" }] }),
  component: Domains,
});

function Domains() {
  const { admin, domains } = Route.useLoaderData();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      const result = (await work()) as { ok: boolean; error?: string } | undefined;
      if (result && result.ok === false) setError(result.error ?? null);
      else setName("");
      await router.invalidate();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell nav={<AppNav />}>
      <PageHeader
        title="Domains"
        description={
          admin
            ? "Route each domain's mail to this app with everyapp email set --inbound '*@<domain>'."
            : "Only admins can change this list."
        }
      />

      {admin ? (
        <section className="space-y-3">
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => addDomain({ data: { name } }));
            }}
          >
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="mail.example.com"
              aria-label="Domain name"
              autoComplete="off"
              spellCheck={false}
              className="bg-card"
              data-testid="domain-input"
            />
            <Button type="submit" disabled={busy} data-testid="add-domain">
              Add
            </Button>
          </form>
          {error ? (
            <Alert variant="destructive" data-testid="domain-error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </section>
      ) : null}

      {domains.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>No domains yet</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {domains.map((domain) => (
            <li
              key={domain.id}
              data-testid="domain-row"
              data-domain={domain.name}
              className="flex items-center gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{domain.name}</p>
                {"addressCount" in domain ? (
                  <p className="text-sm text-muted-foreground">
                    {domain.addressCount === 1 ? "1 address" : `${domain.addressCount} addresses`}
                  </p>
                ) : null}
              </div>
              {admin && "addressCount" in domain ? (
                <>
                  <Switch
                    checked={domain.active}
                    aria-label={domain.active ? `Switch off ${domain.name}` : `Switch on ${domain.name}`}
                    data-testid="domain-active"
                    onCheckedChange={(active) =>
                      void run(() => setDomainActive({ data: { id: domain.id, active } }))
                    }
                  />
                  <ConfirmButton
                    variant="ghost"
                    size="icon-sm"
                    label={`Remove ${domain.name}`}
                    testId="remove-domain"
                    confirmTestId="confirm-remove"
                    title={`Remove ${domain.name}?`}
                    description={
                      domain.addressCount > 0
                        ? `Its ${domain.addressCount === 1 ? "address" : `${domain.addressCount} addresses`} and all their mail are deleted.`
                        : undefined
                    }
                    confirmLabel="Remove"
                    onConfirm={() => run(() => removeDomain({ data: { id: domain.id } }))}
                  >
                    <Trash2 aria-hidden />
                  </ConfirmButton>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
