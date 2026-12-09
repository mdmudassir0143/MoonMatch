import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { copy } from '../copy'
import { colors } from '../theme'

/** Clamped page step (Tinder does not wrap around). */
export const stepPage = (index: number, count: number, delta: -1 | 1) => Math.max(0, Math.min(count - 1, index + delta))

/**
 * Tinder photo pager: tap the left / right half to page; a segment bar on top shows where you are.
 * Only the active page is rendered. The page sits above the tap halves with `pointerEvents="box-none"`, so a
 * page passes taps through unless it opts in: pages set `pointerEvents="none"` on display-only views and
 * keep their own buttons (the GT score "i") touchable without paging.
 */
export function PhotoPager({ pages }: { pages: ReactNode[] }) {
  const [index, setIndex] = useState(0)
  const count = pages.length
  return (
    <View style={styles.root}>
      <View style={styles.halves}>
        <Pressable
          style={styles.half}
          accessibilityRole="button"
          accessibilityLabel={copy.pager.previous}
          onPress={() => setIndex((i) => stepPage(i, count, -1))}
        />
        <Pressable
          style={styles.half}
          accessibilityRole="button"
          accessibilityLabel={copy.pager.next}
          onPress={() => setIndex((i) => stepPage(i, count, 1))}
        />
      </View>
      <View style={styles.page} pointerEvents="box-none">
        {pages[index]}
      </View>
      <View style={styles.segments} pointerEvents="none">
        {pages.map((_, i) => (
          <View
            key={i}
            testID={`pager-segment-${i}`}
            accessibilityState={{ selected: i === index }}
            style={[styles.segment, i === index && styles.segmentOn]}
          />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  page: { ...(StyleSheet.absoluteFill as object) },
  halves: { ...(StyleSheet.absoluteFill as object), flexDirection: 'row' },
  half: { flex: 1 },
  segments: { position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(245,245,247,0.3)' },
  segmentOn: { backgroundColor: colors.text },
})
