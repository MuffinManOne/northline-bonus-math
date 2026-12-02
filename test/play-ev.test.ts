import { describe, expect, it } from "vitest"
import { fairnessScore, NON_STICKY_TOUCH, playEv, rankByFairness, type PlayTerms } from "../src/play-ev.js"

const sticky40: PlayTerms = {
  match_pct: 100,
  max_bonus_cap: 500,
  wagering_multiplier: 40,
  wagering_base: "deposit_plus_bonus",
  sticky: true,
  game_weighting: { slots: 1, live: 0.1, table: 0.1 },
  max_bet: 5,
  max_cashout_cap: null,
  wager_free_cashback_pct: null,
}

describe("play EV", () => {
  it("computes net EV as bonus minus wagering volume times the 4% slots edge", () => {
    const ev = playEv(sticky40, 100, "slots")
    expect(ev.bonus_eur).toBe(100)
    expect(ev.wagering_volume_eur).toBe(8000)
    expect(ev.expected_loss_eur).toBe(320)
    expect(ev.net_ev_eur).toBe(-220)
    expect(ev.house_edge).toBe(0.04)
  })

  it("scales live and table volume by game contribution", () => {
    const live = playEv({ ...sticky40, wagering_multiplier: 10, wagering_base: "bonus" }, 100, "live")
    const slots = playEv({ ...sticky40, wagering_multiplier: 10, wagering_base: "bonus" }, 100, "slots")
    expect(slots.wagering_volume_eur).toBe(1000)
    expect(slots.net_ev_eur).toBe(60)
    expect(live.wagering_volume_eur).toBe(10000)
    expect(live.expected_loss_eur).toBe(400)
    expect(live.net_ev_eur).toBe(-300)
  })

  it("reduces non-sticky value by the chance the bonus is never touched", () => {
    const ev = playEv({ ...sticky40, sticky: false }, 100, "slots")
    expect(ev.touch_probability).toBe(NON_STICKY_TOUCH)
    expect(ev.net_ev_eur).toBe(-99)
  })

  it("caps realizable bonus at max cashout", () => {
    const ev = playEv({ ...sticky40, wagering_multiplier: 0, max_cashout_cap: 40 }, 100, "slots")
    expect(ev.realizable_eur).toBe(40)
    expect(ev.net_ev_eur).toBe(40)
  })

  it("treats wager-free cashback as bonus with no wagering cost", () => {
    const ev = playEv(
      {
        ...sticky40,
        match_pct: null,
        wagering_multiplier: 0,
        sticky: false,
        max_bet: null,
        wager_free_cashback_pct: 15,
      },
      500,
      "slots",
    )
    expect(ev.bonus_eur).toBe(75)
    expect(ev.expected_loss_eur).toBe(0)
    expect(ev.net_ev_eur).toBe(75)
  })

  it("ranks by fairness and ignores commission", () => {
    const low = fairnessScore({
      net_ev_eur: -220,
      sticky: true,
      max_cashout_cap: 100,
      bonus_eur: 200,
      max_bet: 5,
      trust: 70,
    })
    const high = fairnessScore({
      net_ev_eur: 75,
      sticky: false,
      max_cashout_cap: null,
      bonus_eur: 75,
      max_bet: null,
      trust: 98,
    })
    expect(high).toBeGreaterThan(low)
    const ranked = rankByFairness([
      { fairness: low, commission: 500 },
      { fairness: high, commission: 0 },
    ])
    expect(ranked[0]?.fairness).toBe(high)
  })

  it("treats a 0x WINNINGS base as expected spin winnings minus qualifying cash-play cost", () => {
    const ev = playEv(
      {
        ...sticky40,
        match_pct: null,
        max_bonus_cap: null,
        wagering_multiplier: 0,
        wagering_base: "winnings",
        sticky: false,
        max_bet: null,
        spins: 100,
        spin_stake: 0.1,
        qualifying_stake: 10,
      },
      100,
      "slots",
    )
    // Face £10; credited £9.60; no playthrough; qualifying £10 × 4% = £0.40.
    expect(ev.bonus_eur).toBe(10)
    expect(ev.realizable_eur).toBe(9.6)
    expect(ev.wagering_volume_eur).toBe(0)
    expect(ev.expected_loss_eur).toBe(0)
    expect(ev.touch_probability).toBe(1)
    expect(ev.net_ev_eur).toBe(9.2)
  })

  it("applies Nx WINNINGS playthrough only to credited spin winnings, not to the deposit", () => {
    const ev = playEv(
      {
        ...sticky40,
        match_pct: null,
        max_bonus_cap: null,
        wagering_multiplier: 10,
        wagering_base: "winnings",
        sticky: false,
        max_bet: null,
        spins: 300,
        spin_stake: 0.1,
        qualifying_stake: 30,
      },
      100,
      "slots",
    )
    // Face £30; credited 28.8; 10× volume 288; playthrough loss 11.52; qualifying cost 1.20.
    expect(ev.bonus_eur).toBe(30)
    expect(ev.realizable_eur).toBe(28.8)
    expect(ev.wagering_volume_eur).toBe(288)
    expect(ev.expected_loss_eur).toBe(11.52)
    expect(ev.touch_probability).toBe(1)
    expect(ev.net_ev_eur).toBe(16.08)
  })
})
