import { BLOCKED_LABEL, canonicalizeNavigationHref, classifyNavigationTarget } from '../shared/policy';
import type { NavigationResult, PlannedRoute, SafeTarget } from '../shared/types';

export type NavigationCandidate = SafeTarget & { element: HTMLAnchorElement };

function isVisible(element: HTMLElement): boolean {
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    if (
      current.hidden ||
      current.getAttribute('aria-hidden') === 'true' ||
      current.hasAttribute('inert') ||
      current.hasAttribute('popover') ||
      ['menu', 'menuitem'].includes(current.getAttribute('role') ?? '')
    ) return false;
    if (current.style.display === 'none' || current.style.visibility === 'hidden') return false;
    const style = current.ownerDocument.defaultView?.getComputedStyle(current);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
  }
  return true;
}

function isEligibleAnchor(anchor: HTMLAnchorElement): boolean {
  return (
    isVisible(anchor) &&
    anchor.getAttribute('aria-disabled') !== 'true' &&
    !anchor.hasAttribute('disabled') &&
    !anchor.closest('form, [aria-haspopup="menu"], [role="menu"], [role="menuitem"]')
  );
}

export function collectSafeCandidates(
  document: Document,
  currentUrl: string,
): NavigationCandidate[] {
  const anchors = document.querySelectorAll<HTMLAnchorElement>(
    'nav a[href], [role="navigation"] a[href]',
  );
  return Array.from(anchors).flatMap((element) => {
    if (!isEligibleAnchor(element)) return [];
    const target = classifyNavigationTarget(
      currentUrl,
      element.getAttribute('href') ?? '',
      element.textContent ?? '',
    );
    return target ? [{ ...target, element }] : [];
  });
}

function extractRoutesFromAnchors(
  anchors: Iterable<HTMLAnchorElement>,
  currentUrl: string,
  storeRoot: string,
  scope: 'main' | 'settings',
): PlannedRoute[] {
  const current = new URL(currentUrl);
  const routes = Array.from(anchors).flatMap((element) => {
    if (!isEligibleAnchor(element)) return [];
    const canonical = canonicalizeNavigationHref(element.getAttribute('href') ?? '', currentUrl);
    if (!canonical) return [];
    const url = new URL(canonical);
    if (url.origin !== current.origin || (!url.pathname.startsWith(`${storeRoot}/`) && url.pathname !== storeRoot)) return [];
    const relative = url.pathname.slice(storeRoot.length).replace(/^\//, '');
    const isSettings = relative === 'settings' || relative.startsWith('settings/');
    if (scope === 'main') {
      if (!relative || isSettings || relative === 'apps' || relative.startsWith('apps/')) return [];
      const target = classifyNavigationTarget(currentUrl, url.href, element.textContent ?? '');
      return target ? [{ href: target.href, label: target.label, routeKey: target.routeKey }] : [];
    }
    if (!relative.startsWith('settings/') || relative.split('/').length !== 2) return [];
    return [{ href: url.href, label: (element.textContent ?? relative).trim(), routeKey: relative }];
  });
  return Array.from(new Map(routes.map((route) => [route.href, route])).values());
}

export function discoverNavigationRoutes(
  document: Document,
  currentUrl: string,
  scope: 'main' | 'settings',
): PlannedRoute[] {
  const current = new URL(currentUrl);
  const match = current.pathname.match(/^\/store\/([^/]+)/);
  if (!match) return [];
  const storeRoot = `/store/${match[1]}`;
  const landmarkSelector =
    'aside nav, nav, [role="navigation"], aside, [aria-label*="Setting" i], [class*="navigation" i], [class*="Navigation" i]';
  const landmarks = Array.from(document.querySelectorAll<HTMLElement>(landmarkSelector));
  const candidateLists = landmarks.map((landmark) => {
    const routes = extractRoutesFromAnchors(landmark.querySelectorAll<HTMLAnchorElement>('a[href]'), currentUrl, storeRoot, scope);
    const asideBonus = (scope === 'main' && landmark.closest('aside')) ? 100 : 0;
    return { routes, score: routes.length * 10 + asideBonus };
  }).sort((a, b) => b.score - a.score);

  if (candidateLists[0]?.routes.length) {
    return candidateLists[0].routes;
  }
  return extractRoutesFromAnchors(document.querySelectorAll<HTMLAnchorElement>('a[href]'), currentUrl, storeRoot, scope);
}

export function discoverChildRoutes(
  document: Document,
  currentUrl: string,
  mainHref: string,
  excludedHrefs: string[],
): PlannedRoute[] {
  const mainCanonical = canonicalizeNavigationHref(mainHref, currentUrl);
  if (!mainCanonical) return [];
  const excluded = new Set(excludedHrefs.map((href) => canonicalizeNavigationHref(href, currentUrl)).filter(Boolean));
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('aside nav a[href], aside [role="navigation"] a[href], nav a[href], [role="navigation"] a[href]'));
  const mainAnchor = anchors.find((anchor) =>
    canonicalizeNavigationHref(anchor.getAttribute('href') ?? '', currentUrl) === mainCanonical,
  );
  if (!mainAnchor) return [];
  const container =
    mainAnchor.closest('li, [role="listitem"]') ??
    mainAnchor.closest('.group') ??
    mainAnchor.parentElement?.parentElement ??
    mainAnchor.parentElement;
  if (!container) return [];

  const searchRoots: Element[] = [container];
  const ariaId = mainAnchor.getAttribute('aria-controls') || mainAnchor.getAttribute('aria-owns');
  if (ariaId) {
    const el = document.getElementById(ariaId);
    if (el) searchRoots.push(el);
  }

  const current = new URL(currentUrl);
  const match = current.pathname.match(/^\/store\/([^/]+)/);
  if (!match) return [];
  const storeRoot = `/store/${match[1]}`;

  const allFound = searchRoots.flatMap((root) => Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]')));
  const children = allFound.flatMap((anchor) => {
    if (anchor === mainAnchor || !isEligibleAnchor(anchor)) return [];
    const href = canonicalizeNavigationHref(anchor.getAttribute('href') ?? '', currentUrl);
    if (!href || excluded.has(href) || href === mainCanonical) return [];
    const url = new URL(href);
    if (url.origin !== current.origin || !url.pathname.startsWith(`${storeRoot}/`)) return [];
    const relative = url.pathname.slice(storeRoot.length).replace(/^\//, '');
    if (!relative) return [];
    if (relative === 'settings' || relative.startsWith('settings/')) return [];
    if (relative === 'apps' || relative.startsWith('apps/')) return [];
    const label = (anchor.textContent ?? '').trim();
    if (BLOCKED_LABEL.test(label)) return [];
    const last = relative.split('/').at(-1)?.toLowerCase() ?? '';
    if (['create', 'add', 'new', 'delete', 'remove', 'buy', 'upgrade', 'save', 'submit'].includes(last)) return [];
    return [{ href, label: label || relative, routeKey: relative }];
  });
  return Array.from(new Map(children.map((route) => [route.href, route])).values());
}

export function executePlannedNavigation(
  document: Document,
  currentUrl: string,
  href: string,
): NavigationResult {
  const current = new URL(currentUrl);
  const canonical = canonicalizeNavigationHref(href, currentUrl);
  if (!canonical) return { ok: false, code: 'TARGET_CHANGED', message: 'Invalid planned navigation target' };
  const planned = new URL(canonical);
  const currentStore = current.pathname.match(/^\/store\/([^/]+)/)?.[1];
  const plannedStore = planned.pathname.match(/^\/store\/([^/]+)/)?.[1];
  if (planned.origin !== current.origin || !currentStore || plannedStore !== currentStore) {
    return { ok: false, code: 'TARGET_CHANGED', message: 'Planned navigation left the selected store' };
  }
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>(
    'aside a[href], nav a[href], [role="navigation"] a[href], [class*="navigation" i] a[href], a[href]',
  ));
  let element = anchors.find((anchor) => {
    if (!isEligibleAnchor(anchor)) return false;
    return canonicalizeNavigationHref(anchor.getAttribute('href') ?? '', currentUrl) === planned.href;
  });
  if (!element && planned.pathname.startsWith(`/store/${currentStore}/settings/`)) {
    const settingsAnchor = anchors.find((anchor) => {
      if (!isEligibleAnchor(anchor)) return false;
      const c = canonicalizeNavigationHref(anchor.getAttribute('href') ?? '', currentUrl);
      return c === `${planned.origin}/store/${currentStore}/settings`;
    });
    if (settingsAnchor) {
      settingsAnchor.click();
      return { ok: false, code: 'TARGET_CHANGED', message: 'Opening Settings panel' };
    }
  }
  if (!element) return { ok: false, code: 'TARGET_CHANGED', message: 'Planned navigation target is unavailable' };
  element.click();
  const relative = planned.pathname.split(`/store/${currentStore}/`)[1] ?? '';
  return { ok: true, target: { href: planned.href, label: element.textContent?.trim() || relative, routeKey: relative || 'home' } };
}

export function chooseCandidate(
  candidates: NavigationCandidate[],
  previousHref: string | null,
  random: () => number = Math.random,
): NavigationCandidate | null {
  if (!candidates.length) return null;
  const alternatives = candidates.filter((candidate) => candidate.href !== previousHref);
  const pool = alternatives.length ? alternatives : candidates;
  return pool[Math.floor(random() * pool.length)] ?? pool[0];
}

export function executeCandidate(
  document: Document,
  currentUrl: string,
  candidate: NavigationCandidate,
): NavigationResult {
  const landmark = candidate.element.closest('nav, [role="navigation"]');
  const fresh = landmark && isEligibleAnchor(candidate.element)
    ? classifyNavigationTarget(currentUrl, candidate.element.href, candidate.element.textContent ?? '')
    : null;
  if (!fresh || fresh.href !== candidate.href || !document.contains(candidate.element)) {
    return { ok: false, code: 'TARGET_CHANGED', message: 'Safe target changed before navigation' };
  }
  candidate.element.click();
  return { ok: true, target: fresh };
}

export function executeSafeNavigation(
  document: Document,
  currentUrl: string,
  previousHref: string | null,
): NavigationResult {
  const candidate = chooseCandidate(collectSafeCandidates(document, currentUrl), previousHref);
  if (!candidate) {
    return { ok: false, code: 'NO_SAFE_TARGET', message: 'No allowlisted navigation target found' };
  }
  return executeCandidate(document, currentUrl, candidate);
}
