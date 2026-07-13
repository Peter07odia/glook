import { AIServiceConfig } from '../ServiceConfig';

const prompt = AIServiceConfig.PROMPTS.GEMINI_STYLIST;

describe('Gem system prompt behavior contract', () => {
  it('instructs Gem to deliver a look on vague input rather than interrogate', () => {
    expect(prompt).toMatch(/DELIVER, DON'T INTERROGATE/);
    // Names the vague-intent cases that previously triggered question loops.
    expect(prompt.toLowerCase()).toContain('something new');
    expect(prompt.toLowerCase()).toContain('surprise me');
  });

  it('forbids replying with only a question when a look is possible', () => {
    expect(prompt).toMatch(/never reply with only a question/i);
  });

  it('no longer invites a styling question on short acknowledgements', () => {
    // The old rule ("short acknowledgements ... optionally with one simple
    // styling question") caused "Okay"/"No" to get a question instead of a look.
    expect(prompt).not.toMatch(/short acknowledgements: reply in one short sentence, optionally with one simple styling question/i);
  });

  it('still keeps a bare greeting terse', () => {
    expect(prompt).toMatch(/bare greeting or thanks/i);
  });
});
