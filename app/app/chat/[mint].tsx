import type { ChatMessage, TokenCard } from '@moonmatch/shared'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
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
import { getCachedCard } from '../../src/deck/cardCache'
import { colors, fontSizes, radii, spacing } from '../../src/theme'

const SUGGESTIONS = ['Why are you pumping?', 'Who holds you?', 'Any red flags?']
const MAX_CONTEXT = 10
const LIMIT_MSG = "You've chatted enough for today, come back tomorrow"
const TONGUE_TIED = "I'm tongue-tied right now, try again in a bit"

type Problem = 'limit' | 'unavailable' | null

export default function ChatScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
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
          acc += step.value
          const text = acc
          setMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: text }])
        }
      } catch (e) {
        failed = true
        if (mounted.current) {
          setProblem(e instanceof ApiError && e.code === 'chat_limit' ? 'limit' : 'unavailable')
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
      if (!t || streaming || busy.current || problem === 'limit') return
      setInput('')
      void run([...messages, { role: 'user', content: t }])
    },
    [messages, streaming, problem, run],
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

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back">
          <Text style={styles.back}>‹</Text>
        </Pressable>
        {card?.imageUrl ? (
          <Image source={{ uri: card.imageUrl }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarText}>{(card?.symbol ?? '?').charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <Text style={styles.title} numberOfLines={1}>
          {card ? `$${card.symbol}` : 'Token'}
        </Text>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {noUserYet ? (
            <View style={styles.chips}>
              {SUGGESTIONS.map((s) => (
                <Pressable key={s} style={styles.chip} onPress={() => send(s)}>
                  <Text style={styles.chipText}>{s}</Text>
                </Pressable>
              ))}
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
              <View key={i} style={[styles.bubble, styles.botBubble]}>
                <Text style={styles.botText}>{m.content}</Text>
                <Attribution />
              </View>
            ),
          )}
          {limited ? <Text style={styles.notice}>{LIMIT_MSG}</Text> : null}
          {problem === 'unavailable' ? (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>{TONGUE_TIED}</Text>
              <Pressable onPress={retry} style={styles.retry}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.inputRow}>
          <TextInput
            testID="chat-input"
            style={styles.input}
            value={input}
            onChangeText={setInput}
            editable={!streaming && !limited}
            placeholder="Ask the token anything"
            placeholderTextColor={colors.textDim}
            onSubmitEditing={() => send(input)}
            returnKeyType="send"
          />
          {streaming ? (
            <Pressable style={[styles.send, styles.stop]} onPress={stop}>
              <Text style={styles.sendText}>Stop</Text>
            </Pressable>
          ) : (
            <Pressable style={[styles.send, limited && styles.sendOff]} onPress={() => send(input)} disabled={limited}>
              <Text style={styles.sendText}>Send</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  back: { color: colors.text, fontSize: 32, lineHeight: 34, paddingRight: spacing.sm },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.text, fontWeight: '900', fontSize: fontSizes.lg },
  title: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '800', flex: 1 },
  list: { padding: spacing.md, gap: spacing.sm },
  chips: { gap: spacing.sm, alignItems: 'flex-start' },
  chip: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipText: { color: colors.text, fontSize: fontSizes.sm, fontWeight: '600' },
  bubble: { maxWidth: '85%', borderRadius: radii.md, padding: spacing.md, gap: spacing.xs },
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  userText: { color: colors.primaryText, fontSize: fontSizes.md },
  botBubble: { alignSelf: 'flex-start', backgroundColor: colors.surface },
  botText: { color: colors.text, fontSize: fontSizes.md },
  notice: { gap: spacing.sm, color: colors.red, fontSize: fontSizes.sm, fontWeight: '700' },
  noticeText: { color: colors.red, fontSize: fontSizes.sm, fontWeight: '700' },
  retry: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  retryText: { color: colors.red, fontWeight: '800' },
  inputRow: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    height: 46,
  },
  send: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  sendOff: { opacity: 0.4 },
  stop: { backgroundColor: colors.red },
  sendText: { color: colors.primaryText, fontWeight: '800' },
})
