-- Create function to delete user account and all associated data
-- This function can be called by authenticated users to delete their own account

CREATE OR REPLACE FUNCTION delete_user()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid;
BEGIN
  -- Get the current user's ID
  current_user_id := auth.uid();

  -- Verify user is authenticated
  IF current_user_id IS NULL THEN
    RETURN json_build_object(
      'success', false,
      'error', 'Not authenticated'
    );
  END IF;

  -- Delete user data from all tables
  -- Order matters due to foreign key constraints

  -- Delete search results
  DELETE FROM search_results WHERE user_id = current_user_id;

  -- Delete AI chat sessions
  DELETE FROM ai_chat_sessions WHERE user_id = current_user_id;

  -- Delete virtual try-on results
  DELETE FROM virtual_tryon_results WHERE user_id = current_user_id;

  -- Delete user avatars
  DELETE FROM user_avatars WHERE user_id = current_user_id;

  -- Delete profile
  DELETE FROM profiles WHERE id = current_user_id;

  -- Delete the auth user (this will cascade to auth-related tables)
  DELETE FROM auth.users WHERE id = current_user_id;

  -- Return success
  RETURN json_build_object(
    'success', true,
    'message', 'Account deleted successfully'
  );

EXCEPTION
  WHEN OTHERS THEN
    -- Return error details
    RETURN json_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION delete_user() TO authenticated;

-- Add comment
COMMENT ON FUNCTION delete_user() IS 'Allows authenticated users to delete their own account and all associated data';
