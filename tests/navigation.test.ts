import { describe, expect, it, vi } from 'vitest';
import { canonicalizeNavigationHref } from '../src/shared/policy';
import {
  chooseCandidate,
  collectSafeCandidates,
  executeCandidate,
  discoverNavigationRoutes,
  discoverChildRoutes,
  executePlannedNavigation,
} from '../src/content/navigation';

const url = 'https://admin.shopify.com/store/demo-shop/products';

function documentWith(body: string): Document {
  return new DOMParser().parseFromString(`<body>${body}</body>`, 'text/html');
}

describe('safe DOM navigation', () => {
  it('collects only visible, enabled, allowlisted navigation anchors', () => {
    const doc = documentWith(`
      <nav aria-label="Primary">
        <a href="/store/demo-shop/orders">Orders</a>
        <a href="/store/demo-shop/settings/billing">Billing</a>
        <a href="/store/other-shop/products">Other store</a>
        <a href="/store/demo-shop/products" hidden>Hidden</a>
        <a href="/store/demo-shop/customers" aria-disabled="true">Disabled</a>
        <form><a href="/store/demo-shop/analytics">Form link</a></form>
        <button>Products</button>
        <button aria-haspopup="menu">More</button>
      </nav>
      <main><a href="/store/demo-shop/content">Content outside navigation</a></main>
    `);

    expect(collectSafeCandidates(doc, url).map((candidate) => candidate.label)).toEqual([
      'Orders',
    ]);
  });

  it('rejects anchors hidden by ancestors or inside overflow menus', () => {
    const doc = documentWith(`
      <nav>
        <div style="display:none"><a href="/store/demo-shop/orders">Hidden parent</a></div>
        <div aria-hidden="true"><a href="/store/demo-shop/products">Aria hidden</a></div>
        <div inert><a href="/store/demo-shop/customers">Inert</a></div>
        <button aria-haspopup="menu">More</button>
        <div role="menu"><a role="menuitem" href="/store/demo-shop/analytics">Menu item</a></div>
      </nav>
    `);
    expect(collectSafeCandidates(doc, url)).toEqual([]);
  });

  it('accepts role navigation without depending on generated classes', () => {
    const doc = documentWith(`
      <div role="navigation" class="Polaris-generated-123">
        <a href="/store/demo-shop/analytics">Analytics</a>
      </div>
    `);
    expect(collectSafeCandidates(doc, url)).toHaveLength(1);
  });

  it('avoids the immediately previous target when alternatives exist', () => {
    const doc = documentWith(`
      <nav>
        <a href="/store/demo-shop/orders">Orders</a>
        <a href="/store/demo-shop/products">Products</a>
      </nav>
    `);
    const candidates = collectSafeCandidates(doc, url);
    expect(chooseCandidate(candidates, candidates[0].href, () => 0)?.label).toBe('Products');
  });

  it('canonicalizes trailing slashes, fragments, and tracking queries', () => {
    expect(canonicalizeNavigationHref(
      'https://admin.shopify.com/store/demo-shop/products/?utm_source=x#section',
      url,
    )).toBe('https://admin.shopify.com/store/demo-shop/products');
  });

  it('uses the sidebar navigation landmark instead of a content breadcrumb landmark', () => {
    const doc = documentWith(`
      <main><nav aria-label="Breadcrumb"><a href="/store/demo-shop/customers">Breadcrumb Customers</a></nav></main>
      <aside><nav aria-label="Primary">
        <a href="/store/demo-shop/orders">Sidebar Orders</a>
        <a href="/store/demo-shop/products">Sidebar Products</a>
      </nav></aside>
    `);
    expect(discoverNavigationRoutes(doc, url, 'main').map((route) => route.label)).toEqual([
      'Sidebar Orders', 'Sidebar Products',
    ]);
  });

  it('discovers child routes in real Shopify Polaris navigation structure (e.g. Online Store themes with pages/preferences)', () => {
    const doc = documentWith(`
      <aside><nav aria-label="Primary">
        <ul>
          <li class="Polaris-Navigation__ListItem">
            <div class="Polaris-Navigation__ItemWrapper">
              <a href="/store/demo-shop/themes">Online Store</a>
            </div>
            <div class="Polaris-Navigation__SecondaryNavigation">
              <ul>
                <li><a href="/store/demo-shop/pages">Pages</a></li>
                <li><a href="/store/demo-shop/preferences">Preferences</a></li>
              </ul>
            </div>
          </li>
          <li class="Polaris-Navigation__ListItem">
            <a href="/store/demo-shop/products">Products</a>
          </li>
        </ul>
      </nav></aside>
    `);
    const routes = discoverChildRoutes(
      doc,
      url,
      'https://admin.shopify.com/store/demo-shop/themes',
      ['https://admin.shopify.com/store/demo-shop/products'],
    );
    expect(routes.map((r) => r.routeKey)).toEqual(['pages', 'preferences']);
    expect(routes.map((r) => r.label)).toEqual(['Pages', 'Preferences']);
  });

  it('discovers only visible child navigation associated with the active main route', () => {
    const doc = documentWith(`
      <aside><nav aria-label="Primary">
        <div class="group">
          <a href="/store/demo-shop/orders">Orders</a>
          <div class="children">
            <a href="/store/demo-shop/orders/all">All orders</a>
            <a href="/store/demo-shop/orders/drafts">Drafts</a>
            <a href="/store/demo-shop/orders/create">Create order</a>
            <a href="/store/demo-shop/orders/hidden" hidden>Hidden</a>
          </div>
        </div>
        <div class="group">
          <a href="/store/demo-shop/products">Products</a>
          <div class="children"><a href="/store/demo-shop/products/all">All products</a></div>
        </div>
      </nav></aside>
    `);
    expect(discoverChildRoutes(
      doc,
      url,
      'https://admin.shopify.com/store/demo-shop/orders',
      ['https://admin.shopify.com/store/demo-shop/products'],
    ).map((route) => route.routeKey)).toEqual(['orders/all', 'orders/drafts']);
  });

  it('discovers distinct main routes without Home, Settings, Apps or Add', () => {
    const doc = documentWith(`
      <nav aria-label="Primary">
        <a href="/store/demo-shop">Home</a>
        <a href="/store/demo-shop/orders">Orders</a>
        <a href="/store/demo-shop/products">Products</a>
        <a href="/store/demo-shop/orders">Orders duplicate</a>
        <a href="/store/demo-shop/settings">Settings</a>
        <a href="/store/demo-shop/apps">Apps</a>
        <a href="/store/demo-shop/apps/new">Add</a>
      </nav>
    `);
    expect(discoverNavigationRoutes(doc, url, 'main').map((route) => route.routeKey)).toEqual([
      'orders', 'products',
    ]);
  });

  it('discovers all visible Settings navigation links including sensitive page names', () => {
    const settingsUrl = 'https://admin.shopify.com/store/demo-shop/settings/general';
    const doc = documentWith(`
      <nav aria-label="Settings">
        <a href="/store/demo-shop/settings/general">General</a>
        <a href="/store/demo-shop/settings/plan">Plan</a>
        <a href="/store/demo-shop/settings/billing">Billing</a>
        <a href="/store/demo-shop/settings/users">Users</a>
        <a href="/store/demo-shop/settings/payments">Payments</a>
        <a href="/store/demo-shop/settings/checkout">Checkout</a>
        <a href="/store/demo-shop/settings/apps">Apps</a>
        <a href="/store/demo-shop/settings/domains">Domains</a>
        <a href="/store/demo-shop/settings/billing/upgrade">Upgrade action</a>
      </nav>
    `);
    expect(discoverNavigationRoutes(doc, settingsUrl, 'settings').map((route) => route.routeKey)).toEqual([
      'settings/general', 'settings/plan', 'settings/billing', 'settings/users',
      'settings/payments', 'settings/checkout', 'settings/apps', 'settings/domains',
    ]);
  });

  it('discovers Settings routes when both the main sidebar and Settings secondary sidebar exist', () => {
    const settingsUrl = 'https://admin.shopify.com/store/demo-shop/settings/general';
    const doc = documentWith(`
      <aside><nav aria-label="Primary">
        <a href="/store/demo-shop">Home</a>
        <a href="/store/demo-shop/orders">Orders</a>
        <a href="/store/demo-shop/products">Products</a>
        <a href="/store/demo-shop/settings">Settings</a>
      </nav></aside>
      <div class="Polaris-Navigation" aria-label="Settings navigation">
        <a href="/store/demo-shop/settings/general">General</a>
        <a href="/store/demo-shop/settings/plan">Plan</a>
        <a href="/store/demo-shop/settings/billing">Billing</a>
      </div>
    `);
    expect(discoverNavigationRoutes(doc, settingsUrl, 'settings').map((r) => r.routeKey)).toEqual([
      'settings/general', 'settings/plan', 'settings/billing',
    ]);
  });

  it('executes only the exact planned visible navigation href', () => {
    const doc = documentWith('<nav><a href="/store/demo-shop/orders">Orders</a></nav>');
    const anchor = doc.querySelector('a')!;
    const click = vi.spyOn(anchor, 'click');
    expect(executePlannedNavigation(doc, url, 'https://admin.shopify.com/store/demo-shop/orders')).toMatchObject({ ok: true });
    expect(click).toHaveBeenCalledOnce();
    expect(executePlannedNavigation(doc, url, 'https://admin.shopify.com/store/demo-shop/products')).toMatchObject({ ok: false });
  });

  it('clicks Settings to reopen the Settings panel when a planned Settings route is targeted but page is outside Settings', () => {
    const marketsUrl = 'https://admin.shopify.com/store/demo-shop/markets';
    const doc = documentWith(`
      <aside><nav aria-label="Primary">
        <a href="/store/demo-shop/markets">Markets</a>
        <a href="/store/demo-shop/settings">Settings</a>
      </nav></aside>
    `);
    const settingsAnchor = doc.querySelector<HTMLAnchorElement>('a[href="/store/demo-shop/settings"]')!;
    const click = vi.spyOn(settingsAnchor, 'click');
    const result = executePlannedNavigation(doc, marketsUrl, 'https://admin.shopify.com/store/demo-shop/settings/billing');
    expect(result).toMatchObject({ ok: false, code: 'TARGET_CHANGED', message: 'Opening Settings panel' });
    expect(click).toHaveBeenCalledOnce();
  });

  it('revalidates a candidate immediately before clicking', () => {
    const doc = documentWith('<nav><a href="/store/demo-shop/orders">Orders</a></nav>');
    const candidate = collectSafeCandidates(doc, url)[0];
    const click = vi.spyOn(candidate.element, 'click');
    candidate.element.href = 'https://admin.shopify.com/store/demo-shop/settings/billing';

    expect(executeCandidate(doc, url, candidate)).toMatchObject({
      ok: false,
      code: 'TARGET_CHANGED',
    });
    expect(click).not.toHaveBeenCalled();
  });
});
