/**
 * Runs the engine planner (planWeek via StructuredWeeklyPlannerService) against
 * the evaluation set with a proxy-backed generate.
 *
 * Makes paid gemini-2.5-flash calls through the authenticated gemini-chat proxy, using a throwaway user that is deleted
 * afterwards. Skipped unless STYLIST_EVAL_LIVE=1.
 *
 * Run: STYLIST_EVAL_LIVE=1 CI=true npx jest src/features/stylist/__evals__/enginePlanner.live.test.ts --runInBand --forceExit
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { StructuredWeeklyPlannerService } from '../../../services/structuredWeeklyPlannerService';
import { formatEvalReport, runEval } from './runEval';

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

live('engine planner (live, paid)', () => {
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

      // Mirrors the service's default generate (structuredWeeklyPlannerService.ts):
      // Gem chooser instruction, thinking budget 1024, 3000 output tokens.
      const latenciesMs: number[] = [];
      let failedCalls = 0;
      const generate = async (prompt: string, schema: Record<string, unknown>) => {
        const started = Date.now();
        const contents = [
          {
            role: 'user',
            parts: [
              {
                text: 'You are Gem, the stylist inside Glook. Choose only among the numbered outfits given and explain the choice to the user.',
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
              thinkingConfig: { thinkingBudget: 1024 },
              maxOutputTokens: 3000,
              responseMimeType: 'application/json',
              responseSchema: schema,
            },
          }),
        });
        const body = await res.json();
        latenciesMs.push(Date.now() - started);
        if (res.status !== 200) {
          failedCalls += 1;
          throw new Error(`gemini-chat ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
        }
        const text: string = (body?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
        return JSON.parse(text.replace(/^```json\s*/i, '').replace(/```$/, '').trim());
      };

      const planner = new StructuredWeeklyPlannerService({ generate });

      let plannedDays = 0;
      let modelNamedDays = 0;
      const report = await runEval(async (scenario, wardrobe) => {
        const [y, m, d] = scenario.startDate.split('-').map(Number);
        const draft = await planner.plan({
          wardrobeItems: wardrobe.items,
          context: scenario.context,
          startDate: new Date(y, m - 1, d, 12),
          userGender: wardrobe.userGender,
          forecastByDate: scenario.weather,
          prefs: { preferredStyles: [], favoriteColors: [], avoidColors: [], recentlyWornIds: new Set() },
          preferenceText: null,
          preservedOutfits: {},
        });
        for (const day of draft.days) {
          if (!day.outfit.items.length) continue;
          plannedDays += 1;
          // Engine fallback names end in " look"; anything else came from the model.
          if (!/ look$/.test(day.outfit.name)) modelNamedDays += 1;
        }
        return draft.days.map(day => ({
          date: day.date,
          itemIds: day.outfit.items.filter(i => i.source === 'wardrobe').map(i => i.wardrobeItemId ?? i.id),
        }));
      });

      console.log(formatEvalReport(report));
      const sorted = [...latenciesMs].sort((a, b) => a - b);
      console.log(
        `Model calls: ${latenciesMs.length}, failed: ${failedCalls}, ` +
          `latency ms median ${sorted[Math.floor(sorted.length / 2)] ?? 0}, max ${sorted[sorted.length - 1] ?? 0}. ` +
          `Planned days with a model-written name: ${modelNamedDays}/${plannedDays}.`,
      );
      expect(report.scenarios).toHaveLength(12);
    } finally {
      await admin.auth.admin.deleteUser(created.user.id);
    }
  });
});
