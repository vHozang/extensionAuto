import { describe, expect, it } from 'vitest';
import {
  advancePlan,
  markPending,
  beginChildPlan,
  initializeMainPlan,
  initializeSettingsPlan,
  nextPlannedAction,
  shuffleWithoutReplacement,
} from '../src/shared/routePlan';
import type { PlannedRoute } from '../src/shared/types';

const route = (routeKey: string): PlannedRoute => ({
  routeKey,
  href: `https://admin.shopify.com/store/demo-shop/${routeKey}`,
  label: routeKey,
});
const main = ['orders', 'products', 'customers', 'analytics', 'content', 'marketing'].map(route);

describe('non-repeating route plan', () => {
  it('shuffles without modifying or duplicating input', () => {
    const input = [1, 2, 3, 4];
    expect(shuffleWithoutReplacement(input, () => 0)).toEqual([2, 3, 4, 1]);
    expect(input).toEqual([1, 2, 3, 4]);
  });

  it('selects exactly five distinct main destinations then Home and Settings', () => {
    let plan = initializeMainPlan(main, () => 0);
    expect(plan.remaining).toHaveLength(5);
    expect(new Set(plan.remaining.map((item) => item.href))).toHaveLength(5);

    for (let index = 0; index < 5; index += 1) {
      const action = nextPlannedAction(plan);
      expect(action.kind).toBe('navigate');
      plan = advancePlan(plan, true);
      plan = beginChildPlan(plan, []);
    }
    expect(nextPlannedAction(plan)).toEqual({ kind: 'home' });
    plan = advancePlan(plan, true);
    expect(nextPlannedAction(plan)).toEqual({ kind: 'open-settings' });
  });

  it('rejects fewer than five main destinations', () => {
    expect(() => initializeMainPlan(main.slice(0, 4))).toThrow(/five/i);
  });

  it('visits every deduplicated Settings route then Home and completes', () => {
    let plan = initializeSettingsPlan([
      route('settings/general'),
      route('settings/billing'),
      route('settings/general'),
      route('settings/users'),
    ], () => 0);
    expect(plan.remaining).toHaveLength(3);
    while (plan.phase === 'settings') plan = advancePlan(plan, true);
    expect(nextPlannedAction(plan)).toEqual({ kind: 'home' });
    plan = advancePlan(plan, true);
    expect(plan.phase).toBe('complete');
    expect(nextPlannedAction(plan)).toEqual({ kind: 'complete' });
  });

  it('enters child discovery after a main route and exhausts children before the next main', () => {
    let plan = initializeMainPlan(main, () => 0);
    const firstMain = nextPlannedAction(plan);
    plan = advancePlan(markPending(plan, firstMain), true);
    expect(plan.phase).toBe('main-children');
    expect(plan.activeMain).toEqual(firstMain.kind === 'navigate' ? firstMain.route : null);
    expect(nextPlannedAction(plan)).toEqual({ kind: 'discover-children', main: plan.activeMain });

    plan = beginChildPlan(plan, [route('orders/all'), route('orders/drafts')]);
    expect(plan.childRemaining).toHaveLength(2);
    const childOne = nextPlannedAction(plan);
    plan = advancePlan(markPending(plan, childOne), true);
    expect(plan.phase).toBe('main-children');
    const childTwo = nextPlannedAction(plan);
    plan = advancePlan(markPending(plan, childTwo), true);
    expect(plan.phase).toBe('main');
    expect(plan.remaining).toHaveLength(4);
    expect(plan.childVisited).toHaveLength(2);
  });

  it('skips directly to the next main when no child navigation exists', () => {
    let plan = initializeMainPlan(main, () => 0);
    plan = advancePlan(markPending(plan, nextPlannedAction(plan)), true);
    plan = beginChildPlan(plan, []);
    expect(plan.phase).toBe('main');
    expect(plan.remaining).toHaveLength(4);
  });

  it('preserves top-to-bottom order for child navigation routes without shuffling', () => {
    let plan = initializeMainPlan(main, () => 0);
    plan = advancePlan(markPending(plan, nextPlannedAction(plan)), true);
    plan = beginChildPlan(plan, [
      route('themes/pages'),
      route('themes/navigation'),
      route('themes/preferences'),
    ]);
    expect(plan.childRemaining.map((r) => r.routeKey)).toEqual([
      'themes/pages',
      'themes/navigation',
      'themes/preferences',
    ]);
  });

  it('persists an exact pending action before dispatch and clears it on success', () => {
    const plan = initializeMainPlan(main, () => 0);
    const action = nextPlannedAction(plan);
    const pending = markPending(plan, action);
    expect(pending.pending).toEqual(action);
    expect(advancePlan(pending, false).pending).toEqual(action);
    expect(advancePlan(pending, true).pending).toBeNull();
  });

  it('counts the current Settings landing route as already visited', () => {
    const general = route('settings/general');
    const plan = initializeSettingsPlan(
      [general, route('settings/billing'), route('settings/users')],
      () => 0,
      general.href,
      ['https://admin.shopify.com/store/demo-shop/orders'],
    );
    expect(plan.remaining.map((item) => item.routeKey)).not.toContain('settings/general');
    expect(plan.visited).toContain(general.href);
    expect(plan.visited).toContain('https://admin.shopify.com/store/demo-shop/orders');
  });

  it('runs the complete main-to-settings sequence without repeating a destination', () => {
    let plan = initializeMainPlan(main, () => 0);
    const sequence: string[] = [];
    while (plan.phase === 'main') {
      const action = nextPlannedAction(plan);
      if (action.kind === 'navigate') sequence.push(action.route.href);
      plan = advancePlan(markPending(plan, action), true);
    }
    sequence.push('home');
    plan = advancePlan(markPending(plan, nextPlannedAction(plan)), true);
    sequence.push('settings');
    plan = advancePlan(markPending(plan, nextPlannedAction(plan)), true);
    plan = initializeSettingsPlan([
      route('settings/general'), route('settings/billing'), route('settings/users'),
    ], () => 0, route('settings/general').href, plan.visited);
    while (plan.phase === 'settings') {
      const action = nextPlannedAction(plan);
      if (action.kind === 'navigate') sequence.push(action.route.href);
      plan = advancePlan(markPending(plan, action), true);
    }
    sequence.push('home-final');
    plan = advancePlan(markPending(plan, nextPlannedAction(plan)), true);
    expect(plan.phase).toBe('complete');
    expect(sequence.slice(0, 5)).toHaveLength(5);
    expect(new Set(sequence.slice(0, 5))).toHaveLength(5);
    expect(sequence).toEqual(expect.arrayContaining(['home', 'settings', 'home-final']));
  });

  it('does not consume a route after a failed navigation', () => {
    const plan = initializeMainPlan(main, () => 0);
    expect(advancePlan(plan, false)).toEqual(plan);
  });
});
