import type { GemTool } from '../types';
import { isDateKey } from './shared';

export const getWeatherTool: GemTool = {
  name: 'get_weather',
  declaration: {
    name: 'get_weather',
    description:
      "Get the forecast for the user's location on a date. build_outfit already accounts for weather, so call this only when the user asks about the weather.",
    parameters: {
      type: 'object',
      properties: { date: { type: 'string', description: 'YYYY-MM-DD; defaults to today.' } },
    },
  },
  statusLabel: () => 'Checking the weather',
  async execute(args, ctx) {
    const date = isDateKey(args.date) ? args.date : ctx.today;
    const forecast = await ctx.getForecast(date).catch(() => null);
    if (!forecast) return { response: { unavailable: true } };
    return {
      response: {
        date,
        highF: forecast.tempHighF,
        lowF: forecast.tempLowF,
        rainChance: forecast.chanceOfRain,
        condition: forecast.condition,
      },
    };
  },
};
