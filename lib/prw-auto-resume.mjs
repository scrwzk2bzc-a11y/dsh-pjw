// Pure helpers for PRW Host auto-resume after a model-request timeout.
export const AUTO_RESUME_LIMIT = 3;
export const AUTO_RESUME_WINDOW_MS = 10 * 60 * 1000;

const TIMEOUT_TEXT = /(?:request\s*)?time(?:d?\s*out|out)|timeout|ETIMEDOUT|deadline exceeded|请求超时|响应超时/i;

/** Whether an Agent error looks like a request timeout (not auth/4xx/payment/cancel). */
export function isTimeoutFailure(error) {
  if (error === null || error === undefined) return false;
  if (typeof error === "string") return TIMEOUT_TEXT.test(error);
  const seen = new Set();
  const visit = (v, depth = 0) => {
    if (v === null || v === undefined || depth > 4 || seen.has(v)) return false;
    if (typeof v === "string") return TIMEOUT_TEXT.test(v);
    if (Array.isArray(v)) return v.some(x => visit(x, depth + 1));
    if (typeof v !== "object") return false;
    seen.add(v);
    for (const key of ["message", "code", "reason", "name", "type", "error", "cause"]) {
      if (key in v && visit(v[key], depth + 1)) return true;
    }
    return false;
  };
  return visit(error);
}

/** Per-agent sliding-window limiter so a broken provider cannot loop auto-resume forever. */
export function createResumeLimiter({ limit = AUTO_RESUME_LIMIT, windowMs = AUTO_RESUME_WINDOW_MS, now = () => Date.now() } = {}) {
  const states = new Map();
  return {
    allow(id) {
      if (!id) return false;
      const t = now();
      let s = states.get(id);
      if (!s || t - s.since > windowMs) { s = { since: t, count: 0 }; states.set(id, s); }
      if (s.count >= limit) return false;
      s.count += 1;
      return true;
    },
    reset(id) { states.delete(id); },
    clear() { states.clear(); },
    count(id) { const s = states.get(id); return s ? s.count : 0; },
  };
}

export function autoResumePrompt(reason = "request timeout") {
  return `[PRW 自动拉起] 本轮运行失败（${String(reason).slice(0, 160)}）。这不是硬停：请立即从上次未完成步骤恢复，先读任务目录/RESUME/最新状态，不重复已完成步骤，并按已授权规则重试或换模型；若任务已完成或属硬停则按规则停报。不要等待用户点击“继续”。`;
}
