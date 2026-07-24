import { supabase } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface AccountDeletionResult {
  success: boolean;
  error?: string;
  details?: {
    profilesDeleted: boolean;
    avatarsDeleted: boolean;
    tryOnResultsDeleted: boolean;
    chatSessionsDeleted: boolean;
    searchResultsDeleted: boolean;
    storageCleared: boolean;
    authAccountDeleted: boolean;
    localDataCleared: boolean;
  };
}

/**
 * Comprehensive account deletion service
 * Deletes all user data from Supabase tables, storage, and local storage
 *
 * This implements App Store requirement 5.1.1(v) for account deletion
 */
export class AccountDeletionService {
  /**
   * Delete all user data permanently
   *
   * @param userId - The user ID to delete data for
   * @returns Promise with deletion result and details
   */
  static async deleteAccount(
    userId: string
  ): Promise<AccountDeletionResult> {
    const details = {
      profilesDeleted: false,
      avatarsDeleted: false,
      tryOnResultsDeleted: false,
      chatSessionsDeleted: false,
      searchResultsDeleted: false,
      storageCleared: false,
      authAccountDeleted: false,
      localDataCleared: false,
    };

    try {
      console.log('🗑️ Starting account deletion process for user:', userId);

      // Step 1: Verify user is authenticated
      const { data: { user }, error: authError } = await supabase.auth.getUser();

      if (authError || !user) {
        return {
          success: false,
          error: 'Authentication failed. Please sign in again.',
        };
      }

      if (user.id !== userId) {
        return {
          success: false,
          error: 'User ID mismatch. Please sign in again.',
        };
      }

      console.log('✅ User verified successfully');

      // Step 2: Delete profile data
      try {
        const { error: profileError } = await supabase
          .from('profiles')
          .delete()
          .eq('id', userId);

        if (profileError) {
          console.error('❌ Failed to delete profile:', profileError);
        } else {
          details.profilesDeleted = true;
          console.log('✅ Profile deleted');
        }
      } catch (error) {
        console.error('❌ Exception deleting profile:', error);
      }

      // Step 3: Delete user avatars
      try {
        const { error: avatarsError } = await supabase
          .from('user_avatars')
          .delete()
          .eq('user_id', userId);

        if (avatarsError) {
          console.error('❌ Failed to delete avatars:', avatarsError);
        } else {
          details.avatarsDeleted = true;
          console.log('✅ Avatars deleted');
        }
      } catch (error) {
        console.error('❌ Exception deleting avatars:', error);
      }

      // Step 4: Delete virtual try-on results
      try {
        const { error: tryOnError } = await supabase
          .from('virtual_tryon_results')
          .delete()
          .eq('user_id', userId);

        if (tryOnError) {
          console.error('❌ Failed to delete try-on results:', tryOnError);
        } else {
          details.tryOnResultsDeleted = true;
          console.log('✅ Try-on results deleted');
        }
      } catch (error) {
        console.error('❌ Exception deleting try-on results:', error);
      }

      // Step 5: Delete AI chat sessions
      try {
        const { error: chatError } = await supabase
          .from('ai_chat_sessions')
          .delete()
          .eq('user_id', userId);

        if (chatError) {
          console.error('❌ Failed to delete chat sessions:', chatError);
        } else {
          details.chatSessionsDeleted = true;
          console.log('✅ Chat sessions deleted');
        }
      } catch (error) {
        console.error('❌ Exception deleting chat sessions:', error);
      }

      // Step 6: Delete search results
      try {
        const { error: searchError } = await supabase
          .from('search_results')
          .delete()
          .eq('user_id', userId);

        if (searchError) {
          console.error('❌ Failed to delete search results:', searchError);
        } else {
          details.searchResultsDeleted = true;
          console.log('✅ Search results deleted');
        }
      } catch (error) {
        console.error('❌ Exception deleting search results:', error);
      }

      // Step 7: Delete files from Supabase Storage
      try {
        // Delete user avatars from storage
        const { data: avatarFiles } = await supabase.storage
          .from('avatars')
          .list(userId);

        if (avatarFiles && avatarFiles.length > 0) {
          const avatarFilePaths = avatarFiles.map(file => `${userId}/${file.name}`);
          await supabase.storage.from('avatars').remove(avatarFilePaths);
          console.log('✅ Avatar files deleted from storage');
        }

        // Delete user photos from storage
        const { data: photoFiles } = await supabase.storage
          .from('user-photos')
          .list(userId);

        if (photoFiles && photoFiles.length > 0) {
          const photoFilePaths = photoFiles.map(file => `${userId}/${file.name}`);
          await supabase.storage.from('user-photos').remove(photoFilePaths);
          console.log('✅ Photo files deleted from storage');
        }

        details.storageCleared = true;
      } catch (error) {
        console.error('❌ Exception deleting storage files:', error);
      }

      // Step 8: Delete Supabase Auth account using RPC function
      try {
        const { data, error: authDeleteError } = await supabase.rpc('delete_user');

        if (authDeleteError) {
          console.error('❌ RPC delete_user error:', authDeleteError);

          // Return specific error about missing RPC function
          return {
            success: false,
            error: 'Account deletion failed. Please ensure the database migration has been applied. Run: supabase db push',
            details,
          };
        }

        // Check the result from the RPC function
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          const succeeded = data.success === true;
          const rpcError = typeof data.error === 'string' ? data.error : undefined;
          if (succeeded) {
            details.authAccountDeleted = true;
            console.log('✅ Auth account deleted via RPC');
          } else {
            console.error('❌ RPC returned error:', rpcError);
            return {
              success: false,
              error: rpcError || 'Failed to delete auth account',
              details,
            };
          }
        } else {
          details.authAccountDeleted = true;
          console.log('✅ Auth account deleted');
        }
      } catch (error) {
        console.error('❌ Exception deleting auth account:', error);
        return {
          success: false,
          error: 'Failed to delete auth account. Please try again or contact support.',
          details,
        };
      }

      // Step 9: Clear local AsyncStorage data
      try {
        const keys = await AsyncStorage.getAllKeys();
        await AsyncStorage.multiRemove(keys);
        details.localDataCleared = true;
        console.log('✅ Local storage cleared');
      } catch (error) {
        console.error('❌ Exception clearing local storage:', error);
      }

      console.log('✅ Account deletion completed successfully');
      console.log('📊 Deletion details:', details);

      return {
        success: true,
        details,
      };
    } catch (error: any) {
      console.error('❌ Account deletion failed:', error);
      return {
        success: false,
        error: error.message || 'Failed to delete account. Please try again.',
        details,
      };
    }
  }

  /**
   * Check if user can delete their account
   *
   * @returns Promise with boolean indicating if deletion is allowed
   */
  static async canDeleteAccount(): Promise<boolean> {
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      return !error && !!user;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get user's email for confirmation dialog
   *
   * @returns Promise with user's email or null
   */
  static async getUserEmail(): Promise<string | null> {
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error || !user) return null;
      return user.email || null;
    } catch (error) {
      return null;
    }
  }
}

export default AccountDeletionService;
