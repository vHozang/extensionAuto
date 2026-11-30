import { INTERVAL_MS, MAX_HISTORY } from './types';
import type {
  ActivityEntry,
  ActivityKind,
  NavigationResult,
  SessionState,
} from './types';
import { parseShopifyAdminUrl } from './policy';

export function createIdleState(): SessionState {
  return {
    status: 'idle',
    targetTabId: null,
    targetStoreId: null,
    targetUrl: null,
    nextRunAt: null,
    previousHref: null,
    routePlan: null,
    history: [],
  };
}

function entry(at: number, kind: ActivityKind, label: string, message: string): ActivityEntry {
  return { id: `${at}-${kind}-${label}`, at, kind, label, message };
}

function prepend(state: SessionState, item: ActivityEntry): ActivityEntry[] {
  return [item, ...state.history].slice(0, MAX_HISTORY);
}

export function startSession(
  state: SessionState,
  tabId: number,
  tabUrl: string,
  now: number,
): SessionState {
  const location = parseShopifyAdminUrl(tabUrl);
  if (!location || !Number.isInteger(tabId) || tabId <= 0) return createIdleState();
  const next = {
    ...state,
    status: 'running' as const,
    targetTabId: tabId,
    targetStoreId: location.storeId,
    targetUrl: tabUrl,
    nextRunAt: now + INTERVAL_MS,
    previousHref: null,
  };
  return {
    ...next,
    history: prepend(next, entry(now, 'info', 'Started', 'Safe navigation started')),
  };
}

export function recordResult(
  state: SessionState,
  result: Exclude<NavigationResult, { ok: true; routes: unknown[] }>,
  now: number,
): SessionState {
  if (result.ok && 'target' in result) {
    const next = {
      ...state,
      status: 'running' as const,
      nextRunAt: now + INTERVAL_MS,
      previousHref: result.target.href,
    };
    return {
      ...next,
      history: prepend(next, entry(now, 'success', result.target.label, result.target.href)),
    };
  }
  return stopSession({ ...state, status: 'error' }, result.message, now);
}

export function stopSession(
  state: SessionState,
  reason: string,
  now: number,
): SessionState {
  const isError = state.status === 'error';
  const next = { ...state, status: isError ? ('error' as const) : ('idle' as const), nextRunAt: null };
  return {
    ...next,
    history: prepend(next, entry(now, isError ? 'error' : 'info', isError ? 'Stopped' : 'Stopped', reason)),
  };
}

function isRoutePlan(value: unknown): value is SessionState['routePlan'] & object {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Record<string, unknown>;
  const phases = ['main', 'main-children', 'main-home', 'open-settings', 'settings', 'settings-home', 'complete'];
  const validRoutes = (routes: unknown): boolean => Array.isArray(routes) && routes.every((route) => {
    if (!route || typeof route !== 'object') return false;
    const row = route as Record<string, unknown>;
    return typeof row.routeKey === 'string' && typeof row.href === 'string' && typeof row.label === 'string';
  });
  return phases.includes(String(plan.phase)) && validRoutes(plan.remaining) &&
    Array.isArray(plan.visited) && plan.visited.every((href) => typeof href === 'string') &&
    validRoutes(plan.childRemaining) &&
    Array.isArray(plan.childVisited) && plan.childVisited.every((href) => typeof href === 'string') &&
    (plan.activeMain === null || validRoutes([plan.activeMain])) &&
    (plan.pending === null || typeof plan.pending === 'object');
}

function validHistory(value: unknown): ActivityEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is ActivityEntry => {
    if (!item || typeof item !== 'object') return false;
    const row = item as Record<string, unknown>;
    return (
      typeof row.id === 'string' &&
      typeof row.at === 'number' &&
      Number.isFinite(row.at) &&
      ['success', 'info', 'error'].includes(String(row.kind)) &&
      typeof row.label === 'string' &&
      typeof row.message === 'string'
    );
  }).slice(0, MAX_HISTORY);
}

export function restoreSession(value: unknown, _now: number): SessionState {
  if (!value || typeof value !== 'object') return createIdleState();
  const raw = value as Record<string, unknown>;
  if (!['idle', 'running', 'error'].includes(String(raw.status))) return createIdleState();

  const history = validHistory(raw.history);
  if (raw.status !== 'running') {
    return { ...createIdleState(), status: raw.status as 'idle' | 'error', history };
  }

  if (
    typeof raw.targetTabId !== 'number' ||
    !Number.isInteger(raw.targetTabId) ||
    raw.targetTabId <= 0 ||
    typeof raw.targetUrl !== 'string' ||
    typeof raw.targetStoreId !== 'string' ||
    typeof raw.nextRunAt !== 'number' ||
    !Number.isFinite(raw.nextRunAt)
  ) return createIdleState();

  const location = parseShopifyAdminUrl(raw.targetUrl);
  const routePlan = isRoutePlan(raw.routePlan) ? raw.routePlan : null;
  if (!location || location.storeId !== raw.targetStoreId || !routePlan) {
    return {
      ...createIdleState(),
      status: 'error',
      history: [entry(_now, 'error', 'Stopped', 'Phiên cũ không có kế hoạch điều hướng')],
    };
  }

  return {
    status: 'running',
    targetTabId: raw.targetTabId,
    targetStoreId: raw.targetStoreId,
    targetUrl: raw.targetUrl,
    nextRunAt: raw.nextRunAt,
    previousHref: typeof raw.previousHref === 'string' ? raw.previousHref : null,
    routePlan,
    history,
  };
}
