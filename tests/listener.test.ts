import { describe, expect, it, vi } from 'vitest';
import { runNavigationMessage } from '../src/content/listener';

function documentWith(body: string): Document {
  return new DOMParser().parseFromString(`<body>${body}</body>`, 'text/html');
}

describe('content navigation boundary', () => {
  it('discovers phase routes through the content boundary', () => {
    const doc = documentWith('<nav><a href="/store/demo-shop/orders">Orders</a><a href="/store/demo-shop/products">Products</a></nav>');
    expect(runNavigationMessage(
      { type: 'RUN_SAFE_NAVIGATION', expectedStoreId: 'demo-shop', command: { kind: 'discover', scope: 'main' } },
      doc,
      'https://admin.shopify.com/store/demo-shop',
    )).toMatchObject({ ok: true, routes: [expect.objectContaining({ routeKey: 'orders' }), expect.objectContaining({ routeKey: 'products' })] });
  });

  it('executes an exact planned href through the content boundary', () => {
    const doc = documentWith('<nav><a href="/store/demo-shop/orders">Orders</a></nav>');
    expect(runNavigationMessage(
      { type: 'RUN_SAFE_NAVIGATION', expectedStoreId: 'demo-shop', command: { kind: 'navigate', href: 'https://admin.shopify.com/store/demo-shop/orders' } },
      doc,
      'https://admin.shopify.com/store/demo-shop',
    )).toMatchObject({ ok: true, target: expect.objectContaining({ routeKey: 'orders' }) });
  });

  it('rejects malformed planned commands instead of falling back to random navigation', () => {
    const doc = documentWith('<nav><a href="/store/demo-shop/orders">Orders</a></nav>');
    const click = vi.spyOn(doc.querySelector('a')!, 'click');
    expect(runNavigationMessage(
      { type: 'RUN_SAFE_NAVIGATION', expectedStoreId: 'demo-shop', command: { kind: 'navigate' } },
      doc,
      'https://admin.shopify.com/store/demo-shop',
    )).toMatchObject({ ok: false });
    expect(click).not.toHaveBeenCalled();
  });

  it('rejects a live tab that changed to another store after background validation', () => {
    const doc = documentWith('<nav><a href="/store/other-shop/orders">Orders</a></nav>');
    const anchor = doc.querySelector('a')!;
    const click = vi.spyOn(anchor, 'click');
    expect(runNavigationMessage(
      { type: 'RUN_SAFE_NAVIGATION', expectedStoreId: 'demo-shop', previousHref: null },
      doc,
      'https://admin.shopify.com/store/other-shop/products',
    )).toMatchObject({ ok: false, code: 'UNSUPPORTED_TAB' });
    expect(click).not.toHaveBeenCalled();
  });
});
