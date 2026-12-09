import { Image } from 'expo-image'
import * as Sharing from 'expo-sharing'
import { useRef, type ComponentRef, type Ref } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { captureRef } from 'react-native-view-shot'
import { Attribution } from '../components/Attribution'
import { Icon, type IconName } from '../components/Icon'
import { toast } from '../components/Toast'
import { copy } from '../copy'
import { fonts, radii, spacing, type Theme, type Palette } from '../theme'
import { useTheme, useThemedStyles } from '../useTheme'
import { useShareStore, type ShareData, type ShareVariant } from './shareStore'

export const SHARE_UNAVAILABLE = "Sharing isn't available on this device"

export const shareVariant = (changePct: number): ShareVariant => (changePct >= 0 ? 'dating' : 'breakup')

export function shareTitle(variant: ShareVariant, changePct: number): string {
  const pct = Math.round(changePct)
  switch (variant) {
    case 'match':
      return copy.shareCard.match
    case 'dating':
      return copy.shareCard.dating(pct)
    case 'breakup':
      return copy.shareCard.breakup(pct)
  }
}

/** Cherry meanings: brand for a match, up for still dating, down for a break-up. */
const accent = (colors: Palette, v: ShareVariant) =>
  v === 'breakup' ? colors.down : v === 'match' ? colors.brand : colors.up
const glyph: Record<ShareVariant, IconName> = { match: 'heart', dating: 'trend-up', breakup: 'heart-break' }

/** The captured card: theme fonts and colours, with the official CoinGecko attribution inside the image. */
export function ShareCard({
  variant,
  data,
  captureRef: viewRef,
}: {
  variant: ShareVariant
  data: ShareData
  captureRef?: Ref<ComponentRef<typeof View>>
}) {
  const { colors } = useTheme()
  const styles = useThemedStyles(makeStyles)

  const tint = accent(colors, variant)
  return (
    <View ref={viewRef} collapsable={false} style={[styles.card, { borderColor: tint }]}>
      <Text style={styles.brand}>{copy.appName}</Text>
      {data.imageUrl ? (
        <Image source={{ uri: data.imageUrl }} style={[styles.image, { borderColor: tint }]} />
      ) : (
        <View style={[styles.image, styles.imageFallback, { borderColor: tint }]} />
      )}
      <View style={styles.titleRow}>
        <Icon name={glyph[variant]} size={22} color={tint} weight="fill" />
        <Text style={[styles.title, { color: tint }]}>{shareTitle(variant, data.changePct)}</Text>
      </View>
      <Text style={styles.symbol}>${data.symbol}</Text>
      {data.tasteScore !== null ? <Text style={styles.taste}>{copy.shareCard.taste(data.tasteScore)}</Text> : null}
      <Attribution style={styles.attr} />
    </View>
  )
}

/** Mount once at the root; shows the card for whatever `openShare` queued, with a Share button. */
export function ShareHost() {
  const styles = useThemedStyles(makeStyles)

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
            <Text style={styles.secondaryText}>{copy.shareCard.close}</Text>
          </Pressable>
          <Pressable onPress={share} style={[styles.btn, styles.primary]}>
            <Text style={styles.primaryText}>{copy.shareCard.share}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.scrimStrong,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
    },
    card: {
      width: 300,
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      borderRadius: radii.lg,
      backgroundColor: colors.ink,
      borderWidth: 2,
    },
    brand: { fontFamily: fonts.display, color: colors.brand, fontSize: 18, letterSpacing: -0.4 },
    image: { width: 120, height: 120, borderRadius: 60, borderWidth: 3, backgroundColor: colors.surface2 },
    imageFallback: { backgroundColor: colors.surface },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: spacing.xs },
    title: { fontFamily: fonts.display, fontSize: 24, letterSpacing: -0.5, textAlign: 'center', flexShrink: 1 },
    symbol: { fontFamily: fonts.display, color: colors.text, fontSize: 20, letterSpacing: -0.3 },
    taste: { fontFamily: fonts.uiSemiBold, color: colors.muted, fontSize: 14 },
    attr: { paddingTop: spacing.sm },
    row: { flexDirection: 'row', gap: spacing.sm },
    btn: { borderRadius: radii.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2 },
    primary: { backgroundColor: colors.brand },
    primaryText: { fontFamily: fonts.uiBold, color: colors.onBrand, fontSize: 16 },
    secondary: { backgroundColor: colors.surface2 },
    secondaryText: { fontFamily: fonts.uiBold, color: colors.text, fontSize: 16 },
  })
