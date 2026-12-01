import { countUnread } from '@repair/api';
import * as Notifications from 'expo-notifications';
import { usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { db } from './supabase';

const UnreadContext = createContext<{ count: number; refresh: () => void }>({ count: 0, refresh: () => {} });

// the badge count of the แจ้งเตือน tab: read again on every move between screens, when a push arrives, and when a
// screen that marks notifications read asks for it
export function UnreadProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [count, setCount] = useState(0);
  const refresh = useCallback(() => {
    countUnread(db).then(setCount, () => {});
  }, []);
  useEffect(refresh, [path, refresh]);
  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener(refresh);
    return () => subscription.remove();
  }, [refresh]);
  return <UnreadContext.Provider value={{ count, refresh }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
