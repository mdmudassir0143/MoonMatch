import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { copyAddress } from '../components/clipboard'
import { Icon, type IconName } from '../components/Icon'
import { copy } from '../copy'
import { colors, fonts, radii, spacing } from '../theme'
import type { AdmirersDetail, FlagsDetail, Prompt, SmartDetail } from './prompts'

/** Admirers listed before "Show all". */
export const ADMIRERS_PREVIEW = 5
const CARD_RADIUS = 16
/** Smallest visible bar for a non-zero share (bars are scaled against 100%). */
const MIN_BAR = 4

export type SectionStatus = 'loading' | 'ready' | 'error'

function Card({
  testID,
  accent,
  icon,
  iconColor,
  title,
  right,
  children,
}: {
  testID: string
  accent?: string
  icon: IconName
  iconColor: string
  title: string
  right?: ReactNode
  children: ReactNode
}) {
  return (
    <View testID={testID} style={[styles.card, accent ? { borderLeftWidth: 3, borderLeftColor: accent } : null]}>
      <View style={styles.header}>
        <Icon name={icon} size={16} color={iconColor} />
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  )
}

function Line({ icon, color, text, muted }: { icon: IconName; color: string; text: string; muted?: boolean }) {
  return (
    <View style={styles.line}>
      <Icon name={icon} size={16} color={color} style={styles.lineIcon} />
      <Text style={[styles.body, muted && styles.mutedBody]}>{text}</Text>
    </View>
  )
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <View style={styles.rows} testID="prompt-skeleton">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.skeleton, { width: i === rows - 1 ? '60%' : '100%' }]} />
      ))}
    </View>
  )
}

function Retry({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <View style={styles.errorRow}>
      <Text style={[styles.body, styles.mutedBody]}>{`Couldn't load ${what}`}</Text>
      <Pressable onPress={onRetry} style={styles.retry} accessibilityRole="button" accessibilityLabel={`Retry ${what}`}>
        <Text style={styles.retryText}>Retry</Text>
      </Pressable>
    </View>
  )
}

export function RedFlagsCard({ prompt }: { prompt: Prompt }) {
  const d = prompt.detail as FlagsDetail
  const n = d.items.length
  return (
    <Card
      testID="prompt-red"
      accent={colors.down}
      icon="flag"
      iconColor={colors.down}
      title={prompt.title}
      right={
        n > 0 ? (
          <View style={styles.count} accessibilityLabel={copy.prompts.flagCount(n, 'red')}>
            <Text style={[styles.countText, { color: colors.down }]}>{n}</Text>
          </View>
        ) : null
      }
    >
      <View style={styles.rows}>
        {n > 0 ? (
          d.items.map((label, i) => <Line key={`${label}-${i}`} icon="flag" color={colors.down} text={label} />)
        ) : (
          <Line icon="shield-check" color={colors.muted} text={copy.prompts.noRedFlags} muted />
        )}
      </View>
    </Card>
  )
}

export function GreenFlagsCard({ prompt }: { prompt: Prompt }) {
  const d = prompt.detail as FlagsDetail
  return (
    <Card
      testID="prompt-green"
      accent={colors.up}
      icon="shield-check"
      iconColor={colors.up}
      title={prompt.title}
      right={
        d.gtScore !== null ? (
          <View style={styles.pill} testID="gt-pill">
            <Text style={[styles.pillText, { color: colors.up }]}>{copy.prompts.gtPill(d.gtScore)}</Text>
          </View>
        ) : null
      }
    >
      {d.items.length > 0 ? (
        <View style={styles.rows}>
          {d.items.map((label, i) => (
            <Line key={`${label}-${i}`} icon="check" color={colors.up} text={label} />
          ))}
        </View>
      ) : d.gtScore === null ? (
        <Line icon="hourglass" color={colors.muted} text={copy.prompts.noGreenFlags} muted />
      ) : null}
    </Card>
  )
}

const VERDICT_FILL: Record<SmartDetail['verdict'], { bg: string; fg: string }> = {
  in: { bg: colors.up, fg: colors.ink },
  split: { bg: colors.warn, fg: colors.ink },
  exited: { bg: colors.down, fg: colors.ink },
  unknown: { bg: colors.surface2, fg: colors.muted },
}

export function SmartMoneyCard({ prompt, loading }: { prompt: Prompt; loading: boolean }) {
  const d = prompt.detail as SmartDetail
  const fill = VERDICT_FILL[d.verdict]
  return (
    <Card testID="prompt-smart" icon="brain" iconColor={colors.crush} title={prompt.title}>
      {loading ? (
        <Skeleton rows={2} />
      ) : (
        <View style={styles.rows}>
          <View style={styles.verdictRow}>
            <View style={[styles.verdict, { backgroundColor: fill.bg }]} testID={`verdict-${d.verdict}`}>
              <Text style={[styles.verdictText, { color: fill.fg }]}>{d.pill}</Text>
            </View>
            {d.dots ? (
              <View
                style={styles.dots}
                testID="smart-dots"
                accessibilityLabel={copy.prompts.stillHolding(d.dots.in, d.dots.total)}
              >
                {Array.from({ length: d.dots.total }, (_, i) => (
                  <View
                    key={i}
                    testID={i < d.dots!.in ? 'dot-in' : 'dot-out'}
                    style={[styles.dot, { backgroundColor: i < d.dots!.in ? colors.up : colors.down }]}
                  />
                ))}
              </View>
            ) : null}
          </View>
          <Text style={styles.body}>{d.line}</Text>
        </View>
      )}
    </Card>
  )
}

export function AdmirersCard({
  prompt,
  title,
  status,
  onRetry,
}: {
  prompt: Prompt
  title: string
  status: SectionStatus
  onRetry: () => void
}) {
  const d = prompt.detail as AdmirersDetail
  const [all, setAll] = useState(false)
  const rows = all ? d.rows : d.rows.slice(0, ADMIRERS_PREVIEW)
  let body: ReactNode
  if (status === 'error' && d.rows.length === 0) body = <Retry what="admirers" onRetry={onRetry} />
  else if (status === 'loading' && d.rows.length === 0) body = <Skeleton rows={3} />
  else if (d.rows.length === 0) body = <Text style={[styles.body, styles.mutedBody]}>{copy.prompts.notPublic}</Text>
  else
    body = (
      <View style={styles.rows}>
        {rows.map((r) => (
          <View key={`${r.address}-${r.rank}`} style={styles.admirer} testID={`admirer-${r.rank}`}>
            <Text style={styles.rank}>{r.rank}</Text>
            <Pressable
              onPress={() => copyAddress(r.address)}
              accessibilityRole="button"
              accessibilityLabel={copy.prompts.copyAdmirer(r.rank, r.short)}
              hitSlop={8}
              style={styles.who}
            >
              <Text style={styles.mono}>{r.short}</Text>
              {r.label ? (
                <View style={styles.chip}>
                  <Text style={styles.chipText} numberOfLines={1}>
                    {r.label}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <View style={styles.track}>
              <View
                testID={`admirer-bar-${r.rank}`}
                style={[styles.fill, { width: `${r.share * 100}%`, minWidth: r.share > 0 ? MIN_BAR : 0 }]}
              />
            </View>
            <Text style={styles.pct}>{r.pctText}</Text>
          </View>
        ))}
        {d.rows.length > ADMIRERS_PREVIEW ? (
          <Pressable
            onPress={() => setAll((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: all }}
            style={styles.more}
          >
            <Text style={styles.moreText}>{all ? copy.prompts.showLess : copy.prompts.showAll(d.rows.length)}</Text>
          </Pressable>
        ) : null}
      </View>
    )
  return (
    <Card testID="prompt-admirers" icon="users-three" iconColor={colors.crush} title={title}>
      {body}
    </Card>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: CARD_RADIUS,
    padding: spacing.md,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  title: {
    flex: 1,
    fontFamily: fonts.uiSemiBold,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  count: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontFamily: fonts.uiBold, fontSize: 12 },
  pill: {
    height: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontFamily: fonts.uiBold, fontSize: 12 },
  rows: { gap: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  lineIcon: { marginTop: 2 },
  body: { flexShrink: 1, fontFamily: fonts.ui, fontSize: 14, lineHeight: 20, color: colors.text },
  mutedBody: { color: colors.muted },
  skeleton: { height: 16, borderRadius: radii.sm, backgroundColor: colors.surface2 },
  errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  retry: {
    borderWidth: 1,
    borderColor: colors.brand,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  retryText: { color: colors.brand, fontFamily: fonts.uiBold },
  verdictRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  verdict: { height: 32, paddingHorizontal: 12, borderRadius: radii.pill, justifyContent: 'center' },
  verdictText: { fontFamily: fonts.uiBold, fontSize: 14 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  admirer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  rank: { width: 16, fontFamily: fonts.uiSemiBold, fontSize: 12, color: colors.muted, textAlign: 'center' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  mono: { fontFamily: fonts.mono, fontSize: 13, color: colors.text },
  chip: {
    maxWidth: 56,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.surface2,
  },
  chipText: { fontFamily: fonts.uiBold, fontSize: 10, letterSpacing: 0.4, color: colors.crush },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.crush },
  pct: {
    width: 48,
    textAlign: 'right',
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  more: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  moreText: { fontFamily: fonts.uiSemiBold, fontSize: 14, color: colors.crush },
})
