import { describe, expect, it } from 'vitest';
import {
  createIdleState,
  recordResult,
  restoreSession,
  startSession,
  stopSession,
} from '../src/shared/state';
import type { ActivityEntry, PlannedRoute, SessionState } from '../src/shared/types';
import { initializeMainPlan } from '../src/shared/routePlan';

const shopUrl = 'https://admin.shopify.com/store/demo-shop/products';
const planRoutes: PlannedRoute[] = ['orders', 'products', 'customers', 'analytics', 'content'].map((routeKey) => ({
  routeKey,
  href: `https://admin.shopify.com/store/demo-shop/${routeKey}`,
  label: routeKey,
}));
const withPlan = (state: SessionState): SessionState => ({ ...state, routePlan: initializeMainPlan(planRoutes, () => 0) });

describe('session state', () => {
  it('starts by pinning the tab and scheduling 20 seconds from now', () => {
    const state = startSession(createIdleState(), 42, shopUrl, 1_000);
    expect(state).toMatchObject({
      status: 'running',
      targetTabId: 42,
      targetStoreId: 'demo-shop',
      targetUrl: shopUrl,
      nextRunAt: 21_000,
    });
  });

  it('records a result and schedules from completion time', () => {
    const running = startSession(createIdleState(), 42, shopUrl, 1_000);
    const state = recordResult(
      running,
      { ok: true, target: { href: shopUrl, label: 'Products', routeKey: 'products' } },
      50_000,
    );
    expect(state.nextRunAt).toBe(70_000);
    expect(state.previousHref).toBe(shopUrl);
    expect(state.history[0]).toMatchObject({ kind: 'success', label: 'Products', at: 50_000 });
  });

  it('keeps only the newest 100 history entries', () => {
    const history: ActivityEntry[] = Array.from({ length: 100 }, (_, index) => ({
      id: `old-${index}`,
      at: index,
      kind: 'success',
      label: `Old ${index}`,
      message: 'done',
    }));
    const base: SessionState = { ...createIdleState(), history };
    const state = stopSession(base, 'Stopped', 1_000);
    expect(state.history).toHaveLength(100);
    expect(state.history[0].label).toBe('Stopped');
    expect(state.history.some((entry) => entry.id === 'old-99')).toBe(false);
  });

  it('stops without clearing history', () => {
    const running = startSession(createIdleState(), 42, shopUrl, 1_000);
    const state = stopSession(running, 'Stopped by operator', 2_000);
    expect(state.status).toBe('idle');
    expect(state.nextRunAt).toBeNull();
    expect(state.history[0].message).toBe('Stopped by operator');
  });

  it('restores malformed storage as idle', () => {
    expect(restoreSession({ status: 'running', targetTabId: '42' }, 1_000)).toEqual(
      createIdleState(),
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects non-finite persisted deadline %s',
    (deadline) => {
      const running = startSession(createIdleState(), 42, shopUrl, 1_000);
      expect(restoreSession({ ...running, nextRunAt: deadline }, 50_000)).toEqual(createIdleState());
    },
  );

  it('drops persisted history rows with non-finite timestamps', () => {
    const running = withPlan(startSession(createIdleState(), 42, shopUrl, 1_000));
    const restored = restoreSession({
      ...running,
      history: [{ id: 'bad', at: Number.NaN, kind: 'error', label: 'Bad', message: 'Bad' }],
    }, 50_000);
    expect(restored.history).toEqual([]);
  });

  it('rejects legacy running sessions without a route plan', () => {
    const running = startSession(createIdleState(), 42, shopUrl, 1_000);
    expect(restoreSession(running, 2_000).status).not.toBe('running');
  });

  it('restores a past deadline as one due action without replay metadata', () => {
    const running = withPlan(startSession(createIdleState(), 42, shopUrl, 1_000));
    const restored = restoreSession({ ...running, nextRunAt: 2_000 }, 50_000);
    expect(restored.status).toBe('running');
    expect(restored.nextRunAt).toBe(2_000);
  });
});
