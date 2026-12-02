import { z } from "zod"

/** Slots house edge used for every game. Live and table inflate wagering volume by 1 / contribution. */
export const SLOTS_HOUSE_EDGE = 0.04

/**
 * Non-sticky bonuses are paid only if the cash balance is lost before the player withdraws.
 * 0.45 is the share of sessions modelled as touching the bonus.
 */
export const NON_STICKY_TOUCH = 0.45

export const DEPOSIT_TIERS = [20, 50, 100, 500] as const
export type DepositTier = (typeof DEPOSIT_TIERS)[number]
export type PlayGame = "slots" | "live" | "table"

export const playTermsSchema = z.object({
  match_pct: z.number().nullable(),
  max_bonus_cap: z.number().nullable(),
  wagering_multiplier: z.number().nullable(),
  wagering_base: z.enum(["bonus", "deposit_plus_bonus", "winnings"]),
  sticky: z.boolean(),
  game_weighting: z.object({
    slots: z.number(),
    live: z.number(),
    table: z.number(),
  }),
  max_bet: z.number().nullable(),
  max_cashout_cap: z.number().nullable(),
  wager_free_cashback_pct: z.number().nullable().default(null),
  spins: z.number().nonnegative().optional(),
  spin_stake: z.number().nonnegative().optional(),
  qualifying_stake: z.number().nonnegative().optional(),
  side_bonus: z.number().nonnegative().optional(),
  side_wagering: z.number().nonnegative().optional(),
})

export type PlayTerms = z.infer<typeof playTermsSchema>

export type PlayEv = {
  bonus_eur: number
  realizable_eur: number
  wagering_volume_eur: number
  expected_loss_eur: number
  net_ev_eur: number
  touch_probability: number
  house_edge: number
  game: PlayGame
  deposit: number
}

export function playEv(terms: PlayTerms, deposit: number, game: PlayGame = "slots"): PlayEv {
  const weight = terms.game_weighting[game]
  if (terms.wagering_base === "winnings") {
    return playEvWinnings(terms, deposit, game, weight)
  }
  const bonus = bonusAmount(terms, deposit)
  const realizable = terms.max_cashout_cap == null ? bonus : Math.min(bonus, Math.max(0, terms.max_cashout_cap))
  const multiple = terms.wagering_multiplier ?? 0
  if (multiple > 0 && !(weight > 0)) {
    return {
      bonus_eur: round2(bonus),
      realizable_eur: round2(realizable),
      wagering_volume_eur: 0,
      expected_loss_eur: 0,
      net_ev_eur: 0,
      touch_probability: 0,
      house_edge: SLOTS_HOUSE_EDGE,
      game,
      deposit,
    }
  }
  const base = multiple <= 0 ? 0 : terms.wagering_base === "bonus" ? realizable : deposit + bonus
  const volume = multiple <= 0 ? 0 : (multiple * base) / weight
  const loss = volume * SLOTS_HOUSE_EDGE
  const touch = terms.sticky || multiple <= 0 ? 1 : NON_STICKY_TOUCH
  const net = touch * (realizable - loss) + sideBonusEv(terms)
  return {
    bonus_eur: round2(bonus),
    realizable_eur: round2(realizable),
    wagering_volume_eur: round2(volume),
    expected_loss_eur: round2(loss),
    net_ev_eur: round2(net),
    touch_probability: touch,
    house_edge: SLOTS_HOUSE_EDGE,
    game,
    deposit,
  }
}

/**
 * Wagering base "winnings": 0× or N× applies only to free-spin winnings.
 * Face value V = spins × stake. Expected credited winnings are V × (1 − house edge)
 * after the spins themselves. Playthrough volume is N × credited / contribution.
 * Qualifying cash stake (if any) is charged as a separate cash-play house-edge cost.
 * The credited winnings are already in hand, so the non-sticky touch haircut is not applied.
 */
function playEvWinnings(terms: PlayTerms, deposit: number, game: PlayGame, weight: number): PlayEv {
  const face = Math.max(0, (terms.spins ?? 0) * (terms.spin_stake ?? 0))
  const credited = face * (1 - SLOTS_HOUSE_EDGE)
  const realizable = terms.max_cashout_cap == null ? credited : Math.min(credited, Math.max(0, terms.max_cashout_cap))
  const multiple = terms.wagering_multiplier ?? 0
  if (multiple > 0 && !(weight > 0)) {
    return {
      bonus_eur: round2(face),
      realizable_eur: round2(realizable),
      wagering_volume_eur: 0,
      expected_loss_eur: 0,
      net_ev_eur: 0,
      touch_probability: 0,
      house_edge: SLOTS_HOUSE_EDGE,
      game,
      deposit,
    }
  }
  const volume = multiple <= 0 ? 0 : (multiple * credited) / weight
  const loss = volume * SLOTS_HOUSE_EDGE
  const qualifying = Math.max(0, terms.qualifying_stake ?? 0)
  const cashCost = qualifying * SLOTS_HOUSE_EDGE
  const net = realizable - loss - cashCost + sideBonusEv(terms)
  return {
    bonus_eur: round2(face),
    realizable_eur: round2(realizable),
    wagering_volume_eur: round2(volume),
    expected_loss_eur: round2(loss),
    net_ev_eur: round2(net),
    touch_probability: 1,
    house_edge: SLOTS_HOUSE_EDGE,
    game,
    deposit,
  }
}

/** Flat extra bonus (for example a $25 1× credit next to a deposit match). */
function sideBonusEv(terms: PlayTerms): number {
  const bonus = terms.side_bonus ?? 0
  if (bonus <= 0) return 0
  const multiple = terms.side_wagering ?? 0
  const volume = multiple <= 0 ? 0 : multiple * bonus
  return Math.max(0, bonus - volume * SLOTS_HOUSE_EDGE)
}

export function evByTier(terms: PlayTerms, game: PlayGame = "slots"): Record<DepositTier, PlayEv> {
  return {
    20: playEv(terms, 20, game),
    50: playEv(terms, 50, game),
    100: playEv(terms, 100, game),
    500: playEv(terms, 500, game),
  }
}

/** Player-facing score. Commission is not an input. */
export function fairnessScore(input: {
  net_ev_eur: number
  sticky: boolean
  max_cashout_cap: number | null
  bonus_eur: number
  max_bet: number | null
  trust: number
}): number {
  let penalty = 0
  if (input.sticky) penalty += 20
  if (input.max_cashout_cap != null && input.bonus_eur > input.max_cashout_cap) penalty += 15
  if (input.max_bet != null && input.max_bet <= 5) penalty += 10
  const evPoints = Math.max(-40, Math.min(40, input.net_ev_eur / 5))
  const raw = 40 + evPoints + input.trust * 0.4 - penalty
  return Math.round(Math.max(0, Math.min(100, raw)))
}

export function rankByFairness<T extends { fairness: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.fairness - a.fairness)
}

function bonusAmount(terms: PlayTerms, deposit: number): number {
  if (terms.wager_free_cashback_pct != null && terms.wager_free_cashback_pct > 0 && (terms.match_pct == null || terms.match_pct <= 0)) {
    return (deposit * terms.wager_free_cashback_pct) / 100
  }
  if (terms.match_pct == null || terms.match_pct <= 0) return 0
  const raw = (deposit * terms.match_pct) / 100
  if (terms.max_bonus_cap == null) return raw
  return Math.min(raw, terms.max_bonus_cap)
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
