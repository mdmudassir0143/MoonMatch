import { Image } from 'expo-image'
import * as Sharing from 'expo-sharing'
import { useRef, type ComponentRef, type Ref } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { captureRef } from 'react-native-view-shot'
import { toast } from '../components/Toast'
import { colors, fontSizes, radii, spacing } from '../theme'
import { useShareStore, type ShareData, type ShareVariant } from './shareStore'

export const SHARE_FOOTER = 'Data by Coingecko API · moonmatch'
export const SHARE_UNAVAILABLE = "Sharing isn't available on this device"

export const shareVariant = (changePct: number): ShareVariant => (changePct >= 0 ? 'dating' : 'breakup')

export function shareTitle(variant: ShareVariant, changePct: number): string {
  const pct = Math.round(changePct)
  switch (variant) {
    case 'match':
      return "It's a Match 💘"
    case 'dating':
      return `Still dating, ${pct}%`
    case 'breakup':
      return `We broke up 💔 (${pct}%)`
  }
}

const accent = (v: ShareVariant) => (v === 'breakup' ? colors.red : colors.green)

export function ShareCard({
  variant,
  data,
  captureRef: viewRef,
}: {
  variant: ShareVariant
  data: ShareData
  captureRef?: Ref<ComponentRef<typeof View>>
}) {
  return (
    <View ref={viewRef} collapsable={false} style={[styles.card, { borderColor: accent(variant) }]}>
      {data.imageUrl ? (
        <Image source={{ uri: data.imageUrl }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.imageFallback]} />
      )}
      <Text style={[styles.title, { color: accent(variant) }]}>{shareTitle(variant, data.changePct)}</Text>
      <Text style={styles.symbol}>${data.symbol}</Text>
      {data.tasteScore !== null ? <Text style={styles.taste}>{`Taste Score ${data.tasteScore}%`}</Text> : null}
      <Text style={styles.footer}>{SHARE_FOOTER}</Text>
    </View>
  )
}

/** Mount once at the root; shows the card for whatever `openShare` queued, with a Share button. */
export function ShareHost() {
  const request = useShareStore((s) => s.request)
  const close = useShareStore((s) => s.close)
  const ref = useRef<ComponentRef<typeof View>>(null)
  if (!request) return null

  const share = async () => {
    try {
      if (!(await Sharing.isAvailableAsync())) {
        toast(SHARE_UNAVAILABLE, 'error')
        return
      }
      const uri = await captureRef(ref, { format: 'png', quality: 1 })
      await Sharing.shareAsync(uri, { mimeType: 'image/png' })
    } catch {
      toast(SHARE_UNAVAILABLE, 'error')
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <ShareCard variant={request.variant} data={request.data} captureRef={ref} />
        <View style={styles.row}>
          <Pressable onPress={close} style={[styles.btn, styles.secondary]}>
            <Text style={styles.secondaryText}>Close</Text>
          </Pressable>
          <Pressable onPress={share} style={[styles.btn, styles.primary]}>
            <Text style={styles.primaryText}>Share</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11,11,18,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  card: {
    width: 300,
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 2,
  },
  image: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.surfaceAlt },
  imageFallback: { borderWidth: 1, borderColor: colors.border },
  title: { fontSize: fontSizes.lg, fontWeight: '900', textAlign: 'center' },
  symbol: { color: colors.text, fontSize: fontSizes.lg, fontWeight: '800' },
  taste: { color: colors.textDim, fontSize: fontSizes.sm },
  footer: { color: colors.textDim, fontSize: 11, paddingTop: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  btn: { borderRadius: radii.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2 },
  primary: { backgroundColor: colors.primary },
  primaryText: { color: colors.primaryText, fontWeight: '800', fontSize: fontSizes.md },
  secondary: { backgroundColor: colors.surfaceAlt },
  secondaryText: { color: colors.text, fontWeight: '700', fontSize: fontSizes.md },
})
