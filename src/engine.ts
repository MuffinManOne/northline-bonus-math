import { publicMarketIds } from "./public-markets.js"
import { playEv, type PlayTerms } from "./play-ev.js"

/**
 * Shared expected-value engine. Each market is a rule pack (caps, stake limits,
 * disclosures, whether a public page may show an inducement). The maths corrections
 * are named in FORMULA_CORRECTIONS and locked by engine.test.ts.
 */

export const FORMULA_CORRECTIONS = [
  "Bonus-funds value is floored at 0. That floor is the bonus account: the player can abandon a bonus, and bonus funds are not a debt. The session can still lose the deposit. It cannot lose more than the deposit on the cash account.",
  "A cashout cap limits the cash that can be kept. It is applied before subtracting the deposit. Capping the profit figure itself is a different, smaller number.",
  "When the wagering base is already deposit plus bonus, the deposit's house edge is inside that turnover. Subtracting D·h again counts the same bets twice. The cash-play cost is charged only when the deposit sits outside the wagering base.",
  "The Ontario sticky expression (D+B)·r − B − (D+B)·w/c·h counts the house edge twice, because (D+B)·r is already one cycle below D+B, and it never subtracts the deposit. The value used is E[min(Cmax, max(0, balance after wagering − B))] − D.",
  "Ontario non-sticky wagering is charged only on paths where the cash balance busts. If cash survives, the player withdraws and the bonus is untouched. −D·h is only the special case of grinding the whole deposit (including a single all-in bet), not the stopping rule.",
  "A legal cap is not a silent rewrite of an illegal offer. Calculators show the capped requirement. Public ranking omits an offer whose advertised wagering or bonus exceeds the cap.",
  "New Jersey and Michigan expected game result E[X] = −T·h does not depend on bet size. The expected lossback does, once sessions can win and the refund cap binds. The zero-variance refund overstates that average. The published lossback figure is the seeded simulation.",
  "Finland EV per unit staked is r − 1. Session cost is turnover times (1 − r), then a separate friction term. A higher RTP is not given an extra edge inside the friction.",
] as const

export type MarketId = "uk" | "on" | "nj" | "mi" | "pa" | "dk" | "fi" | "se" | "ee"
export type WagerBase = "bonus" | "deposit_plus_bonus" | "winnings"
export type Volatility = "low" | "medium" | "high"

export type RulePack = {
  id: MarketId
  path: string
  name: string
  authority: string
  registerUrl: string
  currency: string
  minAge: number
  disclosures: { label: string; href: string }[]
  showInducements: boolean
  forbidFreeLanguage: boolean
  outboundLinks: boolean
  mixedProductPromos: boolean
  maxWagering: number | null
  maxBonus: number | null
  rank: "fairness" | "cost_per_unit"
}

export const FINLAND_APPLICATIONS_OPEN = "2026-03-01"
export const FINLAND_LICENCES_FROM = "2027-07-01"

/** Currency units charged per day of withdrawal delay, and per unit withdrawn above a payment limit. */
export const FRICTION = { perDay: 1, limitRate: 0.01, unlicensed: 25 } as const

const PACKS: Record<MarketId, RulePack> = {
  uk: {
    id: "uk",
    path: "uk",
    name: "United Kingdom",
    authority: "UKGC",
    registerUrl: "https://www.gamblingcommission.gov.uk/public-register",
    currency: "GBP",
    minAge: 18,
    disclosures: [
      { label: "18+", href: "https://www.begambleaware.org" },
      { label: "GamStop", href: "https://www.gamstop.co.uk" },
      { label: "BeGambleAware", href: "https://www.begambleaware.org" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: false,
    maxWagering: 10,
    maxBonus: null,
    rank: "fairness",
  },
  on: {
    id: "on",
    path: "on",
    name: "Ontario",
    authority: "AGCO",
    registerUrl: "https://www.igamingontario.ca/en/player/regulated-igaming-operators",
    currency: "CAD",
    minAge: 19,
    disclosures: [
      { label: "19+", href: "https://www.connexontario.ca" },
      { label: "ConnexOntario", href: "https://www.connexontario.ca" },
    ],
    showInducements: false,
    forbidFreeLanguage: true,
    outboundLinks: false,
    mixedProductPromos: true,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
  nj: {
    id: "nj",
    path: "us-nj",
    name: "New Jersey",
    authority: "NJ DGE",
    registerUrl: "https://www.njoag.gov/about/divisions-and-offices/division-of-gaming-enforcement-home/",
    currency: "USD",
    minAge: 21,
    disclosures: [
      { label: "21+", href: "https://www.1800gambler.net" },
      { label: "1-800-GAMBLER", href: "https://www.1800gambler.net" },
      { label: "New Jersey Division of Gaming Enforcement", href: "https://www.njoag.gov/about/divisions-and-offices/division-of-gaming-enforcement-home/" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: true,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
  mi: {
    id: "mi",
    path: "us-mi",
    name: "Michigan",
    authority: "MI MGCB",
    registerUrl: "https://www.michigan.gov/mgcb",
    currency: "USD",
    minAge: 21,
    disclosures: [
      { label: "21+", href: "https://www.1800gambler.net" },
      { label: "1-800-GAMBLER", href: "https://www.1800gambler.net" },
      { label: "Michigan Gaming Control Board", href: "https://www.michigan.gov/mgcb" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: true,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
  pa: {
    id: "pa",
    path: "us-pa",
    name: "Pennsylvania",
    authority: "PA PGCB",
    registerUrl: "https://www.pgcb.pa.gov/",
    currency: "USD",
    minAge: 21,
    disclosures: [
      { label: "21+", href: "https://www.1800gambler.net" },
      { label: "1-800-GAMBLER", href: "https://www.1800gambler.net" },
      { label: "Pennsylvania Gaming Control Board", href: "https://www.pgcb.pa.gov/" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: true,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
  dk: {
    id: "dk",
    path: "dk",
    name: "Denmark",
    authority: "Spillemyndigheden",
    registerUrl: "https://www.spillemyndigheden.dk/en/licence-holders",
    currency: "DKK",
    minAge: 18,
    disclosures: [
      { label: "18+", href: "https://www.stopspillet.dk" },
      { label: "ROFUS", href: "https://www.rofus.nu" },
      { label: "StopSpillet", href: "https://www.stopspillet.dk" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: true,
    maxWagering: 10,
    maxBonus: 1000,
    rank: "cost_per_unit",
  },
  fi: {
    id: "fi",
    path: "fi",
    name: "Finland",
    authority: "Finland (licensing from 1 July 2027)",
    registerUrl: "https://intermin.fi/en/projects/reform-of-the-gambling-system",
    currency: "EUR",
    minAge: 18,
    disclosures: [
      { label: "18+", href: "https://www.peluuri.fi/en" },
      { label: "Peluuri", href: "https://www.peluuri.fi/en" },
    ],
    showInducements: false,
    forbidFreeLanguage: false,
    outboundLinks: false,
    mixedProductPromos: false,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
  se: {
    id: "se",
    path: "se",
    name: "Sweden",
    authority: "Spelinspektionen",
    registerUrl: "https://www.spelinspektionen.se/licensansokan/licenshavare/",
    currency: "SEK",
    minAge: 18,
    disclosures: [
      { label: "18+", href: "https://www.stodlinjen.se" },
      { label: "Spelpaus", href: "https://www.spelpaus.se" },
      { label: "Stödlinjen", href: "https://www.stodlinjen.se" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: false,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
  ee: {
    id: "ee",
    path: "ee",
    name: "Estonia",
    authority: "EMTA",
    registerUrl: "https://www.emta.ee/en/business-client/registration-business/gambling-operators",
    currency: "EUR",
    minAge: 21,
    disclosures: [
      { label: "21+", href: "https://15410.ee" },
      { label: "15410", href: "https://15410.ee" },
      { label: "HAMPI", href: "https://www.emta.ee/en/private-client" },
    ],
    showInducements: true,
    forbidFreeLanguage: false,
    outboundLinks: true,
    mixedProductPromos: true,
    maxWagering: null,
    maxBonus: null,
    rank: "fairness",
  },
}

export function rulePack(market: MarketId): RulePack {
  return PACKS[market]
}

export function marketFromPath(path: string): MarketId | null {
  const found = (Object.values(PACKS) as RulePack[]).find((pack) => pack.path === path)
  return found?.id ?? null
}

export function publicMarkets(): MarketId[] {
  return publicMarketIds() as MarketId[]
}

/**
 * Bonus credit is floored at 0, then the cashout cap applies to that credit.
 * Loss_AML, one pass of the deposit, is subtracted only when wagering is bonus-only.
 */
export function matchSession(input: {
  deposit: number
  bonus: number
  turnover: number
  houseEdge: number
  base: WagerBase
  cashoutCap: number | null
}): { bonusEv: number; cashPlayCost: number; total: number } {
  const credit = Math.max(0, input.bonus - input.turnover * input.houseEdge)
  const bonusEv = input.cashoutCap == null ? credit : Math.min(credit, Math.max(0, input.cashoutCap))
  const cashPlayCost = input.base === "deposit_plus_bonus" ? 0 : input.deposit * input.houseEdge
  return { bonusEv, cashPlayCost, total: bonusEv - cashPlayCost }
}

/** Bonus credit the player can keep after wagering. Never negative. Cashout cap applies to that credit. */
export function bonusFundsValue(bonus: number, turnover: number, houseEdge: number, cashoutCap: number | null): number {
  const raw = bonus - turnover * houseEdge
  const floored = Math.max(0, raw)
  if (cashoutCap == null) return floored
  return Math.min(floored, Math.max(0, cashoutCap))
}

export type AuditBonusEvInput = {
  deposit: number
  match_rate: number
  wagering_multiplier: number
  wagering_base: "bonus" | "deposit_bonus" | "deposit_plus_bonus"
  rtp?: number
  game_rtp?: number
  game_contribution?: number
  max_bonus?: number | null
  currency?: string
  market?: string
  is_sticky?: boolean
}

export type AuditBonusEvResult = {
  deposit: number
  match_rate: number
  bonus: number
  wagering_multiplier: number
  wagering_base: WagerBase
  rtp: number
  game_rtp: number
  game_contribution: number
  max_bonus: number | null
  currency: string | null
  market: string | null
  is_sticky: boolean | null
  effective_turnover: number
  expected_house_edge_cost: number
  cash_play_cost: number
  bonus_funds_value: number
  net_ev: number
  explanation: string
}

/**
 * Generic match-bonus audit used by the public MCP tool and by the Wave 1 calculators.
 * Delegates to matchSession; it does not reimplement the house-edge or cash-play rules.
 * match_rate is a fraction (1 = 100% match). Values greater than 1 are treated as percents.
 */
export function auditBonusEv(input: AuditBonusEvInput): AuditBonusEvResult {
  const rtp = input.game_rtp ?? input.rtp ?? 0.96
  const contribution = input.game_contribution != null && input.game_contribution > 0 ? input.game_contribution : 1
  const market = input.market?.trim().toLowerCase() || null
  const match = input.match_rate > 1 ? input.match_rate / 100 : input.match_rate
  const rawBonus = input.deposit * match
  const bonus = input.max_bonus == null ? rawBonus : Math.min(rawBonus, input.max_bonus)
  const base: WagerBase = input.wagering_base === "bonus" ? "bonus" : "deposit_plus_bonus"
  const baseAmount = base === "bonus" ? bonus : input.deposit + bonus
  let turnover = input.wagering_multiplier <= 0 ? 0 : (baseAmount * input.wagering_multiplier) / contribution
  const houseEdge = 1 - rtp
  let session = matchSession({
    deposit: input.deposit,
    bonus,
    turnover,
    houseEdge,
    base,
    cashoutCap: null,
  })
  if (market === "uk") {
    const uk = ukOffer({
      deposit: input.deposit,
      match,
      bonusCap: input.max_bonus ?? null,
      wagering: input.wagering_multiplier,
      base,
      contribution,
      rtp,
      cashoutCap: null,
      spins: 0,
      spinStake: 0,
      spinRtp: rtp,
      spinWagering: 0,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 30,
      mixedProduct: false,
    })
    turnover = uk.turnover
    session = { bonusEv: uk.bonusEv, cashPlayCost: uk.cashPlayCost, total: uk.total }
  } else if (market === "on" || market === "ontario") {
    const ontario = calculateOntarioEv({
      deposit: input.deposit,
      bonus,
      wagering: input.wagering_multiplier,
      contribution,
      rtp,
      cashoutCap: null,
      isSticky: input.is_sticky === true,
      base,
    })
    session = { bonusEv: Math.max(0, ontario.netEv + input.deposit * (base === "bonus" ? houseEdge : 0)), cashPlayCost: base === "bonus" ? input.deposit * houseEdge : 0, total: ontario.netEv }
    // Keep turnover as the advertised effective turnover; net EV comes from the Ontario engine.
  }
  const expectedHouseEdgeCost = turnover * houseEdge
  const currency = input.currency ?? null
  const unit = currency ? `${currency} ` : ""
  const matchPct = Math.round(match * 100)
  const capBit = input.max_bonus == null ? "" : `, capped at ${unit}${roundMoney4(input.max_bonus)}`
  const baseBit = base === "bonus" ? "the bonus only" : "deposit plus bonus"
  const explanation =
    `A ${matchPct}% match on a ${unit}${roundMoney4(input.deposit)} deposit${capBit} ` +
    `with ${input.wagering_multiplier}× wagering on ${baseBit}, ` +
    `${Math.round(contribution * 100)}% game contribution and ${Math.round(rtp * 1000) / 10}% RTP, ` +
    `requires ${unit}${roundMoney4(turnover)} of effective turnover. ` +
    `Expected house-edge cost is ${unit}${roundMoney4(expectedHouseEdgeCost)}` +
    (session.cashPlayCost > 0 ? `, plus ${unit}${roundMoney4(session.cashPlayCost)} of cash-play cost because the deposit sits outside the wagering base` : "") +
    `. Net expected value is ${unit}${roundMoney4(session.total)}.` +
    (input.is_sticky === true ? " The bonus is treated as sticky." : input.is_sticky === false ? " The bonus is treated as not sticky." : "") +
    (market === "uk" ? " UK advertised wagering is capped at 10×." : "")
  return {
    deposit: input.deposit,
    match_rate: match,
    bonus: roundMoney4(bonus),
    wagering_multiplier: input.wagering_multiplier,
    wagering_base: base,
    rtp,
    game_rtp: rtp,
    game_contribution: contribution,
    max_bonus: input.max_bonus ?? null,
    currency,
    market,
    is_sticky: input.is_sticky ?? null,
    effective_turnover: roundMoney4(turnover),
    expected_house_edge_cost: roundMoney4(expectedHouseEdgeCost),
    cash_play_cost: roundMoney4(session.cashPlayCost),
    bonus_funds_value: roundMoney4(session.bonusEv),
    net_ev: roundMoney4(session.total),
    explanation,
  }
}

function roundMoney4(value: number): number {
  return Math.round(value * 100) / 100
}

export function ukStakeCap(age: number): number | null {
  if (age < 18) return null
  if (age <= 24) return 2
  return 5
}

export type UkResult = {
  bonus: number
  wageringUsed: number
  turnover: number
  bonusEv: number
  cashPlayCost: number
  spinsEv: number
  spinTurnover: number
  stakeUsed: number
  total: number
  compliant: boolean
  reasons: string[]
}

export function ukOffer(input: {
  deposit: number
  match: number
  bonusCap: number | null
  wagering: number
  base: WagerBase
  contribution: number
  rtp: number
  cashoutCap: number | null
  spins: number
  spinStake: number
  spinRtp: number
  spinWagering: number
  spinContribution: number
  spinCashoutCap: number | null
  age: number
  mixedProduct: boolean
}): UkResult {
  const reasons: string[] = []
  const cap = ukStakeCap(input.age)
  if (cap == null) reasons.push("Under 18.")
  if (input.mixedProduct) reasons.push("Mixed-product promotions are banned.")
  const wageringUsed = Math.min(input.wagering, 10)
  if (input.wagering > 10) reasons.push("Advertised wagering is above the 10× cap in force from 19 January 2026.")
  const bonus = input.base === "winnings" ? 0 : input.bonusCap == null ? input.deposit * input.match : Math.min(input.deposit * input.match, input.bonusCap)
  const baseAmount = input.base === "winnings" ? 0 : input.base === "bonus" ? bonus : input.deposit + bonus
  const contribution = input.contribution > 0 ? input.contribution : 1
  const turnover = wageringUsed <= 0 ? 0 : (baseAmount * wageringUsed) / contribution
  const house = 1 - input.rtp
  const session = matchSession({
    deposit: input.deposit,
    bonus,
    turnover,
    houseEdge: house,
    base: input.base,
    cashoutCap: input.cashoutCap,
  })
  const bonusEv = session.bonusEv
  const cashPlayCost = session.cashPlayCost
  const stakeCap = cap ?? 0
  const stakeUsed = Math.min(Math.max(0, input.spinStake), stakeCap)
  if (cap != null && input.spinStake > cap) reasons.push(`Spin stake is above the £${cap} cap for this age.`)
  const spinHouse = 1 - input.spinRtp
  const spinWagering = Math.min(input.spinWagering, 10)
  if (input.spinWagering > 10) reasons.push("Spin winnings wagering is above 10×.")
  const credited = input.spins * stakeUsed * input.spinRtp
  const spinTurnover = input.spinContribution > 0 ? (credited * spinWagering) / input.spinContribution : 0
  const spinsEv = input.spins > 0 && stakeUsed > 0 ? bonusFundsValue(credited, spinTurnover, spinHouse, input.spinCashoutCap) : 0
  const total = session.total + spinsEv
  return {
    bonus,
    wageringUsed,
    turnover: turnover + spinTurnover,
    bonusEv,
    cashPlayCost,
    spinsEv,
    spinTurnover,
    stakeUsed,
    total,
    compliant: reasons.length === 0,
    reasons,
  }
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function loseProbability(volatility: Volatility): number {
  if (volatility === "low") return 0.45
  if (volatility === "medium") return 0.7
  return 0.9
}

export type CashPath = { bust: boolean; ending: number }

export function simulateCash(input: {
  deposit: number
  bet: number
  rtp: number
  volatility: Volatility
  withdrawAt: number
  maxBets: number
  paths: number
  seed: number
}): CashPath[] {
  const rand = mulberry32(input.seed)
  const pLose = loseProbability(input.volatility)
  const winMult = input.rtp / (1 - pLose)
  const paths: CashPath[] = []
  for (let p = 0; p < input.paths; p++) {
    let balance = input.deposit
    let bust = false
    for (let i = 0; i < input.maxBets; i++) {
      if (balance >= input.withdrawAt) break
      if (!(balance >= input.bet) || input.bet <= 0) break
      if (rand() < pLose) balance -= input.bet
      else balance += input.bet * (winMult - 1)
      if (balance <= 1e-8) {
        balance = 0
        bust = true
        break
      }
    }
    paths.push({ bust, ending: balance })
  }
  return paths
}

export function ontarioNonSticky(input: {
  deposit: number
  bonus: number
  wagering: number
  contribution: number
  rtp: number
  cashoutCap: number | null
  bet: number
  volatility: Volatility
  withdrawAt: number
  maxBets: number
  paths: number
  seed: number
}): { ev: number; pBust: number; bonusOnBust: number; cashPnl: number } {
  const paths = simulateCash(input)
  const house = 1 - input.rtp
  const contribution = input.contribution > 0 ? input.contribution : 1
  const turnover = (input.bonus * input.wagering) / contribution
  const bonusOnBust = bonusFundsValue(input.bonus, turnover, house, input.cashoutCap)
  let ev = 0
  let busts = 0
  let cash = 0
  for (const path of paths) {
    const cashPnl = path.ending - input.deposit
    cash += cashPnl
    if (path.bust) busts += 1
    ev += cashPnl + (path.bust ? bonusOnBust : 0)
  }
  const n = Math.max(1, paths.length)
  return { ev: ev / n, pBust: busts / n, bonusOnBust, cashPnl: cash / n }
}

/** Zero-variance sticky result. This is the figure the rejected closed form does not match. */
export function ontarioStickyClosedForm(input: {
  deposit: number
  bonus: number
  wagering: number
  contribution: number
  rtp: number
  cashoutCap: number | null
}): { ev: number; cashout: number; rejected: number } {
  const contribution = input.contribution > 0 ? input.contribution : 1
  const house = 1 - input.rtp
  const turnover = ((input.deposit + input.bonus) * input.wagering) / contribution
  const balance = input.deposit + input.bonus - turnover * house
  const rawCashout = Math.max(0, balance - input.bonus)
  const cashout = input.cashoutCap == null ? rawCashout : Math.min(rawCashout, Math.max(0, input.cashoutCap))
  const ev = Math.max(-input.deposit, cashout - input.deposit)
  const rejected = (input.deposit + input.bonus) * input.rtp - input.bonus - turnover * house
  return { ev, cashout, rejected }
}

export function ontarioStickySim(input: {
  deposit: number
  bonus: number
  wagering: number
  contribution: number
  rtp: number
  cashoutCap: number | null
  bet: number
  volatility: Volatility | "none"
  paths: number
  seed: number
}): { ev: number; meanCashout: number } {
  const contribution = input.contribution > 0 ? input.contribution : 1
  const need = ((input.deposit + input.bonus) * input.wagering) / contribution
  const pLose = input.volatility === "none" ? 0 : loseProbability(input.volatility)
  const winMult = input.volatility === "none" ? input.rtp : input.rtp / (1 - pLose)
  const rand = mulberry32(input.seed)
  let cashoutSum = 0
  const runs = input.volatility === "none" ? 1 : input.paths
  for (let p = 0; p < runs; p++) {
    let balance = input.deposit + input.bonus
    let staked = 0
    while (staked + 1e-8 < need && balance >= input.bet && input.bet > 0) {
      const lose = input.volatility !== "none" && rand() < pLose
      if (lose) balance -= input.bet
      else balance += input.bet * (winMult - 1)
      staked += input.bet
      if (balance <= 1e-8) {
        balance = 0
        break
      }
    }
    const completed = staked + 1e-6 >= need
    const raw = completed ? Math.max(0, balance - input.bonus) : 0
    const cashout = input.cashoutCap == null ? raw : Math.min(raw, Math.max(0, input.cashoutCap))
    cashoutSum += cashout
  }
  const meanCashout = cashoutSum / runs
  return { ev: Math.max(-input.deposit, meanCashout - input.deposit), meanCashout }
}

export function lossbackRefund(result: number, alpha: number, cap: number): number {
  if (result >= 0) return 0
  return Math.min(alpha * -result, cap)
}

export function lossbackCashEquivalent(refund: number, wagering: number, contribution: number, houseEdge: number): number {
  const c = contribution > 0 ? contribution : 1
  return refund * Math.max(0, 1 - (wagering / c) * houseEdge)
}

export type LossbackSummary = {
  meanResult: number
  meanRefund: number
  meanCashEquivalent: number
  total: number
  byBet: { bet: number; total: number; meanRefund: number; meanResult: number }[]
}

export function lossbackStudy(input: {
  turnover: number
  bets: number[]
  rtp: number
  volatility: Volatility | "none"
  alpha: number
  cap: number
  wagering: number
  contribution: number
  paths: number
  seed: number
}): LossbackSummary {
  const house = 1 - input.rtp
  const byBet = input.bets.map((bet, index) => {
    const summary = oneLossback({ ...input, bet, seed: input.seed + index * 997, house })
    return { bet, ...summary }
  })
  const focus = byBet[0] ?? { total: 0, meanRefund: 0, meanResult: -input.turnover * house, meanCashEquivalent: 0 }
  return {
    meanResult: focus.meanResult,
    meanRefund: focus.meanRefund,
    meanCashEquivalent: focus.meanCashEquivalent,
    total: focus.total,
    byBet,
  }
}

function oneLossback(input: {
  turnover: number
  bet: number
  rtp: number
  volatility: Volatility | "none"
  alpha: number
  cap: number
  wagering: number
  contribution: number
  paths: number
  seed: number
  house: number
}): { total: number; meanRefund: number; meanResult: number; meanCashEquivalent: number } {
  if (input.volatility === "none") {
    const result = -input.turnover * input.house
    const refund = lossbackRefund(result, input.alpha, input.cap)
    const cash = lossbackCashEquivalent(refund, input.wagering, input.contribution, input.house)
    return { total: result + cash, meanRefund: refund, meanResult: result, meanCashEquivalent: cash }
  }
  const rand = mulberry32(input.seed)
  const pLose = loseProbability(input.volatility)
  const winMult = input.rtp / (1 - pLose)
  const bet = input.bet > 0 ? input.bet : input.turnover
  const steps = Math.max(1, Math.round(input.turnover / bet))
  let resultSum = 0
  let refundSum = 0
  let cashSum = 0
  for (let p = 0; p < input.paths; p++) {
    let result = 0
    for (let i = 0; i < steps; i++) {
      result += rand() < pLose ? -bet : bet * (winMult - 1)
    }
    const refund = lossbackRefund(result, input.alpha, input.cap)
    const cash = lossbackCashEquivalent(refund, input.wagering, input.contribution, input.house)
    resultSum += result
    refundSum += refund
    cashSum += cash
  }
  const n = input.paths
  return {
    total: (resultSum + cashSum) / n,
    meanRefund: refundSum / n,
    meanResult: resultSum / n,
    meanCashEquivalent: cashSum / n,
  }
}

export type DripDay = {
  spins: number
  stake: number
  rtp: number
  wagering: number
  contribution: number
  cashoutCap: number | null
  claimProbability: number
}

export function dripValue(days: DripDay[]): { total: number; days: number[] } {
  const values = days.map((day) => {
    const house = 1 - day.rtp
    const credited = day.spins * day.stake * day.rtp
    const turnover = day.contribution > 0 ? (credited * day.wagering) / day.contribution : 0
    return day.claimProbability * bonusFundsValue(credited, turnover, house, day.cashoutCap)
  })
  return { total: values.reduce((sum, value) => sum + value, 0), days: values }
}

export type DenmarkResult = {
  bonus: number
  wageringUsed: number
  turnover: number
  bonusEv: number
  cashPlayCost: number
  ev: number
  costPerDkk: number
  compliant: boolean
  reasons: string[]
}

export function denmarkOffer(input: {
  deposit: number
  match: number
  wagering: number
  base: WagerBase
  contribution: number
  rtp: number
  cashoutCap: number | null
}): DenmarkResult {
  const reasons: string[] = []
  const uncapped = input.deposit * input.match
  const bonus = Math.min(uncapped, 1000)
  if (uncapped > 1000) reasons.push("Match is above the DKK 1,000 bonus cap.")
  const wageringUsed = Math.min(input.wagering, 10)
  if (input.wagering > 10) reasons.push("Wagering is above the 10× cap.")
  const contribution = input.contribution > 0 ? input.contribution : 1
  const baseAmount = input.base === "bonus" ? bonus : input.deposit + bonus
  const turnover = (baseAmount * wageringUsed) / contribution
  const house = 1 - input.rtp
  const session = matchSession({
    deposit: input.deposit,
    bonus,
    turnover,
    houseEdge: house,
    base: input.base,
    cashoutCap: input.cashoutCap,
  })
  const bonusEv = session.bonusEv
  const cashPlayCost = session.cashPlayCost
  const ev = session.total
  return {
    bonus,
    wageringUsed,
    turnover,
    bonusEv,
    cashPlayCost,
    ev,
    costPerDkk: input.deposit > 0 ? -ev / input.deposit : 0,
    compliant: input.wagering <= 10,
    reasons,
  }
}

export function finlandLinksAllowed(now: string, licensed: boolean): boolean {
  return licensed && now >= FINLAND_LICENCES_FROM
}

export function finlandScore(input: {
  rtp: number
  turnover: number
  perk: number
  delayHours: number
  paymentLimit: number | null
  plannedWithdrawal: number
  licensed: boolean
  now: string
}): { evPerBet: number; evSession: number; friction: number; score: number; linksAllowed: boolean } {
  const evPerBet = input.rtp - 1
  const evSession = -input.turnover * (1 - input.rtp) + input.perk
  const delayCost = (input.delayHours / 24) * FRICTION.perDay
  const limitCost =
    input.paymentLimit != null && input.plannedWithdrawal > input.paymentLimit
      ? (input.plannedWithdrawal - input.paymentLimit) * FRICTION.limitRate
      : 0
  const licenceCost = input.licensed ? 0 : FRICTION.unlicensed
  const friction = delayCost + limitCost + licenceCost
  return {
    evPerBet,
    evSession,
    friction,
    score: evSession - friction,
    linksAllowed: finlandLinksAllowed(input.now, input.licensed),
  }
}

/** Published Ontario non-sticky number: the deposit is played through once, and the bonus is added only if the cash busts. */
export function ontarioParachute(input: {
  deposit: number
  bonus: number
  wagering: number
  contribution: number
  rtp: number
  cashoutCap: number | null
  cashBustProbability: number
}): { ev: number; bonusOnBust: number; cashPnl: number } {
  const house = 1 - input.rtp
  const contribution = input.contribution > 0 ? input.contribution : 1
  const turnover = (input.bonus * input.wagering) / contribution
  const bonusOnBust = bonusFundsValue(input.bonus, turnover, house, input.cashoutCap)
  const cashPnl = -input.deposit * house
  const p = Math.min(1, Math.max(0, input.cashBustProbability))
  return { ev: Math.max(-input.deposit, cashPnl + p * bonusOnBust), bonusOnBust, cashPnl }
}

export function swedenOffer(input: {
  deposit: number
  match: number
  bonusCap: number | null
  wagering: number
  base: WagerBase
  contribution: number
  rtp: number
  cashoutCap: number | null
  monthlyTurnover: number
  ongoingRtp: number
  licensed: boolean
  clearingDays: number | null
}): { welcomeEv: number; ongoingEv: number; ev: number; compliant: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!input.licensed) reasons.push("Unlicensed operators are not on the public board.")
  if (input.clearingDays != null && input.clearingDays < 60) reasons.push("A Swedish welcome needs at least 60 days to clear.")
  const bonus = input.bonusCap == null ? input.deposit * input.match : Math.min(input.deposit * input.match, input.bonusCap)
  const contribution = input.contribution > 0 ? input.contribution : 1
  const baseAmount = input.base === "bonus" ? bonus : input.deposit + bonus
  const turnover = input.wagering <= 0 ? 0 : (baseAmount * input.wagering) / contribution
  const welcome = matchSession({
    deposit: input.deposit,
    bonus,
    turnover,
    houseEdge: 1 - input.rtp,
    base: input.base,
    cashoutCap: input.cashoutCap,
  })
  const ongoingEv = -3 * input.monthlyTurnover * (1 - input.ongoingRtp)
  return {
    welcomeEv: welcome.total,
    ongoingEv,
    ev: welcome.total + ongoingEv,
    compliant: input.licensed && (input.clearingDays == null || input.clearingDays >= 60),
    reasons,
  }
}

/** Cashback on expected losses over a planned turnover. This is not a percent of the deposit. */
export function estoniaLossCashback(input: {
  turnover: number
  rate: number
  wagering: number
  contribution: number
  rtp: number
}): number {
  const house = 1 - input.rtp
  const loss = input.turnover * house
  const contribution = input.contribution > 0 ? input.contribution : 1
  const kept = Math.max(0, 1 - (input.wagering / contribution) * house)
  return -loss + input.rate * loss * kept
}

export function lossbackNormal(input: {
  turnover: number
  stdDev: number
  rtp: number
  alpha: number
  cap: number
  wagering: number
  contribution: number
}): number {
  const muLoss = input.turnover * (1 - input.rtp)
  const sigma = Math.max(input.stdDev, 1e-6)
  const capThreshold = input.alpha > 0 ? input.cap / input.alpha : 0
  const z0 = (0 - muLoss) / sigma
  const zCap = (capThreshold - muLoss) / sigma
  const covered =
    muLoss * (normalCdf(zCap) - normalCdf(z0)) +
    sigma * (normalPdf(z0) - normalPdf(zCap)) +
    capThreshold * (1 - normalCdf(zCap))
  const refund = input.alpha * Math.max(0, covered)
  const cash = lossbackCashEquivalent(refund, input.wagering, input.contribution, 1 - input.rtp)
  return -muLoss + cash
}

function normalPdf(z: number): number {
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)
}

function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1
  const x = Math.abs(z) / Math.sqrt(2)
  const t = 1 / (1 + 0.3275911 * x)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x)
  return 0.5 * (1 + sign * y)
}

export function calculateUkEv(input: Parameters<typeof ukOffer>[0]) {
  const result = ukOffer(input)
  return {
    ...result,
    informationalEv: result.total,
    rankedEv: result.compliant ? result.total : null,
  }
}

export function calculateOntarioEv(input: {
  deposit: number
  bonus: number
  wagering: number
  contribution: number
  rtp: number
  cashoutCap: number | null
  isSticky: boolean
  base?: WagerBase
  stdDev?: number
  seed?: number
}) {
  if (!input.isSticky) {
    const paths = simulateCash({
      deposit: input.deposit,
      bet: Math.max(1, input.deposit / 10),
      rtp: input.rtp,
      volatility: "medium",
      withdrawAt: input.deposit * 1.5,
      maxBets: 40,
      paths: 200,
      seed: input.seed ?? 20261129,
    })
    const pBust = paths.filter((path) => path.bust).length / Math.max(1, paths.length)
    const published = ontarioParachute({ ...input, cashBustProbability: pBust })
    return { netEv: published.ev, pBust, source: "simulation" as const, cashout: null as number | null }
  }
  const fast = ontarioStickyFast({ ...input, base: input.base ?? "deposit_plus_bonus", stdDev: input.stdDev ?? 0 })
  const sim = ontarioStickySim({
    deposit: input.deposit,
    bonus: input.bonus,
    wagering: input.wagering,
    contribution: input.contribution,
    rtp: input.rtp,
    cashoutCap: input.cashoutCap,
    bet: 1,
    volatility: "none",
    paths: 1,
    seed: input.seed ?? 1,
  })
  if (Math.abs(fast.ev - sim.ev) > 1) return { netEv: sim.ev, pBust: null, source: "simulation" as const, cashout: sim.meanCashout }
  return { netEv: fast.ev, pBust: null, source: "analytic" as const, cashout: fast.cashout }
}

function ontarioStickyFast(input: {
  deposit: number
  bonus: number
  wagering: number
  contribution: number
  rtp: number
  cashoutCap: number | null
  base: WagerBase
  stdDev: number
}): { ev: number; cashout: number } {
  const contribution = input.contribution > 0 ? input.contribution : 1
  const principal = input.base === "deposit_plus_bonus" ? input.deposit + input.bonus : input.bonus
  const turnover = (principal * input.wagering) / contribution
  const house = 1 - input.rtp
  const aml = input.base === "deposit_plus_bonus" ? 0 : input.deposit * house
  const totalLoss = turnover * house + aml
  const muCashout = input.deposit - totalLoss
  let expectedCashout = Math.max(0, muCashout)
  if (input.stdDev > 0) {
    const z0 = (0 - muCashout) / input.stdDev
    expectedCashout = muCashout * (1 - normalCdf(z0)) + input.stdDev * normalPdf(z0)
    expectedCashout = Math.max(0, expectedCashout)
  }
  const cashout = input.cashoutCap == null ? expectedCashout : Math.min(expectedCashout, Math.max(0, input.cashoutCap))
  return { ev: Math.max(-input.deposit, cashout - input.deposit), cashout }
}

export function calculateUsLossbackEv(input: {
  state: "NJ" | "MI" | "PA"
  planned24hTurnover: number
  sessionStdDev: number
  gameRtp: number
  lossbackRate: number
  lossbackCap: number
  lossbackWagering: number
  gameContribution: number
  dripDays?: number
  spinsPerDay?: number
  spinStake?: number
  dailyClaimRate?: number
  spinWagering?: number
}) {
  const fast = lossbackNormal({
    turnover: input.planned24hTurnover,
    stdDev: input.sessionStdDev,
    rtp: input.gameRtp,
    alpha: input.lossbackRate,
    cap: input.lossbackCap,
    wagering: input.lossbackWagering,
    contribution: input.gameContribution,
  })
  const drip = dripValue(
    input.dripDays && input.spinsPerDay && input.spinStake
      ? Array.from({ length: input.dripDays }, () => ({
          spins: input.spinsPerDay ?? 0,
          stake: input.spinStake ?? 0,
          rtp: input.gameRtp,
          wagering: input.spinWagering ?? 0,
          contribution: input.gameContribution,
          cashoutCap: null,
          claimProbability: input.dailyClaimRate ?? 0.7,
        }))
      : [],
  )
  return { market: `US_${input.state}`, netEv: fast + drip.total, fastPath: fast, dripEv: drip.total }
}

export function rankDenmark<T extends { costPerDkk: number; fairness: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.costPerDkk - b.costPerDkk || b.fairness - a.fairness)
}

export type CardTerms = {
  match_pct: number | null
  max_bonus_cap: number | null
  wagering_multiplier: number | null
  wagering_base: WagerBase
  sticky: boolean
  game_weighting: { slots: number; live: number; table: number }
  max_bet: number | null
  max_cashout_cap: number | null
  wager_free_cashback_pct: number | null
  offer_kind?: "match" | "lossback" | "drip" | "spins"
  lossback_alpha?: number
  lossback_cap?: number
  drip_days?: number
  drip_spins?: number
  drip_stake?: number
  drip_claim?: number
  spins?: number
  spin_stake?: number
  qualifying_stake?: number
  side_bonus?: number
  side_wagering?: number
  mixed_product?: boolean
  clearing_days?: number | null
  monthly_turnover?: number
  ongoing_rtp?: number
  cashback_basis?: "deposit" | "losses"
  licensed?: boolean
}

export type CardScore = {
  ev: number
  bonusEv: number
  cashCost: number
  turnover: number
  compliant: boolean
  costPerUnit: number
  wagering: number
  base: string
}

/** Index score for a stored card. UK age is the 25+ stake band. Winnings-base free spins are scored on the index. */
export function scoreCard(market: MarketId, terms: CardTerms, deposit: number, game: "slots" | "live" | "table" = "slots"): CardScore {
  const rtp = 0.96
  const weight = terms.game_weighting[game]
  const contribution = weight > 0 ? weight : 1
  if (terms.offer_kind === "drip" || (market === "mi" && terms.offer_kind !== "lossback" && terms.offer_kind !== "match" && terms.wagering_base !== "winnings")) {
    const days = Math.max(1, terms.drip_days ?? 1)
    const drip = dripValue(
      Array.from({ length: days }, () => ({
        spins: terms.drip_spins ?? 0,
        stake: terms.drip_stake ?? 0,
        rtp,
        wagering: terms.wagering_multiplier ?? 0,
        contribution,
        cashoutCap: terms.max_cashout_cap,
        claimProbability: terms.drip_claim ?? 0.8,
      })),
    )
    return {
      ev: drip.total,
      bonusEv: drip.total,
      cashCost: 0,
      turnover: days * (terms.drip_spins ?? 0) * (terms.drip_stake ?? 0),
      compliant: true,
      costPerUnit: 0,
      wagering: terms.wagering_multiplier ?? 0,
      base: "drip",
    }
  }
  if (terms.offer_kind === "lossback" || ((market === "nj" || market === "pa") && terms.offer_kind !== "match" && terms.offer_kind !== "spins" && terms.wagering_base !== "winnings")) {
    const study = lossbackStudy({
      turnover: deposit * 10,
      bets: [Math.max(1, deposit / 20)],
      rtp,
      volatility: "none",
      alpha: terms.lossback_alpha ?? 0,
      cap: terms.lossback_cap ?? 0,
      wagering: terms.wagering_multiplier ?? 0,
      contribution,
      paths: 1,
      seed: 1,
    })
    return {
      ev: study.total,
      bonusEv: study.meanCashEquivalent,
      cashCost: -study.meanResult,
      turnover: deposit * 10,
      compliant: true,
      costPerUnit: deposit > 0 ? -study.total / deposit : 0,
      wagering: terms.wagering_multiplier ?? 0,
      base: "lossback",
    }
  }
  if (market === "se") {
    const scored = swedenOffer({
      deposit,
      match: (terms.match_pct ?? 0) / 100,
      bonusCap: terms.max_bonus_cap,
      wagering: terms.wagering_multiplier ?? 0,
      base: terms.wagering_base,
      contribution,
      rtp: terms.ongoing_rtp && (terms.match_pct == null || terms.match_pct <= 0) ? terms.ongoing_rtp : rtp,
      cashoutCap: terms.max_cashout_cap,
      monthlyTurnover: terms.monthly_turnover ?? deposit * 10,
      ongoingRtp: terms.ongoing_rtp ?? rtp,
      licensed: terms.licensed !== false,
      clearingDays: terms.clearing_days ?? 60,
    })
    return {
      ev: scored.ev,
      bonusEv: scored.welcomeEv,
      cashCost: 0,
      turnover: terms.monthly_turnover ?? deposit * 10,
      compliant: scored.compliant,
      costPerUnit: deposit > 0 ? -scored.ev / deposit : 0,
      wagering: terms.wagering_multiplier ?? 0,
      base: terms.wagering_base,
    }
  }
  if (market === "ee" && terms.cashback_basis === "losses") {
    const planned = deposit * 10
    const ev = estoniaLossCashback({
      turnover: planned,
      rate: (terms.wager_free_cashback_pct ?? 0) / 100,
      wagering: terms.wagering_multiplier ?? 0,
      contribution,
      rtp,
    })
    return {
      ev,
      bonusEv: ev,
      cashCost: 0,
      turnover: planned,
      compliant: terms.licensed !== false,
      costPerUnit: deposit > 0 ? -ev / deposit : 0,
      wagering: terms.wagering_multiplier ?? 0,
      base: "loss cashback",
    }
  }
  if (market === "ee") {
    const cashback = (terms.wager_free_cashback_pct ?? 0) > 0 && (terms.match_pct == null || terms.match_pct <= 0)
    const bonus = cashback
      ? (deposit * (terms.wager_free_cashback_pct ?? 0)) / 100
      : terms.max_bonus_cap == null
        ? (deposit * (terms.match_pct ?? 0)) / 100
        : Math.min((deposit * (terms.match_pct ?? 0)) / 100, terms.max_bonus_cap)
    const multiple = cashback ? 0 : terms.wagering_multiplier ?? 0
    const base = cashback ? "bonus" : terms.wagering_base
    const baseAmount = base === "bonus" ? bonus : deposit + bonus
    const turnover = multiple <= 0 ? 0 : (baseAmount * multiple) / contribution
    const session = matchSession({ deposit, bonus, turnover, houseEdge: 1 - rtp, base, cashoutCap: terms.max_cashout_cap })
    return {
      ev: session.total,
      bonusEv: session.bonusEv,
      cashCost: session.cashPlayCost,
      turnover,
      compliant: terms.licensed !== false,
      costPerUnit: deposit > 0 ? -session.total / deposit : 0,
      wagering: multiple,
      base: cashback ? "deposit cashback" : base,
    }
  }
  if (market === "dk") {
    const scored = denmarkOffer({
      deposit,
      match: (terms.match_pct ?? 0) / 100,
      wagering: terms.wagering_multiplier ?? 0,
      base: terms.wagering_base,
      contribution,
      rtp,
      cashoutCap: terms.max_cashout_cap,
    })
    return {
      ev: scored.ev,
      bonusEv: scored.bonusEv,
      cashCost: scored.cashPlayCost,
      turnover: scored.turnover,
      compliant: scored.compliant,
      costPerUnit: scored.costPerDkk,
      wagering: scored.wageringUsed,
      base: terms.wagering_base,
    }
  }
  const cashback = (terms.wager_free_cashback_pct ?? 0) > 0 && (terms.match_pct == null || terms.match_pct <= 0)
  const winnings = terms.wagering_base === "winnings"
  const qualifying = winnings ? (terms.qualifying_stake ?? 0) : deposit
  const spins = terms.spins ?? 0
  const spinStake = terms.spin_stake ?? 0
  const spinWagering = winnings ? (terms.wagering_multiplier ?? 0) : 0
  const matchPct = cashback ? (terms.wager_free_cashback_pct ?? 0) / 100 : winnings ? 0 : (terms.match_pct ?? 0) / 100
  const matchWagering = cashback || winnings ? 0 : terms.wagering_multiplier ?? 0
  const matchBase: WagerBase = winnings ? "winnings" : terms.wagering_base === "deposit_plus_bonus" ? "deposit_plus_bonus" : "bonus"
  const side = sideBonusValue(terms)

  if (market !== "uk") {
    const ev = playEv(terms as PlayTerms, winnings ? qualifying : deposit, game)
    return {
      ev: ev.net_ev_eur,
      bonusEv: ev.realizable_eur + (terms.side_bonus ?? 0),
      cashCost: winnings ? qualifying * (1 - rtp) : 0,
      turnover: ev.wagering_volume_eur,
      compliant: true,
      costPerUnit: deposit > 0 ? -ev.net_ev_eur / deposit : 0,
      wagering: winnings ? spinWagering : matchWagering,
      base: cashback ? "cashback" : matchBase,
    }
  }

  const scored = ukOffer({
    deposit: qualifying,
    match: matchPct,
    bonusCap: cashback || winnings ? null : terms.max_bonus_cap,
    wagering: matchWagering,
    base: matchBase,
    contribution,
    rtp,
    cashoutCap: terms.max_cashout_cap,
    spins,
    spinStake,
    spinRtp: rtp,
    spinWagering,
    spinContribution: contribution,
    spinCashoutCap: terms.max_cashout_cap,
    age: 30,
    mixedProduct: terms.mixed_product === true,
  })
  return {
    ev: scored.total + side,
    bonusEv: scored.bonusEv + scored.spinsEv + side,
    cashCost: scored.cashPlayCost,
    turnover: scored.turnover,
    compliant: scored.compliant,
    costPerUnit: deposit > 0 ? - (scored.total + side) / deposit : 0,
    wagering: winnings ? Math.min(spinWagering, 10) : scored.wageringUsed,
    base: cashback ? "cashback" : matchBase,
  }
}

function sideBonusValue(terms: CardTerms): number {
  const bonus = terms.side_bonus ?? 0
  if (bonus <= 0) return 0
  const multiple = terms.side_wagering ?? 0
  const volume = multiple <= 0 ? 0 : multiple * bonus
  return Math.max(0, bonus - volume * (1 - 0.96))
}
