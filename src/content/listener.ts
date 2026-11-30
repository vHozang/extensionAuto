import { discoverChildRoutes, discoverNavigationRoutes, executePlannedNavigation } from './navigation';
import { canonicalizeNavigationHref, parseShopifyAdminUrl } from '../shared/policy';
import type { NavigationResult } from '../shared/types';

export function runNavigationMessage(
  message: unknown,
  document: Document,
  currentUrl: string,
): NavigationResult {
  if (!message || typeof message !== 'object') {
    return { ok: false, code: 'UNSUPPORTED_TAB', message: 'Invalid navigation command' };
  }
  const command = message as Record<string, unknown>;
  const location = parseShopifyAdminUrl(currentUrl);
  if (
    command.type !== 'RUN_SAFE_NAVIGATION' ||
    typeof command.expectedStoreId !== 'string' ||
    !location ||
    location.storeId !== command.expectedStoreId
  ) {
    return { ok: false, code: 'UNSUPPORTED_TAB', message: 'Pinned tab changed Shopify store' };
  }
  if (command.command && typeof command.command === 'object') {
    const action = command.command as Record<string, unknown>;
    if (action.kind === 'discover' && (action.scope === 'main' || action.scope === 'settings')) {
      return {
        ok: true,
        routes: discoverNavigationRoutes(document, currentUrl, action.scope),
        currentHref: canonicalizeNavigationHref(currentUrl, currentUrl) ?? currentUrl,
      } as NavigationResult;
    }
    if (action.kind === 'discover-children' && typeof action.mainHref === 'string' && Array.isArray(action.excludedHrefs)) {
      return {
        ok: true,
        routes: discoverChildRoutes(
          document,
          currentUrl,
          action.mainHref,
          action.excludedHrefs.filter((href): href is string => typeof href === 'string'),
        ),
        currentHref: canonicalizeNavigationHref(currentUrl, currentUrl) ?? currentUrl,
      } as NavigationResult;
    }
    if (action.kind === 'navigate' && typeof action.href === 'string') {
      return executePlannedNavigation(document, currentUrl, action.href);
    }
    if (action.kind === 'ping') {
      return {
        ok: true,
        target: { href: currentUrl, label: 'ACTIVE', routeKey: 'ping' },
      };
    }
  }
  return { ok: false, code: 'UNSUPPORTED_TAB', message: 'Invalid planned navigation command' };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'RUN_SAFE_NAVIGATION') return false;
    sendResponse(runNavigationMessage(message, document, window.location.href));
    return false;
  });
}
