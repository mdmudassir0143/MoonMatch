import type { ChatMessage, Network, TokenCard } from '@moonmatch/shared'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api, ApiError } from '../../src/api'
import { Attribution } from '../../src/components/Attribution'
import { Avatar } from '../../src/components/Avatar'
import { Button } from '../../src/components/Button'
import { CrossModeBanner } from '../../src/components/CrossModeBanner'
import { Icon } from '../../src/components/Icon'
import { copy, relationshipStatus } from '../../src/copy'
import { getCachedCard } from '../../src/deck/cardCache'
import { formatSincePct } from '../../src/deck/format'
import { solscanUrl } from '../../src/deck/matchOverlayStore'
import { chattedStore } from '../../src/matches/chattedStore'
import { profileHref, viewNetworkOf } from '../../src/matches/links'
import { useMatches } from '../../src/matches/matchesStore'
import { useNetworkMatches } from '../../src/matches/useNetworkMatches'
import { changeSinceMatch, formatMatchDate } from '../../src/matches/relationship'
import { useStore } from '../../src/state/store'
import { fonts, radii, spacing, type Theme } from '../../src/theme'
import { useTheme, useThemedStyles } from '../../src/useTheme'

const SUGGESTIONS = ['Why are you pumping?', 'Who holds you?', 'Any red flags?']
const MAX_CONTEXT = 10
const LIMIT_MSG = "You've chatted enough for today, come back tomorrow"
const TONGUE_TIED = "I'm tongue-tied right now, try again in a bit"

type Problem = 'limit' | 'unavailable' | null

/**
 * 'checking' while /matches loads; 'open' when matched (or when matches could not be checked: the Worker
 * gates); 'read_only' when the chat was opened for the other mode's match (no composer until switching).
 */
type Gate = 'checking' | 'open' | 'not_matched' | 'read_only'

function useChatGate(mint: string, viewNetwork: Network) {
  const network = useStore((s) => s.network)
  const readOnly = viewNetwork !== network
  const other = useNetworkMatches(viewNetwork, { enabled: readOnly })
  const storeEntry = useMatches((s) => (s.network === network ? s.byMint[mint] : undefined))
  const loaded = useMatches((s) => s.network === network)
  // The check that last finished; a new network (or retry) is 'checking' until its own check settles.
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const key = network
    useMatches
      .getState()
      .ensureLoaded(network)
      .finally(() => live && setCheckedFor(key))
    return () => {
      live = false
    }
  }, [network])
  if (readOnly) {
    const entry = other.items.find((e) => e.mint === mint)
    return { gate: (other.status === 'loading' ? 'checking' : 'read_only') as Gate, entry }
  }
  const entry = storeEntry
  const gate: Gate = entry ? 'open' : loaded ? 'not_matched' : checkedFor !== network ? 'checking' : 'open'
  return { gate, entry }
}

export default function ChatScreen() {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const params = useLocalSearchParams<{ mint: string; network?: string; from?: string }>()
  const mint = params.mint
  const storeNetwork = useStore((s) => s.network)
  const viewNetwork = viewNetworkOf(params.network, storeNetwork)
  const { gate, entry } = useChatGate(mint, viewNetwork)
  const [forbidden, setForbidden] = useState(false)
  const [card, setCard] = useState<TokenCard | null>(() => getCachedCard(mint) ?? null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [problem, setProblem] = useState<Problem>(null)
  const scroll = useRef<ScrollViewInstance>(null)
  const iterator = useRef<AsyncGenerator<string> | null>(null)
  const stopped = useRef(false)
  const busy = useRef(false)
  const stopResolve = useRef<(() => void) | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      iterator.current?.return?.(undefined).catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (card) return
    api
      .token(mint)
      .then((c) => mounted.current && setCard(c))
      .catch(() => {})
  }, [card, mint])

  /** Streams a reply for `history` (which ends in a user message) into a fresh assistant bubble. */
  const run = useCallback(
    async (history: ChatMessage[]) => {
      if (busy.current) return
      busy.current = true
      setProblem(null)
      setStreaming(true)
      stopped.current = false
      const stopSignal = new Promise<'stop'>((resolve) => (stopResolve.current = () => resolve('stop')))
      setMessages([...history, { role: 'assistant', content: '' }])
      let acc = ''
      let failed = false
      try {
        const it = api.chat(mint, history.slice(-MAX_CONTEXT)) as AsyncGenerator<string>
        iterator.current = it
        for (;;) {
          const step = await Promise.race([it.next(), stopSignal])
          if (step === 'stop' || !mounted.current || stopped.current) break
          if (step.done) break
          // Counts as a conversation (Matches: "Messages", not "New matches") once the token answers.
          if (acc === '') void chattedStore.mark(mint)
          acc += step.value
          const text = acc
          setMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: text }])
        }
      } catch (e) {
        failed = true
        if (mounted.current) {
          if (e instanceof ApiError && e.status === 403 && e.code === 'not_matched') setForbidden(true)
          else setProblem(e instanceof ApiError && e.code === 'chat_limit' ? 'limit' : 'unavailable')
        }
      } finally {
        iterator.current = null
        stopResolve.current = null
        busy.current = false
        if (mounted.current) {
          setStreaming(false)
          // An errored stream drops its partial bubble so Retry re-runs from the last user message;
          // a user Stop keeps the partial text. An empty bubble is always dropped.
          setMessages((prev) => {
            const last = prev[prev.length - 1]
            if (last && last.role === 'assistant' && (failed || last.content === '')) return prev.slice(0, -1)
            return prev
          })
        }
      }
    },
    [mint],
  )

  const send = useCallback(
    (text: string) => {
      const t = text.trim()
      if (!t || streaming || busy.current || problem === 'limit' || gate === 'read_only') return
      setInput('')
      void run([...messages, { role: 'user', content: t }])
    },
    [messages, streaming, problem, gate, run],
  )

  const retry = useCallback(() => {
    if (streaming || busy.current) return
    const last = messages[messages.length - 1]
    if (last?.role === 'user') void run(messages)
  }, [messages, streaming, run])

  const stop = useCallback(() => {
    stopped.current = true
    stopResolve.current?.()
    iterator.current?.return?.(undefined).catch(() => {})
  }, [])

  const noUserYet = !messages.some((m) => m.role === 'user')
  const limited = problem === 'limit'
  const symbol = card?.symbol ?? entry?.symbol ?? 'Token'
  const since = entry ? changeSinceMatch(entry.entryPriceUsd, card?.priceUsd ?? entry.currentPriceUsd) : null
  const status = relationshipStatus(since)
  const statusColor = since === null ? colors.muted : since < 0 ? colors.down : colors.up
  const blocked = forbidden || gate === 'not_matched'
  const readOnly = gate === 'read_only'

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back" accessibilityRole="button">
        <Icon name="caret-left" size={24} />
      </Pressable>
      <Avatar name={symbol} uri={card?.imageUrl ?? entry?.imageUrl} size={40} ring />
      <View style={styles.grow}>
        <Text style={styles.title} numberOfLines={1}>
          {symbol}
        </Text>
        {entry && !blocked ? (
          <View style={styles.statusRow}>
            {status ? <Text style={[styles.status, { color: statusColor }]}>{status}</Text> : null}
            {since !== null ? (
              <>
                <Text style={[styles.status, { color: statusColor }]}>·</Text>
                <Icon name={since < 0 ? 'trend-down' : 'trend-up'} size={14} color={statusColor} />
                <Text style={[styles.status, { color: statusColor }]}>{formatSincePct(since, { unsigned: true })}</Text>
              </>
            ) : (
              <Text style={styles.status}>n/a</Text>
            )}
          </View>
        ) : null}
      </View>
      <Pressable
        onPress={() =>
          // Opened from this match's profile: step back to it rather than stacking another profile.
          params.from === 'profile' ? router.back() : router.navigate(profileHref(mint, viewNetwork, 'chat') as never)
        }
        hitSlop={10}
        accessibilityLabel={copy.openProfile(symbol)}
        accessibilityRole="button"
      >
        <Icon name="info" size={22} color={colors.muted} />
      </Pressable>
    </View>
  )

  if (blocked) {
    return (
      <SafeAreaView style={styles.root}>
        {header}
        <View style={styles.gate}>
          <Icon name="lock-simple" size={40} color={colors.muted} />
          <Text style={styles.gateTitle}>{copy.matchFirst}</Text>
          <Text style={styles.gateBody}>{copy.matchFirstBody(symbol)}</Text>
          <Button
            label={copy.backToProfile}
            variant="secondary"
            onPress={() =>
              params.from === 'profile' ? router.back() : router.replace(profileHref(mint, viewNetwork) as never)
            }
            style={styles.gateButton}
          />
        </View>
      </SafeAreaView>
    )
  }

  if (gate === 'checking') {
    return (
      <SafeAreaView style={styles.root}>
        {header}
        <View style={styles.gate}>
          <ActivityIndicator color={colors.brand} />
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.root}>
      {header}

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {entry ? (
            <View style={styles.matchedOn}>
              <Text style={styles.matchedOnText}>{copy.matchedOn(formatMatchDate(entry.swipedAt))}</Text>
              <Text style={styles.matchedOnText}> · </Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={copy.solscanLink}
                hitSlop={8}
                onPress={() => {
                  Linking.openURL(solscanUrl(entry)).catch(() => {})
                }}
              >
                <View style={styles.linkRow}>
                  <Text style={[styles.matchedOnText, styles.link]}>{copy.solscanLink}</Text>
                  <Icon name="arrow-square-out" size={12} color={colors.muted} />
                </View>
              </Pressable>
            </View>
          ) : null}
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <View key={i} style={[styles.bubble, styles.userBubble]}>
                <Text style={styles.userText}>{m.content}</Text>
              </View>
            ) : m.content === '' ? (
              <View key={i} style={[styles.bubble, styles.botBubble]}>
                <Text testID="typing" style={styles.botText}>
                  …
                </Text>
              </View>
            ) : (
              <View key={i} style={styles.botWrap}>
                <View style={[styles.bubble, styles.botBubble]}>
                  <Text style={styles.botText}>{m.content}</Text>
                </View>
                <Attribution align="start" style={styles.attr} />
              </View>
            ),
          )}
          {limited ? <Text style={styles.notice}>{LIMIT_MSG}</Text> : null}
          {problem === 'unavailable' ? (
            <View style={styles.noticeBox}>
              <Text style={styles.notice}>{TONGUE_TIED}</Text>
              <Pressable onPress={retry} style={styles.retry}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        {noUserYet && !readOnly ? (
          <View style={styles.chips}>
            {SUGGESTIONS.map((s) => (
              <Pressable key={s} style={styles.chip} onPress={() => send(s)} accessibilityRole="button">
                <Text style={styles.chipText}>{s}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {readOnly ? (
          <CrossModeBanner network={viewNetwork} />
        ) : (
          <View style={styles.inputRow}>
            <TextInput
              testID="chat-input"
              style={styles.input}
              value={input}
              onChangeText={setInput}
              editable={!streaming && !limited}
              placeholder={copy.messagePlaceholder(symbol)}
              placeholderTextColor={colors.muted}
              onSubmitEditing={() => send(input)}
              returnKeyType="send"
            />
            {streaming ? (
              <Pressable
                style={[styles.send, styles.stop]}
                onPress={stop}
                accessibilityRole="button"
                accessibilityLabel="Stop"
              >
                <Icon name="x" size={20} color={colors.text} />
              </Pressable>
            ) : (
              <Pressable
                style={[styles.send, limited && styles.sendOff]}
                onPress={() => send(input)}
                disabled={limited}
                accessibilityRole="button"
                accessibilityLabel="Send"
                accessibilityState={{ disabled: limited }}
              >
                <Icon name="paper-plane-right" size={20} color={colors.onBrand} />
              </Pressable>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    flex: { flex: 1 },
    grow: { flex: 1, minWidth: 0 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    title: { color: colors.text, fontFamily: fonts.uiBold, fontSize: 17 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    status: { color: colors.muted, fontFamily: fonts.uiSemiBold, fontSize: 13 },
    matchedOn: { flexDirection: 'row', justifyContent: 'center', paddingBottom: spacing.sm },
    matchedOnText: { color: colors.muted, fontFamily: fonts.ui, fontSize: 12 },
    link: { fontFamily: fonts.uiSemiBold },
    linkRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    list: { padding: spacing.md, gap: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
    chip: { backgroundColor: colors.surface2, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
    chipText: { color: colors.text, fontFamily: fonts.uiSemiBold, fontSize: 13 },
    bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
    userBubble: { alignSelf: 'flex-end', backgroundColor: colors.bubble, borderBottomRightRadius: 5 },
    userText: { color: colors.onBrand, fontFamily: fonts.ui, fontSize: 15, lineHeight: 21 },
    botWrap: { alignSelf: 'flex-start', maxWidth: '100%' },
    botBubble: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderBottomLeftRadius: 5 },
    botText: { color: colors.text, fontFamily: fonts.ui, fontSize: 15, lineHeight: 21 },
    attr: { paddingVertical: 4, paddingLeft: 4 },
    noticeBox: { gap: spacing.sm },
    notice: { color: colors.down, fontFamily: fonts.uiBold, fontSize: 14 },
    retry: {
      alignSelf: 'flex-start',
      borderWidth: 1,
      borderColor: colors.down,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    retryText: { color: colors.down, fontFamily: fonts.uiBold },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    input: {
      flex: 1,
      backgroundColor: colors.surface,
      color: colors.text,
      fontFamily: fonts.ui,
      fontSize: 15,
      borderRadius: radii.pill,
      paddingHorizontal: 16,
      height: 46,
    },
    send: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendOff: { opacity: 0.4 },
    stop: { backgroundColor: colors.surface2 },
    gate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: 12 },
    gateTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 28 },
    gateBody: { color: colors.muted, fontFamily: fonts.ui, fontSize: 15, textAlign: 'center', lineHeight: 21 },
    gateButton: { alignSelf: 'stretch', marginTop: spacing.sm },
  })
