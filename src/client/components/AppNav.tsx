import { Link } from "@tanstack/react-router";

const LINK =
  "text-sm text-muted-foreground transition-colors hover:text-foreground data-[status=active]:font-medium data-[status=active]:text-foreground";

/** The app's two places, beside "All apps" in the AppShell bar. */
export function AppNav() {
  return (
    <nav className="flex items-center gap-4">
      <Link to="/" className={LINK} activeOptions={{ exact: true }} data-testid="nav-addresses">
        Addresses
      </Link>
      <Link to="/domains" className={LINK} data-testid="nav-domains">
        Domains
      </Link>
    </nav>
  );
}
