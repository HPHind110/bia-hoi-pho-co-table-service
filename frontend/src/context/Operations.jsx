import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { apiClient, isOffline, subscribeConnection } from '../services/apiClient.js';
import { useAuth } from './AuthContext.jsx';

const Operations = createContext(null);
export const useAction = () => useContext(Operations);

// Guard synchronously (including two submits in one render). Server transactions still decide.
export function OperationScope({ children }) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async action => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { return await action(); }
    finally { lock.current = false; setBusy(false); }
  }, []);
  return <Operations.Provider value={run}>
    <fieldset disabled={busy} aria-busy={busy} className="workspace">{children}</fieldset>
  </Operations.Provider>;
}

export function ConnectionNotice() {
  const offline = useSyncExternalStore(subscribeConnection, isOffline);
  const { triggerRefresh } = useAuth();
  const previous = useRef(false);
  useEffect(() => {
    if (previous.current && !offline) triggerRefresh();
    previous.current = offline;
    if (!offline) return;
    let stopped = false;
    let timer;
    async function probe() {
      try { await apiClient.checkHealth(); }
      catch { if (!stopped) timer = setTimeout(probe, 2000); }
    }
    timer = setTimeout(probe, 2000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [offline, triggerRefresh]);
  return offline && <div className="connection no-print" role="alert">
    Mất kết nối máy chủ. Dữ liệu có thể đã cũ. Đang kết nối lại…
  </div>;
}

// One timer per mounted view. Invalidate reads on navigation and after mutations.
export function usePoll(load, key, delay = 2000) {
  const { syncVersion } = useAuth();
  const current = useRef(load);
  const pending = useRef(null);
  React.useLayoutEffect(() => { current.current = load; });
  React.useLayoutEffect(() => {
    let stopped = false;
    const controller = new AbortController();
    let timer;
    async function tick() {
      if (pending.current) await pending.current;
      if (stopped) return;
      const start = Date.now();
      if (!isOffline()) {
        pending.current = current.current(() => !stopped, controller.signal);
        await pending.current;
      }
      if (!stopped) timer = setTimeout(tick, Math.max(200, delay - (Date.now() - start)));
    }
    timer = setTimeout(tick, 0);
    return () => { stopped = true; controller.abort(); clearTimeout(timer); };
  }, [key, syncVersion, delay]);
}

// The contract exposes only per-order detail. Keep at most four reads in flight.
export async function occupiedOrders(active) {
  const tables = (await apiClient.listTables({ status: 'OCCUPIED' })).filter(t => t.active_order_id);
  const rows = [];
  let index = 0, failure;
  async function worker() {
    while (active() && !failure && index < tables.length) {
      const table = tables[index++];
      try {
        const order = await apiClient.getOrder(table.active_order_id);
        if (order.table_id === table.id && order.status === 'OPEN') rows.push({ table, order });
      } catch (err) { failure = err; }
    }
  }
  await Promise.all(Array.from({length: Math.min(4, tables.length)}, worker));
  if (failure) throw failure;
  return rows.sort((a, b) => a.table.id - b.table.id);
}
