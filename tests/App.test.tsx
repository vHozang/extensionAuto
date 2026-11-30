import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/sidepanel/App';
import { createIdleState, startSession } from '../src/shared/state';
import { initializeMainPlan } from '../src/shared/routePlan';
import type { PlannedRoute } from '../src/shared/types';
import type { ChromeAdapter } from '../src/sidepanel/chrome';

const plannedRoutes: PlannedRoute[] = ['orders', 'products', 'customers', 'analytics', 'content'].map((routeKey) => ({
  routeKey,
  href: `https://admin.shopify.com/store/demo-shop/${routeKey}`,
  label: routeKey,
}));

function runningSession(now = Date.now()) {
  return {
    ...startSession(createIdleState(), 42, 'https://admin.shopify.com/store/demo-shop', now),
    routePlan: initializeMainPlan(plannedRoutes, () => 0),
  };
}

function adapter(overrides: Partial<ChromeAdapter> = {}): ChromeAdapter {
  let liveUrl = 'https://admin.shopify.com/store/demo-shop';
  return {
    loadSession: vi.fn().mockResolvedValue(createIdleState()),
    saveSession: vi.fn().mockResolvedValue(undefined),
    getTabById: vi.fn().mockImplementation(() => Promise.resolve({
      id: 42,
      url: liveUrl,
      title: 'Demo store · pinned',
    })),
    ping: vi.fn().mockResolvedValue(true),
    getActiveShopifyTab: vi.fn().mockResolvedValue({
      id: 42,
      url: 'https://admin.shopify.com/store/demo-shop/products',
      title: 'Demo store',
    }),
    executeNavigation: vi.fn().mockImplementation((_state, command) => {
      if (command?.kind === 'discover') {
        const keys = command.scope === 'main'
          ? ['orders', 'products', 'customers', 'analytics', 'content', 'marketing']
          : ['settings/general', 'settings/plan', 'settings/billing'];
        return Promise.resolve({
          ok: true,
          routes: keys.map((routeKey) => ({
            routeKey,
            href: `https://admin.shopify.com/store/demo-shop/${routeKey}`,
            label: routeKey,
          })),
        });
      }
      const href = command?.href ?? 'https://admin.shopify.com/store/demo-shop/orders';
      if (command?.kind === 'navigate') liveUrl = href;
      return Promise.resolve({
        ok: true,
        target: { href, label: href.split('/').at(-1) || 'Home', routeKey: href.split('/store/demo-shop/')[1] || 'home' },
      });
    }),
    ...overrides,
  };
}

describe('Side Panel App', () => {
  it('offers a tab refresh with an explanation outside Shopify Admin', async () => {
    const chromeAdapter = adapter({ getActiveShopifyTab: vi.fn().mockResolvedValue(null) });
    render(<App adapter={chromeAdapter} />);
    expect(await screen.findByRole('button', { name: 'Kiểm tra lại tab' })).toBeEnabled();
    expect(screen.getByText(/Mở tab Shopify Admin/i)).toBeInTheDocument();
  });

  it('can refresh eligibility after switching from an unsupported tab', async () => {
    const getActiveShopifyTab = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 42, url: 'https://admin.shopify.com/store/demo-shop', title: 'Demo store' });
    const chromeAdapter = adapter({ getActiveShopifyTab });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Kiểm tra lại tab' }));
    expect(await screen.findByRole('button', { name: 'Bắt đầu' })).toBeEnabled();
    expect(screen.getByText('Demo store')).toBeInTheDocument();
  });

  it('pins the current Shopify tab after revalidating it at Start', async () => {
    const chromeAdapter = adapter();
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    expect(screen.getByText('Demo store')).toBeInTheDocument();
    expect(chromeAdapter.getActiveShopifyTab).toHaveBeenCalledTimes(2);
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ targetTabId: 42, status: 'running' }),
    );
  });

  it('discovers and persists a five-route main plan at Start', async () => {
    const chromeAdapter = adapter();
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    expect(chromeAdapter.executeNavigation).toHaveBeenCalledWith(
      expect.objectContaining({ targetTabId: 42 }),
      { kind: 'discover', scope: 'main' },
    );
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        routePlan: expect.objectContaining({ phase: 'main', remaining: expect.arrayContaining([expect.any(Object)]) }),
      }),
    );
    const saved = vi.mocked(chromeAdapter.saveSession).mock.calls.at(-1)?.[0];
    expect(saved?.routePlan?.remaining).toHaveLength(5);
  });

  it('shows a stopped error when fewer than five main routes are available', async () => {
    const chromeAdapter = adapter({
      executeNavigation: vi.fn().mockResolvedValue({
        ok: true,
        routes: plannedRoutes.slice(0, 4),
        currentHref: 'https://admin.shopify.com/store/demo-shop',
      }),
    });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Không tìm thấy|chưa ổn định/i));
    expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeEnabled();
  });

  it('stops the running session from a keyboard-reachable button', async () => {
    const chromeAdapter = adapter();
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    await user.click(screen.getByRole('button', { name: 'Dừng' }));
    expect(await screen.findByRole('button', { name: 'Bắt đầu' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent(/Đã dừng/i);
  });

  it('re-queries the active Shopify tab immediately before Start', async () => {
    const getActiveShopifyTab = vi.fn()
      .mockResolvedValueOnce({ id: 41, url: 'https://admin.shopify.com/store/old-shop', title: 'Old store' })
      .mockResolvedValueOnce({ id: 42, url: 'https://admin.shopify.com/store/new-shop', title: 'New store' });
    const chromeAdapter = adapter({ getActiveShopifyTab });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ targetTabId: 42, targetStoreId: 'new-shop' }),
    );
  });

  it('shows ACTIVE for a running session after a successful content-script handshake', async () => {
    const running = runningSession(Date.now());
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(running) });
    render(<App adapter={chromeAdapter} />);
    expect(await screen.findByText('ACTIVE')).toBeInTheDocument();
  });

  it('handshakes the pinned tab for a restored running session', async () => {
    const running = runningSession(Date.now());
    const ping = vi.fn().mockResolvedValue(true);
    const pinned = { id: 42, url: running.targetUrl!, title: 'Pinned store' };
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(running),
      getActiveShopifyTab: vi.fn().mockResolvedValue({ id: 99, url: 'https://admin.shopify.com/store/other-shop', title: 'Other store' }),
      getTabById: vi.fn().mockResolvedValue(pinned),
      ping,
    });
    render(<App adapter={chromeAdapter} />);
    await screen.findByText('ACTIVE');
    expect(ping).toHaveBeenCalledWith(pinned);
  });

  it('shows ĐÃ DỪNG after Stop even when the connection was active', async () => {
    const chromeAdapter = adapter();
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await screen.findByText('ACTIVE');
    await user.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    await user.click(screen.getByRole('button', { name: 'Dừng' }));
    expect(await screen.findByText('ĐÃ DỪNG')).toBeInTheDocument();
  });

  it('clears recent activity without changing the running plan or deadline', async () => {
    const running = runningSession(Date.now());
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(running) });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await screen.findByText('Đã bắt đầu');
    await user.click(screen.getByRole('button', { name: 'Xóa hoạt động gần đây' }));
    expect(screen.getByText('Chưa có thao tác nào.')).toBeInTheDocument();
    expect(chromeAdapter.saveSession).toHaveBeenLastCalledWith({ ...running, history: [] });
  });

  it('shows storage failures as a stopped error', async () => {
    const chromeAdapter = adapter({ saveSession: vi.fn().mockRejectedValue(new Error('quota')) });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await user.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Không thể lưu/i));
    expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeEnabled();
  });

  it('restores the exact pinned tab title and renders persistent error detail', async () => {
    const failed = {
      ...runningSession(Date.now()),
      history: [{
        id: 'error-1',
        at: Date.now(),
        kind: 'error' as const,
        label: 'Đã dừng',
        message: 'Tab đích đã rời khỏi Shopify Admin',
      }],
    };
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(failed) });
    render(<App adapter={chromeAdapter} />);
    expect(await screen.findByText('Demo store · pinned')).toBeInTheDocument();
    expect(screen.getByText('Tab đích đã rời khỏi Shopify Admin')).toBeInTheDocument();
    expect(screen.getByLabelText('Lỗi')).toBeInTheDocument();
  });

  it('disables the action while Start is being persisted', async () => {
    let finish!: () => void;
    const chromeAdapter = adapter({
      saveSession: vi.fn(() => new Promise<void>((resolve) => { finish = resolve; })),
    });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    const button = await screen.findByRole('button', { name: 'Bắt đầu' });
    await user.click(button);
    expect(screen.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Dừng' })).toBeEnabled());
  });

  it('shows an operator-visible error when initial storage loading rejects', async () => {
    const chromeAdapter = adapter({ loadSession: vi.fn().mockRejectedValue(new Error('storage unavailable')) });
    render(<App adapter={chromeAdapter} />);
    expect(await screen.findByText('Không thể đọc trạng thái đã lưu')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Không thể đọc/i);
  });

  it('formats activity history timestamps in Hanoi timezone (Asia/Ho_Chi_Minh)', async () => {
    const at = Date.parse('2026-11-30T01:15:30.000Z');
    const running = {
      ...runningSession(at),
      history: [
        { id: '1', at, kind: 'success' as const, label: 'Orders', message: 'https://admin.shopify.com/store/demo-shop/orders' },
      ],
    };
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(running) });
    render(<App adapter={chromeAdapter} />);
    expect(await screen.findByText('08:15:30')).toBeInTheDocument();
  });

  it('does not resurrect cleared history when an in-flight navigation finishes', async () => {
    let finish!: (value: { ok: true; target: { href: string; label: string; routeKey: string } }) => void;
    const running = { ...runningSession(Date.now()), nextRunAt: Date.now() };
    const targetHref = running.routePlan!.remaining[0].href;
    let arrived = false;
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(running),
      getTabById: vi.fn().mockImplementation(() => Promise.resolve({
        id: 42,
        url: arrived ? targetHref : 'https://admin.shopify.com/store/demo-shop',
        title: 'Demo store',
      })),
      executeNavigation: vi.fn(() => new Promise<{ ok: true; target: { href: string; label: string; routeKey: string } }>((resolve) => { finish = resolve; })),
    });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await waitFor(() => expect(chromeAdapter.executeNavigation).toHaveBeenCalledOnce());
    await user.click(screen.getByRole('button', { name: 'Xóa hoạt động gần đây' }));
    arrived = true;
    finish({ ok: true, target: { href: targetHref, label: 'Orders', routeKey: 'orders' } });
    await waitFor(() => {
      const saved = vi.mocked(chromeAdapter.saveSession).mock.calls.at(-1)?.[0];
      expect(saved?.history.map((item) => item.label)).toEqual(['Orders']);
    });
  });

  it('serializes storage writes so Stop is the final durable state', async () => {
    let releaseFirst!: () => void;
    const running = { ...runningSession(Date.now()), nextRunAt: Date.now() };
    const saveSession = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => { releaseFirst = resolve; }))
      .mockResolvedValue(undefined);
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(running), saveSession });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await waitFor(() => expect(saveSession).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole('button', { name: 'Dừng' }));
    expect(saveSession).toHaveBeenCalledTimes(1);
    releaseFirst();
    await waitFor(() => expect(saveSession).toHaveBeenCalledTimes(2));
    expect(saveSession).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'idle' }));
  });

  it('does not re-arm after Stop while a due action is in flight', async () => {
    let finish!: (value: { ok: true; target: { href: string; label: string; routeKey: string } }) => void;
    const running = { ...runningSession(Date.now()), nextRunAt: Date.now() };
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(running),
      executeNavigation: vi.fn(() => new Promise<{ ok: true; target: { href: string; label: string; routeKey: string } }>((resolve) => { finish = resolve; })),
    });
    const user = userEvent.setup();
    render(<App adapter={chromeAdapter} />);
    await waitFor(() => expect(chromeAdapter.executeNavigation).toHaveBeenCalledOnce());
    await user.click(screen.getByRole('button', { name: 'Dừng' }));
    finish({ ok: true, target: { href: 'https://admin.shopify.com/store/demo-shop/orders', label: 'Orders', routeKey: 'orders' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeEnabled());
    expect(chromeAdapter.saveSession).not.toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'running', previousHref: expect.any(String) }),
    );
  });

  it('does not consume a clicked route until the live tab reaches the planned URL', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const running = { ...runningSession(1_000), nextRunAt: 1_000 };
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(running),
      getTabById: vi.fn().mockResolvedValue({
        id: 42,
        url: 'https://admin.shopify.com/store/demo-shop',
        title: 'Demo store',
      }),
    });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); await Promise.resolve(); });
    const consumed = vi.mocked(chromeAdapter.saveSession).mock.calls.map(([saved]) => saved)
      .filter((saved) => saved.routePlan?.remaining.length === 4);
    expect(consumed).toHaveLength(0);
    vi.useRealTimers();
  });

  it('retries while the Shopify sidebar DOM is not ready without consuming the route', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const running = { ...runningSession(1_000), nextRunAt: 1_000 };
    let attempts = 0;
    let liveUrl = 'https://admin.shopify.com/store/demo-shop';
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(running),
      getTabById: vi.fn().mockImplementation(() => Promise.resolve({ id: 42, url: liveUrl, title: 'Demo store' })),
      executeNavigation: vi.fn((_state, command) => {
        attempts += 1;
        if (attempts < 3) return Promise.resolve({ ok: false as const, code: 'TARGET_CHANGED' as const, message: 'DOM not ready' });
        const href = command?.kind === 'navigate' ? command.href : running.routePlan!.remaining[0].href;
        liveUrl = href;
        return Promise.resolve({ ok: true as const, target: { href, label: 'Orders', routeKey: 'orders' } });
      }),
    });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); await Promise.resolve(); });
    expect(chromeAdapter.executeNavigation).toHaveBeenCalledTimes(3);
    const saved = vi.mocked(chromeAdapter.saveSession).mock.calls.at(-1)?.[0];
    expect(saved?.routePlan?.remaining).toHaveLength(4);
    vi.useRealTimers();
  });

  it('retries after a manual Shopify reload without consuming the planned route', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const running = { ...runningSession(1_000), nextRunAt: 1_000 };
    let attempts = 0;
    let liveUrl = 'https://admin.shopify.com/store/demo-shop';
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(running),
      getTabById: vi.fn().mockImplementation(() => Promise.resolve({ id: 42, url: liveUrl, title: 'Demo store' })),
      executeNavigation: vi.fn((_state, command) => {
        attempts += 1;
        if (attempts < 3) return Promise.resolve({ ok: false as const, code: 'INJECTION_FAILED' as const, message: 'Reloading' });
        const href = command?.kind === 'navigate' ? command.href : running.routePlan!.remaining[0].href;
        liveUrl = href;
        return Promise.resolve({ ok: true as const, target: { href, label: 'Orders', routeKey: 'orders' } });
      }),
    });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    expect(running.routePlan!.remaining).toHaveLength(5);
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); await Promise.resolve(); });
    expect(chromeAdapter.executeNavigation).toHaveBeenCalledTimes(3);
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ routePlan: expect.objectContaining({ remaining: expect.arrayContaining([expect.any(Object)]) }) }),
    );
    const saved = vi.mocked(chromeAdapter.saveSession).mock.calls.at(-1)?.[0];
    expect(saved?.routePlan?.remaining).toHaveLength(4);
    vi.useRealTimers();
  });

  it('reconciles a pending Settings opener after Shopify redirects to General', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const openingSettings = {
      ...runningSession(1_000),
      nextRunAt: 1_000,
      routePlan: {
        phase: 'open-settings' as const,
        remaining: [],
        visited: plannedRoutes.map((route) => route.href),
        pending: { kind: 'open-settings' as const },
        activeMain: null,
        childRemaining: [],
        childVisited: [],
      },
    };
    const executeNavigation = vi.fn((_state, command) => Promise.resolve({
      ok: true as const,
      routes: [
        { href: 'https://admin.shopify.com/store/demo-shop/settings/general', label: 'General', routeKey: 'settings/general' },
        { href: 'https://admin.shopify.com/store/demo-shop/settings/billing', label: 'Billing', routeKey: 'settings/billing' },
      ],
      currentHref: 'https://admin.shopify.com/store/demo-shop/settings/general',
    }));
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(openingSettings),
      getTabById: vi.fn().mockResolvedValue({
        id: 42,
        url: 'https://admin.shopify.com/store/demo-shop/settings/general',
        title: 'Settings',
      }),
      executeNavigation,
    });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); await Promise.resolve(); });
    expect(executeNavigation).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: 'navigate' }));
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ routePlan: expect.objectContaining({ phase: 'settings' }) }),
    );
    vi.useRealTimers();
  });

  it('uses the union of valid Settings routes when Shopify keeps changing the sidebar set', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const openingSettings = {
      ...runningSession(1_000),
      nextRunAt: 1_000,
      routePlan: { ...runningSession(1_000).routePlan!, phase: 'open-settings' as const, remaining: [], pending: null },
    };
    let discoveries = 0;
    const allRoutes = [
      { href: 'https://admin.shopify.com/store/demo-shop/settings/general', label: 'General', routeKey: 'settings/general' },
      { href: 'https://admin.shopify.com/store/demo-shop/settings/billing', label: 'Billing', routeKey: 'settings/billing' },
      { href: 'https://admin.shopify.com/store/demo-shop/settings/users', label: 'Users', routeKey: 'settings/users' },
    ];
    let liveUrl = 'https://admin.shopify.com/store/demo-shop';
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(openingSettings),
      getTabById: vi.fn().mockImplementation(() => Promise.resolve({ id: 42, url: liveUrl, title: 'Settings' })),
      executeNavigation: vi.fn((_state, command) => {
        if (command?.kind === 'navigate') {
          liveUrl = 'https://admin.shopify.com/store/demo-shop/settings/general';
          return Promise.resolve({ ok: true as const, target: { href: command.href, label: 'Settings', routeKey: 'settings' } });
        }
        discoveries += 1;
        return Promise.resolve({
          ok: true as const,
          routes: allRoutes.slice(0, Math.min(discoveries, allRoutes.length)),
          currentHref: allRoutes[0].href,
        });
      }),
    });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); await Promise.resolve(); });
    const settingsSave = vi.mocked(chromeAdapter.saveSession).mock.calls.map(([saved]) => saved)
      .find((saved) => saved.routePlan?.phase === 'settings');
    expect(settingsSave?.routePlan?.remaining.length).toBe(2);
    vi.useRealTimers();
  });

  it('waits for Settings navigation after clicking Settings', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const openingSettings = {
      ...runningSession(1_000),
      nextRunAt: 1_000,
      routePlan: {
        ...runningSession(1_000).routePlan!,
        phase: 'open-settings' as const,
        remaining: [],
        visited: plannedRoutes.map((route) => route.href),
        pending: null,
      },
    };
    let discoveries = 0;
    let liveUrl = 'https://admin.shopify.com/store/demo-shop';
    const chromeAdapter = adapter({
      loadSession: vi.fn().mockResolvedValue(openingSettings),
      getTabById: vi.fn().mockImplementation(() => Promise.resolve({ id: 42, url: liveUrl, title: 'Settings' })),
      executeNavigation: vi.fn((_state, command) => {
        if (command?.kind === 'navigate') {
          liveUrl = 'https://admin.shopify.com/store/demo-shop/settings/general';
          return Promise.resolve({ ok: true as const, target: { href: command.href, label: 'Settings', routeKey: 'settings' } });
        }
        discoveries += 1;
        return Promise.resolve({
          ok: true as const,
          routes: discoveries === 1 ? [] : [
            { href: 'https://admin.shopify.com/store/demo-shop/settings/general', label: 'General', routeKey: 'settings/general' },
            { href: 'https://admin.shopify.com/store/demo-shop/settings/billing', label: 'Billing', routeKey: 'settings/billing' },
          ],
          currentHref: 'https://admin.shopify.com/store/demo-shop/settings/general',
        });
      }),
    });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); await Promise.resolve(); });
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ routePlan: expect.objectContaining({ phase: 'settings', remaining: expect.any(Array) }) }),
    );
    vi.useRealTimers();
  });

  it('discovers and exhausts child routes before the next main route', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const afterMain = {
      ...runningSession(1_000),
      nextRunAt: 1_000,
      routePlan: {
        ...runningSession(1_000).routePlan!,
        phase: 'main-children' as const,
        activeMain: plannedRoutes[0],
        remaining: plannedRoutes.slice(1),
        childRemaining: [],
        pending: null,
      },
    };
    const children = [
      { href: `${plannedRoutes[0].href}/all`, label: 'All', routeKey: `${plannedRoutes[0].routeKey}/all` },
      { href: `${plannedRoutes[0].href}/drafts`, label: 'Drafts', routeKey: `${plannedRoutes[0].routeKey}/drafts` },
    ];
    const executeNavigation = vi.fn((_state, command) => {
      if (command?.kind === 'discover-children') return Promise.resolve({ ok: true as const, routes: children, currentHref: plannedRoutes[0].href });
      const href = command?.kind === 'navigate' ? command.href : plannedRoutes[0].href;
      return Promise.resolve({ ok: true as const, target: { href, label: 'child', routeKey: href.split('/store/demo-shop/')[1] } });
    });
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(afterMain), executeNavigation });
    render(<App adapter={chromeAdapter} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); await Promise.resolve(); });
    expect(executeNavigation).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: 'discover-children' }));
    expect(chromeAdapter.saveSession).toHaveBeenCalledWith(
      expect.objectContaining({ routePlan: expect.objectContaining({ phase: 'main-children', childRemaining: expect.any(Array) }) }),
    );
    vi.useRealTimers();
  });

  it('runs a due action when mounted under React StrictMode', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const running = { ...runningSession(1_000), nextRunAt: 1_100 };
    const chromeAdapter = adapter({ loadSession: vi.fn().mockResolvedValue(running) });
    render(<StrictMode><App adapter={chromeAdapter} /></StrictMode>);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(chromeAdapter.executeNavigation).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
