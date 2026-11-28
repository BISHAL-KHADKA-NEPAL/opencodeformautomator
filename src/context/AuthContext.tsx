import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { supabase, auth, profiles, UserProfile, AuthUser } from '../lib/supabase';
import { computeQuota, Quota } from '../lib/plans';

interface AuthContextType {
  user: AuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ error: any }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signInWithOAuth: (provider: 'google' | 'github' | 'azure') => Promise<{ error: any }>;
  signOut: () => Promise<{ error: any }>;
  resetPassword: (email: string) => Promise<{ error: any }>;
  updatePassword: (newPassword: string) => Promise<{ error: any }>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<{ error: any }>;
  refreshProfile: () => Promise<void>;
  canSubmitForm: boolean;
  checkCanSubmit: () => Promise<void>;
  quota: Quota;
  refreshQuota: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [canSubmitForm, setCanSubmitForm] = useState(true);
  const [quota, setQuota] = useState<Quota>(() => computeQuota(null));

  // Load initial session
  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      const { session } = await auth.getSession();
      if (mounted) {
        if (session?.user) {
          setUser(session.user);
          await loadProfile(session.user.id);
        } else {
          setUser(null);
          setProfile(null);
        }
        setLoading(false);
      }
    };

    initAuth();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (mounted) {
        if (session?.user) {
          setUser(session.user);
          await loadProfile(session.user.id);
        } else {
          setUser(null);
          setProfile(null);
        }
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await profiles.getProfile(userId);
    if (!error && data) {
      setProfile(data);
      setQuota(computeQuota(data));
      await loadQuota();
      await checkCanSubmit(userId);
    }
  }, []);

  // Server-side daily quota (falls back to the profile snapshot)
  const loadQuota = useCallback(async () => {
    const { data, error } = await profiles.getQuota();
    if (!error && data) {
      const remaining = data.limit === null ? null : Math.max(0, data.limit - data.used);
      setQuota({
        plan: data.plan,
        used: data.used,
        limit: data.limit,
        remaining,
        unlimited: data.limit === null,
        expired: false,
        expiresAt: data.plan_expires_at ?? null,
      });
      setCanSubmitForm(data.limit === null || data.used < data.limit);
    }
  }, []);

  const checkCanSubmit = useCallback(async (userId?: string) => {
    if (!userId && !user) return;
    const { canSubmit } = await profiles.canSubmitForm(userId || user!.id);
    setCanSubmitForm(canSubmit);
  }, [user]);

  const signUp = async (email: string, password: string, fullName?: string) => {
    const { error } = await auth.signUp(email, password, fullName);
    return { error };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await auth.signIn(email, password);
    return { error };
  };

  const signInWithOAuth = async (provider: 'google' | 'github' | 'azure') => {
    const { error } = await auth.signInWithOAuth(provider);
    return { error };
  };

  const signOut = async () => {
    const { error } = await auth.signOut();
    if (!error) {
      setUser(null);
      setProfile(null);
      setCanSubmitForm(true);
      setQuota(computeQuota(null));
    }
    return { error };
  };

  const resetPassword = async (email: string) => {
    const { error } = await auth.resetPassword(email);
    return { error };
  };

  const updatePassword = async (newPassword: string) => {
    const { error } = await auth.updatePassword(newPassword);
    return { error };
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (!user) return { error: new Error('Not authenticated') };
    const { data, error } = await profiles.updateProfile(user.id, updates);
    if (!error && data) {
      setProfile(data);
    }
    return { error };
  };

  const refreshProfile = async () => {
    if (!user) return;
    await loadProfile(user.id);
  };

  const refreshQuota = async () => {
    if (!user) return;
    await loadQuota();
  };

  return (
    <AuthContext.Provider value={{
      user,
      profile,
      loading,
      signUp,
      signIn,
      signInWithOAuth,
      signOut,
      resetPassword,
      updatePassword,
      updateProfile,
      refreshProfile,
      canSubmitForm,
      checkCanSubmit: () => checkCanSubmit(),
      quota,
      refreshQuota,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// Hook for protected routes
export function useRequireAuth() {
  const { user, loading } = useAuth();
  return { user, loading, isAuthenticated: !!user && !loading };
}