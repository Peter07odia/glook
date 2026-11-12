/** Scores any planner against the evaluation set using the independent auditor. */
import { auditWeek } from '../audit/auditOutfit';
import { buildDayRequirement } from '../dayRequirements';
import type { HardRuleCode, Violation } from '../types';
import { getFixtureWardrobe, type FixtureWardrobe } from './fixtures/wardrobes';
import { EVAL_SCENARIOS, weekDates, type EvalScenario } from './scenarios';

export type PlannerUnderTest = (
  scenario: EvalScenario,
  wardrobe: FixtureWardrobe,
) => Promise<Array<{ date: string; itemIds: string[] }>>;

export interface EvalReport {
  scenarios: Array<{ id: string; violations: Violation[]; plannedDays: number; gapDays: number }>;
  totalViolations: number;
  byCode: Partial<Record<HardRuleCode, number>>;
}

export async function runEval(planner: PlannerUnderTest, scenarios: EvalScenario[] = EVAL_SCENARIOS): Promise<EvalReport> {
  const results: EvalReport['scenarios'] = [];
  const byCode: EvalReport['byCode'] = {};

  for (const scenario of scenarios) {
    const wardrobe = getFixtureWardrobe(scenario.wardrobe);
    const planned = await planner(scenario, wardrobe);
    const itemsByDate = new Map(planned.map(d => [d.date, d.itemIds]));

    const days = weekDates(scenario.startDate).map(date => ({
      date,
      itemIds: itemsByDate.get(date) ?? [],
      requirement: buildDayRequirement(scenario.context, date, scenario.weather[date] ?? null),
    }));

    const violations = auditWeek({ days, catalog: wardrobe.truth, userGender: wardrobe.userGender });
    for (const v of violations) byCode[v.code] = (byCode[v.code] ?? 0) + 1;

    const active = days.filter(d => !d.requirement.skip);
    results.push({
      id: scenario.id,
      violations,
      plannedDays: active.filter(d => d.itemIds.length > 0).length,
      gapDays: active.filter(d => d.itemIds.length === 0).length,
    });
  }

  return {
    scenarios: results,
    totalViolations: results.reduce((sum, s) => sum + s.violations.length, 0),
    byCode,
  };
}

export function formatEvalReport(report: EvalReport): string {
  const lines = ['| Scenario | Violations | Planned days | Gap days |', '|---|---|---|---|'];
  for (const s of report.scenarios) {
    lines.push(`| ${s.id} | ${s.violations.length} | ${s.plannedDays} | ${s.gapDays} |`);
  }
  lines.push('', `Total violations: ${report.totalViolations}`);

  const codes = Object.entries(report.byCode).sort(([, a], [, b]) => (b ?? 0) - (a ?? 0));
  if (codes.length) {
    lines.push('', 'By rule:');
    for (const [code, count] of codes) lines.push(`- ${code}: ${count}`);
  }

  const details = report.scenarios.filter(s => s.violations.length);
  if (details.length) {
    lines.push('', 'Details:');
    for (const s of details) {
      for (const v of s.violations) lines.push(`- ${s.id} ${v.date} ${v.code}: ${v.detail}`);
    }
  }
  return lines.join('\n');
}
