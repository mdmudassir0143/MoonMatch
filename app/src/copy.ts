/**
 * Dating vocabulary (spec "Vocabulary" section + approved mockups), verbatim.
 * Screens read their wording from here so the nomenclature stays consistent.
 */

export type RelationshipStatus = 'Still dating' | 'Situationship' | 'Ghosted'

/** Ghosted threshold: a drop of 30% or more since the match. */
export const GHOSTED_PCT = -30

const status = {
  dating: 'Still dating',
  situationship: 'Situationship',
  ghosted: 'Ghosted',
} as const satisfies Record<string, RelationshipStatus>

/** Relationship status from the % change since the match: ≥ 0 Still dating, < 0 Situationship, ≤ −30 Ghosted. */
export function relationshipStatus(changePct: number | null): RelationshipStatus | null {
  if (changePct === null || !Number.isFinite(changePct)) return null
  if (changePct <= GHOSTED_PCT) return status.ghosted
  if (changePct < 0) return status.situationship
  return status.dating
}

export const copy = {
  appName: 'moonmatch',
  pitch: 'Swipe tokens. See the red flags. Match on-chain.',

  // Actions
  pass: 'Pass',
  like: 'Like',
  crush: 'Crush',
  rewind: 'Rewind',
  message: 'Message',
  breakUp: 'Break up',
  keepSwiping: 'Keep swiping',
  showTokens: 'Show tokens',

  // Nouns
  itsAMatch: "It's a Match",
  admirers: 'Admirers',
  dates: 'Dates',
  hallOfFlames: 'Hall of Flames',
  topPicks: 'Top Picks',
  topPicksSubtitle: "Today's best-looking dates",
  trendingCrushes: 'Trending crushes',
  passport: 'Passport',
  dealbreakers: 'Dealbreakers',
  newMatches: 'New matches',
  messages: 'Messages',
  status,

  // Tabs
  tabs: {
    deck: 'Deck',
    picks: 'Top Picks',
    matches: 'Matches',
    hallOfFlames: 'Hall of Flames',
    you: 'You',
  },

  // Stamps while dragging
  stamps: { like: 'LIKE', nope: 'NOPE', crush: 'CRUSH' },

  // Welcome
  connectSeeker: 'Connect with Seeker',
  otherWallet: 'Use another wallet',

  // Pending swipe checklist
  pending: {
    title: (symbol: string) => `Sliding into ${symbol}'s DMs…`,
    toppedUp: 'Practice SOL topped up',
    quoteReady: 'Quote ready',
    confirmInWallet: 'Confirm in your wallet',
    onChain: 'Making it official on-chain',
  },

  // Match screen
  sendMessage: (symbol: string) => `Send ${symbol} a message`,
  likedEachOther: (symbol: string, price: string) => `You and ${symbol} liked each other at ${price}`,
  solscanReceipt: 'Solscan receipt',
  share: 'Share',

  // Token profile
  messageToken: (symbol: string) => `Message ${symbol}`,
  sinceYouMatched: 'Since you matched',
  prompts: {
    redFlags: 'My red flags',
    greenFlags: 'My green flags',
    smartMoney: "Smart money thinks I'm…",
    topAdmirers: 'My top admirers',
    recentDates: 'Recent dates',
  },

  // Modes
  practice: 'Practice',
  real: 'Real',
} as const
