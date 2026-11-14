import type { GemTool } from '../types';
import { errorResult, str, strList } from './shared';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;

export const askChoiceTool: GemTool = {
  name: 'ask_choice',
  declaration: {
    name: 'ask_choice',
    description:
      'Ask the user one question with 2 to 5 tappable answers. Use it only when the answer changes the outfit or search, and never when the user already gave an occasion. The question ends your reply.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        options: { type: 'array', items: { type: 'string' }, description: '2 to 5 short answers.' },
      },
      required: ['question', 'options'],
    },
  },
  statusLabel: () => 'Thinking',
  async execute(args) {
    const question = str(args, 'question');
    if (!question) return errorResult('ask_choice needs a question.');
    const options = [...new Set(strList(args, 'options'))].slice(0, MAX_OPTIONS);
    if (options.length < MIN_OPTIONS) return errorResult(`ask_choice needs ${MIN_OPTIONS} to ${MAX_OPTIONS} options.`);
    return { response: { shown: true }, ui: { kind: 'choice', question, options }, endsTurn: true };
  },
};
