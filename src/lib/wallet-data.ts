import { supabase } from "@/integrations/supabase/client";
import { FIRST_WALLET_MONTH, gradeMonth, type Grade, type MonthExtra } from "@/lib/wallet";
import type { Season } from "@/lib/trophy-data";
import type { SeasonData } from "@/lib/season-titles";

/** As tabelas e funções das moedas ainda não estão nos tipos gerados: chamadas sem checagem. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type LedgerRow = {
  id: string;
  amount: number;
  reason: "mes" | "boas_vindas" | "compra" | "ajuste";
  ref: string;
  details: Grade | null;
  created_at: string;
};

export type WalletState = {
  balance: number;
  history: LedgerRow[];
  owned: string[];
  equipped: string | null;
  /** Meses já fechados ("2026-12"). */
  closed: string[];
};

export type ShopSkin = {
  id: string;
  name: string;
  rarity: string;
  price: number;
  /** Primeiro dia do mês da temporada (o nome dela). */
  season: string;
  /** Loja aberta de opens_on a closes_on, inclusive ("2026-12-18"). */
  opens_on: string;
  closes_on: string;
  sort: number;
};

/** Função ou tabela ainda não existe no banco (migration não aplicada). */
const missing = (e: { code?: string } | null) => !!e && ["PGRST202", "42883", "42P01", "PGRST205"].includes(e.code ?? "");

export async function fetchWallet(): Promise<WalletState | null> {
  const { data, error } = await db.rpc("wallet_state");
  if (missing(error)) return null;
  if (error) throw error;
  return data as WalletState;
}

export async function fetchShopSkins(): Promise<ShopSkin[]> {
  const { data, error } = await db.from("race_skins").select("id, name, rarity, price, season, opens_on, closes_on, sort").order("sort");
  if (missing(error)) return [];
  if (error) throw error;
  return (data ?? []) as ShopSkin[];
}

export async function fetchMonthExtra(from: Date, to: Date): Promise<MonthExtra> {
  const { data, error } = await db.rpc("wallet_month_extra", { _from: from.toISOString(), _to: to.toISOString() });
  if (error) throw error;
  return data as MonthExtra;
}

export const buySkin = async (id: string) => {
  const { data, error } = await db.rpc("wallet_buy", { _skin: id });
  if (error) throw error;
  return data as WalletState;
};

export const equipSkin = async (id: string | null) => {
  const { data, error } = await db.rpc("wallet_equip", { _skin: id });
  if (error) throw error;
  return data as WalletState;
};

export const claimWelcome = async () => {
  const { data, error } = await db.rpc("wallet_welcome");
  if (error) return false;
  return !!data;
};

/** Nota do mês com os mesmos dados da corrida. */
export async function gradeSeason(data: SeasonData, season: Season) {
  const extra = await fetchMonthExtra(season.start, season.end);
  return gradeMonth(data, extra, season.start, season.end, season.racers, season.titles);
}

/**
 * Fecha o mês anterior, se ainda não fechou: só um Admin consegue (o banco confere). Roda quando
 * um Admin abre a loja depois da virada do mês. Devolve quantas pessoas receberam moedas.
 */
export async function closeMonthIfNeeded(month: string, closed: string[], data: SeasonData, previous: Season) {
  if (month < FIRST_WALLET_MONTH || closed.includes(month)) return 0;
  const grades = await gradeSeason(data, previous);
  const { data: n, error } = await db.rpc("wallet_close_month", { _month: month, _grades: grades });
  if (error) throw error;
  return (n as number) ?? 0;
}
