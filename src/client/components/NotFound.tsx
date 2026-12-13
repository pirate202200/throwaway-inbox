import { Link } from "@tanstack/react-router";
import { Button } from "@/client/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";

/** What a page shows for an address or message that isn't yours or no longer exists. */
export function NotFound({ what }: { what: string }) {
  return (
    <Empty data-testid="not-found">
      <EmptyHeader>
        <EmptyTitle>{what} not found</EmptyTitle>
        <EmptyDescription>It may have been deleted.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" nativeButton={false} render={<Link to="/" />}>
          Your addresses
        </Button>
      </EmptyContent>
    </Empty>
  );
}
