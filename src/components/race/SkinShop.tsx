import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Check, CircleHelp, Coins, Lock, Shirt } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { Profile } from "@/hooks/useProfiles";
import { cn } from "@/lib/utils";
import type { Season } from "@/lib/trophy-data";
import type { SeasonData } from "@/lib/season-titles";
import { dayOf } from "@/lib/season-race";
import {
  GRADE_MAX,
  MIN_ITEMS,
  PODIUM_BONUS,
  RARITIES,
  TITLE_BONUS,
  WELCOME_COINS,
  monthOf,
  type Grade,
  type Rarity,
} from "@/lib/wallet";
import {
  buySkin,
  claimWelcome,
  closeMonthIfNeeded,
  equipSkin,
  fetchShopSkins,
  fetchWallet,
  gradeSeason,
  type LedgerRow,
  type ShopSkin,
  type WalletState,
} from "@/lib/wallet-data";
import { spritesOf } from "./racers";

const shortDate = (day: string) => format(parseISO(day), "dd/MM");
const monthLabel = (month: string) => format(parseISO(`${month}-01`), "MMMM", { locale: ptBR });

/** O boneco da pessoa de frente, já com a skin (ou a roupa original). */
function SkinPreview({ profile, skinId, className }: { profile: Profile | undefined; skinId: string | null; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    spritesOf(profile, skinId)
      .then((art) => {
        const c = ref.current;
        const g = c?.getContext("2d");
        if (!alive || !c || !g) return;
        const pad = art.frontPad ?? 0;
        const body = art.front.height - pad;
        // Mesmo enquadramento para todas: o boneco ocupa a mesma altura, o chapéu usa a folga.
        const H = c.height * 0.78;
        const k = H / body;
        const w = art.front.width * k;
        g.clearRect(0, 0, c.width, c.height);
        g.imageSmoothingQuality = "high";
        g.drawImage(art.front, (c.width - w) / 2, c.height - art.front.height * k - 4, w, art.front.height * k);
        if (art.face) {
          const side = H * 0.34;
          g.drawImage(art.face, c.width / 2 - side / 2, c.height - 4 - H * 0.95, side, side);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [profile, skinId]);
  return <canvas ref={ref} width={180} height={230} className={cn("h-[150px] w-[117px]", className)} aria-hidden="true" />;
}

function RarityTag({ rarity }: { rarity: string }) {
  const r = RARITIES[rarity as Rarity];
  if (!r) return null;
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"
      style={{ backgroundColor: r.color }}
    >
      {r.label}
    </span>
  );
}

const coins = (n: number) => `${n.toLocaleString("pt-BR")} ${Math.abs(n) === 1 ? "moeda" : "moedas"}`;

function HowCoinsWork() {
  return (
    <div className="space-y-2 text-sm">
      <p>
        No fechamento de cada mês você ganha uma nota em três partes, cada uma até {GRADE_MAX} moedas. Ela mede a
        porcentagem do que estava com você, não a quantidade: quem tem poucas atividades e faz todas bem ganha o mesmo.
      </p>
      <ul className="list-disc space-y-1 pl-4">
        <li>
          <b>Entrega</b>: atividades (e testes, para o QA) concluídas no mês, de tudo o que tinha prazo nele. Com menos de{" "}
          {MIN_ITEMS} itens, vale no máximo {GRADE_MAX / 2}.
        </li>
        <li>
          <b>Qualidade</b>: entregues no prazo, aprovadas no teste de primeira e, para quem testa, testes até o dia útil
          seguinte.
        </li>
        <li>
          <b>Constância</b>: dias úteis em que você trabalhou (entregou, testou, moveu um cartão ou usou o relógio).
        </li>
        <li>
          <b>Bônus</b>: {PODIUM_BONUS.join(", ")} para o 1º, 2º e 3º da corrida e {TITLE_BONUS} por título.
        </li>
      </ul>
      <p>
        As moedas que você não gastar passam para o mês seguinte. Cada temporada fica na loja do primeiro ao último dia útil
        do mês (a primeira, de 18/12/2026 a 31/01/2027); depois as skins dela nunca mais voltam. Quem chega na equipe ganha {WELCOME_COINS} moedas.
      </p>
    </div>
  );
}

function GradeLine({ g }: { g: Grade }) {
  const d = g.detail;
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-4">
      <li>
        Entrega <b className="text-foreground">{g.delivery}</b> ({d.done} de {d.expected})
      </li>
      <li>
        Qualidade <b className="text-foreground">{g.quality}</b>
        {d.qualityTotal > 0 && ` (${d.qualityHits} de ${d.qualityTotal})`}
      </li>
      <li>
        Constância <b className="text-foreground">{g.steady}</b> ({d.activeDays} de {d.workDays} dias)
      </li>
      <li>
        Bônus <b className="text-foreground">{g.bonus}</b>
        {d.podium ? ` (${d.podium}º lugar` : d.titles ? " (" : ""}
        {d.titles ? `${d.podium ? ", " : ""}${d.titles} título${d.titles > 1 ? "s" : ""})` : d.podium ? ")" : ""}
      </li>
    </ul>
  );
}

const reasonText = (row: LedgerRow, skins: ShopSkin[]) => {
  if (row.reason === "mes") return `Nota de ${monthLabel(row.ref)}`;
  if (row.reason === "boas_vindas") return "Boas-vindas";
  if (row.reason === "compra") return `Skin ${skins.find((s) => s.id === row.ref)?.name ?? ""}`;
  return `Ajuste: ${row.ref}`;
};

/**
 * Loja da corrida: saldo, previsão das moedas do mês, skins da temporada, as skins da pessoa e o
 * extrato. Quem é Admin fecha o mês anterior ao abrir a loja depois da virada.
 */
export function SkinShop({
  data,
  current,
  previous,
  userId,
  isAdmin,
  profileOf,
}: {
  data: SeasonData;
  current: Season;
  previous: Season;
  userId: string | undefined;
  isAdmin: boolean;
  profileOf: (id: string) => Profile | undefined;
}) {
  const queryClient = useQueryClient();
  const me = userId ? profileOf(userId) : undefined;
  const [confirm, setConfirm] = useState<ShopSkin | null>(null);

  const wallet = useQuery({ queryKey: ["wallet"], queryFn: fetchWallet, staleTime: 30_000 });
  const skins = useQuery({ queryKey: ["race-skins"], queryFn: fetchShopSkins, staleTime: 5 * 60_000 });
  const forecast = useQuery({
    queryKey: ["wallet-forecast", monthOf(current.start), current.racers.length],
    queryFn: () => gradeSeason(data, current),
    enabled: !!wallet.data,
    staleTime: 5 * 60_000,
  });

  // Uma vez por abertura: boas-vindas de quem chegou e, para o Admin, o fechamento do mês anterior.
  const started = useRef(false);
  useEffect(() => {
    const state = wallet.data;
    if (!state || started.current) return;
    started.current = true;
    (async () => {
      let changed = await claimWelcome();
      if (isAdmin) {
        const month = monthOf(previous.start);
        const n = await closeMonthIfNeeded(month, state.closed, data, previous).catch(() => 0);
        if (n) toast.success(`Mês de ${monthLabel(month)} fechado: ${n} pessoas receberam moedas.`);
        changed ||= n > 0;
      }
      if (changed) queryClient.invalidateQueries({ queryKey: ["wallet"] });
    })();
  }, [wallet.data, isAdmin, data, previous, queryClient]);

  const apply = (state: WalletState) => {
    queryClient.setQueryData(["wallet"], state);
    queryClient.invalidateQueries({ queryKey: ["skin-equipped"] });
  };
  const buy = useMutation({
    mutationFn: buySkin,
    onSuccess: (state, id) => {
      apply(state);
      toast.success(`Skin ${skins.data?.find((s) => s.id === id)?.name ?? ""} comprada e vestida.`);
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível comprar."),
  });
  const equip = useMutation({
    mutationFn: equipSkin,
    onSuccess: apply,
    onError: (e: Error) => toast.error(e.message || "Não foi possível trocar a skin."),
  });

  if (wallet.isLoading || skins.isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (!wallet.data)
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        A loja de skins chega em breve.
      </p>
    );

  const state = wallet.data;
  const all = skins.data ?? [];
  const today = dayOf(new Date());
  const month = today.slice(0, 7);
  // Cada skin tem a sua janela (opens_on a closes_on). Sem nada à venda, a próxima vira vitrine.
  const onSale = all.filter((s) => today >= s.opens_on && today <= s.closes_on);
  const next = all.filter((s) => s.opens_on > today).sort((a, b) => a.opens_on.localeCompare(b.opens_on));
  const showcase = onSale.length ? onSale : next.filter((s) => s.season === next[0]?.season);
  const closesOn = onSale.reduce((d, s) => (s.closes_on > d ? s.closes_on : d), "");
  const buyable = onSale.length > 0;
  const owned = all.filter((s) => state.owned.includes(s.id));
  const mine = forecast.data?.find((g) => g.id === userId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent p-4">
        <div>
          <p className="text-xs text-muted-foreground">Seu saldo</p>
          <p className="flex items-center gap-2 font-display text-2xl font-bold tabular-nums">
            <Coins className="h-6 w-6 text-amber-500" /> {coins(state.balance)}
          </p>
          {mine && (
            <p className="mt-1 text-xs text-muted-foreground">
              Previsão de {monthLabel(month)}: <b className="text-foreground">+{coins(mine.total)}</b> no fechamento do mês
            </p>
          )}
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 text-xs hover:bg-primary/10 hover:text-primary">
              <CircleHelp className="mr-1.5 h-4 w-4" /> Como ganhar moedas
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[calc(100vw-2rem)] max-w-md">
            <HowCoinsWork />
          </PopoverContent>
        </Popover>
        {mine && (
          <div className="w-full">
            <GradeLine g={mine} />
          </div>
        )}
      </div>

      {state.history.length === 0 && (
        <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          Você ainda não tem moedas: as primeiras caem no fechamento de dezembro, no começo de janeiro. Até lá dá para
          ver a loja e escolher; as compras começam quando o saldo chegar.
        </p>
      )}

      <section aria-label="Loja da temporada">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">
            {onSale.length ? "Loja da temporada" : showcase[0] ? `Chega em ${shortDate(showcase[0].opens_on)}` : "Loja"}
          </h3>
          {onSale.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Aberta até {shortDate(closesOn)}. Depois essas skins nunca mais voltam.
            </p>
          )}
          {!onSale.length && showcase[0] && (
            <p className="text-xs text-muted-foreground">
              À venda de {shortDate(showcase[0].opens_on)} a {shortDate(showcase[0].closes_on)}. Vá guardando suas
              moedas.
            </p>
          )}
        </div>
        {showcase.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma skin à venda agora.</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
            {showcase.map((s) => {
              const has = state.owned.includes(s.id);
              const using = state.equipped === s.id;
              const short = state.balance < s.price;
              return (
                <li
                  key={s.id}
                  className="flex flex-col items-center gap-1.5 rounded-xl border bg-[#232a3a] p-3 text-white"
                  style={{ boxShadow: `inset 0 -3px 0 ${RARITIES[s.rarity as Rarity]?.color ?? "transparent"}` }}
                >
                  <RarityTag rarity={s.rarity} />
                  <SkinPreview profile={me} skinId={s.id} />
                  <p className="text-center text-sm font-semibold leading-tight">{s.name}</p>
                  <p className="flex items-center gap-1 text-xs tabular-nums text-amber-300">
                    <Coins className="h-3.5 w-3.5" /> {s.price}
                  </p>
                  {has ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 w-full text-xs"
                      disabled={using || equip.isPending}
                      onClick={() => equip.mutate(s.id)}
                    >
                      {using ? (
                        <>
                          <Check className="mr-1 h-3.5 w-3.5" /> Em uso
                        </>
                      ) : (
                        "Usar"
                      )}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      className="h-7 w-full text-xs"
                      disabled={!buyable || short || buy.isPending}
                      onClick={() => setConfirm(s)}
                      title={!buyable ? "Ainda não está à venda" : short ? `Faltam ${s.price - state.balance} moedas` : undefined}
                    >
                      {!buyable ? (
                        <>
                          <Lock className="mr-1 h-3.5 w-3.5" /> Em breve
                        </>
                      ) : short ? (
                        `Faltam ${s.price - state.balance}`
                      ) : (
                        "Comprar"
                      )}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Minhas skins">
        <h3 className="mb-2 flex items-center gap-2 font-semibold">
          <Shirt className="h-4 w-4" /> Minhas skins
        </h3>
        <ul className="flex flex-wrap gap-3">
          {[null, ...owned].map((s) => {
            const id = s?.id ?? null;
            const using = state.equipped === id || (!id && !state.equipped);
            return (
              <li key={id ?? "original"} className="flex w-[110px] flex-col items-center gap-1 rounded-xl border bg-[#232a3a] p-2 text-white">
                {s ? <RarityTag rarity={s.rarity} /> : <span className="text-[10px] font-bold uppercase text-white/70">Original</span>}
                <SkinPreview profile={me} skinId={id} />
                <p className="truncate text-center text-xs font-semibold">{s?.name ?? "Roupa de sempre"}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 w-full text-xs"
                  disabled={using || equip.isPending}
                  onClick={() => equip.mutate(id)}
                >
                  {using ? "Em uso" : "Usar"}
                </Button>
              </li>
            );
          })}
        </ul>
        {owned.length === 0 && (
          <p className="mt-2 text-xs text-muted-foreground">Você ainda não tem skins. A que você comprar aparece aqui.</p>
        )}
      </section>

      {state.history.length > 0 && (
        <section aria-label="Extrato">
          <h3 className="mb-2 font-semibold">Extrato</h3>
          <ul className="divide-y rounded-xl border text-sm">
            {state.history.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span>{reasonText(row, all)}</span>
                  <span className={cn("font-semibold tabular-nums", row.amount > 0 ? "text-emerald-600" : "text-rose-600")}>
                    {row.amount > 0 ? "+" : ""}
                    {row.amount}
                  </span>
                </div>
                {row.reason === "mes" && row.details && <GradeLine g={row.details} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Comprar a skin {confirm?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Custa {confirm && coins(confirm.price)}. Você fica com {confirm && coins(state.balance - confirm.price)}. A
              compra não tem volta, e a skin é sua para sempre.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirm) buy.mutate(confirm.id);
                setConfirm(null);
              }}
            >
              Comprar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
