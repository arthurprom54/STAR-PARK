export const ACTIVITY_THRESHOLDS = Object.freeze({
  activeMs: 3 * 60 * 1000,
  economicMs: 20 * 60 * 1000,
});

export class IntelligentActivityManager {
  constructor({ activeMs = ACTIVITY_THRESHOLDS.activeMs, economicMs = ACTIVITY_THRESHOLDS.economicMs } = {}) {
    this.activeMs = Math.max(1_000, Number(activeMs) || ACTIVITY_THRESHOLDS.activeMs);
    this.economicMs = Math.max(this.activeMs, Number(economicMs) || ACTIVITY_THRESHOLDS.economicMs);
    this.lastHumanActivityAt = 0;
  }
  markHumanActivity(at = Date.now()) {
    const timestamp = Number(at);
    if (Number.isFinite(timestamp) && timestamp > 0) this.lastHumanActivityAt = Math.max(this.lastHumanActivityAt, timestamp);
    return this.snapshot(timestamp || Date.now());
  }
  modeAt(now = Date.now()) {
    if (!this.lastHumanActivityAt) return 'REST';
    const idleMs = Math.max(0, Number(now) - this.lastHumanActivityAt);
    if (idleMs < this.activeMs) return 'ACTIVE';
    if (idleMs < this.economicMs) return 'ECONOMIC';
    return 'REST';
  }
  snapshot(now = Date.now()) {
    const idleMs = this.lastHumanActivityAt ? Math.max(0, Number(now) - this.lastHumanActivityAt) : null;
    return {
      mode: this.modeAt(now),
      lastHumanActivityAt: this.lastHumanActivityAt ? new Date(this.lastHumanActivityAt).toISOString() : null,
      idleSeconds: idleMs === null ? null : Math.floor(idleMs / 1000),
      activeAfterSeconds: Math.floor(this.activeMs / 1000),
      restAfterSeconds: Math.floor(this.economicMs / 1000),
    };
  }
}
