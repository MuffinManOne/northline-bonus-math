import { describe, expect, it } from "vitest"
import {
  bonusFundsValue,
  calculateOntarioEv,
  calculateUkEv,
  calculateUsLossbackEv,
  denmarkOffer,
  dripValue,
  estoniaLossCashback,
  finlandScore,
  lossbackCashEquivalent,
  lossbackNormal,
  lossbackRefund,
  lossbackStudy,
  auditBonusEv,
  matchSession,
  ontarioNonSticky,
  ontarioParachute,
  ontarioStickyClosedForm,
  ontarioStickySim,
  rankDenmark,
  scoreCard,
  swedenOffer,
  ukOffer,
  ukStakeCap,
} from "../src/engine.js"

describe("shared bonus account", () => {
  it("floors bonus funds at zero and caps cashout before any deposit subtraction", () => {
    expect(bonusFundsValue(100, 1000, 0.04, null)).toBeCloseTo(60, 6)
    expect(bonusFundsValue(100, 5000, 0.04, null)).toBe(0)
    expect(bonusFundsValue(100, 0, 0.04, 40)).toBe(40)
  })
})

describe("United Kingdom", () => {
  it("applies the 10× cap on a bonus-only base and keeps the cash-play cost separate", () => {
    const result = ukOffer({
      deposit: 100,
      match: 1,
      bonusCap: null,
      wagering: 10,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      spins: 0,
      spinStake: 0,
      spinRtp: 0.96,
      spinWagering: 0,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 30,
      mixedProduct: false,
    })
    expect(result.turnover).toBeCloseTo(1000, 6)
    expect(result.bonusEv).toBeCloseTo(60, 6)
    expect(result.cashPlayCost).toBeCloseTo(4, 6)
    expect(result.total).toBeCloseTo(56, 6)
    expect(result.compliant).toBe(true)
  })

  it("keeps £76 for a 5× bonus-only card and £56 for the 10× card at 96% RTP", () => {
    const shared = {
      match_pct: 100,
      max_bonus_cap: 100,
      wagering_base: "bonus" as const,
      sticky: false,
      game_weighting: { slots: 1, live: 0.1, table: 0.1 },
      max_bet: null,
      max_cashout_cap: null,
      wager_free_cashback_pct: null,
    }
    const ten = scoreCard("uk", { ...shared, wagering_multiplier: 10 }, 100, "slots")
    const five = scoreCard("uk", { ...shared, wagering_multiplier: 5 }, 100, "slots")
    expect(ten.turnover).toBeCloseTo(1000, 6)
    expect(ten.bonusEv).toBeCloseTo(60, 6)
    expect(ten.cashCost).toBeCloseTo(4, 6)
    expect(ten.ev).toBeCloseTo(56, 6)
    expect(five.turnover).toBeCloseTo(500, 6)
    expect(five.bonusEv).toBeCloseTo(80, 6)
    expect(five.cashCost).toBeCloseTo(4, 6)
    expect(five.ev).toBeCloseTo(76, 6)
  })

  it("does not charge the deposit house edge twice when the base is deposit plus bonus", () => {
    const result = ukOffer({
      deposit: 100,
      match: 1,
      bonusCap: null,
      wagering: 10,
      base: "deposit_plus_bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      spins: 0,
      spinStake: 0,
      spinRtp: 0.96,
      spinWagering: 0,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 26,
      mixedProduct: false,
    })
    expect(result.turnover).toBeCloseTo(2000, 6)
    expect(result.bonusEv).toBeCloseTo(20, 6)
    expect(result.cashPlayCost).toBe(0)
    expect(result.total).toBeCloseTo(20, 6)
  })

  it("shows a 40× card at the legal 10× and marks it non-compliant", () => {
    const result = ukOffer({
      deposit: 100,
      match: 1,
      bonusCap: null,
      wagering: 40,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      spins: 0,
      spinStake: 0,
      spinRtp: 0.96,
      spinWagering: 0,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 30,
      mixedProduct: false,
    })
    expect(result.wageringUsed).toBe(10)
    expect(result.compliant).toBe(false)
    expect(calculateUkEv({
      deposit: 100,
      match: 1,
      bonusCap: null,
      wagering: 40,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      spins: 0,
      spinStake: 0,
      spinRtp: 0.96,
      spinWagering: 0,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 30,
      mixedProduct: false,
    }).rankedEv).toBeNull()
  })

  it("caps spin stakes at £2 under 25 and £5 from 25, and values the spins", () => {
    expect(ukStakeCap(21)).toBe(2)
    expect(ukStakeCap(25)).toBe(5)
    const young = ukOffer({
      deposit: 20,
      match: 0,
      bonusCap: null,
      wagering: 0,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      spins: 50,
      spinStake: 5,
      spinRtp: 0.96,
      spinWagering: 10,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 21,
      mixedProduct: false,
    })
    expect(young.stakeUsed).toBe(2)
    expect(young.compliant).toBe(false)
    const credited = 50 * 2 * 0.96
    const cost = credited * 10 * 0.04
    expect(young.spinsEv).toBeCloseTo(credited - cost, 6)
  })

  it("rejects a mixed-product promotion", () => {
    const result = ukOffer({
      deposit: 50,
      match: 1,
      bonusCap: null,
      wagering: 5,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      spins: 0,
      spinStake: 0,
      spinRtp: 0.96,
      spinWagering: 0,
      spinContribution: 1,
      spinCashoutCap: null,
      age: 30,
      mixedProduct: true,
    })
    expect(result.compliant).toBe(false)
  })
})

describe("Ontario", () => {
  it("uses the corrected sticky value, not the double-counted expression", () => {
    const corrected = ontarioStickyClosedForm({
      deposit: 100,
      bonus: 100,
      wagering: 10,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
    })
    expect(corrected.cashout).toBeCloseTo(20, 6)
    expect(corrected.ev).toBeCloseTo(-80, 6)
    expect(corrected.rejected).toBeCloseTo(12, 6)
    const simulated = ontarioStickySim({
      deposit: 100,
      bonus: 100,
      wagering: 10,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      bet: 1,
      volatility: "none",
      paths: 1,
      seed: 1,
    })
    expect(simulated.ev).toBeCloseTo(-80, 4)
    expect(simulated.ev).not.toBeCloseTo(corrected.rejected, 0)
  })

  it("caps the cashout, then subtracts the deposit", () => {
    const capped = ontarioStickyClosedForm({
      deposit: 100,
      bonus: 100,
      wagering: 1,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: 10,
    })
    expect(capped.cashout).toBe(10)
    expect(capped.ev).toBeCloseTo(-90, 6)
  })

  it("adds bonus wagering only after the cash busts", () => {
    const held = ontarioNonSticky({
      deposit: 100,
      bonus: 50,
      wagering: 10,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      bet: 10,
      volatility: "high",
      withdrawAt: 100,
      maxBets: 20,
      paths: 50,
      seed: 7,
    })
    expect(held.pBust).toBe(0)
    expect(held.ev).toBeCloseTo(0, 6)

    const allIn = ontarioNonSticky({
      deposit: 100,
      bonus: 50,
      wagering: 0,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      bet: 100,
      volatility: "high",
      withdrawAt: 10_000,
      maxBets: 1,
      paths: 4000,
      seed: 11,
    })
    expect(allIn.pBust).toBeGreaterThan(0.85)
    expect(allIn.pBust).toBeLessThan(0.95)
    expect(allIn.ev).toBeCloseTo(allIn.cashPnl + allIn.pBust * allIn.bonusOnBust, 6)
  })
})

describe("New Jersey and Michigan lossback and drips", () => {
  it("pays a capped refund only on a loss, then haircuts it for wagering", () => {
    expect(lossbackRefund(-100, 0.25, 50)).toBe(25)
    expect(lossbackRefund(-1000, 0.25, 50)).toBe(50)
    expect(lossbackRefund(40, 0.25, 50)).toBe(0)
    expect(lossbackCashEquivalent(100, 10, 1, 0.04)).toBeCloseTo(60, 6)
    expect(lossbackCashEquivalent(100, 0, 1, 0.04)).toBe(100)
  })

  it("keeps bet size irrelevant at zero volatility and relevant once the session can swing", () => {
    const flat = lossbackStudy({
      turnover: 100,
      bets: [1, 100],
      rtp: 0.96,
      volatility: "none",
      alpha: 1,
      cap: 50,
      wagering: 0,
      contribution: 1,
      paths: 10,
      seed: 1,
    })
    expect(flat.byBet[0]?.total).toBeCloseTo(flat.byBet[1]?.total ?? 0, 6)
    expect(flat.meanResult).toBeCloseTo(-4, 6)

    const wild = lossbackStudy({
      turnover: 100,
      bets: [2, 100],
      rtp: 0.96,
      volatility: "high",
      alpha: 1,
      cap: 50,
      wagering: 0,
      contribution: 1,
      paths: 800,
      seed: 99,
    })
    const small = wild.byBet[0]?.total ?? 0
    const large = wild.byBet[1]?.total ?? 0
    expect(Math.abs(small - large)).toBeGreaterThan(1)
  })

  it("discounts each drip day by the chance it is claimed", () => {
    const open = dripValue([
      { spins: 10, stake: 1, rtp: 0.96, wagering: 0, contribution: 1, cashoutCap: null, claimProbability: 1 },
      { spins: 10, stake: 1, rtp: 0.96, wagering: 0, contribution: 1, cashoutCap: null, claimProbability: 0.5 },
    ])
    expect(open.days[0]).toBeCloseTo(9.6, 6)
    expect(open.total).toBeCloseTo(14.4, 6)
    const wagered = dripValue([
      { spins: 10, stake: 1, rtp: 0.96, wagering: 10, contribution: 1, cashoutCap: null, claimProbability: 1 },
    ])
    expect(wagered.total).toBeCloseTo(9.6 - 9.6 * 10 * 0.04, 6)
  })
})

describe("Denmark", () => {
  it("turns DKK 1,000 at 10× deposit-plus-bonus into DKK 20,000 of turnover", () => {
    const result = denmarkOffer({
      deposit: 1000,
      match: 1,
      wagering: 10,
      base: "deposit_plus_bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
    })
    expect(result.bonus).toBe(1000)
    expect(result.turnover).toBe(20000)
    expect(result.bonusEv).toBeCloseTo(200, 6)
    expect(result.cashPlayCost).toBe(0)
    expect(result.ev).toBeCloseTo(200, 6)
    expect(result.costPerDkk).toBeCloseTo(-0.2, 6)
    expect(result.compliant).toBe(true)
  })

  it("ranks the lowest cost per krone first and drops an 11× offer from the legal set", () => {
    const legal = denmarkOffer({
      deposit: 1000,
      match: 1,
      wagering: 10,
      base: "deposit_plus_bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
    })
    const cheaper = denmarkOffer({
      deposit: 1000,
      match: 1,
      wagering: 5,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
    })
    const illegal = denmarkOffer({
      deposit: 1000,
      match: 1,
      wagering: 15,
      base: "bonus",
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
    })
    expect(illegal.compliant).toBe(false)
    const ranked = rankDenmark([
      { name: "legal", costPerDkk: legal.costPerDkk, fairness: 10 },
      { name: "cheaper", costPerDkk: cheaper.costPerDkk, fairness: 10 },
    ])
    expect(ranked.map((row) => row.name)).toEqual(["cheaper", "legal"])
  })
})

describe("session floor and the two new markets", () => {
  it("lets a taken deposit-plus-bonus offer cost the deposit, and no more", () => {
    const taken = matchSession({ deposit: 100, bonus: 100, turnover: 8000, houseEdge: 0.04, base: "deposit_plus_bonus", cashoutCap: null })
    expect(taken.bonusEv).toBe(0)
    expect(taken.total).toBe(0)
    const good = matchSession({ deposit: 100, bonus: 100, turnover: 2000, houseEdge: 0.04, base: "deposit_plus_bonus", cashoutCap: null })
    expect(good.total).toBeCloseTo(20, 6)
  })

  it("uses the analytic sticky path when it matches the seeded simulation", () => {
    const result = calculateOntarioEv({
      deposit: 100,
      bonus: 100,
      wagering: 10,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      isSticky: true,
    })
    expect(result.netEv).toBeCloseTo(-80, 4)
    expect(result.source).toBe("analytic")
  })

  it("checks the US normal lossback against the zero-variance simulation", () => {
    const fast = calculateUsLossbackEv({
      state: "PA",
      planned24hTurnover: 200,
      sessionStdDev: 1,
      gameRtp: 0.96,
      lossbackRate: 0.25,
      lossbackCap: 50,
      lossbackWagering: 0,
      gameContribution: 1,
      dripDays: 2,
      spinsPerDay: 10,
      spinStake: 0.2,
      dailyClaimRate: 1,
      spinWagering: 0,
    })
    const flat = lossbackStudy({
      turnover: 200,
      bets: [1],
      rtp: 0.96,
      volatility: "none",
      alpha: 0.25,
      cap: 50,
      wagering: 0,
      contribution: 1,
      paths: 1,
      seed: 1,
    })
    expect(Math.abs(fast.fastPath - flat.total)).toBeLessThan(5)
    expect(fast.dripEv).toBeGreaterThan(0)
    expect(fast.market).toBe("US_PA")
  })

  it("publishes the Ontario parachute as one pass of the deposit plus the bonus only on a bust", () => {
    const published = ontarioParachute({
      deposit: 100,
      bonus: 100,
      wagering: 10,
      contribution: 1,
      rtp: 0.96,
      cashoutCap: null,
      cashBustProbability: 0.5,
    })
    expect(published.cashPnl).toBeCloseTo(-4, 6)
    expect(published.bonusOnBust).toBeCloseTo(60, 6)
    expect(published.ev).toBeCloseTo(26, 6)
  })

  it("raises the closed-form lossback when the session swings more", () => {
    const low = lossbackNormal({ turnover: 2000, stdDev: 100, rtp: 0.96, alpha: 1, cap: 1000, wagering: 1, contribution: 1 })
    const high = lossbackNormal({ turnover: 2000, stdDev: 800, rtp: 0.96, alpha: 1, cap: 1000, wagering: 1, contribution: 1 })
    expect(high).toBeGreaterThan(low)
  })

  it("keeps a licensed Swedish high-RTP card ahead of a hard welcome, and drops an unlicensed name", () => {
    const hard = swedenOffer({
      deposit: 1000,
      match: 1,
      bonusCap: 1000,
      wagering: 20,
      base: "bonus",
      contribution: 1,
      rtp: 0.94,
      cashoutCap: null,
      monthlyTurnover: 20000,
      ongoingRtp: 0.94,
      licensed: true,
      clearingDays: 60,
    })
    const light = swedenOffer({
      deposit: 1000,
      match: 0,
      bonusCap: 0,
      wagering: 0,
      base: "bonus",
      contribution: 1,
      rtp: 0.965,
      cashoutCap: null,
      monthlyTurnover: 20000,
      ongoingRtp: 0.965,
      licensed: true,
      clearingDays: 60,
    })
    expect(light.ev).toBeGreaterThan(hard.ev)
    const offshore = swedenOffer({
      deposit: 1000,
      match: 0,
      bonusCap: 0,
      wagering: 0,
      base: "bonus",
      contribution: 1,
      rtp: 0.965,
      cashoutCap: null,
      monthlyTurnover: 20000,
      ongoingRtp: 0.965,
      licensed: false,
      clearingDays: 60,
    })
    expect(offshore.compliant).toBe(false)
  })

  it("scores an Estonian loss-cashback card on its own, not as the winner of two products", () => {
    const cashback = estoniaLossCashback({ turnover: 1000, rate: 0.15, wagering: 0, contribution: 1, rtp: 0.96 })
    expect(cashback).toBeCloseTo(-34, 6)
    expect(cashback).toBeGreaterThan(-100)
  })
})

describe("Finland", () => {
  it("prices 0.940 against 0.962 and blocks links before 1 July 2027", () => {
    const weak = finlandScore({
      rtp: 0.94,
      turnover: 1000,
      perk: 0,
      delayHours: 48,
      paymentLimit: 200,
      plannedWithdrawal: 500,
      licensed: false,
      now: "2026-11-29",
    })
    const stronger = finlandScore({
      rtp: 0.962,
      turnover: 1000,
      perk: 0,
      delayHours: 48,
      paymentLimit: 200,
      plannedWithdrawal: 500,
      licensed: false,
      now: "2026-11-29",
    })
    expect(weak.evPerBet).toBeCloseTo(-0.06, 6)
    expect(stronger.evPerBet).toBeCloseTo(-0.038, 6)
    expect(stronger.evSession - weak.evSession).toBeCloseTo(22, 6)
    expect(stronger.score - weak.score).toBeCloseTo(22, 6)
    expect(weak.linksAllowed).toBe(false)
    const later = finlandScore({
      rtp: 0.962,
      turnover: 100,
      perk: 0,
      delayHours: 0,
      paymentLimit: null,
      plannedWithdrawal: 0,
      licensed: true,
      now: "2027-07-01",
    })
    expect(later.linksAllowed).toBe(true)
    expect(later.friction).toBe(0)
  })
})

describe("auditBonusEv", () => {
  it("delegates to matchSession and never reimplements the cash-play rule", () => {
    const audited = auditBonusEv({
      deposit: 100,
      match_rate: 1,
      wagering_multiplier: 10,
      wagering_base: "bonus",
      rtp: 0.96,
      game_contribution: 1,
    })
    const bonus = 100
    const turnover = 10 * bonus
    const session = matchSession({
      deposit: 100,
      bonus,
      turnover,
      houseEdge: 0.04,
      base: "bonus",
      cashoutCap: null,
    })
    expect(audited.effective_turnover).toBe(turnover)
    expect(audited.expected_house_edge_cost).toBeCloseTo(turnover * 0.04, 6)
    expect(audited.cash_play_cost).toBe(session.cashPlayCost)
    expect(audited.bonus_funds_value).toBe(session.bonusEv)
    expect(audited.net_ev).toBe(session.total)
    expect(audited.explanation.toLowerCase()).not.toMatch(/(?<![\w-])(risk-free|free)(?![\w-])/)
  })

  it("treats deposit_bonus as deposit plus bonus and accepts a percent match_rate", () => {
    const audited = auditBonusEv({
      deposit: 50,
      match_rate: 100,
      wagering_multiplier: 8,
      wagering_base: "deposit_bonus",
      max_bonus: 40,
      rtp: 0.96,
      game_contribution: 0.5,
    })
    const bonus = 40
    const turnover = (8 * (50 + bonus)) / 0.5
    const session = matchSession({
      deposit: 50,
      bonus,
      turnover,
      houseEdge: 0.04,
      base: "deposit_plus_bonus",
      cashoutCap: null,
    })
    expect(audited.bonus).toBe(40)
    expect(audited.wagering_base).toBe("deposit_plus_bonus")
    expect(audited.effective_turnover).toBe(turnover)
    expect(audited.net_ev).toBe(session.total)
    expect(audited.cash_play_cost).toBe(0)
  })
})

describe("scoreCard winnings and market routing", () => {
  const spins = {
    match_pct: null as number | null,
    max_bonus_cap: null as number | null,
    wagering_multiplier: 0,
    wagering_base: "winnings" as const,
    sticky: false,
    game_weighting: { slots: 1, live: 0, table: 0 },
    max_bet: null as number | null,
    max_cashout_cap: null as number | null,
    wager_free_cashback_pct: null as number | null,
    offer_kind: "spins" as const,
    spins: 100,
    spin_stake: 0.1,
    qualifying_stake: 10,
  }

  it("scores a UK 0x WINNINGS package on credited spin winnings", () => {
    const scored = scoreCard("uk", spins, 100, "slots")
    expect(scored.base).toBe("winnings")
    expect(scored.wagering).toBe(0)
    expect(scored.turnover).toBeCloseTo(0, 6)
    expect(scored.ev).toBeCloseTo(9.2, 6)
    expect(scored.compliant).toBe(true)
  })

  it("scores UK 10x WINNINGS playthrough on credited winnings only", () => {
    const scored = scoreCard(
      "uk",
      { ...spins, wagering_multiplier: 10, spins: 300, qualifying_stake: 30 },
      100,
      "slots",
    )
    expect(scored.base).toBe("winnings")
    expect(scored.wagering).toBe(10)
    expect(scored.turnover).toBeCloseTo(288, 6)
    expect(scored.ev).toBeCloseTo(16.08, 6)
  })

  it("does not score a PA deposit match as lossback", () => {
    const scored = scoreCard(
      "pa",
      {
        match_pct: 100,
        max_bonus_cap: 1000,
        wagering_multiplier: 15,
        wagering_base: "bonus",
        sticky: true,
        game_weighting: { slots: 1, live: 0, table: 0 },
        max_bet: null,
        max_cashout_cap: null,
        wager_free_cashback_pct: null,
        offer_kind: "match",
        side_bonus: 25,
        side_wagering: 1,
      },
      100,
      "slots",
    )
    expect(scored.base).toBe("bonus")
    // 100% of $100 at 15x on the bonus: volume 1500, loss 60, net 40, plus $25 at 1x = $24.
    expect(scored.ev).toBeCloseTo(64, 6)
    expect(scored.compliant).toBe(true)
  })
})
