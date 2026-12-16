const RETRY_DELAYS = [60_000, 5 * 60_000, 15 * 60_000];

export class IntelligentSyncScheduler {
  constructor({ activityManager, maxConcurrent = 2, onError = () => {} } = {}) {
    if (!activityManager) throw new TypeError('O IntelligentSyncScheduler precisa de um Activity Manager.');
    this.activityManager = activityManager;
    this.maxConcurrent = Math.max(1, Math.min(2, Number(maxConcurrent) || 2));
    this.onError = onError;
    this.tasks = new Map();
    this.running = new Set();
  }
  register(name, { activeIntervalMs, economicIntervalMs, run, enabled = () => true, lastSuccessAt = null } = {}) {
    if (!name || typeof run !== 'function') throw new TypeError('Tarefa de sincronização inválida.');
    const active = Math.max(60_000, Number(activeIntervalMs) || 60_000);
    const economic = Math.max(active, Number(economicIntervalMs) || active);
    this.tasks.set(name, {
      name, activeIntervalMs: active, economicIntervalMs: economic, run, enabled,
      lastSuccessAt: Number.isFinite(Number(lastSuccessAt)) && Number(lastSuccessAt) > 0 ? Number(lastSuccessAt) : null,
      lastAttemptAt: null, nextRetryAt: 0, failures: 0, lastError: null,
      completed: 0, lastResult: null,
    });
  }
  noteManualStart(name, at = Date.now()) {
    const task = this.tasks.get(name);
    if (!task) return false;
    task.lastAttemptAt = Number(at);
    task.nextRetryAt = Number(at) + 5 * 60_000;
    return true;
  }
  noteManualSuccess(name, at = Date.now()) {
    const task = this.tasks.get(name);
    if (!task) return false;
    task.lastSuccessAt = Number(at);
    task.lastAttemptAt = Number(at);
    task.nextRetryAt = 0;
    task.failures = 0;
    task.lastError = null;
    task.completed += 1;
    return true;
  }
  async tick(now = Date.now()) {
    const mode = this.activityManager.modeAt(now);
    if (mode === 'REST') return { mode, started: [] };
    const started = [];
    for (const task of this.tasks.values()) {
      if (this.running.size >= this.maxConcurrent) break;
      if (this.running.has(task.name)) continue;
      let enabled = false;
      try { enabled = Boolean(task.enabled()); } catch { enabled = false; }
      if (!enabled || now < task.nextRetryAt) continue;
      const interval = mode === 'ACTIVE' ? task.activeIntervalMs : task.economicIntervalMs;
      const baseline = task.lastSuccessAt ?? 0;
      if (now - baseline < interval) continue;
      this.running.add(task.name);
      task.lastAttemptAt = now;
      started.push(task.name);
      void this.#execute(task);
    }
    return { mode, started };
  }
  async #execute(task) {
    try {
      const result = await task.run();
      if (result === false || result?.ok === false) {
        const error = new Error(result?.error || result?.reason || 'A tarefa não confirmou sucesso.');
        error.code = result?.reason || 'SYNC_NOT_SUCCESSFUL';
        throw error;
      }
      const now = Date.now();
      task.lastSuccessAt = now;
      task.failures = 0;
      task.nextRetryAt = 0;
      task.lastError = null;
      task.completed += 1;
      task.lastResult = result || { ok: true };
    } catch (error) {
      task.failures += 1;
      task.lastError = error?.message || 'Falha na sincronização.';
      if (task.failures <= RETRY_DELAYS.length) {
        task.nextRetryAt = Date.now() + RETRY_DELAYS[task.failures - 1];
      } else {
        task.failures = 0;
        task.nextRetryAt = Date.now() + task.economicIntervalMs;
      }
      try { this.onError(task.name, error); } catch {}
    } finally {
      this.running.delete(task.name);
    }
  }
  snapshot(now = Date.now()) {
    const mode = this.activityManager.modeAt(now);
    return {
      mode,
      maxConcurrent: this.maxConcurrent,
      running: [...this.running],
      tasks: [...this.tasks.values()].map((task) => {
        const interval = mode === 'ECONOMIC' ? task.economicIntervalMs : task.activeIntervalMs;
        const nextDueAt = task.lastSuccessAt === null ? now : task.lastSuccessAt + interval;
        let enabled = false;
        try { enabled = Boolean(task.enabled()); } catch {}
        return {
          name: task.name, enabled, running: this.running.has(task.name),
          lastAttemptAt: task.lastAttemptAt ? new Date(task.lastAttemptAt).toISOString() : null,
          lastSuccessAt: task.lastSuccessAt ? new Date(task.lastSuccessAt).toISOString() : null,
          nextDueAt: new Date(Math.max(nextDueAt, task.nextRetryAt)).toISOString(),
          failures: task.failures, lastError: task.lastError, completed: task.completed,
          intervalsMinutes: { active: Math.round(task.activeIntervalMs / 60_000), economic: Math.round(task.economicIntervalMs / 60_000) },
        };
      }),
    };
  }
}
