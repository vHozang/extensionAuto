import { describe, expect, it, vi } from 'vitest';
import { handleMessage } from '../src/background';

const validMessage = {
  type: 'EXECUTE_SAFE_NAVIGATION' as const,
  tabId: 42,
  expectedStoreId: 'demo-shop',
  previousHref: null,
  command: { kind: 'navigate' as const, href: 'https://admin.shopify.com/store/demo-shop/orders' },
};

function api(tab: { id?: number; url?: string } | undefined, response: unknown = { ok: true }) {
  return {
    getTab: vi.fn().mockResolvedValue(tab),
    sendToTab: vi.fn().mockResolvedValue(response),
  };
}

describe('background command boundary', () => {
  it('rejects malformed messages', async () => {
    const chromeApi = api({ id: 42, url: 'https://admin.shopify.com/store/demo-shop' });
    await expect(handleMessage({ type: 'NOPE' }, chromeApi)).resolves.toMatchObject({
      ok: false,
      code: 'UNSUPPORTED_TAB',
    });
    expect(chromeApi.getTab).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, 'missing tab'],
    [{ id: 42, url: 'https://example.com' }, 'outside Shopify'],
    [{ id: 42, url: 'https://admin.shopify.com/store/other-shop' }, 'different store'],
  ])('rejects %s before contacting content script (%s)', async (tab, _description) => {
    const chromeApi = api(tab as { id?: number; url?: string } | undefined);
    const result = await handleMessage(validMessage, chromeApi);
    expect(result).toMatchObject({ ok: false, code: 'UNSUPPORTED_TAB' });
    expect(chromeApi.sendToTab).not.toHaveBeenCalled();
  });

  it('rejects malformed planned commands before contacting the tab', async () => {
    const chromeApi = api({ id: 42, url: 'https://admin.shopify.com/store/demo-shop' });
    await expect(handleMessage({ ...validMessage, command: { kind: 'navigate' } }, chromeApi)).resolves.toMatchObject({
      ok: false,
      code: 'UNSUPPORTED_TAB',
    });
    expect(chromeApi.getTab).not.toHaveBeenCalled();
    expect(chromeApi.sendToTab).not.toHaveBeenCalled();
  });

  it('normalizes a rejected tab lookup as unsupported', async () => {
    const chromeApi = api(undefined);
    chromeApi.getTab.mockRejectedValue(new Error('No tab with id'));
    await expect(handleMessage(validMessage, chromeApi)).resolves.toMatchObject({
      ok: false,
      code: 'UNSUPPORTED_TAB',
    });
  });

  it('normalizes content messaging failures', async () => {
    const chromeApi = api({ id: 42, url: 'https://admin.shopify.com/store/demo-shop' });
    chromeApi.sendToTab.mockRejectedValue(new Error('Receiving end does not exist'));
    await expect(handleMessage(validMessage, chromeApi)).resolves.toEqual({
      ok: false,
      code: 'INJECTION_FAILED',
      message: 'Chưa kết nối được với tab Shopify. Hãy tải lại tab Shopify rồi bấm Bắt đầu.',
    });
  });

  it('contacts the validated target exactly once and returns its result', async () => {
    const expected = {
      ok: true,
      target: {
        href: 'https://admin.shopify.com/store/demo-shop/orders',
        label: 'Orders',
        routeKey: 'orders',
      },
    };
    const chromeApi = api(
      { id: 42, url: 'https://admin.shopify.com/store/demo-shop/products' },
      expected,
    );
    await expect(handleMessage(validMessage, chromeApi)).resolves.toEqual(expected);
    expect(chromeApi.sendToTab).toHaveBeenCalledOnce();
    expect(chromeApi.sendToTab).toHaveBeenCalledWith(42, {
      type: 'RUN_SAFE_NAVIGATION',
      expectedStoreId: 'demo-shop',
      previousHref: null,
      command: { kind: 'navigate', href: 'https://admin.shopify.com/store/demo-shop/orders' },
    });
  });
});
