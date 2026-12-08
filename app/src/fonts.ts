import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium'
import { fonts } from './theme'

/** Font files keyed by the family names in `theme.fonts` (only the weights the app uses are bundled). */
export const fontAssets = {
  [fonts.display]: BricolageGrotesque_800ExtraBold,
  [fonts.ui]: Inter_400Regular,
  [fonts.uiMedium]: Inter_500Medium,
  [fonts.uiSemiBold]: Inter_600SemiBold,
  [fonts.uiBold]: Inter_700Bold,
  [fonts.mono]: JetBrainsMono_500Medium,
} as const
