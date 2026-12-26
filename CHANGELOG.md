# Changelog

## 0.2.0 — 2026-12-26

- Renamed workflow **PJW → PRW**, role **JC → Review**; preset ids `prw-lead`, `prw-pm`, `prw-wh`, `prw-review`; `prw-decision` skill.
- Fixed entry: **red-blue planning (not PRW)** until Red has no new valid objection → `PLAN-FROZEN.md` → PRW execution; PRW no longer reopens the plan gate.
- Consolidated six skills into three: `multiagent-pipeline`, `prw-decision`, `review` (old four review skills and historical notes removed from the plugin package; only kept in a local task archive outside the package).
- Added default 5-minute watchdog, unattended `RUNBOOK.md`/auto-resume, `RESUME.md`, workspace-first unblocking, `HANDOFF.md` requirements including credentials/login pointers only (never secret values), L0 safety-boundary investigation and `SAFE-SCOPE`.
- Updated README, locale, package description, preset prompts and metadata.
- Package/repo identifiers remain `dsh-pjw` for the published listing; 0.2.0 not yet on npm (login expired).

- Every roundtable seat must pass an **evidence threshold** (reliable evidence or a testable reasonable doubt) and a **role-scoped minimal-viability principle**: within its own role, keep reducing until further reduction would lose that seat's minimum requirement (Safety = minimum safety guarantee; Delivery = minimum on-disk artifact covering the goal; other seats likewise).

- Red-blue planning is limited to **direction and feasibility**; security/permissions, engineering design, delivery format/acceptance execution, scheduling and role dispatch belong to the PRW execution stage.

- Review now has two gates derived from PLAN-FROZEN: **implementation-plan conformance gate** before coding and **artifact gate** after; it still does not reopen direction/feasibility.

- **Dual-line architecture**: business line (Lead → PM → WH) advances delivery; independent monitoring line (Review + 5-minute watchdog) monitors drift, reviews plan/code, and watches status (read-only, cannot be bypassed).

- **Three-layer architecture**: Lead at top (goals, top planning, whole-process drift prevention and monitoring); execution layer PM (task breakdown, drift prevention, plan & code), Review (plan & code review), WH (execute and feed back after approval); 300-second watchdog monitoring only checks idle/stall/drift, reports directly to Lead only on anomalies, otherwise silent.

- **Two temporary lines, discarded after use**: Lead hosts the roundtable line (Blue/Red, direction & feasibility only) until PLAN-FROZEN; then those roles dissolve. PRW line starts from PLAN-FROZEN only and dissolves after delivery/abandon; no shared agents/context across lines or tasks.

- WH execution feedback (progress, outputs, exit/test results, deviations, errors, evidence) goes **only to Lead**. Lead decides, then sends to PM for detailed handling; only Lead-judged premise changes/scope changes return to the roundtable.

- Review now scores both gates on a 0–100 fixed-weight, evidence-anchored rubric (plan gate: 40 alignment / 25 implementability / 20 safety-risk / 15 delivery-acceptance; artifact gate: 40 acceptance / 25 correctness-engineering / 20 evidence / 15 safety-delivery). PASS needs ≥85 plus all mandatory acceptance items, no true blocker and no safety red line; a hard fail cannot be offset by a high score.

## 0.1.0 — 2026-12-25
- Initial public release (old PJW rules, 6 skills).