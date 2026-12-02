import { auditBonusEv, type AuditBonusEvInput, type AuditBonusEvResult } from "./engine.js"

/**
 * Plain-English wagering breakdown built on the shared engine (auditBonusEv). Pure and
 * browser-safe, so the public MCP, the REST API and WebMCP on calculator pages share it.
 */

export type ExplainStep = { step: string; value: string; detail: string }

export type TermsExplanation = {
  engine: AuditBonusEvResult
  steps: ExplainStep[]
  break_even_wagering: number | null
  verdict: string
  warnings: string[]
  plain_english: string
}

function money(currency: string | null | undefined, value: number): string {
  const symbol = currency === "GBP" ? "£" : currency === "USD" ? "$" : currency === "CAD" ? "C$" : currency === "EUR" ? "€" : currency ? `${currency} ` : ""
  const abs = Math.abs(Math.round(value * 100) / 100)
  const body = Number.isInteger(abs) ? abs.toLocaleString("en-GB") : abs.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${value < 0 ? "-" : ""}${symbol}${body}`
}

/**
 * Wagering multiple at which the bonus is worth zero after the house edge
 * (bonus-only: c / edge; deposit plus bonus: B·c / ((D+B)·edge)). Null when the edge is zero.
 */
export function breakEvenWagering(input: { deposit: number; bonus: number; base: "bonus" | "deposit_plus_bonus" | "winnings"; contribution: number; rtp: number }): number | null {
  const edge = 1 - input.rtp
  if (edge <= 0 || input.bonus <= 0) return null
  const baseAmount = input.base === "deposit_plus_bonus" ? input.deposit + input.bonus : input.bonus
  return Math.round(((input.bonus * input.contribution) / (baseAmount * edge)) * 10) / 10
}

export function explainTerms(input: AuditBonusEvInput & { max_bet?: number | null }): TermsExplanation {
  const result = auditBonusEv(input)
  const c = result.currency
  const steps: ExplainStep[] = []
  const matchPct = Math.round(result.match_rate * 100)
  steps.push({
    step: "Bonus credited",
    value: money(c, result.bonus),
    detail: `${matchPct}% of a ${money(c, result.deposit)} deposit${result.max_bonus != null ? `, capped at ${money(c, result.max_bonus)}` : ""}.`,
  })
  const baseAmount = result.wagering_base === "deposit_plus_bonus" ? result.deposit + result.bonus : result.bonus
  const requirement = baseAmount * result.wagering_multiplier
  steps.push({
    step: "Wagering requirement",
    value: money(c, requirement),
    detail:
      result.wagering_multiplier === 0
        ? "No wagering: the bonus converts to cash straight away."
        : `${result.wagering_multiplier}× on ${result.wagering_base === "deposit_plus_bonus" ? `deposit plus bonus (${money(c, baseAmount)})` : `the bonus only (${money(c, baseAmount)})`}.`,
  })
  steps.push({
    step: "Effective turnover",
    value: money(c, result.effective_turnover),
    detail:
      result.game_contribution < 1
        ? `Your game counts ${Math.round(result.game_contribution * 100)}% toward wagering, so you must stake ${money(c, result.effective_turnover)} in total.`
        : "Your game counts 100% toward wagering.",
  })
  steps.push({
    step: "Expected house-edge cost",
    value: money(c, result.expected_house_edge_cost),
    detail: `At ${Math.round(result.rtp * 1000) / 10}% RTP the house keeps ${Math.round((1 - result.rtp) * 1000) / 10}% of turnover on average.`,
  })
  if (result.wagering_multiplier > 0) {
    steps.push({
      step: "Bonus value after wagering",
      value: money(c, result.bonus_funds_value),
      detail: "What the bonus is worth on average once the wagering is played through.",
    })
  }
  if (result.cash_play_cost > 0) {
    steps.push({
      step: "Cash-play cost",
      value: money(c, result.cash_play_cost),
      detail: "The deposit sits outside the wagering base, so playing it through costs the house edge as well.",
    })
  }
  steps.push({
    step: "Net expected value",
    value: money(c, result.net_ev),
    detail: "A long-run average across many players, not a promised result for one session.",
  })
  const breakEven = breakEvenWagering({
    deposit: result.deposit,
    bonus: result.bonus,
    base: result.wagering_base,
    contribution: result.game_contribution,
    rtp: result.rtp,
  })
  const warnings: string[] = []
  const market = result.market
  if (market === "uk" && result.wagering_multiplier > 10) warnings.push("UK rules cap advertised wagering at 10×; Northline does not rank offers above the cap.")
  if (result.game_contribution < 0.5) warnings.push("Low game contribution multiplies the turnover you need; check which games count 100%.")
  if (result.is_sticky) warnings.push("Sticky bonus: the bonus itself cannot be withdrawn, only winnings above it.")
  if (input.max_bet != null && input.max_bet > 0) warnings.push(`Maximum bet while wagering: ${money(c, input.max_bet)}. Breaking it usually voids the bonus.`)
  const verdict =
    result.net_ev > 0
      ? `Positive expected value: about ${money(c, result.net_ev)} on average if you play the wagering through at ${Math.round(result.rtp * 1000) / 10}% RTP.`
      : result.net_ev < 0
        ? `Negative expected value: on average this costs about ${money(c, -result.net_ev)} to clear.`
        : "Break-even on average."
  const breakEvenLine = breakEven == null || result.wagering_multiplier === 0 ? "" : ` Break-even wagering at these settings is about ${breakEven}×; this offer asks for ${result.wagering_multiplier}×.`
  return {
    engine: result,
    steps,
    break_even_wagering: breakEven,
    verdict,
    warnings,
    plain_english: `${result.explanation}${breakEvenLine}`,
  }
}
