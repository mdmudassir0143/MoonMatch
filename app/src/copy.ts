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

  // Deck empty states
  deckEmpty: {
    default: 'No more tokens match your dealbreakers',
    pq: 'Only a few quantum-resistant tokens live on Solana. Check back soon.',
  },

  // Welcome
  connectWallet: 'Connect wallet',

  // Pending swipe checklist
  pending: {
    title: (symbol: string) => `Sliding into ${symbol}'s DMs…`,
    checking: 'Checking…',
    toppedUp: 'Practice SOL topped up',
    quoteReady: 'Quote ready',
    confirmInWallet: 'Confirm in your wallet',
    onChain: 'Making it official on-chain',
  },

  // Match screen
  sendMessage: (symbol: string) => `Send ${symbol} a message`,
  likedEachOther: (symbol: string, price: string) => `You and ${symbol} liked each other at ${price}`,
  solscanReceipt: 'Solscan receipt',
  /** Match recorded on-chain but still queued for the backend: chat unlocks once it syncs. */
  syncingMatch: 'Syncing your match…',
  share: 'Share',

  // Deck card
  matched: 'Matched',
  /** Verified seal rule: no red-tone flags and a GeckoTerminal score of 70 or more. */
  verified: 'Verified: no red flags and GT Score 70+',
  likesLeft: (n: number) => `${n} left`,
  openProfile: (symbol: string) => `Open ${symbol} profile`,
  pager: { previous: 'Previous photo', next: 'Next photo' },
  /** The card's four pages (labels shown uppercase). */
  cardPages: {
    price: 'Price · 24h',
    high: 'High',
    low: 'Low',
    volume: 'Volume',
    safety: 'Safety check',
    admirers: 'Admirers',
    holders: 'holders',
    top10: 'Top 10 own',
    rwa: (issuer: string, premiumPct: number) => `Issuer ${issuer} · ${premiumPct}% vs real asset`,
  },
  gtInfo: {
    open: 'What is GT score?',
    title: 'What is GT score?',
    body: "GeckoTerminal's 0 to 100 trust score for a token. It looks at liquidity, how many holders it has, how old it is, how much it trades and whether its info is complete. Higher means more established, not a guarantee.",
    risky: '0 to 39 risky',
    okay: '40 to 69 okay',
    solid: '70+ solid',
    gotIt: 'Got it',
  },
  /** Token profile block: the pool's 24h buys and sells. */
  last24h: 'Last 24h',
  notTradable: 'Not tradable yet',
  /** The deck header's merged mode + likes pill ("Practice · 46"). */
  modePill: (mode: string, likesLeft: number | null) => (likesLeft === null ? mode : `${mode} · ${likesLeft}`),

  // Filters (Dealbreakers) sheet
  filters: {
    title: 'Filters',
    subtitle: 'Dealbreakers: never show me tokens that…',
    close: 'Close filters',
    mint: 'Can still mint more',
    freeze: 'Can freeze my wallet',
    honeypot: 'Look like honeypots',
    minLiquidity: 'Min liquidity',
    maxTop10: 'Max top-10 ownership',
    minAge: 'Min age',
    off: 'Off',
    any: 'Any',
  },

  // Token profile
  messageToken: (symbol: string) => `Message ${symbol}`,
  sinceYouMatched: 'Since you matched',
  prompts: {
    redFlags: 'My red flags',
    greenFlags: 'My green flags',
    smartMoney: "Smart money thinks I'm…",
    topAdmirers: 'My top admirers',
    topAdmirersAre: 'My top admirers are…',
    recentDates: 'Recent dates',
    noRedFlags: 'None that I know of',
    noGreenFlags: 'Nothing to brag about yet',
    gtScore: (n: number) => `GT score ${n}`,
    keeper: (label: string) => `A keeper: ${label}`,
    oldNews: (label: string) => `Old news: ${label}`,
    complicated: (label: string) => `Complicated: ${label}`,
    notSure: 'Not sure yet',
    notPublic: 'Not public yet',
    /** Smart money verdict pill. */
    verdict: { in: 'In', split: 'Split', exited: 'Exited', unknown: 'Not sure' },
    stillHolding: (n: number, total: number) => `${n} of ${total} top trader${total === 1 ? '' : 's'} still holding`,
    gtPill: (n: number) => `GT ${n}`,
    flagCount: (n: number, kind: string) => `${n} ${kind} flag${n === 1 ? '' : 's'}`,
    showAll: (n: number) => `Show all ${n}`,
    showLess: 'Show less',
    copyAdmirer: (rank: number, short: string) => `Copy address of admirer ${rank}, ${short}`,
  },
  addressCopied: 'Address copied',
  copyFailed: "Couldn't copy the address",
  matchedAgo: (ago: string, mode: string) => `Matched ${ago} · ${mode}`,
  bornAgo: (name: string, age: string) => `${name} · born ${age} ago`,

  // Break up
  breakUpTitle: (symbol: string) => `Break up with ${symbol}?`,
  breakUpBody: "It'll disappear from your matches. Your on-chain like stays as history.",
  brokeUp: (symbol: string) => `You broke up with ${symbol}`,
  breakUpFailed: "Couldn't break up right now, try again",
  sellHowMuch: (symbol: string) => `Break up with ${symbol}: sell how much?`,
  cancel: 'Cancel',

  // Re-match
  rematchUnavailable: "Couldn't reach Solana, try again",

  // Toasts
  toasts: {
    alreadyMatched: 'Already matched',
    outOfSwipes: "You're out of right swipes today",
    sold: 'Sold',
  },

  // Share card
  shareCard: {
    match: "It's a Match",
    dating: (pct: number) => `Still dating, ${pct}%`,
    breakup: (pct: number) => `We broke up (${pct}%)`,
    taste: (score: number) => `Taste Score ${score}%`,
    close: 'Close',
    share: 'Share',
  },

  // A match opened from the other mode (e.g. a Real Ghosted alert while in Practice): read-only
  crossMode: {
    banner: (mode: string) => `This match is in ${mode} mode`,
    switchTo: (mode: string) => `Switch to ${mode}`,
  },

  // Chat
  matchedOn: (date: string) => `You matched on ${date}`,
  solscanLink: 'Solscan',
  matchFirst: 'Match first',
  matchFirstBody: (symbol: string) => `Like ${symbol} and match before you slide into the DMs.`,
  backToProfile: 'Back to profile',
  messagePlaceholder: (symbol: string) => `Message ${symbol}…`,

  // Modes
  practice: 'Practice',
  real: 'Real',

  // Top Picks tab
  picks: {
    subtitle: (n: number, hours: number) => `Today's ${n} best-looking dates · refreshes in ${hours}h`,
    empty: 'No picks yet. Check back soon',
    error: "Couldn't load Top Picks",
    retry: 'Retry Top Picks',
    trendingEmpty: 'No crushes yet today',
    trendingError: "Couldn't load Trending crushes",
    trendingRetry: 'Retry Trending crushes',
    /** Distinct wallets that liked the token in the last 24h. */
    admirersToday: (n: number) => `${n} admirer${n === 1 ? '' : 's'} today`,
    tryAgain: 'Try again',
  },

  // Matches tab
  matchesTab: {
    title: 'Matches',
    empty: 'No matches yet. Swipe right on something you like',
    sayHi: "Say hi to a match. It'll show up here",
    error: "Couldn't load matches",
    unrealized: 'Unrealized',
    realized: 'Realized',
    shareLabel: (symbol: string) => `Share ${symbol}`,
    breakUpLabel: (symbol: string) => `Break up with ${symbol}`,
  },

  // Hall of Flames tab
  flames: {
    allDecks: 'All',
    you: 'You',
    hitLine: (hit: number, picks: number) => `${hit}% hit · ${picks} date${picks === 1 ? '' : 's'}`,
    error: "Couldn't load the Hall of Flames",
    joinHint: (n: number) => `Make ${n} picks to get on the board`,
    /** Dates sheet header: "68% hit · 31 dates · +142%". */
    statsLine: (hit: number, picks: number, score: string) =>
      `${hit}% hit · ${picks} date${picks === 1 ? '' : 's'} · ${score}`,
    openDates: (who: string) => `See ${who}'s dates`,
    matchedAgo: (ago: string) => `matched ${ago}`,
    noDates: 'No dates yet',
    datesError: "Couldn't load dates",
    retryDates: 'Retry dates',
    closeDates: 'Close dates',
    copyAddress: 'Copy address',
  },

  // You tab
  you: {
    seeker: 'Seeker',
    skr: 'SKR holder',
    tasteScore: 'Taste score',
    hitRate: 'Hit rate',
    likesLeft: 'Likes left',
    mode: 'Mode',
    filters: 'Filters & dealbreakers',
    spendingLimits: 'Spending limits',
    ghostedAlerts: 'Ghosted alerts',
    disconnect: 'Disconnect',
    copyWallet: 'Copy wallet address',
    joinHint: (n: number) => `Make ${n} picks to join the Hall of Flames`,
    alertsFailed: "Couldn't update Ghosted alerts, try again",
  },

  // Tutorial
  tutorial: {
    next: 'Next',
    skip: 'Skip',
    done: 'Start swiping',
    introTitle: 'Tinder for tokens',
    introBody:
      "Moonmatch shows you new Solana tokens one card at a time. Each card shows the token's price, chart and red flags, using live data from CoinGecko.",
    flagsGreen: 'No mint authority',
    flagsRed: 'Top 10 own 65%',
    swipeTitle: 'Swipe to choose',
    swipeBody:
      'Swipe right to like. Swipe left to pass. Swipe up to crush, a strong like. A like becomes a match you can track and chat with.',
    modesTitle: 'Practice or Real',
    modesBody:
      'Practice is free. Your likes are saved on Solana devnet and no money moves. Real uses your SOL. Every right swipe buys a little of the token.',
  },
} as const
