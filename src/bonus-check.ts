import { breakEvenWagering } from "./explain-terms.js"
import { calculateOntarioEv, scoreCard, type CardTerms, type MarketId } from "./engine.js"

/**
 * Bonus checker: any welcome offer's terms in, net expected value, required turnover, time to clear and the
 * catches out. One deterministic path: every EV figure comes from scoreCard(), the same scorer the boards use,
 * so a pasted copy of a verified offer reproduces its board figure. Nothing here is guessed silently: a value the
 * player did not enter is either an error (when the maths cannot run without it) or a line in `assumptions`.
 *
 * Pure and browser-safe apart from the engine import; no database.
 */

export const CHECK_MARKETS = ["uk", "on", "nj", "mi", "pa", "other"] as const
export type CheckMarket = (typeof CHECK_MARKETS)[number]
export type CheckGame = "slots" | "live" | "table"

export type BonusCheckInput = {
  market: CheckMarket
  deposit: number
  match_pct?: number | null
  max_bonus?: number | null
  wagering_multiplier?: number | null
  wagering_base?: "bonus" | "deposit_plus_bonus" | null
  sticky?: boolean | null
  game?: CheckGame
  /** Percent of each bet that counts toward wagering for the game played. Blank means 100 for slots; it is required for live and table. */
  contribution_pct?: number | null
  max_bet?: number | null
  max_cashout?: number | null
  expiry_days?: number | null
  spins?: number | null
  spin_value?: number | null
  /** Wagering multiple on spin winnings. 0 means none. Required when spins are entered. */
  spin_wagering?: number | null
  /** Cash the player must stake to unlock spins. */
  qualifying_stake?: number | null
  /** Stake per bet used for the time estimate. */
  bet_size?: number | null
  hours_per_day?: number | null
  /** Ontario: amounts are shown only after the player asked for them. The page sets this when the form is submitted. */
  user_opted_in?: boolean
}

export type FlagLevel = "high" | "medium" | "info" | "positive"
export type CheckFlag = { id: string; level: FlagLevel; title: string; detail: string }
export type CheckError = { field: string; message: string }

export const ASSUMED_RTP = 0.96
/** Bets per hour used for the time estimate. Stated on the page and in every answer. */
export const ROUNDS_PER_HOUR: Record<CheckGame, number> = { slots: 500, table: 100, live: 60 }
export const DEFAULT_BET = 1
export const DEFAULT_HOURS_PER_DAY = 1

const CURRENCY: Record<CheckMarket, { code: string | null; symbol: string }> = {
  uk: { code: "GBP", symbol: "£" },
  on: { code: "CAD", symbol: "C$" },
  nj: { code: "USD", symbol: "$" },
  mi: { code: "USD", symbol: "$" },
  pa: { code: "USD", symbol: "$" },
  other: { code: null, symbol: "" },
}

const MARKET_NAME: Record<CheckMarket, string> = { uk: "United Kingdom", on: "Ontario", nj: "New Jersey", mi: "Michigan", pa: "Pennsylvania", other: "no market rules" }

const ENGINE_MARKET: Record<CheckMarket, MarketId> = { uk: "uk", on: "on", nj: "nj", mi: "mi", pa: "pa", other: "on" }

export type TimeToClear = {
  stake: number
  stake_source: "entered" | "max_bet" | "assumed"
  rounds_per_hour: number
  rounds: number
  hours: number
  hours_per_day: number
  days: number
  expiry_days: number | null
  fits_expiry: boolean | null
}

export type BonusCheckResult = {
  ok: true
  market: CheckMarket
  market_name: string
  currency: string | null
  amounts: "shown" | "withheld"
  offer_type: "match" | "spins" | "match_and_spins"
  deposit: number
  bonus_credit: number | null
  spins_face_value: number | null
  wagering_stated: string
  required_turnover: number | null
  modelled_turnover: number | null
  house_edge_cost: number | null
  net_ev: number | null
  net_ev_pct_of_deposit: number | null
  /** Set only when the bonus is marked sticky: the value if only winnings above the bonus can be withdrawn. */
  net_ev_if_sticky: number | null
  /** UK offers that advertise wagering above 10×: the value of the terms exactly as advertised, with no cap. */
  net_ev_as_advertised: number | null
  break_even_wagering: number | null
  verdict: string
  time_to_clear: TimeToClear | null
  steps: { label: string; formula: string }[]
  flags: CheckFlag[]
  assumptions: string[]
  rules_applied: string[]
  engine: string
}

const r2 = (n: number) => Math.round(n * 100) / 100

function fmt(symbol: string, value: number): string {
  const body = Math.abs(value).toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(r2(value)) ? 0 : 2, maximumFractionDigits: 2 })
  return `${value < 0 ? "−" : ""}${symbol}${body}`
}

function present(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

export function validateBonusCheck(input: BonusCheckInput): CheckError[] {
  const errors: CheckError[] = []
  const bad = (field: string, message: string) => errors.push({ field, message })
  if (!CHECK_MARKETS.includes(input.market)) bad("market", "Choose a market, or 'no market rules'.")
  if (!present(input.deposit) || input.deposit <= 0) bad("deposit", "Enter the deposit you would make.")
  else if (input.deposit > 100_000) bad("deposit", "Deposit is above 100,000.")
  const match = input.match_pct
  const spins = input.spins
  const hasMatch = present(match) && match > 0
  const hasSpins = present(spins) && spins > 0
  if (present(match) && (match < 0 || match > 2000)) bad("match_pct", "Match % must be between 0 and 2000.")
  if (present(spins) && (spins < 0 || spins > 100_000 || !Number.isInteger(spins))) bad("spins", "Spins must be a whole number.")
  if (!hasMatch && !hasSpins) bad("match_pct", "Enter a match % or a number of spins. If the offer is neither, this checker cannot score it.")
  if (hasMatch && !present(input.wagering_multiplier)) bad("wagering_multiplier", "Enter the wagering multiple (0 if the terms say there is none).")
  if (present(input.wagering_multiplier) && (input.wagering_multiplier < 0 || input.wagering_multiplier > 500)) bad("wagering_multiplier", "Wagering must be between 0 and 500.")
  if (hasMatch && !input.wagering_base && present(input.wagering_multiplier) && input.wagering_multiplier > 0) bad("wagering_base", "Say what the wagering applies to: the bonus only, or deposit plus bonus.")
  if (hasSpins) {
    if (!present(input.spin_value) || input.spin_value <= 0) bad("spin_value", "Enter the value of each spin (for example 0.10). The terms usually state it; if not, the offer cannot be valued.")
    if (!present(input.spin_wagering)) bad("spin_wagering", "Enter the wagering on spin winnings (0 if none).")
  }
  if (present(input.spin_wagering) && (input.spin_wagering < 0 || input.spin_wagering > 500)) bad("spin_wagering", "Spin-winnings wagering must be between 0 and 500.")
  const game = input.game ?? "slots"
  if (!["slots", "live", "table"].includes(game)) bad("game", "Game must be slots, live or table.")
  if (game !== "slots" && !present(input.contribution_pct)) bad("contribution_pct", `Enter the % that ${game} games count toward wagering. Terms differ, so it is not assumed.`)
  if (present(input.contribution_pct) && (input.contribution_pct <= 0 || input.contribution_pct > 100)) bad("contribution_pct", "Game contribution must be above 0 and at most 100%. A game that counts 0% cannot clear the bonus.")
  for (const [field, value] of [["max_bonus", input.max_bonus], ["max_bet", input.max_bet], ["max_cashout", input.max_cashout], ["qualifying_stake", input.qualifying_stake], ["bet_size", input.bet_size]] as const) {
    if (present(value) && value <= 0 && !(field === "qualifying_stake" && value === 0)) bad(field, "Enter an amount above 0, or leave it blank when the terms do not state one.")
  }
  if (present(input.expiry_days) && (input.expiry_days <= 0 || input.expiry_days > 365)) bad("expiry_days", "Expiry must be between 1 and 365 days.")
  if (present(input.hours_per_day) && (input.hours_per_day <= 0 || input.hours_per_day > 24)) bad("hours_per_day", "Hours per day must be between 0 and 24.")
  return errors
}

/** The market-rule lines that were applied, so the answer says which rules shaped the figure. */
function rulesFor(input: BonusCheckInput): string[] {
  if (input.market === "uk") return ["UK: advertised wagering is capped at 10× (UKGC rule in force from 19 January 2026); the figure is modelled at the cap and the offer is flagged.", "UK: online slot stakes are capped at £5 (£2 for ages 18 to 24); mixed-product promotions are banned."]
  if (input.market === "on") return ["Ontario: bonus amounts are not shown on open pages before you opt in. Running this checker is the opt-in."]
  if (input.market === "other") return ["No market rules applied: the maths is the same engine without a wagering cap or stake cap. Check your regulator's rules separately."]
  return ["US (NJ, MI, PA): this checker models deposit-match and spin offers. Lossback and daily-spin offers use different maths: see the market calculator."]
}

export function checkBonus(input: BonusCheckInput): BonusCheckResult | { ok: false; errors: CheckError[] } {
  const errors = validateBonusCheck(input)
  if (errors.length > 0) return { ok: false, errors }
  const market = input.market
  const { symbol, code } = CURRENCY[market]
  const game: CheckGame = input.game ?? "slots"
  const deposit = input.deposit
  const matchPct = present(input.match_pct) && input.match_pct > 0 ? input.match_pct : 0
  const spins = present(input.spins) && input.spins > 0 ? input.spins : 0
  const hasMatch = matchPct > 0
  const multiple = hasMatch ? (input.wagering_multiplier as number) : 0
  const base: "bonus" | "deposit_plus_bonus" = input.wagering_base === "deposit_plus_bonus" ? "deposit_plus_bonus" : "bonus"
  const contribution = (present(input.contribution_pct) ? input.contribution_pct : 100) / 100
  const spinValue = spins > 0 ? (input.spin_value as number) : 0
  const spinWagering = spins > 0 ? (input.spin_wagering as number) : 0
  const maxBet = present(input.max_bet) ? input.max_bet : null
  const cashoutCap = present(input.max_cashout) ? input.max_cashout : null
  const sticky = input.sticky === true
  const assumptions: string[] = [`Games are modelled at ${Math.round(ASSUMED_RTP * 100)}% return to player, the same as every figure on Northline's boards.`]
  if (hasMatch && input.sticky == null) assumptions.push("The terms were not marked sticky or non-sticky, so the bonus is treated as non-sticky. Check the terms: stickiness changes what you can withdraw.")
  if (hasMatch && market === "uk") assumptions.push("The UK model values a bonus the same whether or not it is sticky, like the UK board. Stickiness is flagged, not priced.")
  if (hasMatch && multiple > 0 && game === "slots" && !present(input.contribution_pct)) assumptions.push("Slots are assumed to count 100% toward wagering.")
  if (spins > 0 && hasMatch && game !== "slots") assumptions.push("Spin winnings are assumed to be wagered on slots at 100%.")
  if (spins > 0 && !hasMatch && !present(input.qualifying_stake)) assumptions.push("No qualifying stake was entered for the spins, so the cost of playing one is not included.")
  if (!hasMatch && spins > 0 && market === "uk" && spinValue > 5) assumptions.push("UK slot stakes are capped at £5, so a spin worth more than that is valued at £5.")
  const engineMarket = ENGINE_MARKET[market]
  const weights = { slots: contribution, live: contribution, table: contribution }
  const matchTerms: CardTerms = {
    match_pct: matchPct,
    max_bonus_cap: present(input.max_bonus) ? input.max_bonus : null,
    wagering_multiplier: multiple,
    wagering_base: base,
    sticky,
    game_weighting: weights,
    max_bet: maxBet,
    max_cashout_cap: cashoutCap,
    wager_free_cashback_pct: null,
    offer_kind: "match",
    mixed_product: false,
  }
  const matchScore = hasMatch ? scoreCard(engineMarket, matchTerms, deposit, game) : null
  const spinTerms: CardTerms = {
    match_pct: null,
    max_bonus_cap: null,
    wagering_multiplier: spinWagering,
    wagering_base: "winnings",
    sticky: true,
    game_weighting: { slots: 1, live: 1, table: 1 },
    max_bet: maxBet,
    max_cashout_cap: cashoutCap,
    wager_free_cashback_pct: null,
    offer_kind: "spins",
    spins,
    spin_stake: spinValue,
    qualifying_stake: hasMatch ? 0 : (input.qualifying_stake ?? 0),
    mixed_product: false,
  }
  const spinScore = spins > 0 ? scoreCard(engineMarket, spinTerms, deposit, "slots") : null

  const bonus = hasMatch ? Math.min((deposit * matchPct) / 100, present(input.max_bonus) ? input.max_bonus : Number.POSITIVE_INFINITY) : 0
  const spinFace = spins * spinValue
  const spinCredited = spinFace * ASSUMED_RTP
  const baseAmount = base === "bonus" ? bonus : deposit + bonus
  const statedTurnover = (multiple > 0 ? (baseAmount * multiple) / contribution : 0) + (spinWagering > 0 ? spinCredited * spinWagering : 0)
  const modelledTurnover = (matchScore?.turnover ?? 0) + (spinScore?.turnover ?? 0)
  const netEv = (matchScore?.ev ?? 0) + (spinScore?.ev ?? 0)
  const houseEdgeCost = modelledTurnover * (1 - ASSUMED_RTP)
  // A sticky bonus cannot be withdrawn, only winnings above it. The board scorer does not deduct the bonus itself, so the
  // sticky-only-winnings value is shown next to it rather than hidden: calculateOntarioEv's sticky branch is generic maths.
  const stickyAlt = hasMatch && sticky
    ? calculateOntarioEv({ deposit, bonus, wagering: market === "uk" ? Math.min(multiple, 10) : multiple, contribution, rtp: ASSUMED_RTP, cashoutCap, isSticky: true, base }).netEv + (spinScore?.ev ?? 0)
    : null
  // UK: the engine models wagering at the 10× cap. For an offer that advertises more, also value it as advertised (no cap)
  // so the player sees what the illegal terms would cost, not only the capped figure.
  const ukOverCap = market === "uk" && (multiple > 10 || spinWagering > 10)
  const advertisedEv = ukOverCap
    ? (hasMatch ? scoreCard("on", matchTerms, deposit, game).ev : 0) + (spins > 0 ? scoreCard("on", spinTerms, deposit, "slots").ev : 0)
    : null
  const offerType = hasMatch && spins > 0 ? "match_and_spins" : hasMatch ? "match" : "spins"
  const amountsShown = market !== "on" || input.user_opted_in === true

  // Time to clear: turnover over bets per hour at the stake the player would use.
  const stakeSource: TimeToClear["stake_source"] = present(input.bet_size) ? "entered" : maxBet != null && maxBet < DEFAULT_BET ? "max_bet" : "assumed"
  let stake = present(input.bet_size) ? input.bet_size : maxBet != null ? Math.min(DEFAULT_BET, maxBet) : DEFAULT_BET
  if (market === "uk" && game === "slots" && stake > 5) {
    assumptions.push("UK slot stakes are capped at £5, so the time estimate uses £5 a bet.")
    stake = 5
  }
  if (maxBet != null && stake > maxBet) {
    assumptions.push(`The stake for the time estimate was lowered to the ${fmt(symbol, maxBet)} maximum bet.`)
    stake = maxBet
  }
  const hoursPerDay = present(input.hours_per_day) ? input.hours_per_day : DEFAULT_HOURS_PER_DAY
  if (!present(input.hours_per_day)) assumptions.push(`Time per day is assumed to be ${DEFAULT_HOURS_PER_DAY} hour.`)
  if (stakeSource === "assumed") assumptions.push(`No stake was entered for the time estimate, so ${fmt(symbol, DEFAULT_BET)} a bet is assumed. Change it to match how you play.`)
  const rph = ROUNDS_PER_HOUR[game]
  const rounds = modelledTurnover > 0 ? Math.ceil(modelledTurnover / stake) : 0
  const hours = rounds / rph
  const days = hours / hoursPerDay
  const expiry = present(input.expiry_days) ? input.expiry_days : null
  const time: TimeToClear = {
    stake: r2(stake),
    stake_source: stakeSource,
    rounds_per_hour: rph,
    rounds,
    hours: r2(hours),
    hours_per_day: hoursPerDay,
    days: Math.round(days * 10) / 10,
    expiry_days: expiry,
    fits_expiry: expiry == null ? null : days <= expiry,
  }

  // ----- where the catch is -----
  const flags: CheckFlag[] = []
  const add = (id: string, level: FlagLevel, title: string, detail: string) => flags.push({ id, level, title, detail })
  const m = (v: number) => fmt(symbol, v)
  if (market === "uk" && multiple > 10) {
    add("uk_cap", "high", `${multiple}× is above the UK 10× cap`, `UK rules cap wagering on a bonus at 10×. An offer advertising ${multiple}× breaks them, so check that the operator holds a UK Gambling Commission licence. The headline figure is modelled at the 10× cap, not at ${multiple}×.${advertisedEv != null ? ` Valued exactly as advertised, with no cap, the offer is worth ${m(advertisedEv)} on a ${m(deposit)} deposit.` : ""}`)
  }
  if (market === "uk" && spinWagering > 10) {
    add("uk_cap_spins", "high", `${spinWagering}× on spin winnings is above the UK 10× cap`, "UK rules cap wagering on spin winnings at 10× as well. Check the operator's licence.")
  }
  if (hasMatch && multiple === 0 && spins === 0) {
    add("no_wagering", "positive", "No wagering on the bonus", "The terms state no wagering, so the bonus is paid out as cash. Look for other limits: a cashout cap, a short expiry, or a minimum deposit.")
  }
  if (hasMatch && multiple > 0 && base === "deposit_plus_bonus") {
    add("base", "high", "Wagering applies to deposit plus bonus", `${multiple}× is on your deposit and the bonus together (${m(baseAmount)}), so you must stake ${m(baseAmount * multiple)} before withdrawing. The same multiple on the bonus alone would be ${m(bonus * multiple)}.`)
  }
  if (hasMatch && present(input.max_bonus) && (deposit * matchPct) / 100 > input.max_bonus) {
    add("cap", "medium", `The ${m(input.max_bonus)} cap limits the bonus`, `At a ${m(deposit)} deposit the match would be ${m((deposit * matchPct) / 100)}, but it stops at ${m(input.max_bonus)}. A deposit above ${m(Math.round((input.max_bonus * 100) / matchPct))} earns no extra bonus.`)
  }
  if (hasMatch && sticky) {
    add("sticky", "high", "Sticky bonus", `A sticky bonus cannot be withdrawn: only winnings above it can. If you stop early, the bonus stays behind.${stickyAlt != null ? ` Valued that way, this session is worth about ${m(stickyAlt)} on average, against ${m(netEv)} on the board's basis.` : ""}`)
  } else if (hasMatch && input.sticky == null) {
    add("sticky_unknown", "medium", "Sticky or not is not stated", "Terms that do not say whether the bonus is sticky usually hide a catch. Find the line before depositing.")
  }
  if (cashoutCap != null && (bonus > cashoutCap || (spinFace > 0 && spinFace > cashoutCap))) {
    add("cashout", "high", `Winnings are capped at ${m(cashoutCap)}`, `You can keep at most ${m(cashoutCap)} from this offer, however much you win. The credited value (${m(Math.max(bonus, spinFace))}) is above that.`)
  } else if (cashoutCap != null) {
    add("cashout_info", "info", `Winnings are capped at ${m(cashoutCap)}`, "The cap is above the credited value, so it only matters if you win big.")
  }
  if (contribution < 1) {
    add("weight", contribution <= 0.2 ? "high" : "medium", `${game} counts ${Math.round(contribution * 100)}% toward wagering`, `Only ${Math.round(contribution * 100)}% of each bet counts, so ${m(baseAmount * multiple)} of wagering needs ${m(statedTurnover)} of bets.`)
  }
  if (spins > 0 && spinWagering > 0) {
    add("spin_wagering", spinWagering >= 20 ? "high" : "medium", `${spinWagering}× wagering on spin winnings`, `Winnings from the ${spins} spins (worth about ${m(spinCredited)} on average) must be wagered ${spinWagering}× before withdrawal.`)
  } else if (spins > 0) {
    add("spin_clean", "positive", "No wagering on spin winnings", "Winnings from the spins are paid as cash. Check the spin value and any cashout cap: that is where the cost hides.")
  }
  if (spins > 0 && !hasMatch && present(input.qualifying_stake) && input.qualifying_stake > 0) {
    add("qualifying", "medium", `You must stake ${m(input.qualifying_stake)} first`, `The spins unlock only after a real-money stake, and playing it costs about ${m(input.qualifying_stake * (1 - ASSUMED_RTP))} on average.`)
  }
  if (maxBet != null && modelledTurnover > 0) {
    const bets = Math.ceil(modelledTurnover / maxBet)
    add("max_bet", bets > 500 ? "high" : "medium", `Maximum bet ${m(maxBet)} while wagering`, `At the limit, ${m(modelledTurnover)} of turnover takes at least ${bets.toLocaleString("en-GB")} bets. Going over the limit usually voids the bonus and any winnings.`)
  } else if (maxBet == null && hasMatch && multiple > 0) {
    add("max_bet_unknown", "info", "No maximum bet entered", "Most bonuses limit the stake while you wager. Find it in the terms: breaking it can void the bonus.")
  }
  if (expiry == null && (hasMatch ? multiple > 0 : spinWagering > 0)) {
    add("expiry_unknown", "info", "No expiry entered", "Wagering must be finished before the bonus expires, often within 7 to 30 days. Enter it to see whether your pace fits.")
  } else if (expiry != null && time.fits_expiry === false) {
    add("expiry", "high", "You may not finish before it expires", `At ${m(time.stake)} a bet and ${time.hours_per_day} hour a day, clearing takes about ${time.days} days. The bonus expires in ${expiry}.`)
  } else if (expiry != null && expiry < 7 && modelledTurnover > 0) {
    add("expiry_short", "medium", `Only ${expiry} days to clear`, `You would need about ${time.days} days at ${time.hours_per_day} hour a day.`)
  }
  if (market === "on" || market === "nj" || market === "mi" || market === "pa") {
    // Market note flags stay informational; they carry no amounts.
    if (market === "on") add("ontario", "info", "Ontario amounts shown because you asked", "Northline's open pages do not show Ontario bonus amounts. Running this checker is your request to see them.")
    else add("us_scope", "info", "Match and spin offers only", "Lossback and daily-spin offers are valued differently. Use the market calculator for those.")
  }
  const evPct = deposit > 0 ? (netEv / deposit) * 100 : 0
  const be = hasMatch && multiple > 0 ? breakEvenWagering({ deposit, bonus, base, contribution, rtp: ASSUMED_RTP }) : null
  if (be != null && multiple > be) {
    add("break_even", netEv < 0 ? "high" : "medium", `Break-even wagering is about ${be}×, this asks for ${multiple}×`, `Above ${be}× the house edge on the wagering costs more than the bonus pays, on average.`)
  }
  if (netEv < 0 && !flags.some((flag) => flag.level === "high")) {
    add("negative", "high", "Costs money on average", `The expected cost of clearing is ${m(-netEv)}. A bonus can still be worth taking if you value the extra play, but that is the price.`)
  }
  const order: Record<FlagLevel, number> = { high: 0, medium: 1, info: 2, positive: 3 }
  flags.sort((a, b) => order[a.level] - order[b.level])

  const stepsList: { label: string; formula: string }[] = []
  if (hasMatch) {
    stepsList.push({ label: "Bonus credited", formula: `${matchPct}% × ${m(deposit)}${present(input.max_bonus) ? `, capped at ${m(input.max_bonus)}` : ""} = ${m(bonus)}` })
    stepsList.push({ label: "Wagering requirement", formula: multiple === 0 ? "none" : `${multiple}× ${base === "bonus" ? `bonus ${m(bonus)}` : `deposit + bonus ${m(deposit + bonus)}`} = ${m(baseAmount * multiple)}` })
  }
  if (spins > 0) {
    stepsList.push({ label: "Spins", formula: `${spins} × ${m(spinValue)} = ${m(spinFace)} face value; about ${m(spinCredited)} credited on average at ${Math.round(ASSUMED_RTP * 100)}% return` })
    if (spinWagering > 0) stepsList.push({ label: "Spin-winnings wagering", formula: `${spinWagering}× ${m(spinCredited)} = ${m(spinCredited * spinWagering)}` })
  }
  stepsList.push({ label: "Turnover you must bet", formula: `${m(statedTurnover)}${contribution < 1 ? ` (the requirement divided by the ${Math.round(contribution * 100)}% game contribution)` : ""}${market === "uk" && (multiple > 10 || spinWagering > 10) ? `; modelled at ${m(modelledTurnover)} under the 10× cap` : ""}` })
  stepsList.push({ label: "Expected house-edge cost", formula: `${m(modelledTurnover)} × ${Math.round((1 - ASSUMED_RTP) * 100)}% = ${m(houseEdgeCost)}` })
  stepsList.push({ label: "Net expected value", formula: `${m(netEv)}, from the same engine as the boards. It also counts the cashout cap, any cash-play cost and the sticky or non-sticky treatment.` })

  const verdict = netEv > 0.005
    ? `On average this offer is worth ${m(netEv)} on a ${m(deposit)} deposit. That is a long-run average across many players, not a result you can count on in one session.`
    : netEv < -0.005
      ? `On average this offer costs ${m(-netEv)} on a ${m(deposit)} deposit, once the wagering is played through.`
      : `On average this offer is worth about nothing on a ${m(deposit)} deposit.`
  const withheld = !amountsShown
  const base0: BonusCheckResult = {
    ok: true,
    market,
    market_name: MARKET_NAME[market],
    currency: code,
    amounts: withheld ? "withheld" : "shown",
    offer_type: offerType,
    deposit,
    bonus_credit: r2(bonus),
    spins_face_value: spins > 0 ? r2(spinFace) : null,
    wagering_stated: [hasMatch ? (multiple === 0 ? "no wagering" : `${multiple}× ${base === "bonus" ? "bonus" : "deposit + bonus"}`) : null, spins > 0 ? (spinWagering === 0 ? "no wagering on spin winnings" : `${spinWagering}× spin winnings`) : null].filter(Boolean).join("; "),
    required_turnover: r2(statedTurnover),
    modelled_turnover: r2(modelledTurnover),
    house_edge_cost: r2(houseEdgeCost),
    net_ev: r2(netEv),
    net_ev_pct_of_deposit: Math.round(evPct * 10) / 10,
    net_ev_if_sticky: stickyAlt == null ? null : r2(stickyAlt),
    net_ev_as_advertised: advertisedEv == null ? null : r2(advertisedEv),
    break_even_wagering: be,
    verdict,
    time_to_clear: modelledTurnover > 0 ? time : null,
    steps: stepsList,
    flags,
    assumptions,
    rules_applied: rulesFor(input),
    engine: "scoreCard (the Northline index scorer), 96% return to player",
  }
  if (!withheld) return base0
  // Ontario without an opt-in: structure only. No credited amounts, no turnover amounts, no EV.
  return {
    ...base0,
    bonus_credit: null,
    spins_face_value: null,
    required_turnover: null,
    modelled_turnover: null,
    house_edge_cost: null,
    net_ev: null,
    net_ev_pct_of_deposit: null,
    net_ev_if_sticky: null,
    net_ev_as_advertised: null,
    verdict: "Ontario amounts are shown only after you ask for them. Submit the checker with user_opted_in set to see the figures.",
    time_to_clear: null,
    steps: [],
    flags: flags.filter((flag) => !/\$|£|C\$/.test(flag.detail + flag.title)),
  }
}
