/**
 * Baseline of the CURRENT weekly planner against the evaluation set.
 *
 * Makes 12 paid gemini-2.5-flash calls (one per scenario) through the
 * authenticated gemini-chat proxy, using a throwaway user that is deleted
 * afterwards. Skipped unless STYLIST_EVAL_LIVE=1.
 *
 * Run: STYLIST_EVAL_LIVE=1 CI=true npx jest src/features/stylist/__evals__/currentPlannerBaseline.live.test.ts --runInBand --forceExit
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { StructuredWeeklyPlannerService } from '../../../services/structuredWeeklyPlannerService';
import { formatEvalReport, runEval } from './runEval';
import type { EvalScenario } from './scenarios';

const live = process.env.STYLIST_EVAL_LIVE === '1' ? describe : describe.skip;

const MODEL = 'gemini-2.5-flash';

function readEnv(): Record<string, string> {
  const text = readFileSync(join(__dirname, '../../../../.env'), 'utf8');
  return Object.fromEntries(
    text
      .split('\n')
      .map(line => line.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map(m => [m[1], m[2].trim()]),
  );
}

/** Same text format the app passes to the planner (src/services/widgetWeather.ts). */
function weatherText(scenario: EvalScenario): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(scenario.weather).map(([date, w]) => [
      date,
      w ? `${w.tempHighF} F/${w.tempLowF} F ${w.condition} (${w.chanceOfRain}% rain)` : null,
    ]),
  );
}

live('current planner baseline (live, paid)', () => {
  jest.setTimeout(15 * 60 * 1000);

  test('runs all 12 scenarios and prints the report', async () => {
    const { createClient } = require('@supabase/supabase-js');
    const env = readEnv();
    const url = env.EXPO_PUBLIC_SUPABASE_URL;
    const anon = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

    const email = `stylist-eval-${Date.now()}@glook-test.internal`;
    const password = `Tmp-${Math.random().toString(36).slice(2)}-9x!`;
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createErr) throw createErr;

    try {
      const client = createClient(url, anon, { auth: { persistSession: false } });
      const { data: signin, error: signinErr } = await client.auth.signInWithPassword({ email, password });
      if (signinErr) throw signinErr;
      const headers = {
        Authorization: `Bearer ${signin.session.access_token}`,
        apikey: anon,
        'Content-Type': 'application/json',
      };

      // Mirrors GeminiService.generateStructuredSingleTurn as the planner calls it.
      const generate = async (prompt: string, schema: Record<string, unknown>) => {
        const contents = [
          {
            role: 'user',
            parts: [
              {
                text: 'You are Glook weekly planner. Select only exact owned wardrobe IDs supplied in the catalog. Never invent shopping suggestions.',
              },
            ],
          },
          { role: 'model', parts: [{ text: 'Understood.' }] },
          { role: 'user', parts: [{ text: prompt }] },
        ];
        const res = await fetch(`${url}/functions/v1/gemini-chat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: MODEL,
            contents,
            config: {
              thinkingConfig: { thinkingBudget: 0 },
              maxOutputTokens: 6000,
              responseMimeType: 'application/json',
              responseSchema: schema,
            },
          }),
        });
        const body = await res.json();
        if (res.status !== 200) throw new Error(`gemini-chat ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
        const text: string = (body?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
        return JSON.parse(text.replace(/^```json\s*/i, '').replace(/```$/, '').trim());
      };

      const planner = new StructuredWeeklyPlannerService({ generate });

      const report = await runEval(async (scenario, wardrobe) => {
        const [y, m, d] = scenario.startDate.split('-').map(Number);
        const draft = await planner.plan({
          wardrobeItems: wardrobe.items,
          context: scenario.context,
          startDate: new Date(y, m - 1, d, 12),
          weatherByDate: weatherText(scenario),
          preferenceText: null,
          preservedOutfits: {},
          visualReviewLimit: 0, // as the app calls it
        });
        return draft.days.map(day => ({
          date: day.date,
          itemIds: day.outfit.items.filter(i => i.source === 'wardrobe').map(i => i.wardrobeItemId ?? i.id),
        }));
      });

      console.log(formatEvalReport(report));
      expect(report.scenarios).toHaveLength(12);
    } finally {
      await admin.auth.admin.deleteUser(created.user.id);
    }
  });
});
