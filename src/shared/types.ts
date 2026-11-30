export const INTERVAL_MS = 20_000;
export const MAX_HISTORY = 100;

export interface ShopifyLocation {
  storeId: string;
  path: string;
}

export interface SafeTarget {
  href: string;
  label: string;
  routeKey: string;
}

export type NavigationErrorCode =
  | 'NO_SAFE_TARGET'
  | 'TARGET_CHANGED'
  | 'UNSUPPORTED_TAB'
  | 'INJECTION_FAILED'
  | 'STORAGE_FAILED';

export type NavigationResult =
  | { ok: true; target: SafeTarget }
  | { ok: true; routes: PlannedRoute[]; currentHref: string }
  | { ok: false; code: NavigationErrorCode; message: string };

export type RunStatus = 'idle' | 'running' | 'error';
export type ActivityKind = 'success' | 'info' | 'error';

export interface ActivityEntry {
  id: string;
  at: number;
  kind: ActivityKind;
  label: string;
  message: string;
}

export interface PlannedRoute {
  routeKey: string;
  href: string;
  label: string;
}

export type NavigationPhase =
  | 'main'
  | 'main-children'
  | 'main-home'
  | 'open-settings'
  | 'settings'
  | 'settings-home'
  | 'complete';

export interface RoutePlan {
  phase: NavigationPhase;
  remaining: PlannedRoute[];
  visited: string[];
  pending: PlannedAction | null;
  activeMain: PlannedRoute | null;
  childRemaining: PlannedRoute[];
  childVisited: string[];
}

export type PlannedAction =
  | { kind: 'navigate'; route: PlannedRoute }
  | { kind: 'home' }
  | { kind: 'discover-children'; main: PlannedRoute }
  | { kind: 'open-settings' }
  | { kind: 'complete' };

export interface SessionState {
  status: RunStatus;
  targetTabId: number | null;
  targetStoreId: string | null;
  targetUrl: string | null;
  nextRunAt: number | null;
  previousHref: string | null;
  routePlan: RoutePlan | null;
  history: ActivityEntry[];
}
