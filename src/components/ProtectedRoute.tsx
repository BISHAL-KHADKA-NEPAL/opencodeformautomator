import React, { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { Loader2 } from 'lucide-react';
import { AuthForm } from './AuthForms';

interface ProtectedRouteProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export function ProtectedRoute({ children, fallback }: ProtectedRouteProps) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#2b3cff]" />
      </div>
    );
  }

  if (!user) {
    return fallback || (
      <div className="min-h-screen flex items-center justify-center p-4">
        <AuthForm mode="signin" onSwitchMode={() => {}} />
      </div>
    );
  }

  return <>{children}</>;
}

// Higher-order component for pages that need auth
export function withAuth<P extends object>(
  Component: React.ComponentType<P>,
  fallback?: ReactNode
) {
  return function WithAuthComponent(props: P) {
    return (
      <ProtectedRoute fallback={fallback}>
        <Component {...props} />
      </ProtectedRoute>
    );
  };
}