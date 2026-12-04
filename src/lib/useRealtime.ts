import { useEffect } from 'react';

import { supabase } from './supabase';

type Watch = { table: 'orders' | 'deliveries' | 'delivery_locations'; filter?: string };

/** Calls onChange whenever a watched row changes. RLS decides which rows arrive. */
export function useRealtime(key: string | null, watches: Watch[], onChange: (payload: { table: string; new: unknown }) => void) {
  useEffect(() => {
    if (!key) return;
    let channel = supabase.channel(`rt:${key}`);
    for (const w of watches) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: w.table, ...(w.filter ? { filter: w.filter } : {}) },
        (payload) => onChange({ table: w.table, new: payload.new }),
      );
    }
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
