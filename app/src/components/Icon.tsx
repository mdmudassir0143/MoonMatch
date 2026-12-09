import type { IconProps, IconWeight } from 'phosphor-react-native'
import { useTheme } from '../useTheme'
import { AirplaneTiltIcon } from 'phosphor-react-native/src/icons/AirplaneTilt'
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise'
import { ArrowCounterClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowCounterClockwise'
import { ArrowUUpLeftIcon } from 'phosphor-react-native/src/icons/ArrowUUpLeft'
import { ArrowSquareOutIcon } from 'phosphor-react-native/src/icons/ArrowSquareOut'
import { AtomIcon } from 'phosphor-react-native/src/icons/Atom'
import { BackspaceIcon } from 'phosphor-react-native/src/icons/Backspace'
import { BankIcon } from 'phosphor-react-native/src/icons/Bank'
import { BuildingsIcon } from 'phosphor-react-native/src/icons/Buildings'
import { BellIcon } from 'phosphor-react-native/src/icons/Bell'
import { BrainIcon } from 'phosphor-react-native/src/icons/Brain'
import { CardsIcon } from 'phosphor-react-native/src/icons/Cards'
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft'
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight'
import { ChatCircleDotsIcon } from 'phosphor-react-native/src/icons/ChatCircleDots'
import { ChatsCircleIcon } from 'phosphor-react-native/src/icons/ChatsCircle'
import { CheckIcon } from 'phosphor-react-native/src/icons/Check'
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle'
import { CircleIcon } from 'phosphor-react-native/src/icons/Circle'
import { CircleNotchIcon } from 'phosphor-react-native/src/icons/CircleNotch'
import { CoffeeIcon } from 'phosphor-react-native/src/icons/Coffee'
import { CopyIcon } from 'phosphor-react-native/src/icons/Copy'
import { CrownSimpleIcon } from 'phosphor-react-native/src/icons/CrownSimple'
import { DeviceMobileIcon } from 'phosphor-react-native/src/icons/DeviceMobile'
import { DropIcon } from 'phosphor-react-native/src/icons/Drop'
import { FireIcon } from 'phosphor-react-native/src/icons/Fire'
import { FlagIcon } from 'phosphor-react-native/src/icons/Flag'
import { ForkKnifeIcon } from 'phosphor-react-native/src/icons/ForkKnife'
import { GhostIcon } from 'phosphor-react-native/src/icons/Ghost'
import { HeartIcon } from 'phosphor-react-native/src/icons/Heart'
import { HeartBreakIcon } from 'phosphor-react-native/src/icons/HeartBreak'
import { HourglassIcon } from 'phosphor-react-native/src/icons/Hourglass'
import { InfoIcon } from 'phosphor-react-native/src/icons/Info'
import { LockSimpleIcon } from 'phosphor-react-native/src/icons/LockSimple'
import { PaperPlaneRightIcon } from 'phosphor-react-native/src/icons/PaperPlaneRight'
import { PencilSimpleIcon } from 'phosphor-react-native/src/icons/PencilSimple'
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus'
import { QuestionIcon } from 'phosphor-react-native/src/icons/Question'
import { ReceiptIcon } from 'phosphor-react-native/src/icons/Receipt'
import { RobotIcon } from 'phosphor-react-native/src/icons/Robot'
import { SealCheckIcon } from 'phosphor-react-native/src/icons/SealCheck'
import { ShareNetworkIcon } from 'phosphor-react-native/src/icons/ShareNetwork'
import { ShieldCheckIcon } from 'phosphor-react-native/src/icons/ShieldCheck'
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut'
import { SlidersHorizontalIcon } from 'phosphor-react-native/src/icons/SlidersHorizontal'
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle'
import { StarIcon } from 'phosphor-react-native/src/icons/Star'
import { TrendDownIcon } from 'phosphor-react-native/src/icons/TrendDown'
import { TrendUpIcon } from 'phosphor-react-native/src/icons/TrendUp'
import { UserCircleIcon } from 'phosphor-react-native/src/icons/UserCircle'
import { UsersThreeIcon } from 'phosphor-react-native/src/icons/UsersThree'
import { WalletIcon } from 'phosphor-react-native/src/icons/Wallet'
import { WarningIcon } from 'phosphor-react-native/src/icons/Warning'
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle'
import { XIcon } from 'phosphor-react-native/src/icons/X'
import { XCircleIcon } from 'phosphor-react-native/src/icons/XCircle'
import { GearSixIcon } from 'phosphor-react-native/src/icons/GearSix'
import { MoonIcon } from 'phosphor-react-native/src/icons/Moon'
import { CoinsIcon } from 'phosphor-react-native/src/icons/Coins'
import { GaugeIcon } from 'phosphor-react-native/src/icons/Gauge'
import { FunnelIcon } from 'phosphor-react-native/src/icons/Funnel'
import { DiamondIcon } from 'phosphor-react-native/src/icons/Diamond'
import { UserIcon } from 'phosphor-react-native/src/icons/User'
import type { FC } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

/**
 * Phosphor icons by their kebab-case Phosphor name (as in the mockups, e.g. `crown-simple`).
 * Imported per file so the bundle only carries the icons the app uses; add new ones here.
 */
const ICONS = {
  user: UserIcon,
  diamond: DiamondIcon,
  funnel: FunnelIcon,
  gauge: GaugeIcon,
  coins: CoinsIcon,
  moon: MoonIcon,
  'gear-six': GearSixIcon,
  'airplane-tilt': AirplaneTiltIcon,
  'arrow-clockwise': ArrowClockwiseIcon,
  'arrow-counter-clockwise': ArrowCounterClockwiseIcon,
  'arrow-square-out': ArrowSquareOutIcon,
  'arrow-u-up-left': ArrowUUpLeftIcon,
  atom: AtomIcon,
  backspace: BackspaceIcon,
  bank: BankIcon,
  bell: BellIcon,
  buildings: BuildingsIcon,
  brain: BrainIcon,
  cards: CardsIcon,
  'caret-left': CaretLeftIcon,
  'caret-right': CaretRightIcon,
  'chat-circle-dots': ChatCircleDotsIcon,
  'chats-circle': ChatsCircleIcon,
  check: CheckIcon,
  'check-circle': CheckCircleIcon,
  circle: CircleIcon,
  'circle-notch': CircleNotchIcon,
  coffee: CoffeeIcon,
  copy: CopyIcon,
  'crown-simple': CrownSimpleIcon,
  'device-mobile': DeviceMobileIcon,
  drop: DropIcon,
  fire: FireIcon,
  flag: FlagIcon,
  'fork-knife': ForkKnifeIcon,
  ghost: GhostIcon,
  heart: HeartIcon,
  'heart-break': HeartBreakIcon,
  hourglass: HourglassIcon,
  info: InfoIcon,
  'lock-simple': LockSimpleIcon,
  'paper-plane-right': PaperPlaneRightIcon,
  'pencil-simple': PencilSimpleIcon,
  plus: PlusIcon,
  question: QuestionIcon,
  receipt: ReceiptIcon,
  robot: RobotIcon,
  'seal-check': SealCheckIcon,
  'share-network': ShareNetworkIcon,
  'shield-check': ShieldCheckIcon,
  'sign-out': SignOutIcon,
  'sliders-horizontal': SlidersHorizontalIcon,
  sparkle: SparkleIcon,
  star: StarIcon,
  'trend-down': TrendDownIcon,
  'trend-up': TrendUpIcon,
  'user-circle': UserCircleIcon,
  'users-three': UsersThreeIcon,
  wallet: WalletIcon,
  warning: WarningIcon,
  'warning-circle': WarningCircleIcon,
  x: XIcon,
  'x-circle': XCircleIcon,
} as const satisfies Record<string, FC<IconProps>>

export type IconName = keyof typeof ICONS

export interface Props {
  name: IconName
  size?: number
  color?: string
  /** Phosphor weight; Bold everywhere except the Like heart (`fill`). */
  weight?: IconWeight
  style?: StyleProp<ViewStyle>
  testID?: string
}

/** Defaults to the theme's text colour. */
export function Icon({ name, size = 20, color, weight = 'bold', style, testID }: Props) {
  const { colors } = useTheme()
  const Glyph = ICONS[name]
  return <Glyph size={size} color={color ?? colors.text} weight={weight} style={style} testID={testID} />
}
