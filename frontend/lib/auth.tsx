'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, refreshSession, setAccessToken, type User } from './api';

interface Auth {
  user: User | null; ready: boolean;
  signIn(path: '/auth/login' | '/auth/register', body: object): Promise<void>;
  signOut(): Promise<void>;
}
const Context = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const queries = useQueryClient();
  useEffect(() => { refreshSession().then((u) => { setUser(u); setReady(true); }); }, []);

  return (
    <Context.Provider value={{
      user, ready,
      async signIn(path, body) {
        const data = await api<{ user: User; accessToken: string }>(path, { method: 'POST', body });
        queries.clear(); // never show one user's cached data to another
        setAccessToken(data.accessToken);
        setUser(data.user);
      },
      async signOut() {
        await api('/auth/logout', { method: 'POST' }).catch(() => {});
        setAccessToken(null);
        queries.clear();
        setUser(null);
      },
    }}>{children}</Context.Provider>
  );
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
