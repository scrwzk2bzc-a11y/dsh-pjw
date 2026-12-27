# Changelog

## Unreleased

- **PRW 单入口与内部角色运行时（2026-12-27）**：全局 `agentPresets` 只保留唯一 `prw-lead`（显示名 `PRW`）；删除 `prw-pm`/`prw-review`/`prw-wh` 的 DSH preset 注册与 `subagent.agent_preset` 枚举。新增 PRW 自有角色表（`lib/prw-roles/{lead,pm,review,wh}.mjs`、`lib/prw-role-table.mjs`、`lib/prw-role-schema.mjs`）、持久角色身份（`lib/prw-role-identity.mjs`，`$DSH_HOME/prw/role-identities.json`，派发前预保留 childId）、Host 授权/模型策略（`lib/prw-delegate-policy.mjs`）、继承面装配（`lib/prw-role-assembly.mjs`）、`agent/created` 装配运行时（`lib/prw-role-runtime.mjs`）与 PRW 派发工具 `prw_delegate`（`lib/prw-delegate-tool.mjs`）；子代理仍是 DSH `startActivation({provider:'spawn', childId, delivery:'parent'})` 托管本地可续子代理，不传 agentPreset。单 preset 工具面=旧四角色真并集（补 `tool-document`、保留 `tool-subagent-control`/`wait_agent`，移除旧 `subagent`），角色由 `tools.restrict` 收窄；首轮前生效、冷恢复自动重装、装配失败 fail-closed。新增 8 个单测文件（53 tests）与 5 组真实隔离 DSH + mock LLM 的 QA 测试；原 40 测试保持通过。**迁移代价**：任何日志记录过 `prw-pm`/`prw-review`/`prw-wh` 的会话（含历史手动选择的根会话）不可再冷恢复，旧日志只读保留；旧 `prw-lead` 根可恢复。**已知边界**：parent 通知仅直接父在线/ACTIVE/同树且未 closing 时有路径，离线/closing 不保证、无升级/补发；中间角色等待是角色规则硬要求+工具保留（U9 为真实 DSH + 脚本化 mock 模型实测 fast/timeout 续等通过，不声称任意模型遵从率或通知必达，未实现 (b) 持久中继）；工具掩码只对继承面、非安全沙箱。详见 `docs/MIGRATION-SINGLE-ENTRY.md`。

- **User feedback module**: sidebar「反馈 / 遇到问题」collects type/title/description/steps/expected/contact with opt-in environment, current project summary and last 20 project logs. `POST /api/prw-progress/feedback` saves a redacted Markdown bundle to `<workspace>/.dsh/feedback/feedback-YYYYMMDD-HHMMSS.md`, returns copyable content and a prefilled GitHub new-issue URL; it never auto-submits. Added `.github/ISSUE_TEMPLATE/bug_report.yml` + `feature_request.yml`, `lib/prw-feedback.mjs`, 3 tests. Sensitive feedback stays local/private; public destination is `https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues`.
- **PRW naming cleanup**: active docs/messages/presets use PRW and Review (removed old workflow/role alias mentions); LICENSE copyright now `James and PRW contributors`; internal sidebar body key changed to `prw:progress`. The npm package name and repository slug remain `dsh-pjw` as stable published identifiers to avoid breaking install links, repository URLs and the marketplace submission.
- **Auto-resume on run failure**: `request timed out` / this-round failure is not a hard stop; Lead/watchdog immediately retries and resumes the interrupted step, without waiting for the user to click 继续 or for the next 300s heartbeat. Host plugin now listens for `agent/error`, and for timeout-class failures waits for `agent.whenIdle()` then calls `agent.followup()` with a `[PRW 自动拉起]` continuation message; capped at 3 resumes per agent per 10 minutes. Unit tests cover detection/limit/trigger; a live timeout event has not been induced in this session. Record `issue` + `decision`; only repeated unrecoverable failure becomes BLOCKED.
- **Accurate free-model identification + ≥100B gate**: `lib/prw-free-models.mjs` and `bin/prw-free-models.mjs` scan OpenRouter, Vercel AI Gateway and OpenCode Go snapshots; free only when both text input and output prices are exactly 0; only general chat/tool-capable models; total parameters ≥100B with catalog/HF parameter evidence; unknown size/size below 100B/aliases are excluded. Static eligible still needs a live smoke test; 429/404/privacy-blocked candidates are never auto-selected. 2026-12-26 live test: 3 passed (`intellect-4:free` 284.33B, `nemotron-3.5-super-vl:free` 124.45B, Vercel `reflection/beam-contributor` 501.27B), 3 blocked. Old SubQ `-free` routing is stale and must not be treated as currently free.
- Desktop profile: added Vercel `reflection/beam-contributor` model/provider + allowedModels; removed unknown-size Iceman, stale SubQ `-free`, and <100B Lightning free entries from allowedModels (backup: `cordis.patch.yml.bak-20261226-before-prw-allowed-models`). 

- **NVIDIA Free Endpoint support**: `lib/prw-free-models.mjs` now accepts NVIDIA `/v1/models` snapshots plus the explicit `Free Endpoint` list from `https://build.nvidia.com/models?pageSize=96`; NVIDIA's catalog has no price fields, so the Free Endpoint badge/link is the provider evidence (not "all downloadable models"). Added NVIDIA parameter evidence and `nvidia/z-ai/glm-5.3-flash` to allowedModels. Live smoke 2026-12-26: `nvidia/nemotron-3.5-super-vl-120b-a12b` (124.45B) passed; `nvidia/z-ai/glm-5.3-flash` (321.32B) passed (~70s); MiniMax M3.1 Flash, Kimi K3.1 Pro, Step 5 Preview, Inkling Small timed out, Nemotron Ultra 404. Backup: `cordis.patch.yml.bak-20261226-before-nvidia-glm-allowed`.

- **Five-dimension model scoring embedded in the detector**: new `lib/prw-model-capability.mjs` reuses `lib/prw-review.mjs` weights and `evaluateReview`; `bin/prw-free-models.mjs --bench <probe.json>` now emits `model-capability-ledger.json` with raw five-dim scores, weighted totals, L2/L3 reference flags and explicit BLOCKED entries for every static ≥100B candidate without a current successful probe. The provisional 4-task probe anchors (reasoning/JSON/tool/latency) are documented in README. 2026-12-27 pilot: 4 scored (97, 96, 95.5, 76.75), 8 BLOCKED; 37 tests pass.

- **Architecture docs + editable diagram**: added `docs/ARCHITECTURE.md` (editable text/Mermaid: two temporary lines, client/Host/pure-lib layers, data sources, free-model gate + five-dim scoring, file tree, change guide, verification) and `docs/ARCHITECTURE.html` (self-contained dark diagram with contenteditable text and export-modified-HTML). README links both.

- **One-page simple map**: added `docs/ONE-PAGE.html` (simple editable diagram: 4-step flow + 4-branch mind map) and `docs/ONE-PAGE.md`; linked from README and ARCHITECTURE. For the detailed architecture/change guide keep using `docs/ARCHITECTURE.md`.

## 0.2.1 — 2026-12-26

- Documentation-only republish: corrected the release-status notice now that the PRW release is on npm, and included the custom Review rules / free-first switch docs.

## 0.2.0 — 2026-12-26

- Workflow named **PRW** (Project Review Workflow), review role **Review**; preset ids `prw-lead`, `prw-pm`, `prw-wh`, `prw-review`; `prw-decision` skill.
- Fixed entry: **red-blue planning (not PRW)** until Red has no new valid objection → `PLAN-FROZEN.md` → PRW execution; PRW no longer reopens the plan gate.
- Consolidated six skills into three: `multiagent-pipeline`, `prw-decision`, `review` (old four review skills and historical notes removed from the plugin package; only kept in a local task archive outside the package).
- Added default 5-minute watchdog, unattended `RUNBOOK.md`/auto-resume, `RESUME.md`, workspace-first unblocking, `HANDOFF.md` requirements including credentials/login pointers only (never secret values), L0 safety-boundary investigation and `SAFE-SCOPE`.
- Updated README, locale, package description, preset prompts and metadata.
- Package/repo identifiers remain `dsh-pjw`; **0.2.0 was published to npm on 2026-12-26 (latest)** — tarball shasum `21cd5a17a9483460b5b616a4186060d3fe6d709a`.

- Every roundtable seat must pass an **evidence threshold** (reliable evidence or a testable reasonable doubt) and a **role-scoped minimal-viability principle**: within its own role, keep reducing until further reduction would lose that seat's minimum requirement (Safety = minimum safety guarantee; Delivery = minimum on-disk artifact covering the goal; other seats likewise).

- Red-blue planning is limited to **direction and feasibility**; security/permissions, engineering design, delivery format/acceptance execution, scheduling and role dispatch belong to the PRW execution stage.

- Review now has two gates derived from PLAN-FROZEN: **implementation-plan conformance gate** before coding and **artifact gate** after; it still does not reopen direction/feasibility.

- **Dual-line architecture**: business line (Lead → PM → WH) advances delivery; independent monitoring line (Review + 5-minute watchdog) monitors drift, reviews plan/code, and watches status (read-only, cannot be bypassed).

- **Three-layer architecture**: Lead at top (goals, top planning, whole-process drift prevention and monitoring); execution layer PM (task breakdown, drift prevention, plan & code), Review (plan & code review), WH (execute and feed back after approval); 300-second watchdog monitoring only checks idle/stall/drift, reports directly to Lead only on anomalies, otherwise silent.

- **Two temporary lines, discarded after use**: Lead hosts the roundtable line (Blue/Red, direction & feasibility only) until PLAN-FROZEN; then those roles dissolve. PRW line starts from PLAN-FROZEN only and dissolves after delivery/abandon; no shared agents/context across lines or tasks.

- WH execution feedback (progress, outputs, exit/test results, deviations, errors, evidence) goes **only to Lead**. Lead decides, then sends to PM for detailed handling; only Lead-judged premise changes/scope changes return to the roundtable.

- Review restores the original **review-scoring five-dimension rubric** (direction 30 / feasibility 30 / engineering 15 / risk-cost 10 / delivery 15; L2 ≥85, L3 ≥90; direction or feasibility <75 returns), plus the 10 true blockers and quick-deduction table. Applies to both the implementation-plan gate and code/artifact gate; hard blockers cannot be offset by high scores.

- **Free-model detection & selection**: between roundtable freeze and PRW start (and before each free-model dispatch), scan current free models; only currently-free models verified for the role/task may be selected. Maintain a model capability ledger keyed by the original Review five dimensions (direction30/feasibility30/engineering15/risk-cost10/delivery15) for the next selection; new candidates need a smoke test first. The 300-second watchdog also checks free-model-list changes and reports anomalies to Lead for next-selection preparation.

- **Paid-model intervention point**: when no eligible free model exists, a free model fails/gets removed/becomes paid/lacks capability/stalls, or repeated quality-gate failures occur, and only within the user-authorized paid tier/budget, Lead opens `PAID-OVERRIDE.md` and switches paid. The 300s watchdog keeps checking the free list; when a currently-free, role-verified model returns it reports to Lead, who smoke-tests, writes HANDOFF/RESUME, and switches back at a safe point. Paid exits after handoff; if the task is done, it closes normally.

- **Project 001 — preflight validator**: added deterministic `lib/prw-review.mjs` (original five-dim scoring), `lib/prw-task-split.mjs` (task-split seat: parallel/pulse/serial, write conflicts, free-model max-scale cap), `bin/prw-preflight.mjs` CLI, tests and templates. Also added the roundtable **Task-Split seat**.

- **Task-Split seat now produces a nested task tree**: prefer parallel and as many independent processes/subagents as resource/budget allows; serial/pulse require a `modeReason`; each large parallel task may itself contain parallel/pulse/serial children. Leaves must stay within the verified free-model max scale; parallel siblings cannot overlap write scopes.

- **Project progress & log module**: `lib/prw-progress.mjs` + `bin/prw-progress.mjs` — `status.json` progress view, append-only `PROJECT-LOG.jsonl` with secret redaction, summary/analyze, and a rendered `PROGRESS.html` dashboard.

- **Live right-sidebar progress view**: `client.js` registers a right-sidebar tab (opened by the session header 「PRW 进度」 button) with auto-refresh, progress/blocks/log list and a log-entry form. Host `index.js` exposes `/api/prw-progress/*` reading `.dsh/tasks`; `dsh.client` metadata and Host insertion row added.

- **Free-PRW switch** in the sidebar progress view and `status.json.freePrw`: true only when all actually executing models are free; must be false when any paid/mixed model is in use (e.g. `PAID-OVERRIDE.md`). Watchdog keeps checking the free list while off; after verified switch back to free models, lead turns it on.
- **PRW progress sidebar fix**: Host resolves the session's actual working directory from `sessions` + `workingDirectory`, so the right-sidebar view lists that session's `.dsh/tasks` projects; read and display were verified live in the running DSH window.

- **Custom review rules**: the PRW sidebar now has a textarea to save per-project rules to `REVIEW-RULES.md`; Review must read and apply them (stricter only; cannot override PLAN-FROZEN, acceptance criteria, official manual or safety red lines).
- **Free-PRW switch wording**: checked means 免费优先 (prefer current free, verified models); unchecked means 默认模型 (DSH/user default). Turn it off when actual execution is paid/mixed/default; only reopen after switching to verified free models.

## 0.1.0 — 2026-12-25
- Initial public release (legacy rules, 6 skills).
