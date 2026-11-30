import type { SessionState } from '../shared/types';

export interface Scheduler {
  sync(state: SessionState): void;
  dispose(): void;
}

interface SchedulerOptions {
  now?: () => number;
  setTimer?: typeof globalThis.setTimeout;
  clearTimer?: typeof globalThis.clearTimeout;
  onDue: () => Promise<void>;
}

export function createScheduler({
  now = Date.now,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
  onDue,
}: SchedulerOptions): Scheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let disposed = false;
  let latestState: SessionState | null = null;
  let revision = 0;

  const clear = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const schedule = (state: SessionState) => {
    clear();
    if (disposed || running || state.status !== 'running' || state.nextRunAt === null) return;
    timer = setTimer(async () => {
      timer = null;
      if (disposed || running) return;
      running = true;
      const startedAtRevision = revision;
      try {
        await onDue();
      } finally {
        running = false;
        if (latestState && revision > startedAtRevision) schedule(latestState);
      }
    }, Math.max(0, state.nextRunAt - now()));
  };

  return {
    sync(state) {
      latestState = state;
      revision += 1;
      schedule(state);
    },
    dispose() {
      disposed = true;
      latestState = null;
      clear();
    },
  };
}
