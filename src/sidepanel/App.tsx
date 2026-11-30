import { useCallback, useEffect, useRef, useState } from 'react';
import { createIdleState, recordResult, restoreSession, startSession, stopSession } from '../shared/state';
import { INTERVAL_MS } from '../shared/types';
import { advancePlan, beginChildPlan, initializeMainPlan, initializeSettingsPlan, markPending, nextPlannedAction } from '../shared/routePlan';
import { canonicalizeNavigationHref, parseShopifyAdminUrl } from '../shared/policy';
import type { SessionState } from '../shared/types';
import type { ChromeAdapter, ShopifyTab } from './chrome';
import { createScheduler } from './scheduler';

interface AppProps {
  adapter: ChromeAdapter;
}

export function App({ adapter }: AppProps) {
  const [state, setState] = useState<SessionState>(createIdleState());
  const [activeTab, setActiveTab] = useState<ShopifyTab | null>(null);
  const [targetTitle, setTargetTitle] = useState('');
  const [now, setNow] = useState(Date.now());
  const [announcement, setAnnouncement] = useState('Đã dừng');
  const [pending, setPending] = useState(false);
  const [connection, setConnection] = useState<'idle' | 'connecting' | 'active' | 'error'>('idle');
  const stateRef = useRef(state);
  const generationRef = useRef(0);
  const storageQueueRef = useRef<Promise<void>>(Promise.resolve());
  stateRef.current = state;

  const persist = useCallback(async (next: SessionState): Promise<boolean> => {
    stateRef.current = next;
    setState(next);
    try {
      const write = storageQueueRef.current.then(() => adapter.saveSession(next));
      storageQueueRef.current = write.catch(() => undefined);
      await write;
      return true;
    } catch {
      const failed = stopSession({ ...next, status: 'error' }, 'Không thể lưu trạng thái', Date.now());
      setState(failed);
      stateRef.current = failed;
      setAnnouncement('Không thể lưu trạng thái. Đã dừng.');
      return false;
    }
  }, [adapter]);

  const sendWithReconnect = useCallback(async (
    current: SessionState,
    command:
      | { kind: 'discover'; scope: 'main' | 'settings' }
      | { kind: 'discover-children'; mainHref: string; excludedHrefs: string[] }
      | { kind: 'navigate'; href: string },
    generation = generationRef.current,
  ) => {
    let result = await adapter.executeNavigation(current, command);
    if (result.ok) {
      setConnection('active');
      return result;
    }
    for (
      let attempt = 0;
      !result.ok && (result.code === 'INJECTION_FAILED' || result.code === 'TARGET_CHANGED') && attempt < 9;
      attempt += 1
    ) {
      setConnection('connecting');
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      if (generationRef.current !== generation || stateRef.current.status !== 'running') return result;
      result = await adapter.executeNavigation(current, command);
      if (result.ok) {
        setConnection('active');
        return result;
      }
    }
    if (!result.ok) {
      setConnection('error');
    }
    return result;
  }, [adapter]);

  const discoverChildrenWithReconnect = useCallback(async (
    current: SessionState,
    mainHref: string,
    excludedHrefs: string[],
  ) => {
    let previousSignature = '';
    let stableCount = 0;
    let lastResult: Awaited<ReturnType<typeof sendWithReconnect>> | null = null;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const result = await sendWithReconnect(current, { kind: 'discover-children', mainHref, excludedHrefs });
      lastResult = result;
      if (result.ok && 'routes' in result) {
        const signature = result.routes.map((route) => route.href).sort().join('|');
        stableCount = signature === previousSignature ? stableCount + 1 : 1;
        previousSignature = signature;
        if (stableCount >= 2) return result;
      }
      if (attempt < 9) await new Promise((resolve) => setTimeout(resolve, 1_000));
      if (stateRef.current.status !== 'running') return result;
    }
    return lastResult ?? { ok: false as const, code: 'NO_SAFE_TARGET' as const, message: 'Không quét được tab phụ' };
  }, [sendWithReconnect]);

  const discoverWithReconnect = useCallback(async (
    current: SessionState,
    scope: 'main' | 'settings',
  ) => {
    let previousSignature = '';
    let stableCount = 0;
    let lastResult: Awaited<ReturnType<typeof sendWithReconnect>> | null = null;
    const collected = new Map<string, import('../shared/types').PlannedRoute>();
    let currentHref = current.targetUrl ?? '';
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const result = await sendWithReconnect(current, { kind: 'discover', scope });
      lastResult = result;
      if (result.ok && 'routes' in result) {
        result.routes.forEach((route) => collected.set(route.href, route));
        currentHref = result.currentHref;
        const signature = result.routes.map((route) => route.href).sort().join('|');
        stableCount = signature === previousSignature ? stableCount + 1 : 1;
        previousSignature = signature;
        if (scope === 'main') {
          if (collected.size >= 5) return { ok: true as const, routes: [...collected.values()], currentHref };
          if (stableCount >= 2) {
            return { ok: false as const, code: 'NO_SAFE_TARGET' as const, message: 'Không tìm thấy đủ 5 tab sidebar chính' };
          }
        }
        if (scope === 'settings' && stableCount >= 2 && collected.size) {
          return { ok: true as const, routes: [...collected.values()], currentHref };
        }
      }
      if (attempt < 9) await new Promise((resolve) => setTimeout(resolve, 500));
      if (stateRef.current.status !== 'running') return result;
    }
    if (collected.size) {
      if (scope === 'main' && collected.size < 5) {
        return { ok: false as const, code: 'NO_SAFE_TARGET' as const, message: 'Không tìm thấy đủ 5 tab sidebar chính' };
      }
      return { ok: true as const, routes: [...collected.values()], currentHref };
    }
    return lastResult?.ok
      ? { ok: false as const, code: 'NO_SAFE_TARGET' as const, message: `Không tìm thấy navigation ${scope}` }
      : lastResult ?? { ok: false as const, code: 'NO_SAFE_TARGET' as const, message: `Không tìm thấy navigation ${scope}` };
  }, [sendWithReconnect]);

  const onDue = useCallback(async () => {
    let current = stateRef.current;
    if (!current.routePlan) return;
    let routePlan = current.routePlan;
    const generation = generationRef.current;
    try {
      const action = nextPlannedAction(routePlan);
      if (action.kind === 'discover-children') {
        const excluded = [...routePlan.remaining.map((route) => route.href), ...routePlan.visited];
        const discovered = await discoverChildrenWithReconnect(current, action.main.href, excluded);
        if (generationRef.current !== generation || stateRef.current.status !== 'running') return;
        if (!discovered.ok || !('routes' in discovered)) {
          const message = discovered.ok ? 'Không quét được tab phụ' : discovered.message;
          await persist(stopSession({ ...current, status: 'error' }, message, Date.now()));
          return;
        }
        const plan = beginChildPlan({ ...routePlan, pending: null }, discovered.routes);
        const next = { ...current, routePlan: plan, nextRunAt: Date.now() + INTERVAL_MS };
        await persist(next);
        setAnnouncement(plan.childRemaining.length ? `Đã tìm thấy ${plan.childRemaining.length} tab phụ` : 'Không có tab phụ');
        return;
      }
      if (action.kind === 'complete') {
        generationRef.current += 1;
        await persist(stopSession(current, 'Đã hoàn thành', Date.now()));
        setAnnouncement('Đã hoàn thành');
        return;
      }
      if (!routePlan.pending) {
        routePlan = markPending(routePlan, action);
        current = { ...current, routePlan };
        if (!await persist(current)) return;
      }
      if (generationRef.current !== generation || stateRef.current.status !== 'running') return;

      const storeHome = `https://admin.shopify.com/store/${current.targetStoreId}`;
      const href = action.kind === 'navigate'
        ? action.route.href
        : action.kind === 'open-settings'
          ? `${storeHome}/settings`
          : storeHome;

      const live = await adapter.getTabById(current.targetTabId!);
      if (routePlan.phase === 'settings' && action.kind === 'navigate') {
        const livePath = live ? parseShopifyAdminUrl(live.url)?.path : null;
        const inSettings = Boolean(livePath && (livePath === '/settings' || livePath.startsWith('/settings/')));
        if (!inSettings) {
          await sendWithReconnect(current, { kind: 'navigate', href: `${storeHome}/settings` }, generation);
          if (generationRef.current !== generation || stateRef.current.status !== 'running') return;
          for (let i = 0; i < 6; i += 1) {
            const recheck = await adapter.getTabById(current.targetTabId!);
            const p = recheck ? parseShopifyAdminUrl(recheck.url)?.path : null;
            if (p && (p === '/settings' || p.startsWith('/settings/'))) break;
            await new Promise((r) => setTimeout(r, 500));
            if (generationRef.current !== generation || stateRef.current.status !== 'running') return;
          }
        }
      }
      const currentHref = live ? canonicalizeNavigationHref(live.url, live.url) : null;
      const plannedHref = canonicalizeNavigationHref(href, current.targetUrl ?? storeHome);
      const settingsRedirectArrived = action.kind === 'open-settings' && Boolean(
        currentHref && plannedHref && currentHref.startsWith(`${plannedHref}/`),
      );
      const alreadyArrived = Boolean(
        routePlan.pending && currentHref && (currentHref === plannedHref || settingsRedirectArrived),
      );
      const result = alreadyArrived
        ? { ok: true as const, target: { href: currentHref!, label: action.kind, routeKey: action.kind } }
        : await sendWithReconnect(current, { kind: 'navigate', href }, generation);

      if (generationRef.current !== generation || stateRef.current.status !== 'running') return;
      if (result.ok && 'target' in result && !alreadyArrived) {
        let arrived = false;
        for (let attempt = 0; attempt < 10; attempt += 1) {
          const target = await adapter.getTabById(current.targetTabId!);
          const liveHref = target ? canonicalizeNavigationHref(target.url, target.url) : null;
          const redirectedSettings = action.kind === 'open-settings' && Boolean(
            liveHref && plannedHref && liveHref.startsWith(`${plannedHref}/`),
          );
          if (liveHref && (liveHref === plannedHref || redirectedSettings)) {
            arrived = true;
            break;
          }
          if (attempt < 9) await new Promise((resolve) => setTimeout(resolve, 1_000));
          if (generationRef.current !== generation || stateRef.current.status !== 'running') return;
        }
        if (!arrived) return;
      }
      if (!result.ok || !('target' in result)) {
        if (routePlan.phase === 'settings' && 'code' in result && result.code === 'TARGET_CHANGED') {
          const skippedPlan = advancePlan(routePlan, true);
          const next = { ...current, routePlan: skippedPlan, nextRunAt: Date.now() + INTERVAL_MS };
          await persist(next);
          setAnnouncement('Bỏ qua tab Settings không khả dụng');
          return;
        }
        const failed = result.ok
          ? { ok: false as const, code: 'NO_SAFE_TARGET' as const, message: 'Navigation returned no target' }
          : result;
        await persist(recordResult(stateRef.current, failed, Date.now()));
        return;
      }

      let plan = advancePlan(routePlan, true);
      if (action.kind === 'open-settings') {
        const discovered = await discoverWithReconnect(current, 'settings');
        if (generationRef.current !== generation || stateRef.current.status !== 'running') return;
        if (!discovered.ok || !('routes' in discovered)) {
          const message = discovered.ok ? 'No Settings routes found' : discovered.message;
          await persist(stopSession({ ...current, status: 'error' }, message, Date.now()));
          return;
        }
        plan = initializeSettingsPlan(discovered.routes, Math.random, discovered.currentHref, plan.visited);
      }
      const next = { ...recordResult(stateRef.current, result, Date.now()), routePlan: plan };
      if (plan.phase === 'complete') {
        generationRef.current += 1;
        await persist(stopSession(next, 'Đã hoàn thành', Date.now()));
        setAnnouncement('Đã hoàn thành');
      } else {
        await persist(next);
        setAnnouncement(`Đã mở ${result.target.label}`);
      }
    } catch {
      if (generationRef.current !== generation) return;
      await persist(stopSession({ ...current, status: 'error' }, 'Không thể chạy thao tác', Date.now()));
      setAnnouncement('Không thể chạy thao tác. Đã dừng.');
    }
  }, [adapter, discoverWithReconnect, persist, sendWithReconnect]);

  const schedulerRef = useRef<ReturnType<typeof createScheduler> | null>(null);

  useEffect(() => {
    let alive = true;
    const scheduler = createScheduler({ onDue });
    schedulerRef.current = scheduler;
    scheduler.sync(stateRef.current);
    void Promise.all([adapter.loadSession(), adapter.getActiveShopifyTab()])
      .then(async ([stored, active]) => {
        if (!alive) return;
        const restored = restoreSession(stored, Date.now());
        setState(restored);
        stateRef.current = restored;
        scheduler.sync(restored);
        setActiveTab(active);
        const pinned = restored.targetTabId ? await adapter.getTabById(restored.targetTabId) : null;
        const handshakeTarget = (restored.status === 'running' && pinned) ? pinned : active;
        if (handshakeTarget) {
          setConnection('connecting');
          setConnection(await adapter.ping(handshakeTarget) ? 'active' : 'error');
        } else {
          setConnection('idle');
        }
        if (!alive) return;
        if (restored.targetTabId) {
          setTargetTitle(pinned?.title || `Tab #${restored.targetTabId}`);
        } else {
          setTargetTitle('');
        }
      })
      .catch(() => {
        if (!alive) return;
        const failed = stopSession(
          { ...createIdleState(), status: 'error' },
          'Không thể đọc trạng thái đã lưu',
          Date.now(),
        );
        setState(failed);
        stateRef.current = failed;
        setAnnouncement('Không thể đọc trạng thái đã lưu. Đã dừng.');
      });
    const displayTimer = setInterval(() => setNow(Date.now()), 250);
    return () => {
      alive = false;
      clearInterval(displayTimer);
      scheduler.dispose();
      if (schedulerRef.current === scheduler) schedulerRef.current = null;
    };
  }, [adapter, onDue]);

  useEffect(() => schedulerRef.current?.sync(state), [state]);

  const start = async () => {
    setPending(true);
    setConnection('connecting');
    try {
      const tab = await adapter.getActiveShopifyTab();
      if (!tab) {
        setConnection('error');
        return;
      }
      setTargetTitle(tab.title);
      const base = startSession(stateRef.current, tab.id, tab.url, Date.now());
      stateRef.current = base;
      const discovered = await discoverWithReconnect(base, 'main');
      if (!discovered.ok || !('routes' in discovered)) {
        setConnection('error');
        const message = discovered.ok ? 'Không tìm thấy đủ tab sidebar chính' : discovered.message;
        await persist(stopSession({ ...base, status: 'error' }, message, Date.now()));
        return;
      }
      let next: SessionState;
      try {
        next = { ...base, routePlan: initializeMainPlan(discovered.routes) };
      } catch {
        setConnection('error');
        const message = 'Không tìm thấy đủ 5 tab sidebar chính';
        await persist(stopSession({ ...base, status: 'error' }, message, Date.now()));
        setAnnouncement(message);
        return;
      }
      setConnection('active');
      const saved = await persist(next);
      if (saved) setAnnouncement('Đang chạy lượt sidebar chính');
    } finally {
      setPending(false);
    }
  };

  const stop = async () => {
    setPending(true);
    generationRef.current += 1;
    try {
      const stopped = stopSession(stateRef.current, 'Đã dừng theo yêu cầu', Date.now());
      stateRef.current = stopped;
      setState(stopped);
      await persist(stopped);
      setConnection('idle');
      setAnnouncement('Đã dừng');
    } finally {
      setPending(false);
    }
  };

  const refreshActiveTab = async () => {
    setPending(true);
    setConnection('connecting');
    try {
      const tab = await adapter.getActiveShopifyTab();
      setActiveTab(tab);
      if (tab) {
        const active = await adapter.ping(tab);
        setConnection(active ? 'active' : 'error');
        setAnnouncement(active ? 'Đã kết nối Shopify' : 'Không kết nối được Shopify');
      } else {
        setConnection('error');
      }
    } finally {
      setPending(false);
    }
  };

  const clearHistory = async () => {
    const isError = stateRef.current.status === 'error';
    const nextState = {
      ...stateRef.current,
      status: isError ? ('idle' as const) : stateRef.current.status,
      history: [],
    };
    await persist(nextState);
    setAnnouncement('Đã xóa hoạt động gần đây');
    const tab = stateRef.current.targetTabId
      ? await adapter.getTabById(stateRef.current.targetTabId)
      : await adapter.getActiveShopifyTab();
    if (tab) {
      const ok = await adapter.ping(tab);
      setConnection(ok ? 'active' : 'error');
    }
  };

  const remaining = state.nextRunAt === null ? INTERVAL_MS : Math.max(0, state.nextRunAt - now);
  const seconds = Math.ceil(remaining / 1_000);
  const progress = state.status === 'running' ? Math.max(0, Math.min(1, 1 - remaining / INTERVAL_MS)) : 0;
  const phaseLabel = state.routePlan?.phase === 'settings'
    ? `Settings · đã đi ${state.routePlan.visited.length}`
    : state.routePlan?.phase === 'main-children'
      ? state.routePlan.childRemaining.length
        ? `Tab phụ · còn ${state.routePlan.childRemaining.length}`
        : 'Đang quét tab phụ'
      : state.routePlan?.phase === 'main'
        ? `Sidebar chính · còn ${state.routePlan.remaining.length}/5`
      : state.routePlan?.phase === 'complete'
          ? 'Đã hoàn thành'
          : state.status === 'running' ? 'Đang chuyển giai đoạn' : 'Chưa bắt đầu';

  return (
    <main className="panel-shell">
      <header className="panel-header">
        <h1 className="product-title">SAFE NAVIGATOR</h1>
        <span className={`run-state run-state--${connection}`}>
          <span aria-hidden="true" className="state-dot" />
          {connection === 'active'
            ? 'ACTIVE'
            : connection === 'connecting'
              ? 'ĐANG KẾT NỐI'
              : connection === 'error'
                ? 'LỖI'
                : 'ĐÃ DỪNG'}
        </span>
      </header>

      <section className="timer" aria-label="Lần điều hướng tiếp theo">
        <div className="countdown" aria-label={`${seconds} giây`}>00:{String(seconds).padStart(2, '0')}</div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Tiến độ đến lần điều hướng tiếp theo"
          aria-valuemin={0}
          aria-valuemax={20}
          aria-valuenow={20 - seconds}
          aria-valuetext={`Còn ${seconds} giây`}
        >
          <span className="progress-fill" style={{ '--progress': progress } as React.CSSProperties} />
          <i aria-hidden="true" className="progress-marker" style={{ '--progress': progress } as React.CSSProperties} />
        </div>
        <p>lần điều hướng tiếp theo</p>
      </section>

      <button
        className={`primary-action primary-action--${state.status === 'running' ? 'stop' : 'start'}`}
        disabled={pending}
        onClick={state.status === 'running' ? stop : activeTab ? start : refreshActiveTab}
        type="button"
      >
        {pending ? 'Đang lưu…' : state.status === 'running' ? 'Dừng' : activeTab ? 'Bắt đầu' : 'Kiểm tra lại tab'}
      </button>

      {!activeTab && state.status !== 'running' && (
        <p className="helper">Mở tab Shopify Admin để bắt đầu.</p>
      )}

      <section className="target-strip" aria-label="Mục tiêu và bảo vệ">
        <div><span>Tab đích</span><strong>{targetTitle || activeTab?.title || 'Chưa chọn'}</strong></div>
        <div><span>Tiến trình</span><strong className="safe">{phaseLabel}</strong></div>
      </section>

      <section className="history" aria-labelledby="history-title">
        <div className="history-header">
          <h2 id="history-title">Hoạt động gần đây</h2>
          <button
            className="clear-history-icon-btn"
            disabled={!state.history.length}
            onClick={clearHistory}
            title="Xóa hoạt động gần đây"
            aria-label="Xóa hoạt động gần đây"
            type="button"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
        </div>
        {state.history.length ? (
          <ol>{state.history.map((item) => (
            <li className={`history-item history-item--${item.kind}`} key={item.id}>
              <time>
                {new Date(item.at).toLocaleTimeString('vi-VN', {
                  timeZone: 'Asia/Ho_Chi_Minh',
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </time>
              <span>
                <strong>{item.label === 'Started' ? 'Đã bắt đầu' : item.label === 'Stopped' ? 'Đã dừng' : item.label}</strong>
                {item.kind === 'error' && <small>{item.message}</small>}
              </span>
              <i aria-label={item.kind === 'error' ? 'Lỗi' : item.kind === 'success' ? 'Thành công' : 'Thông tin'} className="outcome-mark" />
            </li>
          ))}</ol>
        ) : <p className="empty">Chưa có thao tác nào.</p>}
      </section>

      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    </main>
  );
}
