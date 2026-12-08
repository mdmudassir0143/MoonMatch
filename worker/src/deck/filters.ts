import type { Dealbreakers, TokenCard } from '@moonmatch/shared';

export function passesDealbreakers(card: TokenCard, d: Dealbreakers, now: Date): boolean {
  if (d.minLiquidityUsd > 0 && (card.liquidityUsd == null || card.liquidityUsd < d.minLiquidityUsd)) return false;
  if (d.maxTop10Pct != null && card.top10Pct != null && card.top10Pct > d.maxTop10Pct) return false;
  const has = (id: string) => card.flags.some((f) => f.id === id);
  if (d.hideMintAuthority && has('mint_authority')) return false;
  if (d.hideFreezeAuthority && has('freeze_authority')) return false;
  if (d.hideHoneypots && has('honeypot')) return false;
  if (d.minPoolAgeHours > 0) {
    if (card.poolCreatedAt == null) return false;
    const ageH = (now.getTime() - new Date(card.poolCreatedAt).getTime()) / 3_600_000;
    if (!(ageH >= d.minPoolAgeHours)) return false;
  }
  return true;
}
