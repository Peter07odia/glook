import { AIServiceConfig } from '../ServiceConfig';

const prompt = AIServiceConfig.PROMPTS.GEMINI_STYLIST;

describe('Gem system prompt behavior contract', () => {
  it('funnels with a clarifying question/direction when no direction is agreed', () => {
    expect(prompt).toMatch(/CLARIFY, THEN DELIVER/);
    // Names the vague-intent cases that should NARROW, not immediately deliver.
    expect(prompt.toLowerCase()).toContain('not sure');
    expect(prompt.toLowerCase()).toContain('something new');
  });

  it('delivers an outfit the moment the user agrees to a direction', () => {
    expect(prompt).toMatch(/DELIVER THE MOMENT THEY AGREE/);
    expect(prompt.toLowerCase()).toContain('okay');
  });

  it('forbids looping: no repeated or multiple questions', () => {
    expect(prompt).toMatch(/never re-ask something already answered|never repeat the same question/i);
    expect(prompt).toMatch(/never ask more than one question/i);
  });

  it('no longer tells Gem to deliver immediately on any vague input', () => {
    // The over-correction: "DELIVER, DON'T INTERROGATE ... commit to a concrete
    // outfit immediately" flattened the funnel. It must be gone.
    expect(prompt).not.toMatch(/DELIVER, DON'T INTERROGATE/);
  });
});
