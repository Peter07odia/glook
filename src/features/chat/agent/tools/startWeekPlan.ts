import type { GemTool } from '../types';

export const startWeekPlanTool: GemTool = {
  name: 'start_week_plan',
  declaration: {
    name: 'start_week_plan',
    description:
      "Open the week planner, which asks about the user's week and plans an outfit for each day. Use it whenever the user wants outfits for several days or a week. It ends your reply.",
    parameters: { type: 'object', properties: {} },
  },
  statusLabel: () => 'Opening your week',
  async execute() {
    return { response: { started: true }, ui: { kind: 'week_plan_intake' }, endsTurn: true };
  },
};
