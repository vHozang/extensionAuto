import type { SafeTarget, ShopifyLocation } from './types';

const HOST = 'admin.shopify.com';
const SAFE_ROUTES: Record<string, string> = {
  '': 'home',
  orders: 'orders',
  products: 'products',
  customers: 'customers',
  analytics: 'analytics',
  content: 'content',
  marketing: 'marketing',
  discounts: 'discounts',
  finance: 'finance',
  themes: 'online-store',
};
const BLOCKED_ROUTE_PARTS = new Set([
  'apps',
  'billing',
  'checkout',
  'domains',
  'payments',
  'plan',
  'plans',
  'users',
  'subscription',
  'subscriptions',
  'purchase',
  'purchases',
  'upgrade',
  'upgrades',
  'create',
  'delete',
  'remove',
  'add',
  'buy',
  'save',
  'submit',
]);
export const BLOCKED_LABEL = /\b(save|submit|delete|remove|add|create|buy|subscribe|upgrade|billing|payment|checkout|plan|users?|apps?|domains?)\b/i;

export function parseShopifyAdminUrl(rawUrl: string): ShopifyLocation | null {
  try {
    const url = new URL(rawUrl, `https://${HOST}`);
    if (url.protocol !== 'https:' || url.hostname !== HOST) return null;
    const match = url.pathname.match(/^\/store\/([^/]+)(\/.*)?$/);
    if (!match) return null;
    return { storeId: match[1], path: match[2] || '/' };
  } catch {
    return null;
  }
}

export function canonicalizeNavigationHref(href: string, currentUrl: string): string | null {
  try {
    const url = new URL(href, currentUrl);
    if (url.protocol !== 'https:' || url.hostname !== HOST) return null;
    url.hash = '';
    url.search = '';
    url.pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
    return url.href;
  } catch {
    return null;
  }
}

export function classifyNavigationTarget(
  currentUrl: string,
  href: string,
  label: string,
): SafeTarget | null {
  const current = parseShopifyAdminUrl(currentUrl);
  if (!current || BLOCKED_LABEL.test(label.trim())) return null;

  let absolute: URL;
  try {
    absolute = new URL(href, currentUrl);
  } catch {
    return null;
  }

  const target = parseShopifyAdminUrl(absolute.href);
  if (!target || target.storeId !== current.storeId) return null;

  const segments = target.path.split('/').filter(Boolean);
  if (segments.some((segment) => BLOCKED_ROUTE_PARTS.has(segment.toLowerCase()))) {
    return null;
  }

  if (segments.length > 1) return null;
  const first = segments[0]?.toLowerCase() ?? '';
  const routeKey = SAFE_ROUTES[first];
  if (!routeKey) return null;

  return {
    href: absolute.href,
    label: label.trim() || routeKey,
    routeKey,
  };
}
