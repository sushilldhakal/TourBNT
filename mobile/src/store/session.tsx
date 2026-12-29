import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from 'react';
import * as Api from '@/api';
import { ApiError, setSessionLostHandler } from '@/api/client';
import type { SessionUser } from '@/api/types';

const KEY = 'session.user';

interface Session {
  /** False until we know whether someone is signed in. */
  ready: boolean;
  user: SessionUser | null;
  setUser: (user: SessionUser) => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [ready, setReady] = useState(false);
  const [user, setState] = useState<SessionUser | null>(null);

  const forget = useCallback(() => {
    setState(null);
    void AsyncStorage.removeItem(KEY);
    // Everything after 'me' belongs to one person, and is also saved on the phone.
    client.removeQueries({ queryKey: ['me'] });
  }, [client]);

  const setUser = useCallback((next: SessionUser) => {
    setState(next);
    void AsyncStorage.setItem(KEY, JSON.stringify(next));
  }, []);

  const refresh = useCallback(async () => {
    try {
      setUser(await Api.getMe());
    } catch (error) {
      // Only a clear "no" signs out. Without a connection the last known person stays, to read saved trips.
      if (error instanceof ApiError && error.status === 401) forget();
    }
  }, [forget, setUser]);

  useEffect(() => {
    setSessionLostHandler(forget);
    void (async () => {
      const saved = await AsyncStorage.getItem(KEY).catch(() => null);
      if (saved) {
        try {
          setState(JSON.parse(saved));
          setReady(true);
        } catch {
          // Unreadable: the API decides below.
        }
      }
      await refresh();
      setReady(true);
    })();
  }, [forget, refresh]);

  const signOut = useCallback(async () => {
    await Api.logout();
    forget();
  }, [forget]);

  const value = useMemo(() => ({ ready, user, setUser, signOut, refresh }), [ready, user, setUser, signOut, refresh]);
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const session = use(Context);
  if (!session) throw new Error('useSession needs a SessionProvider');
  return session;
}
