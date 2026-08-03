import { supabase } from '../lib/supabase';

class InternalTestEntitlementService {
  async hasUnlimitedGenerationAccess(userId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('internal_test_entitlements')
      .select('unlimited_generation')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.warn('Internal test entitlement check failed:', error.message);
      return false;
    }

    return data?.unlimited_generation === true;
  }
}

export const internalTestEntitlementService = new InternalTestEntitlementService();
