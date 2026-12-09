import type { Network, TokenCard as TokenCardData } from '@moonmatch/shared'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Line, Polyline } from 'react-native-svg'
import { api, type ChartPoint, type Holder, type Trade } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { Avatar } from '../../src/components/Avatar'
import { Button } from '../../src/components/Button'
import { confirm } from '../../src/components/Dialog'
import { CrossModeBanner } from '../../src/components/CrossModeBanner'
import { Icon, type IconName } from '../../src/components/Icon'
import { Segmented } from '../../src/components/Segmented'
import { toast } from '../../src/components/Toast'
import { copy, relationshipStatus } from '../../src/copy'
import { useBankroll } from '../../src/dates/bankrollStore'
import {
  formatEntryPrice,
  formatQty,
  formatSignedPct,
  formatSignedUsd,
  formatUsd,
  longAge,
} from '../../src/dates/money'
import { practicePosition, realPosition, type PositionView } from '../../src/dates/position'
import { anotherPracticeDate, practiceBreakUp } from '../../src/dates/practice'
import { cacheCard, getCachedCard, useDismissed } from '../../src/deck/cardCache'
import { compactAge, isVerified } from '../../src/deck/cardFacts'
import { trades24h } from '../../src/deck/cardPages'
import { formatPrice, formatSincePct, relativeAge, shortWallet } from '../../src/deck/format'
import { sparklinePath } from '../../src/deck/Sparkline'
import { useSwipeActions } from '../../src/deck/useSwipeActions'
import { chatHref, viewNetworkOf } from '../../src/matches/links'
import { resolveMatchedSwipe, useMatches, type MatchEntry } from '../../src/matches/matchesStore'
import { useNetworkMatches } from '../../src/matches/useNetworkMatches'
import { buildPrompts, type Prompt } from '../../src/matches/prompts'
import { changeSinceMatch, markerX } from '../../src/matches/relationship'
import { useStore } from '../../src/state/store'
import { SellPicker, type SellPercent } from '../../src/swap/SellPicker'
import { useSwap } from '../../src/swap/useSwap'
import { fonts, radii, spacing, type Theme, type Palette } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

const TFS = [
  { label: '1H', tf: 'minute' },
  { label: '1D', tf: 'hour' },
  { label: '7D', tf: 'day' },
] as const

export const shortAddress = shortWallet

type Section<T> = { status: 'loading' | 'ready' | 'error'; data: T | null; reload: () => void }

/** Loads one independent section; errors stay local and offer a retry. */
function useSection<T>(load: () => Promise<T>, deps: unknown[], enabled = true): Section<T> {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; data: T | null }>({
    status: 'loading',
    data: null,
  })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let live = true
    setState((s) => ({ status: 'loading', data: s.data }))
    load().then(
      (data) => live && setState({ status: 'ready', data }),
      () => live && setState({ status: 'error', data: null }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled])
  return { ...state, reload: () => setNonce((n) => n + 1) }
}

/** Matched / not matched for the viewed network; 'checking' while /matches loads, 'unknown' if it failed. */
export type ProfileMode = 'checking' | 'unknown' | 'matched' | 'unmatched'

/**
 * `viewNetwork` is the mode the profile was opened for (the `network` route param). When it is not the
 * current mode the profile is read-only: that network's matches are loaded without touching the store
 * and no action that could sign (Like would buy on mainnet), sell or break up is offered.
 */
function useProfileMode(
  mint: string,
  viewNetwork: Network,
): { mode: ProfileMode; entry: MatchEntry | undefined; retry: () => void; readOnly: boolean } {
  const network = useStore((s) => s.network)
  const readOnly = viewNetwork !== network
  const other = useNetworkMatches(viewNetwork, { enabled: readOnly })
  const storeEntry = useMatches((s) => (s.network === network ? s.byMint[mint] : undefined))
  const loaded = useMatches((s) => s.network === network)
  // The check that last finished; a new network (or retry) is 'checking' until its own check settles.
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let live = true
    const key = `${network}:${nonce}`
    useMatches
      .getState()
      .ensureLoaded(network)
      .finally(() => live && setCheckedFor(key))
    return () => {
      live = false
    }
  }, [network, nonce])
  if (readOnly) {
    const entry = other.items.find((e) => e.mint === mint)
    const mode: ProfileMode = entry
      ? 'matched'
      : other.status === 'ready'
        ? 'unmatched'
        : other.status === 'loading'
          ? 'checking'
          : 'unknown'
    return { mode, entry, retry: () => void other.reload(), readOnly }
  }
  const entry = storeEntry
  const mode: ProfileMode = entry
    ? 'matched'
    : loaded
      ? 'unmatched'
      : checkedFor !== `${network}:${nonce}`
        ? 'checking'
        : 'unknown'
  return { mode, entry, retry: () => setNonce((n) => n + 1), readOnly }
}

function Block({ title, icon, children }: { title: string; icon?: IconName; children: ReactNode }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.block}>
      <View style={styles.eyebrowRow}>
        {icon ? <Icon name={icon} size={14} color={colors.muted} /> : null}
        <Text style={styles.eyebrow}>{title}</Text>
      </View>
      {children}
    </View>
  )
}

const PROMPT_ICON = (colors: Palette): Record<Prompt['id'], { name: IconName; color: string }> => ({
  red: { name: 'flag', color: colors.down },
  green: { name: 'shield-check', color: colors.up },
  smart: { name: 'brain', color: colors.crush },
  admirers: { name: 'users-three', color: colors.muted },
})

function PromptBlock({ prompt, loading }: { prompt: Prompt; loading?: boolean }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const icon = PROMPT_ICON(colors)[prompt.id]
  return (
    <View style={styles.block} testID={`prompt-${prompt.id}`}>
      <View style={styles.eyebrowRow}>
        <Icon name={icon.name} size={14} color={icon.color} />
        <Text style={styles.eyebrow}>{prompt.title}</Text>
      </View>
      <Text style={[styles.promptBody, prompt.id === 'admirers' && styles.monoBody]}>
        {loading ? '…' : prompt.body}
      </Text>
    </View>
  )
}

/** "Your position" (mockup step 7 / Practice 6): value now, invested, P&L, holding and entry; or "No date yet". */
function PositionBlock({
  position,
  symbol,
  practice,
}: {
  position: PositionView | null
  symbol: string
  practice: boolean
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const head = (
    <View style={styles.eyebrowRow}>
      <Text style={styles.eyebrow}>{practice ? copy.dating.practicePosition : copy.dating.yourPosition}</Text>
      {practice ? (
        <Text testID="flirt-badge" style={styles.paper}>
          {copy.dating.paper}
        </Text>
      ) : null}
    </View>
  )
  if (!position) {
    return (
      <View style={styles.block} testID="position-block">
        {head}
        <Text style={styles.status}>{copy.dating.noDateYet}</Text>
        <Text style={styles.dim}>{copy.dating.noDateBody}</Text>
      </View>
    )
  }
  const up = (position.pnlUsd ?? 0) >= 0
  const pnlColor = position.pnlUsd === null ? colors.muted : up ? colors.up : colors.down
  return (
    <View style={styles.block} testID="position-block">
      {head}
      <View style={styles.posTop}>
        <View>
          <Text style={styles.posValue}>{formatUsd(position.valueUsd ?? position.investedUsd)}</Text>
          <Text style={styles.dim}>
            {position.valueUsd === null ? copy.dating.valueUnknown : copy.dating.investedLine(position.investedUsd)}
          </Text>
        </View>
        <View style={styles.posPnl}>
          <Text style={[styles.pnl, { color: pnlColor }]}>{formatSignedUsd(position.pnlUsd)}</Text>
          <Text style={[styles.pnlPct, { color: pnlColor }]}>{formatSignedPct(position.pnlPct)}</Text>
        </View>
      </View>
      {position.qty !== null ? (
        <>
          <View style={styles.posRow}>
            <Text style={styles.dim}>{copy.dating.holding}</Text>
            <Text style={styles.posStrong}>{`${formatQty(position.qty)} ${symbol}`}</Text>
          </View>
          <View style={styles.posRow}>
            <Text style={styles.dim}>{copy.dating.entry}</Text>
            <Text style={styles.posStrong}>{formatEntryPrice(position.entryPriceUsd)}</Text>
          </View>
        </>
      ) : null}
    </View>
  )
}

/** "Last 24h": buys vs sells from the pool, a two-colour bar and who traded; nothing when the pool has no counts. */
function TradesBlock({ card }: { card: TokenCardData }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const t = trades24h(card)
  if (!t) return null
  return (
    <View style={styles.block} testID="last-24h">
      <View style={styles.eyebrowRow}>
        <Icon name="fire" size={14} color={colors.muted} />
        <Text style={styles.eyebrow}>{copy.last24h}</Text>
      </View>
      <Text style={styles.tradesLine}>
        <Text style={{ color: colors.up }}>{`${t.buys} buys`}</Text>
        <Text style={styles.tradesSep}>{' · '}</Text>
        <Text style={{ color: colors.down }}>{`${t.sells} sells`}</Text>
      </Text>
      <View style={styles.tradesBar}>
        {t.buyShare === null ? null : (
          <>
            <View testID="trades-bar-buys" style={{ flex: t.buyShare, backgroundColor: colors.up }} />
            <View testID="trades-bar-sells" style={{ flex: 1 - t.buyShare, backgroundColor: colors.down }} />
          </>
        )}
      </View>
      <Text style={styles.tradesDetail}>{t.detail}</Text>
    </View>
  )
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={{ gap: spacing.sm }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeleton} />
      ))}
    </View>
  )
}

function SectionError({ onRetry, what }: { onRetry: () => void; what: string }) {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.errorRow}>
      <Text style={styles.dim}>{`Couldn't load ${what}`}</Text>
      <Pressable onPress={onRetry} style={styles.retry} accessibilityLabel={`Retry ${what}`}>
        <Text style={styles.retryText}>Retry</Text>
      </Pressable>
    </View>
  )
}

function Trend({ pct, size = 15 }: { pct: number | null; size?: number }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  if (pct === null || !Number.isFinite(pct)) return <Text style={[styles.trendText, { fontSize: size }]}>n/a</Text>
  const up = pct >= 0
  const color = up ? colors.up : colors.down
  return (
    <View style={styles.trend}>
      <Icon name={up ? 'trend-up' : 'trend-down'} size={size + 1} color={color} />
      <Text style={[styles.trendText, { color, fontSize: size }]}>{formatSincePct(pct, { unsigned: true })}</Text>
    </View>
  )
}

function ProfileChart({ points, matchedAtSec }: { points: ChartPoint[]; matchedAtSec: number | null }) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const W = 320
  const H = 140
  const { points: pts, up } = sparklinePath(points, W, H)
  const empty = points.length < 2
  const x = matchedAtSec === null ? null : markerX(points, matchedAtSec, W)
  return (
    <View>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Polyline
          points={pts}
          fill="none"
          stroke={empty ? colors.line : up ? colors.up : colors.down}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={empty ? '4 6' : undefined}
        />
        {x !== null ? (
          <Line testID="match-marker" x1={x} y1={0} x2={x} y2={H} stroke={colors.brand} strokeDasharray="4 4" />
        ) : null}
      </Svg>
      {empty ? <Text style={styles.axis}>No chart data</Text> : null}
    </View>
  )
}

function RoundAction({
  label,
  icon,
  size,
  color,
  fill,
  disabled,
  onPress,
}: {
  label: string
  icon: IconName
  size: number
  color: string
  fill?: boolean
  disabled: boolean
  onPress: () => void
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        fill && styles.roundFill,
        pressed && styles.pressed,
        disabled && styles.off,
      ]}
    >
      <Icon
        name={icon}
        size={Math.round(size * 0.45)}
        color={fill ? colors.onBrand : color}
        weight={icon === 'heart' ? 'fill' : 'bold'}
      />
    </Pressable>
  )
}

export default function TokenProfile() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const params = useLocalSearchParams<{ mint: string; network?: string; from?: string }>()
  const mint = params.mint
  const network = useStore((s) => s.network)
  const viewNetwork = viewNetworkOf(params.network, network)
  const [card, setCard] = useState<TokenCardData | null>(() => getCachedCard(mint) ?? null)
  const [cardError, setCardError] = useState(false)
  const [tfIdx, setTfIdx] = useState(1)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const { onSwipe } = useSwipeActions()
  const { sell, anotherDate } = useSwap()
  const { mode, entry, retry, readOnly } = useProfileMode(mint, viewNetwork)

  const loadCard = useCallback(() => {
    setCardError(false)
    api.token(mint).then(
      (fresh) =>
        setCard((prev) => {
          // The Worker always returns the 'fresh' deck and may lack the RWA premium; keep the deck's.
          const merged = prev?.rwa && !fresh.rwa ? { ...fresh, deck: prev.deck, rwa: prev.rwa } : fresh
          cacheCard(merged)
          return merged
        }),
      () => setCardError(true),
    )
  }, [mint])
  useEffect(loadCard, [loadCard])

  const pool = card?.poolAddress
  const chart = useSection(() => api.chart(mint, pool as string, TFS[tfIdx].tf), [mint, pool, tfIdx], !!pool)
  const smart = useSection(() => api.smartMoney(mint), [mint])
  const holders = useSection(() => api.holders(mint), [mint])
  const trades = useSection(() => api.trades(mint), [mint])

  const symbol = card?.symbol ?? entry?.symbol ?? '…'
  const matched = mode === 'matched'
  const practiceMatch = matched && entry?.network === 'devnet'
  const openPosition = useBankroll((s) => s.bankroll?.open.find((p) => p.mint === mint))
  useEffect(() => {
    if (practiceMatch && !readOnly) void useBankroll.getState().load()
  }, [practiceMatch, readOnly])
  const livePrice = card?.priceUsd ?? null
  const position =
    matched && entry
      ? entry.network === 'devnet'
        ? practicePosition(entry, readOnly ? undefined : openPosition, livePrice)
        : realPosition(entry, livePrice)
      : null

  const act = useCallback(
    async (dir: 'left' | 'right' | 'up') => {
      if (!card || busy || readOnly) return
      setBusy(true)
      try {
        // Never re-sign a like for a token that is matched (the screen flips to the matched layout).
        if ((await resolveMatchedSwipe(card.mint, dir, network)) === 'profile') return
        const outcome = await onSwipe(card, dir).catch(() => 'return' as const)
        if (outcome === 'advance') {
          useDismissed.getState().dismiss(card.mint)
          router.back()
        }
      } finally {
        setBusy(false)
      }
    },
    [card, busy, readOnly, network, onSwipe],
  )

  const breakUp = () => {
    if (!entry || readOnly) return
    if (entry.network === 'mainnet') setPicking(true)
    else void confirmPracticeBreakUp()
  }

  const goOnAnotherDate = async () => {
    if (!entry || readOnly || busy) return
    setBusy(true)
    try {
      const target = { mint, symbol, imageUrl: card?.imageUrl ?? entry.imageUrl, priceUsd: livePrice, deck: entry.deck }
      if (entry.network === 'mainnet') await anotherDate(target)
      else await anotherPracticeDate(target)
    } finally {
      setBusy(false)
    }
  }

  const confirmPracticeBreakUp = async () => {
    if (busy) return
    const ok = await confirm({
      title: copy.breakUpTitle(symbol),
      message: copy.breakUpBody,
      confirmLabel: copy.breakUp,
      cancelLabel: copy.cancel,
      tone: 'danger',
      icon: 'heart-break',
      confirmTestID: 'confirm-break-up',
    })
    if (!ok) return
    setBusy(true)
    try {
      await practiceBreakUp(mint, symbol)
      router.back()
    } catch {
      toast(copy.breakUpFailed, 'error')
    } finally {
      setBusy(false)
    }
  }

  const sellPercent = async (percent: SellPercent) => {
    setPicking(false)
    if (busy) return
    setBusy(true)
    try {
      // useSwap.sell removes the match from the store on a 100% sale.
      const sold = await sell(mint, percent, symbol)
      if (sold && percent === 100) router.back()
    } finally {
      setBusy(false)
    }
  }

  const points = chart.data?.points ?? []
  const prompts = buildPrompts(card, smart.data, holders.data?.holders ?? null)
  const visiblePrompts = matched ? prompts : prompts.filter((p) => p.id !== 'admirers')
  const since = entry ? changeSinceMatch(entry.entryPriceUsd, card?.priceUsd ?? entry.currentPriceUsd) : null
  const status = relationshipStatus(since)
  const matchedAtSec = entry ? Date.parse(entry.swipedAt) / 1000 : null
  const age = card ? compactAge(card.poolCreatedAt) : null
  const subtitle =
    matched && entry && position?.tier
      ? copy.dating.dateLine(entry.network, position.tier, longAge(position.since) ?? 'n/a')
      : matched && entry
        ? copy.matchedAgo(relativeAge(entry.swipedAt) ?? 'n/a', entry.network === 'devnet' ? copy.practice : copy.real)
        : card
          ? age
            ? copy.bornAgo(card.name, age)
            : card.name
          : ''

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back" accessibilityRole="button">
          <Icon name="caret-left" size={24} />
        </Pressable>
        <Avatar name={symbol} uri={card?.imageUrl ?? entry?.imageUrl} size={48} ring />
        <View style={styles.grow}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {symbol}
            </Text>
            {card && isVerified(card) ? (
              <Icon name="seal-check" size={20} color={colors.crush} testID="verified-seal" />
            ) : null}
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {!card && cardError ? <SectionError what="token" onRetry={loadCard} /> : null}

        {matched && entry ? (
          <PositionBlock position={position} symbol={symbol} practice={entry.network === 'devnet'} />
        ) : null}

        {matched && entry ? (
          <View style={[styles.block, styles.sinceCard]} testID="since-card">
            <View>
              <Text style={styles.eyebrow}>{copy.sinceYouMatched}</Text>
              <View style={styles.statusRow}>
                {status === copy.status.ghosted ? <Icon name="ghost" size={20} color={colors.down} /> : null}
                <Text style={styles.status}>{status ?? 'n/a'}</Text>
              </View>
            </View>
            <Trend pct={since} size={17} />
          </View>
        ) : (
          <View style={styles.priceRow}>
            <Text style={styles.price}>{card ? formatPrice(card.priceUsd) : ' '}</Text>
            {card ? (
              <View style={styles.trend}>
                <Trend pct={card.change24hPct} />
                <Text style={styles.dim}>24h</Text>
              </View>
            ) : null}
          </View>
        )}

        <View style={styles.chartWrap}>
          <Segmented options={TFS.map((t, i) => ({ id: i, label: t.label }))} value={tfIdx} onChange={setTfIdx} />
          {chart.status === 'error' ? (
            <SectionError what="chart" onRetry={chart.reload} />
          ) : chart.status === 'loading' && !chart.data ? (
            <Skeleton rows={1} />
          ) : (
            <ProfileChart points={points} matchedAtSec={matched ? matchedAtSec : null} />
          )}
        </View>

        {visiblePrompts.map((p) => (
          <PromptBlock
            key={p.id}
            prompt={p}
            loading={
              (p.id === 'smart' && smart.status === 'loading' && !smart.data) ||
              (p.id === 'admirers' && holders.status === 'loading' && !holders.data)
            }
          />
        ))}

        {card ? <TradesBlock card={card} /> : null}

        {!matched ? (
          <Block title={copy.prompts.topAdmirers} icon="users-three">
            {holders.status === 'error' ? (
              <SectionError what="admirers" onRetry={holders.reload} />
            ) : holders.status === 'loading' && !holders.data ? (
              <Skeleton />
            ) : (holders.data?.holders ?? []).length === 0 ? (
              <Text style={styles.dim}>{copy.prompts.notPublic}</Text>
            ) : (
              (holders.data?.holders ?? []).slice(0, 10).map((h: Holder, i) => (
                <View key={`${h.address}-${i}`} style={styles.row}>
                  <Text style={styles.mono}>{shortAddress(h.address)}</Text>
                  {h.label ? <Text style={styles.label}>{h.label}</Text> : null}
                  <Text style={styles.rowEnd}>{h.pct === null ? 'n/a' : `${h.pct.toFixed(1)}%`}</Text>
                </View>
              ))
            )}
          </Block>
        ) : null}

        <Block title={copy.prompts.recentDates} icon="receipt">
          {trades.status === 'error' ? (
            <SectionError what="trades" onRetry={trades.reload} />
          ) : trades.status === 'loading' && !trades.data ? (
            <Skeleton />
          ) : (trades.data?.trades ?? []).length === 0 ? (
            <Text style={styles.dim}>No recent dates</Text>
          ) : (
            (trades.data?.trades ?? []).slice(0, 20).map((t: Trade, i) => {
              const buy = t.side === 'buy'
              return (
                <View key={`${t.t}-${i}`} style={styles.row}>
                  <Text style={[styles.dim, styles.when]}>{relativeAge(t.t) ?? 'n/a'}</Text>
                  <Text style={[styles.side, { color: buy ? colors.up : colors.down }]}>{t.side}</Text>
                  <Text style={styles.text}>{t.usd === null ? 'n/a' : `$${t.usd.toFixed(2)}`}</Text>
                  <Text style={[styles.mono, styles.rowEnd]}>{shortAddress(t.wallet)}</Text>
                </View>
              )
            })
          )}
        </Block>

        <Attribution />
      </ScrollView>

      {readOnly ? (
        <CrossModeBanner network={viewNetwork} />
      ) : mode === 'matched' ? (
        <View style={styles.matchedBar}>
          <View style={styles.dateRow}>
            <Button
              label={copy.dating.anotherDate}
              icon="plus"
              variant="secondary"
              onPress={() => void goOnAnotherDate()}
              disabled={busy}
              style={styles.grow}
            />
            <Button
              label={copy.breakUp}
              icon="heart-break"
              variant="danger"
              onPress={breakUp}
              disabled={busy}
              style={styles.grow}
            />
          </View>
          <Button
            label={copy.messageToken(symbol)}
            icon="chat-circle-dots"
            onPress={() =>
              // Opened from this match's chat: step back to it rather than stacking another chat.
              params.from === 'chat' ? router.back() : router.navigate(chatHref(mint, viewNetwork, 'profile') as never)
            }
          />
        </View>
      ) : mode === 'unmatched' ? (
        <View style={styles.swipeBar}>
          <RoundAction
            label={copy.pass}
            icon="x"
            size={64}
            color={colors.down}
            disabled={!card || busy}
            onPress={() => act('left')}
          />
          <RoundAction
            label={copy.crush}
            icon="star"
            size={48}
            color={colors.crush}
            disabled={!card || busy}
            onPress={() => act('up')}
          />
          <RoundAction
            label={copy.like}
            icon="heart"
            size={64}
            color={colors.brand}
            fill
            disabled={!card || busy}
            onPress={() => act('right')}
          />
        </View>
      ) : mode === 'checking' ? (
        <View style={styles.swipeBar}>
          <ActivityIndicator color={colors.brand} testID="checking-match" />
        </View>
      ) : (
        <View style={styles.swipeBar}>
          <SectionError what="your matches" onRetry={retry} />
        </View>
      )}

      <SellPicker
        visible={picking}
        title={copy.sellHowMuch(symbol)}
        onPick={sellPercent}
        onCancel={() => setPicking(false)}
      />
    </SafeAreaView>
  )
}

const makeStyles = ({ colors, typography }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
    },
    grow: { flex: 1, minWidth: 0 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { ...typography.display, fontSize: 28, flexShrink: 1 },
    subtitle: { ...typography.muted, fontSize: 13, marginTop: 2 },
    scroll: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: 10 },
    priceRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingTop: 4 },
    price: { ...typography.display, fontSize: 30 },
    trend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    trendText: { fontFamily: fonts.uiSemiBold, color: colors.muted },
    chartWrap: { gap: spacing.sm },
    block: { backgroundColor: colors.surface, borderRadius: radii.md, padding: 14, gap: 6 },
    sinceCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    status: { ...typography.display, fontSize: 24 },
    eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrow: { ...typography.eyebrow },
    promptBody: { fontFamily: fonts.ui, color: colors.text, fontSize: 16, lineHeight: 22 },
    monoBody: { fontFamily: fonts.mono, fontSize: 13 },
    axis: { ...typography.muted, fontSize: 12, textAlign: 'center' },
    tradesLine: { fontFamily: fonts.uiSemiBold, fontSize: 16, lineHeight: 22 },
    tradesSep: { color: colors.muted },
    tradesBar: {
      flexDirection: 'row',
      height: 6,
      borderRadius: 3,
      overflow: 'hidden',
      backgroundColor: colors.surface2,
      marginTop: 2,
    },
    tradesDetail: { ...typography.muted, fontSize: 13 },
    skeleton: { height: 24, borderRadius: radii.sm, backgroundColor: colors.surface2 },
    errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    retry: {
      borderWidth: 1,
      borderColor: colors.brand,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    retryText: { color: colors.brand, fontFamily: fonts.uiBold },
    dim: { ...typography.muted },
    text: { ...typography.body },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 28 },
    when: { width: 64 },
    mono: { ...typography.mono },
    label: { color: colors.crush, fontFamily: fonts.uiBold, fontSize: 12, flex: 1 },
    rowEnd: { marginLeft: 'auto', color: colors.text, fontFamily: fonts.uiBold, fontSize: 14 },
    side: { fontFamily: fonts.uiBold, fontSize: 13, textTransform: 'uppercase', width: 40 },
    swipeBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 18,
      paddingVertical: 14,
      paddingHorizontal: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      minHeight: 92,
    },
    matchedBar: { gap: 10, padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.line },
    dateRow: { flexDirection: 'row', gap: 10 },
    paper: {
      fontFamily: fonts.uiBold,
      fontSize: 11,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.crush,
      backgroundColor: colors.crushTint,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    posTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 4 },
    posValue: { ...typography.display, fontSize: 30 },
    posPnl: { alignItems: 'flex-end' },
    pnl: { fontFamily: fonts.uiBold, fontSize: 17 },
    pnlPct: { fontFamily: fonts.uiBold, fontSize: 14 },
    posRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
    posStrong: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 14 },
    round: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    roundFill: { backgroundColor: colors.brand },
    pressed: { transform: [{ scale: 0.94 }] },
    off: { opacity: 0.45 },
  })
