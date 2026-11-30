import type { PlannedAction, PlannedRoute, RoutePlan } from './types';

export function shuffleWithoutReplacement<T>(items: T[], random: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

function unique(routes: PlannedRoute[]): PlannedRoute[] {
  return Array.from(new Map(routes.map((route) => [route.href, route])).values());
}

const emptyChildren = { activeMain: null, childRemaining: [], childVisited: [] };

export function markPending(plan: RoutePlan, action: PlannedAction): RoutePlan {
  return { ...plan, pending: action };
}

export function initializeMainPlan(
  routes: PlannedRoute[],
  random: () => number = Math.random,
): RoutePlan {
  const candidates = unique(routes);
  if (candidates.length < 5) throw new Error('At least five main destinations are required');
  return {
    phase: 'main',
    remaining: shuffleWithoutReplacement(candidates, random).slice(0, 5),
    visited: [],
    pending: null,
    ...emptyChildren,
  };
}

export function initializeSettingsPlan(
  routes: PlannedRoute[],
  random: () => number = Math.random,
  currentHref?: string,
  previousVisited: string[] = [],
): RoutePlan {
  const candidates = unique(routes);
  const current = currentHref ? candidates.find((route) => route.href === currentHref) : undefined;
  const remaining = shuffleWithoutReplacement(
    current ? candidates.filter((route) => route.href !== current.href) : candidates,
    random,
  );
  if (!remaining.length) throw new Error('At least one unvisited Settings destination is required');
  return {
    phase: 'settings',
    remaining,
    visited: current ? [...previousVisited, current.href] : previousVisited,
    pending: null,
    ...emptyChildren,
  };
}

export function beginChildPlan(
  plan: RoutePlan,
  children: PlannedRoute[],
  random: () => number = Math.random,
): RoutePlan {
  const childRemaining = shuffleWithoutReplacement(unique(children), random);
  if (!childRemaining.length) {
    return {
      ...plan,
      phase: plan.remaining.length ? 'main' : 'main-home',
      activeMain: null,
      childRemaining: [],
      pending: null,
    };
  }
  return { ...plan, phase: 'main-children', childRemaining, pending: null };
}

export function nextPlannedAction(plan: RoutePlan): PlannedAction {
  if (plan.pending) return plan.pending;
  if (plan.phase === 'main' && plan.remaining[0]) return { kind: 'navigate', route: plan.remaining[0] };
  if (plan.phase === 'main-children') {
    if (plan.childRemaining[0]) return { kind: 'navigate', route: plan.childRemaining[0] };
    if (plan.activeMain) return { kind: 'discover-children', main: plan.activeMain };
  }
  if (plan.phase === 'settings' && plan.remaining[0]) return { kind: 'navigate', route: plan.remaining[0] };
  if (plan.phase === 'main-home' || plan.phase === 'settings-home') return { kind: 'home' };
  if (plan.phase === 'open-settings') return { kind: 'open-settings' };
  return { kind: 'complete' };
}

export function advancePlan(plan: RoutePlan, succeeded: boolean): RoutePlan {
  if (!succeeded) return plan;
  const cleared = { ...plan, pending: null };
  if (plan.phase === 'main') {
    const [done, ...remaining] = plan.remaining;
    const visited = done ? [...plan.visited, done.href] : plan.visited;
    return {
      ...cleared,
      phase: 'main-children',
      remaining,
      visited,
      activeMain: done ?? null,
      childRemaining: [],
    };
  }
  if (plan.phase === 'main-children' && plan.childRemaining.length) {
    const [done, ...childRemaining] = plan.childRemaining;
    const childVisited = done ? [...plan.childVisited, done.href] : plan.childVisited;
    if (childRemaining.length) return { ...cleared, childRemaining, childVisited };
    return {
      ...cleared,
      phase: plan.remaining.length ? 'main' : 'main-home',
      activeMain: null,
      childRemaining: [],
      childVisited,
    };
  }
  if (plan.phase === 'settings') {
    const [done, ...remaining] = plan.remaining;
    const visited = done ? [...plan.visited, done.href] : plan.visited;
    if (remaining.length) return { ...cleared, remaining, visited };
    return { ...cleared, phase: 'settings-home', remaining: [], visited };
  }
  if (plan.phase === 'main-home') return { ...plan, phase: 'open-settings', remaining: [], pending: null };
  if (plan.phase === 'open-settings') return cleared;
  if (plan.phase === 'settings-home') return { ...plan, phase: 'complete', remaining: [], pending: null };
  return cleared;
}
