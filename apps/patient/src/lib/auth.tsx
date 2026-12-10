import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthUser } from '@wellmora/shared';
import * as client from './api';

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (b: { email: string; password: string; firstName: string; lastName: string; dob: string }) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    client.setSignedOutHandler(() => setUser(null));
    client.refreshSession().then((u) => {
      setUser(u && u.role === 'patient' ? u : null);
      setLoading(false);
    });
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const u = await client.login(email, password);
    if (u.role !== 'patient') {
      await client.logout();
      throw new client.ApiError(403, 'NOT_PATIENT', 'This app is for patients. Staff use the web app.');
    }
    setUser(u);
  }, []);

  const signUp = useCallback(async (b: Parameters<AuthState['signUp']>[0]) => {
    setUser(await client.register(b));
  }, []);

  const signOut = useCallback(async () => {
    await client.logout();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, signIn, signUp, signOut }), [user, loading, signIn, signUp, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
