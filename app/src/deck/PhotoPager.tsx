import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { copy } from '../copy'
import { type Theme } from '../theme'
import { useThemedStyles } from '../useTheme'

/** Clamped page step (Tinder does not wrap around). */
export const stepPage = (index: number, count: number, delta: -1 | 1) => Math.max(0, Math.min(count - 1, index + delta))

/**
 * Tinder photo pager: tap the left / right half to page; a segment bar on top shows where you are.
 * Only the active page is rendered. The page sits above the tap halves with `pointerEvents="box-none"`, so a
 * page passes taps through unless it opts in: pages set `pointerEvents="none"` on display-only views and
 * keep their own buttons (the GT score "i") touchable without paging.
 */
export function PhotoPager({ pages, photoFirst = false }: { pages: ReactNode[]; photoFirst?: boolean }) {
  const styles = useThemedStyles(makeStyles)

  const [index, setIndex] = useState(0)
  const count = pages.length
  // On the token photo (page 1, when there is one) the segments are white in both themes; other pages sit on the
  // card surface and use the text colour.
  const overPhoto = photoFirst && index === 0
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
            style={[
              styles.segment,
              overPhoto && styles.segmentPhoto,
              i === index && (overPhoto ? styles.segmentPhotoOn : styles.segmentOn),
            ]}
          />
        ))}
      </View>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1 },
    page: { ...(StyleSheet.absoluteFill as object) },
    halves: { ...(StyleSheet.absoluteFill as object), flexDirection: 'row' },
    half: { flex: 1 },
    segments: { position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', gap: 4 },
    // Off the photo: text colour at 25% (readable on the card surface in both themes).
    segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.text, opacity: 0.25 },
    segmentOn: { opacity: 1 },
    segmentPhoto: { backgroundColor: colors.photoSegment, opacity: 1 },
    segmentPhotoOn: { backgroundColor: colors.photoSegmentOn },
  })
