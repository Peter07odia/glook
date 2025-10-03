import React, { useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';

interface AuthStateHandlerProps {
  children: React.ReactNode;
  onAuthComplete: () => void;
}

const AuthStateHandler: React.FC<AuthStateHandlerProps> = ({
  children,
  onAuthComplete
}) => {
  const { isAuthenticated, loading } = useAuth();

  useEffect(() => {
    // Only call onAuthComplete when:
    // 1. Not loading (authentication check is complete)
    // 2. User is authenticated
    if (!loading && isAuthenticated) {
      console.log('✅ AuthStateHandler: User authenticated, transitioning to main app');
      onAuthComplete();
    }
  }, [isAuthenticated, loading, onAuthComplete]);

  return <>{children}</>;
};

export default AuthStateHandler;