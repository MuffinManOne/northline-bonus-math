import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { parseCsv } from "./csv.js"
import { auditBonusEv, scoreCard, type CardTerms, type MarketId } from "../src/engine.js"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

describe("worked examples (data/worked-examples.json)", () => {
  const examples = JSON.parse(readFileSync(join(root, "data", "worked-examples.json"), "utf8")) as {
    id: string
    input: Parameters<typeof auditBonusEv>[0]
    expected: { effective_turnover: number; cash_play_cost: number; bonus_funds_value: number; net_ev: number }
  }[]
  for (const example of examples) {
    it(`reproduces ${example.id}`, () => {
      const result = auditBonusEv(example.input)
      expect(result.effective_turnover).toBeCloseTo(example.expected.effective_turnover, 6)
      expect(result.cash_play_cost).toBeCloseTo(example.expected.cash_play_cost, 6)
      expect(result.bonus_funds_value).toBeCloseTo(example.expected.bonus_funds_value, 6)
      expect(result.net_ev).toBeCloseTo(example.expected.net_ev, 6)
    })
  }
})

describe("sample dataset (data/verified_offers.sample.csv)", () => {
  const rows = parseCsv(readFileSync(join(root, "data", "verified_offers.sample.csv"), "utf8"))
  it("has no Ontario rows (Ontario amounts are withheld) and no commission fields", () => {
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((row) => row.market !== "on")).toBe(true)
    expect(Object.keys(rows[0]).join(",")).not.toMatch(/commission|affiliate|payout|cpa|revshare/i)
  })
  it("reproduces the published net EV for every row from the columns in the file (reference deposit 100, slots, 96% RTP)", () => {
    const scored = rows.filter((row) => row.offer_type === "match" || row.offer_type === "spins")
    expect(scored.length).toBeGreaterThan(0)
    const num = (value: string) => (value === "" ? null : Number(value))
    for (const row of scored) {
      const market = row.market.replace("us-", "") as MarketId
      const terms: CardTerms = {
        match_pct: num(row.match_pct),
        max_bonus_cap: num(row.max_bonus_cap),
        wagering_multiplier: num(row.wagering_multiplier),
        wagering_base: row.wagering_base as CardTerms["wagering_base"],
        sticky: row.sticky === "true",
        game_weighting: { slots: Number(row.game_weight_slots || 0), live: Number(row.game_weight_live || 0), table: Number(row.game_weight_table || 0) },
        max_bet: num(row.max_bet),
        max_cashout_cap: num(row.max_win_cap),
        wager_free_cashback_pct: null,
        offer_kind: row.offer_type as "match" | "spins",
        spins: num(row.spins) ?? undefined,
        spin_stake: num(row.spin_stake) ?? undefined,
        qualifying_stake: num(row.qualifying_stake) ?? undefined,
      }
      const score = scoreCard(market, terms, Number(row.ev_reference_deposit), "slots")
      expect(Math.round(score.ev * 100) / 100, row.offer_id).toBeCloseTo(Number(row.ev_net), 1)
    }
  })
})
