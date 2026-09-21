import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  LayoutDashboard,
  Map,
  Zap,
  LogOut,
  Shield,
  Sparkles,
  Bot,
  Menu,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, contextual: false },
  { to: "/sprints", label: "Sprints", icon: Zap, contextual: true },
  { to: "/roadmap", label: "Roadmap", icon: Map, contextual: true },
  { to: "/automacao-ia", label: "Automação IA", icon: Bot, contextual: false },
];

const COLLAPSED_W = "4rem"; // 64px
const EXPANDED_W = "15rem"; // 240px

export function AppLayout({
  children,
  fullHeight = false,
}: {
  children: React.ReactNode;
  fullHeight?: boolean;
}) {
  const { signOut, user } = useAuth();
  const { data: isAdmin } = useIsAdmin();
  const location = useLocation();
  const isMobile = useIsMobile();

  const [expanded, setExpanded] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const projectId = new URLSearchParams(location.search).get("project");
  const buildHref = (to: string, contextual: boolean) =>
    contextual && projectId ? `${to}?project=${projectId}` : to;

  const allNavItems = [
    ...navItems,
    ...(isAdmin ? [{ to: "/admin", label: "Usuários", icon: Shield, contextual: false }] : []),
  ];

  const handleEnter = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setExpanded(true);
  };
  const handleLeave = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setExpanded(false), 150);
  };

  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => setMobileOpen(false), [location.pathname, location.search]);

  const initial = (user?.email ?? "?").slice(0, 1).toUpperCase();
  const showLabels = expanded || (isMobile && mobileOpen);

  const NavList = ({ onNavigate }: { onNavigate?: () => void }) => (
    <nav className="flex flex-1 flex-col gap-1 px-2">
      {allNavItems.map(({ to, label, icon: Icon, contextual }) => {
        const active = location.pathname === to;
        return (
          <Link
            key={to}
            to={buildHref(to, contextual)}
            onClick={onNavigate}
            title={!showLabels ? label : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 h-11 text-sm font-medium transition-all duration-200",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span
              className={cn(
                "whitespace-nowrap transition-opacity duration-200",
                showLabels ? "opacity-100" : "opacity-0 pointer-events-none"
              )}
            >
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );

  const Footer = ({ onNavigate }: { onNavigate?: () => void }) => (
    <div className="border-t border-border p-2 space-y-1">
      <div
        className={cn(
          "flex items-center gap-3 px-3 h-11 rounded-lg text-sm text-muted-foreground",
          showLabels ? "" : "justify-center"
        )}
        title={!showLabels ? user?.email ?? "" : undefined}
      >
        <div className="h-7 w-7 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold">
          {initial}
        </div>
        <span
          className={cn(
            "truncate transition-opacity duration-200",
            showLabels ? "opacity-100" : "opacity-0 pointer-events-none w-0"
          )}
        >
          {user?.email}
        </span>
      </div>
      <button
        onClick={() => {
          onNavigate?.();
          signOut();
        }}
        title={!showLabels ? "Sair" : undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-3 h-11 text-sm font-medium text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive"
        )}
      >
        <LogOut className="h-5 w-5 shrink-0" />
        <span
          className={cn(
            "transition-opacity duration-200",
            showLabels ? "opacity-100" : "opacity-0 pointer-events-none"
          )}
        >
          Sair
        </span>
      </button>
    </div>
  );

  const Brand = () => (
    <div className="flex items-center gap-2 h-16 px-3 border-b border-border">
      <div className="h-8 w-8 shrink-0 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
        <Sparkles className="h-4 w-4" />
      </div>
      <span
        className={cn(
          "font-display text-lg font-bold tracking-tight whitespace-nowrap transition-opacity duration-200",
          showLabels ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
      >
        Sprint<span className="text-primary">Flow</span>
      </span>
    </div>
  );

  return (
    <div className={cn("bg-background", fullHeight ? "h-screen overflow-hidden" : "min-h-screen")}> 

      {/* Desktop hover-expand sidebar (overlay, no reflow) */}
      {!isMobile && (
        <aside
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
          style={{ width: expanded ? EXPANDED_W : COLLAPSED_W }}
          className={cn(
            "fixed inset-y-0 left-0 z-40 hidden md:flex flex-col bg-card border-r border-border",
            "transition-[width] duration-200 ease-in-out shadow-sm",
            expanded && "shadow-lg"
          )}
        >
          <Brand />
          <div className="flex-1 flex flex-col py-3">
            <NavList />
          </div>
          <Footer />
        </aside>
      )}

      {/* Mobile top bar */}
      {isMobile && (
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card px-4">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-muted-foreground hover:bg-secondary transition-colors"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold">
              Sprint<span className="text-primary">Flow</span>
            </span>
          </div>
          <div className="w-9" />
        </header>
      )}

      {/* Mobile drawer */}
      {isMobile && mobileOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-foreground/40 animate-fade-in"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 bg-card border-r border-border flex flex-col animate-fade-in">
            <div className="flex items-center justify-between h-16 px-3 border-b border-border">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Sparkles className="h-4 w-4" />
                </div>
                <span className="font-display text-lg font-bold">
                  Sprint<span className="text-primary">Flow</span>
                </span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-2 text-muted-foreground hover:bg-secondary"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 flex flex-col py-3">
              <NavList onNavigate={() => setMobileOpen(false)} />
            </div>
            <Footer onNavigate={() => setMobileOpen(false)} />
          </aside>
        </>
      )}

      {/* Main content — fixed offset by collapsed sidebar width on desktop */}
      <main
        className={cn(
          "transition-[padding] duration-200",
          fullHeight
            ? cn("h-full overflow-hidden", isMobile ? "pt-0" : "", !isMobile && "md:pl-16")
            : cn("min-h-screen", !isMobile && "md:pl-16")
        )}
        style={fullHeight && isMobile ? { height: "calc(100vh - 3.5rem)" } : undefined}
      >
        {fullHeight ? (
          <div className="h-full w-full max-w-[1600px] mx-auto">{children}</div>
        ) : (
          <div className="w-full max-w-[1600px] mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
        )}
      </main>
    </div>
  );
}
