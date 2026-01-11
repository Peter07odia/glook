import { PlannedDay } from '../features/planner/types';

// Placeholder service for planned outfits. This will later talk to Supabase.
class PlannerService {
  async fetchPlannedDays(userId: string): Promise<PlannedDay[]> {
    console.log('[PlannerService] fetchPlannedDays called for', userId);
    return [];
  }

  async savePlannedDay(userId: string, payload: PlannedDay): Promise<void> {
    console.log('[PlannerService] savePlannedDay for', userId, payload.date);
  }

  async deletePlannedDay(userId: string, date: string): Promise<void> {
    console.log('[PlannerService] deletePlannedDay for', userId, date);
  }
}

export const plannerService = new PlannerService();
