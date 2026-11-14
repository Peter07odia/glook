/** The Gem agent's tools, in the order they are declared to the model. */
import type { GemTool } from '../types';
import { askChoiceTool } from './askChoice';
import { buildOutfitTool } from './buildOutfit';
import { getPlannerTool } from './getPlanner';
import { getWeatherTool } from './getWeather';
import { presentOutfitTool } from './presentOutfit';
import { searchProductsTool } from './searchProducts';
import { searchWardrobeTool } from './searchWardrobe';
import { startWeekPlanTool } from './startWeekPlan';

export const GEM_TOOLS: GemTool[] = [
  searchWardrobeTool,
  buildOutfitTool,
  presentOutfitTool,
  searchProductsTool,
  askChoiceTool,
  getWeatherTool,
  getPlannerTool,
  startWeekPlanTool,
];

const BY_NAME = new Map(GEM_TOOLS.map(tool => [tool.name, tool]));

export function getTool(name: string): GemTool | undefined {
  return BY_NAME.get(name);
}
