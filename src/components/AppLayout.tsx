import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { LayoutDashboard, Map, Zap, LogOut, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, contextual: false },
  { to: "/roadmap", label: "Roadmap", icon: Map, contextual: true },
  { to: "/sprints", label: "Sprints", icon: Zap, contextual: true },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { signOut, user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const location = useLocation();

  const projectId = new URLSearchParams(location.search).get("project");

  const buildHref = (to: string, contextual: boolean) =>
    contextual && projectId ? `${to}?project=${projectId}` : to;

  const allNavItems = [
    ...navItems,
    ...(isAdmin ? [{ to: "/admin", label: "Usuários", icon: Shield, contextual: false }] : []),
  ];

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 flex-col border-r border-border bg-card p-4 md:flex">
        <div className="mb-8">
          <h1 className="font-display text-xl font-bold text-foreground">
            Sprint<span className="text-primary">Flow</span>
          </h1>
        </div>

        <nav className="flex flex-1 flex-col gap-1">
          {allNavItems.map(({ to, label, icon: Icon, contextual }) => (
            <Link
              key={to}
              to={buildHref(to, contextual)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                location.pathname === to
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-border pt-4">
          <p className="mb-2 truncate text-xs text-muted-foreground">{user?.email}</p>
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2" onClick={signOut}>
            <LogOut className="h-4 w-4" />
            Sair
          </Button>
        </div>
      </aside>

      {/* Mobile header */}
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-border bg-card px-4 py-3 md:hidden">
          <h1 className="font-display text-lg font-bold text-foreground">
            Sprint<span className="text-primary">Flow</span>
          </h1>
          <div className="flex gap-1">
            {allNavItems.map(({ to, icon: Icon, contextual }) => (
              <Link
                key={to}
                to={buildHref(to, contextual)}
                className={cn(
                  "rounded-lg p-2 transition-colors",
                  location.pathname === to ? "bg-primary/10 text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="h-5 w-5" />
              </Link>
            ))}
            <button onClick={signOut} className="rounded-lg p-2 text-muted-foreground">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-auto p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
