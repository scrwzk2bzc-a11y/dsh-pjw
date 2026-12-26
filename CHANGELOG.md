# Changelog

## 0.2.0 — 2026-12-26

- Replace the long v0.6 pipeline with the **PJW v0.7 self-driving slim workflow** (45 KB → ~8 KB).
- User's task assignment is the authorization. Lead/PM/WH/JC now proceed autonomously inside that scope; no repeated sign-offs or routine “please confirm” stops.
- Only real hard stops go to the user: external login / 2FA / CAPTCHA, payment/quota, irreversible or external publishing without permission, scope change.
- **Fixed entry: red-blue planning → PJW execution.** Red-blue planning does NOT use PJW gates; Blue proposes, Red challenges with evidence until Red has no new valid objection, then the plan is frozen as `PLAN-FROZEN.md`. Only after that does the PJW execution start (Lead → PM → WH → Lead/JC result); the plan gate is not repeated. If execution finds a factual flaw, return to red-blue with new evidence.
- Simplify review: planning gate = red-blue release; PJW only reviews the result (L2/L3 JC once, L0/L1 PM/Lead check); official-manual-first; one fix + re-review at most.
- Add RUNBOOK/decision-log/auto-resume expectations for unattended operation.
- **Default 5-minute watchdog**: every task start schedules a recurring check (files mtimes, agent state, logs); stalled/empty runs are restarted automatically until done or hard-stopped.
- **Blocked? Search the workspace first**: inspect `.dsh/tasks`, prior successful scripts/reports/logs from other sessions, AGENTS/skills/automation before asking; if still absent, try manuals, small experiments and authorized fallbacks. Do not assume a prior success in another session does not exist.
- **L0 safety-boundary probe & safe-scope relaxation**: L0 investigation also maps allowed paths, secrets, network, commands, payments, concurrency and reversibility into a `SAFE-SCOPE`. Inside the proven safe range, process/runtime restrictions may be relaxed; outside or unknown, fall back to strict mode.
- Align `pjw-decision` with the same authorization model.

## 0.1.0 — 2026-12-25

- Initial public release: 4 agent presets (pjw-lead, pjw-pm, pjw-wh, pjw-jc), bundled PJW skills, zh/en metadata, icon, MIT license.
