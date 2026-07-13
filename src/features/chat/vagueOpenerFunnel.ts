import { resolveStyleId } from '../style/styleOntology';

/**
 * Deterministic clarify-then-deliver funnel for vague chat openers.
 *
 * The model was unreliable at deciding whether to ask or deliver on "not sure"
 * / "something new", so that decision is made in code: a vague opener with no
 * direction gets a fixed clarifying question; once the user agrees to (or
 * states) a direction, the flow hands off to the model to build the outfit.
 */

const VAGUE_PHRASES = [
  'not sure',
  'not sure yet',
  'unsure',
  'something new',
  'surprise me',
  'anything',
  'whatever',
  'you decide',
  'you pick',
  'help me decide',
  'idk',
  'i dont know',
  "i don't know",
  'no idea',
  'dunno',
];

const AGREEMENT_PHRASES = [
  'okay', 'ok', 'k', 'kay', 'sure', 'yes', 'yeah', 'yep', 'yup', 'yea',
  'sounds good', 'sounds great', 'that one', 'this one', 'perfect', 'great',
  'lets do it', "let's do it", 'go for it', 'do it', 'why not', 'alright',
];

const normalize = (text: string) =>
  text.toLowerCase().replace(/[^a-z\s']/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * True when the message expresses a styling need but no concrete direction —
 * no occasion, no named style, no shopping item. These should be funneled with
 * a question, not answered with an outfit.
 */
export function isVagueStylingMessage(text: string): boolean {
  const q = normalize(text);
  if (!q) return false;
  // A named style ("streetwear", "quiet luxury") is a real direction.
  if (resolveStyleId(q)) return false;
  return VAGUE_PHRASES.some(p => q === p || q.startsWith(`${p} `) || q.endsWith(` ${p}`) || q.includes(` ${p} `));
}

/** True when the user accepts a direction the assistant just proposed. */
export function isAgreement(text: string): boolean {
  const q = normalize(text);
  if (!q) return false;
  return AGREEMENT_PHRASES.includes(q);
}

// Fixed narrowing questions, asked in order. null = funnel exhausted, deliver.
const FUNNEL_PROMPTS = [
  'No problem — should we keep it casual for everyday, or dressier for a specific occasion?',
  'Got it. Any vibe you lean toward — clean and minimal, relaxed streetwear, or sharp and classic?',
];

/**
 * The next clarifying question given how many vague turns have already been
 * asked. Returns null once the funnel is exhausted so the caller delivers an
 * outfit instead of asking again.
 */
export function nextFunnelPrompt(vagueTurnsAsked: number): string | null {
  return FUNNEL_PROMPTS[vagueTurnsAsked] ?? null;
}
