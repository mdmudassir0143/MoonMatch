/**
 * Dating vocabulary (spec "Vocabulary" section + approved mockups), verbatim.
 * Screens read their wording from here so the nomenclature stays consistent.
 */

import { PRACTICE, SPEND_LIMITS, type Network, type Tier } from '@moonmatch/shared'
import { formatSignedPct, formatSignedUsd, formatTierUsd, formatUsd, formatWholeUsd } from './dates/money'

export type RelationshipStatus = 'Still dating' | 'Situationship' | 'Ghosted'

/** Tier names on the "How serious are you?" sheet. */
const TIER_NAMES: Record<Tier, string> = {
  coffee: 'Coffee',
  dinner: 'Dinner',
  weekend: 'Weekend away',
  custom: 'Custom',
}
/** "Dinner with PAXG" (confirm sheet title). */
const TIER_TITLE: Record<Tier, string> = {
  coffee: 'Coffee',
  dinner: 'Dinner',
  weekend: 'Weekend away',
  custom: 'A date',
}
/** "You're having dinner with PAXG". */
const TIER_HAVING: Record<Tier, string> = {
  coffee: 'coffee',
  dinner: 'dinner',
  weekend: 'a weekend away',
  custom: 'a date',
}
/** "Flirt dinner with PAXG", "Flirt dinner · 2 days ago". */
const TIER_PRACTICE: Record<Tier, string> = {
  coffee: 'coffee',
  dinner: 'dinner',
  weekend: 'weekend away',
  custom: 'date',
}
/** Commit profile line: "Dinner date · 2 days ago". */
const TIER_DATE: Record<Tier, string> = {
  coffee: 'Coffee date',
  dinner: 'Dinner date',
  weekend: 'Weekend away',
  custom: 'Custom date',
}
/** Dating list: "PAXG · Dinner", "arc · Weekend". */
const TIER_SHORT: Record<Tier, string> = { coffee: 'Coffee', dinner: 'Dinner', weekend: 'Weekend', custom: 'Custom' }
/** "Getting ready for dinner…". */
const TIER_READY: Record<Tier, string> = {
  coffee: 'coffee',
  dinner: 'dinner',
  weekend: 'the weekend',
  custom: 'your date',
}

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
  /** Matches tab section of the matches you are chatting with. */
  datingSection: 'Dating',
  status,

  // Tabs
  tabs: {
    deck: 'Deck',
    picks: 'Top Picks',
    matches: 'Matches',
    hallOfFlames: 'Hall of Flames',
    me: 'Me',
  },

  // Stamps while dragging: right = a date, left = pass, up = Crush
  stamps: { date: 'DATE', nope: 'NOPE', crush: 'CRUSH' },

  // Deck empty states
  deckEmpty: {
    default: 'No more tokens match your dealbreakers',
    pq: 'Only a few quantum-resistant tokens live on Solana. Check back soon.',
  },

  // Welcome
  connectWallet: 'Connect wallet',

  // Pending swipe checklist (per the date-flow mockups)
  pending: {
    title: (symbol: string) => `Sliding into ${symbol}'s DMs…`,
    gettingReady: (tier: Tier) => `Getting ready for ${TIER_READY[tier]}…`,
    checking: 'Checking…',
    toppedUp: 'Free SOL topped up',
    quoteReady: 'Quote ready',
    approvedInWallet: 'Approved in wallet',
    signedInWallet: 'Signed in wallet',
    openingPosition: 'Opening your position',
    savingOnDevnet: 'Saving your date on devnet',
  },

  // Going on a date: tiers, confirm, It's a date, positions, date fund
  dating: {
    tierNames: TIER_NAMES,
    sheetTitle: 'How serious are you?',
    pickWith: (symbol: string) => `Pick a date with ${symbol}`,
    practiceWith: (symbol: string) => `Flirt date with ${symbol} · `,
    playMoney: 'play money',
    yourCall: 'Your call',
    go: (network: Network, usd: number) =>
      network === 'devnet' ? `Go on a ${formatTierUsd(usd)} Flirt date` : `Go on a ${formatTierUsd(usd)} date`,
    pass: 'Not now, just pass',
    left: (cashUsd: number) => `${formatUsd(cashUsd)} left in your date fund`,
    checkingBankroll: 'Checking your date fund…',
    customTitle: 'Your own date',
    allIn: 'All-in',
    max: (amount: string) => `Max ${amount}`,
    back: 'Back to the tiers',
    deleteDigit: 'Delete',
    reasons: {
      perBuy: `Over the $${SPEND_LIMITS.maxPerBuyUsd} per-buy cap`,
      daily: "Over today's limit",
      bankroll: 'More than your date fund has left',
      empty: 'Enter an amount',
    },
    // Confirm sheets
    confirmTitle: (tier: Tier, symbol: string) => `${TIER_TITLE[tier]} with ${symbol}`,
    checkDetails: 'Check the details',
    practiceTag: 'Flirt',
    noRealMoney: 'no real money moves',
    youPay: 'You pay',
    youGet: 'You get',
    priceImpact: 'Price impact',
    maxSlippage: 'Max slippage',
    ifDrops: 'If it drops 30%',
    payInSol: (usd: number) => `${formatUsd(usd)} in SOL`,
    fromBankroll: 'From date fund',
    practiceUsd: (usd: number) => `${formatUsd(usd)} play money`,
    youdHold: "You'd hold",
    atPrice: 'At price',
    live: (price: string) => `${price} (live)`,
    networkFee: 'Network fee',
    freeDevnet: 'Free (devnet)',
    confirmInWallet: 'Confirm in wallet',
    changeAmount: 'Change amount',
    signToSave: 'Sign to save the date',
    practiceNote: 'Your wallet signs a free devnet record, so this pick is timestamped and provable.',
    notEnough: 'Not enough in your date fund for this date',
    // It's a date
    itsADate: "It's a date",
    matchLine: (network: Network, tier: Tier) =>
      network === 'devnet' ? `Flirt ${TIER_PRACTICE[tier]} with` : `You're having ${TIER_HAVING[tier]} with`,
    yourPosition: 'Your position',
    practicePosition: 'Flirt position',
    paper: 'Flirt',
    invested: 'Invested',
    holding: 'Holding',
    entryPrice: 'Entry price',
    entry: 'Entry',
    bankrollLeft: 'Date fund left',
    devnetReceipt: 'Devnet receipt on Solscan',
    bankrollShort: 'Saved as a like. Not enough in your date fund for this date',
    // Token profile
    dateLine: (network: Network, tier: Tier | null | undefined, age: string) =>
      network === 'devnet'
        ? `Flirt ${TIER_PRACTICE[tier ?? 'custom']} · ${age}`
        : `${TIER_DATE[tier ?? 'custom']} · ${age}`,
    investedLine: (usd: number) => `invested ${formatUsd(usd)}`,
    /** Commit position whose tokens were not recorded: the amount shown is what was invested. */
    valueUnknown: 'invested · live value not available yet',
    savingDate: 'Saving your date…',
    anotherDate: 'Another date',
    noDateYet: 'No date yet',
    noDateBody: 'Pick a tier with Another date to open a position.',
    anotherDateDone: (symbol: string) => `Another date with ${symbol}`,
    anotherDateFailed: "Couldn't go on another date, try again",
    priceUnavailable: "Couldn't get a live price, try again",
    notMatched: 'Match first, then go on another date',
    brokeUpCredited: (symbol: string, usd: number) =>
      `You broke up with ${symbol}. ${formatUsd(usd)} back in your date fund`,
  },

  // Flirt date fund (deck bar, Me tab)
  bankroll: {
    title: 'Date fund',
    allTime: (deltaUsd: number, pct: number) => `${formatSignedUsd(deltaUsd)} · ${formatSignedPct(pct)} all time`,
    onDates: (usd: number) => `${formatWholeUsd(usd)} dating`,
    free: (usd: number) => `${formatWholeUsd(usd)} free`,
    openDates: 'Dating',
    noOpenDates: 'Nobody yet. Swipe right to go on a date',
    openRow: (symbol: string, tier: Tier | null) => `${symbol} · ${TIER_SHORT[tier ?? 'custom']}`,
    error: "Couldn't load your date fund",
    retry: 'Retry date fund',
    reset: `Reset date fund to ${formatTierUsd(PRACTICE.bankrollUsd)}`,
    resetTitle: `Start over with ${formatTierUsd(PRACTICE.bankrollUsd)}?`,
    resetBody: 'Your Flirt dates end without paying back.',
    resetConfirm: 'Reset date fund',
    resetDone: `Date fund reset to ${formatTierUsd(PRACTICE.bankrollUsd)}`,
    resetFailed: "Couldn't reset your date fund, try again",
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
  /** The deck header's merged mode + likes pill ("Flirt · 6"). */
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

  // A match opened from the other mode (e.g. a Commit Ghosted alert while in Flirt): read-only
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
  practice: 'Flirt',
  real: 'Commit',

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
    /** Closed dates, after Dating. */
    exes: 'Exes',
    /** Ex row lines: "Broke up · 3 days ago", "Closed by reset", "Sold · 2 days ago". */
    exLine: (reason: 'breakup' | 'reset' | 'sold', ago: string | null) =>
      reason === 'reset'
        ? 'Closed by reset'
        : `${reason === 'sold' ? 'Sold' : 'Broke up'}${ago ? ` \u00b7 ${ago}` : ''}`,
  },

  // Hall of Flames tab
  flames: {
    allDecks: 'All',
    you: 'You',
    /** Flirt score labels: date fund growth of the run (all decks), return on dates (one deck). */
    bankrollPct: 'Date fund %',
    returnLabel: 'Return',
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

  // Me tab
  me: {
    title: 'Me',
    seeker: 'Verified Seeker',
    skr: 'SKR holder',
    openSettings: 'Open settings',
    copyWallet: 'Copy wallet address',
    mode: 'Mode',
    modeHint: {
      devnet: 'Flirt uses play money. Nothing real moves.',
      mainnet: 'Commit uses your real SOL. You confirm every buy.',
    },
    taste: 'Taste',
    score: 'Score',
    dates: 'Dates',
    hitRate: 'Hit rate',
    joinHint: (n: number) => `Make ${n} picks to join the Hall of Flames`,
    myDates: 'My dates',
    seeAll: 'See all',
    seeAllLabel: 'See all your dates in Matches',
    dateFund: 'Date fund',
    commitValue: "Value of who you're dating",
  },

  // Settings screen (gear on the Me tab)
  settings: {
    title: 'Settings',
    back: 'Back',
    appearance: 'Appearance',
    theme: 'Theme',
    themes: { system: 'System', dark: 'Dark', light: 'Light' },
    notifications: 'Notifications',
    ghostedAlerts: 'Ghosted alerts',
    ghostedHint: 'When a date drops 30%',
    alertsFailed: "Couldn't update Ghosted alerts, try again",
    commit: 'Commit (real money)',
    dateSizes: 'Date sizes',
    dailyLimit: 'Daily limit',
    maxSlippage: 'Max slippage',
    swiping: 'Swiping',
    dealbreakers: 'Dealbreakers',
    account: 'Account',
    copyWallet: 'Copy wallet address',
    disconnect: 'Disconnect',
    version: (version: string) => `· v${version}`,
    // Spending limits screen (Date sizes, Daily limit, Max slippage)
    spendTitle: 'Spending limits',
    spendIntro: 'Commit mode only. Every buy still shows a confirm sheet first.',
    spendSaved: 'Spending limits saved',
  },

  // Onboarding (4 interactive steps after the first sign-in)
  tutorial: {
    stepOf: (step: number, total: number) => `Step ${step} of ${total}`,
    brand: 'moonmatch',
    helloBody: 'Tinder for tokens.\nNew Solana tokens, one card at a time,\nwith the red flags up front.',
    showMe: 'Show me how',
    skip: 'I know Tinder, skip',
    passTitle: 'Not your type?',
    passBody: ['Swipe ', 'left', ' to pass.'],
    dateTitle: 'Like what you see?',
    dateBody: ['Swipe ', 'right', ' to go on a date. Up is a ', 'Crush', '.'],
    hintLeft: 'Drag the card left',
    hintRight: 'Drag the card right',
    okLeft: 'Nice. Passed.',
    okRight: "Nice. It's a date.",
    wrongLeft: 'Other way: drag left',
    wrongRight: 'Other way: drag right',
    ethName: 'Ethereum',
    ethMeta: 'ETH · the chain next door',
    solName: 'Solana',
    solMeta: 'SOL · the chain Moonmatch runs on',
    setupTitle: 'How do you want to play?',
    flirtName: 'Flirt',
    flirtBody: 'Free. $1,000 of play money, saved on Solana devnet. Start here.',
    commitName: 'Commit',
    commitBody: 'Real SOL. Every date buys a little of the token. You confirm each one.',
    decksTitle: 'What are you into?',
    done: 'Start swiping',
    a11yPass: 'Pass',
    a11yDate: 'Go on a date',
    a11yCrush: 'Crush',
  },
} as const
