import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScheduler } from '../src/sidepanel/scheduler';
import { createIdleState, startSession } from '../src/shared/state';

const shopUrl = 'https://admin.shopify.com/store/demo-shop';

describe('timestamp scheduler', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits until nextRunAt then executes once', async () => {
    vi.setSystemTime(1_000);
    const onDue = vi.fn().mockResolvedValue(undefined);
    const scheduler = createScheduler({ onDue });
    scheduler.sync(startSession(createIdleState(), 42, shopUrl, 1_000));

    await vi.advanceTimersByTimeAsync(19_999);
    expect(onDue).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onDue).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onDue).toHaveBeenCalledOnce();
  });

  it('re-arms from the latest synchronized state after a due action settles', async () => {
    vi.setSystemTime(1_000);
    let state = startSession(createIdleState(), 42, shopUrl, 1_000);
    let scheduler!: ReturnType<typeof createScheduler>;
    const onDue = vi.fn().mockImplementation(async () => {
      state = { ...state, nextRunAt: Date.now() + 20_000 };
      scheduler.sync(state);
    });
    scheduler = createScheduler({ onDue });
    scheduler.sync(state);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onDue).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onDue).toHaveBeenCalledTimes(2);
  });

  it('executes a restored past deadline only once', async () => {
    vi.setSystemTime(50_000);
    const onDue = vi.fn().mockResolvedValue(undefined);
    const scheduler = createScheduler({ onDue });
    scheduler.sync({
      ...startSession(createIdleState(), 42, shopUrl, 1_000),
      nextRunAt: 2_000,
    });
    await vi.runAllTimersAsync();
    expect(onDue).toHaveBeenCalledOnce();
  });

  it('does not overlap a slow due action', async () => {
    let finish!: () => void;
    const onDue = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const scheduler = createScheduler({ onDue });
    scheduler.sync({
      ...startSession(createIdleState(), 42, shopUrl, 1_000),
      nextRunAt: 0,
    });
    await vi.advanceTimersByTimeAsync(0);
    scheduler.sync({
      ...startSession(createIdleState(), 42, shopUrl, 1_000),
      nextRunAt: 0,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(onDue).toHaveBeenCalledOnce();
    finish();
  });

  it('cancels scheduled work on stop or dispose', async () => {
    const onDue = vi.fn().mockResolvedValue(undefined);
    const scheduler = createScheduler({ onDue });
    scheduler.sync(startSession(createIdleState(), 42, shopUrl, 1_000));
    scheduler.sync(createIdleState());
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onDue).not.toHaveBeenCalled();

    scheduler.sync(startSession(createIdleState(), 42, shopUrl, Date.now()));
    scheduler.dispose();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onDue).not.toHaveBeenCalled();
  });
});
