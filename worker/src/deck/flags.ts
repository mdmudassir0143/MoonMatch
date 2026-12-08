import type { Flag } from "@moonmatch/shared";
import type {
  PoolAttributes,
  TokenInfoResponse,
  TopHoldersResponse,
} from "../coingecko/types";

type Tri = "yes" | "no" | "unknown" | null;

export interface FlagInput {
  mintAuthority: Tri;
  freezeAuthority: Tri;
  isHoneypot: Tri;
  top10PctExLp: number | null;
  devHoldingPct: number | null;
  liquidityUsd: number | null;
  gtScore: number | null;
  onBondingCurve: boolean;
  isRwa: boolean;
}

export function computeFlags(i: FlagInput): Flag[] {
  const red: Flag[] = [];
  const info: Flag[] = [];
  const green: Flag[] = [];
  const controls = i.mintAuthority === "yes" || i.freezeAuthority === "yes";

  if (!i.isRwa) {
    if (i.mintAuthority === "yes")
      red.push({
        id: "mint_authority",
        tone: "red",
        label: "Dev can still mint",
      });
    if (i.freezeAuthority === "yes")
      red.push({
        id: "freeze_authority",
        tone: "red",
        label: "Can freeze your tokens",
      });
  } else if (controls) {
    info.push({
      id: "issuer_controls",
      tone: "info",
      label: "Issuer controls",
    });
  }
  if (i.top10PctExLp != null && i.top10PctExLp > 50)
    red.push({
      id: "top10_concentration",
      tone: "red",
      label: `Top 10 wallets hold ${Math.round(i.top10PctExLp)}%`,
    });
  if (i.devHoldingPct != null && i.devHoldingPct > 5)
    red.push({
      id: "dev_holding",
      tone: "red",
      label: `Dev still holds ${Math.round(i.devHoldingPct)}%`,
    });
  if (i.isHoneypot === "yes")
    red.push({ id: "honeypot", tone: "red", label: "Possible honeypot" });
  if (i.liquidityUsd != null && i.liquidityUsd < 10000)
    red.push({
      id: "low_liquidity",
      tone: "red",
      label: "Liquidity under $10k",
    });

  if (i.onBondingCurve)
    info.push({
      id: "bonding_curve",
      tone: "info",
      label: "Still on bonding curve",
    });

  if (i.mintAuthority === "no")
    green.push({
      id: "no_mint_authority",
      tone: "green",
      label: "No mint authority",
    });
  if (i.top10PctExLp != null && i.top10PctExLp <= 30)
    green.push({
      id: "healthy_spread",
      tone: "green",
      label: "Healthy holder spread",
    });
  if (i.gtScore != null && i.gtScore >= 70)
    green.push({
      id: "gt_score_high",
      tone: "green",
      label: `GT Score ${Math.round(i.gtScore)}`,
    });

  return [...red, ...info, ...green];
}

function tri(v: unknown): Tri {
  if (v === true || v === "yes") return "yes";
  if (v === false || v === "no") return "no";
  if (v === "unknown") return "unknown";
  return null;
}

function num(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const POOL_LABEL = /\b(pool|lp|liquidity|amm)\b/i;

export function toFlagInput(
  info: TokenInfoResponse,
  topHolders: TopHoldersResponse | null,
  pool: PoolAttributes,
  isRwa: boolean,
): FlagInput {
  const a = info.data?.attributes ?? {};
  let top10: number | null = null;
  const list = topHolders?.data?.attributes?.holders;
  if (list) {
    const kept = list
      .filter(
        (h) =>
          h.address !== pool.address && !(h.label && POOL_LABEL.test(h.label)),
      )
      .sort((x, y) => x.rank - y.rank)
      .slice(0, 10);
    const pcts = kept.map((h) => num(h.percentage));
    if (kept.length > 0 && pcts.every((p): p is number => p != null))
      top10 = pcts.reduce((s, p) => s + p, 0);
  }
  return {
    mintAuthority: tri(a.mint_authority),
    freezeAuthority: tri(a.freeze_authority),
    isHoneypot: tri(a.is_honeypot),
    top10PctExLp: top10,
    devHoldingPct: num(a.developer_holding_percentage),
    liquidityUsd: num(pool.reserve_in_usd),
    gtScore: num(a.gt_score),
    onBondingCurve:
      !!a.launchpad_details && a.launchpad_details.completed !== true,
    isRwa,
  };
}
