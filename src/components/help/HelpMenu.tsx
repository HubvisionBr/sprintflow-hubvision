import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleHelp, Compass, Sparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useManagerAccess } from "@/hooks/useManagerAccess";
import { tourSteps } from "@/lib/tour";
import { fetchSeenNews, markNewsSeen, newsFor, unseenNews } from "@/lib/whats-new";
import { GuidedTour } from "@/components/help/GuidedTour";
import { WhatsNewDialog } from "@/components/help/WhatsNewDialog";

/**
 * Botão de Ajuda do topo: abre o tutorial guiado e a lista de novidades. A lista abre sozinha uma
 * vez quando há novidade que a pessoa ainda não viu; ao abrir, todas ficam marcadas como vistas.
 */
export function HelpMenu() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const admin = useIsAdmin();
  const access = useManagerAccess();
  const [tourOpen, setTourOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const autoOpened = useRef(false);

  const isAdmin = !!admin.data;
  const managerAccess = access.data ?? null;
  const profileReady = admin.isFetched && access.isFetched;
  const steps = useMemo(() => tourSteps({ isAdmin, managerAccess }), [isAdmin, managerAccess]);
  const news = useMemo(() => newsFor({ isAdmin, managerAccess }), [isAdmin, managerAccess]);

  const seen = useQuery({
    queryKey: ["news-seen", user?.id],
    queryFn: () => fetchSeenNews(user!.id),
    enabled: !!user,
    staleTime: Infinity,
    retry: false,
    meta: { silent: true },
  });
  const unseen = useMemo(() => (seen.data ? unseenNews(news, seen.data) : []), [news, seen.data]);

  const { mutate: markSeen } = useMutation({
    mutationFn: (ids: string[]) => markNewsSeen(user!.id, ids),
    onSettled: () => qc.invalidateQueries({ queryKey: ["news-seen", user?.id] }),
    meta: { silent: true },
  });

  const openNews = useCallback(() => {
    setFresh(new Set(unseen.map((n) => n.id)));
    setNewsOpen(true);
    if (unseen.length) markSeen(unseen.map((n) => n.id));
  }, [unseen, markSeen]);

  // Abre sozinha uma vez, quando o perfil e as vistas já chegaram e há algo novo.
  useEffect(() => {
    if (autoOpened.current || !profileReady || !seen.isSuccess || tourOpen) return;
    autoOpened.current = true;
    if (unseen.length) openNews();
  }, [profileReady, seen.isSuccess, unseen.length, tourOpen, openNews]);

  if (!user) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-tour="help"
            aria-label={unseen.length ? `Ajuda: ${unseen.length} novidade${unseen.length > 1 ? "s" : ""}` : "Ajuda"}
            title="Ajuda e novidades"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CircleHelp className="h-5 w-5" />
            {unseen.length > 0 && (
              <span aria-hidden className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary ring-2 ring-background" />
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={() => setTourOpen(true)}>
            <Compass className="mr-2 h-4 w-4" aria-hidden /> Tutorial guiado
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={openNews}>
            <Sparkles className="mr-2 h-4 w-4" aria-hidden /> Novidades
            {unseen.length > 0 && (
              <span className="ml-auto rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground">
                {unseen.length}
              </span>
            )}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <WhatsNewDialog
        open={newsOpen}
        onOpenChange={setNewsOpen}
        items={news}
        fresh={fresh}
        onStartTour={() => setTourOpen(true)}
      />
      <GuidedTour steps={steps} open={tourOpen} onClose={() => setTourOpen(false)} />
    </>
  );
}
