# PRW 插件架构（可编辑版）

> 更新：2026-12-27 · 对应插件 `dsh-pjw` main（Unreleased；npm latest 仍为 0.2.0）  
> 可编辑可视化版：[`ARCHITECTURE.html`](ARCHITECTURE.html)。本文件是文字源；改这里或直接改 HTML 都可以。
> **只想快速看懂：** 先看 [`ONE-PAGE.html`](ONE-PAGE.html)（可编辑）或 [`ONE-PAGE.md`](ONE-PAGE.md)（文字/Mermaid 源）。

PRW 不是一条流程，而是**两条临时线 + 一套插件支撑**：

- **圆桌线**：只定方向和可行性，红方提不出新成立异议 → `PLAN-FROZEN.md` → 蓝红/任务划分席解散。
- **PRW 线**：只以冻结案启动，Lead 顶层负责，PM/Review/WH 执行，300 秒看门狗只报异常，完成/放弃即解散。
- **插件支撑**：把角色预设/技能、侧边栏、项目文件、校验器、免费模型门禁和评分账本做成可复用资产。

---

## 1. 运行流程（两条临时线）

```mermaid
flowchart TB
  U[用户] --> L[Lead 主持]
  subgraph RT[圆桌线 · 规划 · 用完即散]
    L --> B[蓝方：方向/可行性方案]
    L --> R[红方：有证据的新异议]
    L --> T[任务划分席：任务树/并行优先]
    B <--> R
  end
  RT --> F[PLAN-FROZEN.md + TASK-SPLIT]
  F --> P[PRW 线 · 执行 · 用完即散]
  subgraph P
    L2[Lead 顶层：目标/顶层规划/防漂移/监控/验收] --> PM[PM：拆解/方案/代码]
    PM --> G1[Review 方案门]
    G1 -->|PASS| PM2[PM：按过审方案实现]
    PM2 --> G2[Review 代码·产物门]
    G2 -->|PASS| WH[WH：执行并回报]
    WH -->|真实反馈只报 Lead| L2
    L2 -->|普通反馈| PM
    L2 -->|推翻前提/改方向| RT
    W[300s 看门狗：空转/停转/漂移/免费名单] -->|异常才报| L2
    AR[Host 自动拉起：timeout 后 followup] --> L2
  end
  P --> D[交付 / 验收 / 收尾]
```

**不能混的边界**

- 圆桌和 PRW **各自临时、用完即散**；跨线唯一交接是 `PLAN-FROZEN.md`（+ 冻结的 `TASK-SPLIT`）。
- WH 反馈只给 Lead；Lead 决策后再发 PM。普通实现问题不重开圆桌。
- Review 不改产物、不重审方向/可行性；两门都拿 `PLAN-FROZEN` 当方向源。
- 本轮 `request timed out` / 运行失败**不是硬停**：立即重试/恢复，不等用户点“继续”，也不等 300 秒心跳；只有反复不可恢复才 `BLOCKED`。
- 硬停找用户：外部登录/2FA、付费未授权、凭据交接、越权/不可逆、改目标/范围/验收。

---

## 2. 软件分层（代码里长这样）

```mermaid
flowchart LR
  subgraph Browser[DSH Web Client · 浏览器]
    HB[会话标题栏按钮\n「PRW 进度」]
    SB[右侧栏 tab\nPRW 进度每5秒刷新]
    PF[项目选择 / 进度条 / 任务块 / 日志]
    FT[免费 PRW 开关 / 记日志 / Review 规则输入]
    HB --> SB --> PF --> FT
  end

  subgraph Host[DSH Host 插件 · index.js]
    H1[HTTP 路由 /api/prw-progress/*\n同源检查]
    H2[installAutoResume\nagent/error timeout → followup]
    H3[workspaceDirFor(sessionId)\nsessions + workingDirectory]
  end

  subgraph Lib[纯逻辑库 · 可单测 · 无网络]
    L1[prw-progress.mjs\n进度/日志/渲染]
    L2[prw-progress-api.mjs\n任务读写/freePrw/Review规则]
    L3[prw-review.mjs\n五维/阈值/evaluateReview]
    L4[prw-task-split.mjs\n任务树校验]
    L5[prw-free-models.mjs\n免费候选 + ≥100B]
    L6[prw-model-capability.mjs\n探针 → 五维账本]
    L7[prw-auto-resume.mjs\n超时判定/限流]
  end

  subgraph Data[本地文件 · 唯一事实源]
    D1[.dsh/tasks/&lt;id&gt;/status.json]
    D2[PROJECT-LOG.jsonl]
    D3[REVIEW-RULES.md]
    D4[free-models-report.json\nmodel-capability-ledger.json]
  end

  subgraph CLI[CLI 工具]
    C1[prw-preflight]
    C2[prw-progress]
    C3[prw-free-models --bench]
  end

  Browser -->|same-origin fetch| H1
  H1 --> H3
  H1 --> L2
  L2 --> L1
  L2 --> Data
  H2 --> L7
  L3 --> L6
  L5 --> C3
  L6 --> C3
  C3 --> D4
  C1 --> L3
  C1 --> L4
  C2 --> L1
  Data --> C2
```

### 2.1 Client 半（`client.js`）

- 由 `package.json` 的 `dsh.client` 加载（`platform: web`, `immediately: true`）；模块 id `dsh-pjw`。
- 注册点：
  - `ctx.sidebarRightTabs.register({ id: 'prw:progress', kind: 'prw-progress', title: () => 'PRW 进度' })`
  - `ctx.slots.register` on `sidebar.right.pane.tab` key `prw:progress` → `ProgressPanel`
  - `ctx.slots.register` on `conversation.session.header.actions` id `prw-progress-open` → 标题栏 **PRW 进度** 按钮
- `ProgressPanel` 每 5 秒 fetch 当前会话 `GET /api/prw-progress/tasks` 和 `task?id=...`；服务端用 `sessionId` 解析当前会话工作目录。
- 面板内容：项目下拉、总进度条、当前/下一步/阻塞、任务块表、项目日志、**记一条项目日志**、**免费 PRW 开关**（勾选=**免费优先**；未勾选=**默认模型**）、**自定义 Review 规则** textarea（保存到 `REVIEW-RULES.md`）。
- 使用 `--dsw-alias-*` 主题变量，不另外 iframe/独立站。
- 底部折叠的 **「反馈 / 遇到问题」**：类型、标题、描述、复现/预期/可选联系方式 + 勾选是否附带环境/项目摘要/最近 20 条日志；生成只写本地，提供「复制完整反馈内容」「打开 GitHub 新建 Issue」「预览反馈包」。

### 2.2 Host 半（`index.js`）

- `ctx.inject(['webServer'], ...)` 注册 6 条 exact route（不处理别的路径）：

| Method | Path | 作用 | 数据落点 |
|---|---|---|---|
| GET | `/api/prw-progress/tasks` | 当前会话工作区 `.dsh/tasks` 中有 `status.json` 的项目 | 读 `status.json` |
| GET | `/api/prw-progress/task?id=` | 项目进度、日志（最后 200 条）、Review 规则 | 读 |
| POST | `/api/prw-progress/log` | 追加日志（自动脱敏） | `PROJECT-LOG.jsonl` |
| POST | `/api/prw-progress/free-prw` | 写 `freePrw: true/false` 并更新 `updated` | `status.json` |
| POST | `/api/prw-progress/review-rules` | 写项目自定义 Review 规则 | `REVIEW-RULES.md` |
| POST | `/api/prw-progress/feedback` | 组装并脱敏反馈包，保存到本机；返回 GitHub 新建 Issue URL（不自动提交） | `.dsh/feedback/feedback-*.md` |

- 同源检查；只允许合法 task id（不允许 `..`、路径分隔）；错误 NodeError → 400 JSON。
- `workspaceDirFor(sessionId)`：用 `sessions.get(id)` + `workingDirectory.get(session)` 取该会话真实工作目录；无会话时退回 `defaultDirectory`。
- `installAutoResume(ctx)`：监听 `agent/error`，仅 timeout 类错误 → 等待 `agent.whenIdle()` → `agent.followup({source:{kind:'prw-auto-resume'}, ...})`；每个 agent 10 分钟最多 3 次，`agent/disposed` 清理，非 timeout 忽略。
- Host 插件通过 `cordis.patch.yml` 的 `- id: dsh-pjw / name: dsh-pjw` 行挂载（不是自动加载 `index.js`）。

### 2.3 纯逻辑模块（改行为优先改这里）

| 文件 | 职责 | 关键导出/行为 |
|---|---|---|
| `lib/prw-progress.mjs` | 进度/日志基础 | `validateStatus`, `appendLog`(append-only + 脱敏), `readLog`, `summarize`, `renderProgressHtml` |
| `lib/prw-progress-api.mjs` | 任务目录读写 | `listTaskProjects`, `readTaskProject`, `appendTaskLog`, `setFreePrw`, `writeReviewRules` |
| `lib/prw-review.mjs` | 原五维评分**唯一来源** | `REVIEW_DIMENSIONS` {方向30,可行30,工程15,风险成本10,交付15}, `PASS_LINES {L2:85,L3:90}`, `weightedScore`, `evaluateReview` |
| `lib/prw-task-split.mjs` | 圆桌任务划分席输出校验 | `parallel/pulse/serial`, 非 parallel 必须 modeReason, 叶节点 ≤ freeModelMaxScale, sibling 写范围不重叠 |
| `lib/prw-free-models.mjs` | 免费候选识别 | 读 catalog 快照；OpenRouter/Vercel/OpenCode=价格字段；NVIDIA=Free Endpoint 列表；`selectLargeFreeModels` 总参数≥100B + 工具可用 |
| `lib/prw-model-capability.mjs` | 模型能力账本 | 复用 `prw-review`；`deriveModelScores`, `scoreProbeResults`, `buildCapabilityLedger`；4 题探针锚定，BLOCKED 不评分 |
| `lib/prw-auto-resume.mjs` | 超时自动拉起辅助 | `isTimeoutFailure`, `createResumeLimiter`, `autoResumePrompt` |
| `lib/prw-feedback.mjs` | 用户反馈包 | `validateFeedbackInput`, `buildFeedbackReport`, `buildGitHubIssueUrl`, `truncateForIssue`；只生成 / 保存，不自动提交；反馈类型 bug/feature/usage/other；默认附带环境、当前项目摘要、最近20条日志，均可取消；自动脱敏；GitHub URL 只带截断正文，完整内容在本机文件并可复制 |

### 2.4 CLI

```text
bin/prw-preflight.mjs     review <json> | task-split <json> | project <dir>
bin/prw-progress.mjs      show <dir> | log <dir> ... | analyze <dir> | render <dir>
bin/prw-free-models.mjs   <snapshot-dir> [--bench <probe.json>] [--ledger <out.json>]
```

- 所有 CLI 是 Node ESM、无第三方依赖、无网络调用；`--bench` 的探针 JSON 由外部采集器提供（同一格式 4 题 × 模型）。
- `prw-free-models` 读 snapshot 目录：`catalog-openrouter.json`、`catalog-vercel-ai-gateway.json`、`catalog-opencode-go.json`、`catalog-nvidia.json`、`parameter-evidence.json`、`nvidia-free-endpoints.json`、可选 `model-capability-bench.json`。
- 有 bench 才输出 `model-capability-ledger.json`；没 bench 只输出 `free-models-report.json`。

### 2.5 预设与技能（规范层）

- `cordis.patch.yml` 只注入**一个** DSH Agent preset：`prw-lead`（显示名 PRW，唯一用户入口；旧 `prw-pm`/`prw-wh`/`prw-review` 声明已删除）。PM/Review/WH 等是 PRW 内部角色：`lib/prw-roles/*.mjs` + `lib/prw-role-table.mjs` + `lib/prw-role-runtime.mjs` + `lib/prw-delegate-tool.mjs`，在 `agent/created` 装配，不是用户可选 preset；skills 路径由 `dsh-pjw/package.json` 的 `skills` 目录解析。
- `skills/multiagent-pipeline/SKILL.md`：总流程 / 角色 / 硬停 / 自动拉起 / 模型选择 / 免费开关 / 看门狗。
- `skills/prw-decision/SKILL.md`：圆桌蓝红 + 任务划分席；只规划，不套 PRW。
- `skills/review/SKILL.md`：Review 两门、五维评分、真阻断、扣分、自定义 Review 规则、模型能力账本。
- 运行时全局副本：`~/.dsh/skills/<name>/SKILL.md`；全局规则：`~/.dsh/AGENTS.md`。

---

## 3. 数据流与文件事实源

```text
浏览器 ProgressPanel
  └─ fetch /api/prw-progress/* (same-origin, sessionId)
       └─ Host index.js → workspaceDirFor(sessionId)
            └─ <workspace>/.dsh/tasks/<task-id>/
                 status.json         进度、freePrw、blockers、blocks
                 PROJECT-LOG.jsonl   append-only，appendTaskLog 自动脱敏
                 REVIEW-RULES.md     项目自定义 Review 规则（只能加严）
  └─ 返回 {status, log, reviewRules}

反馈生成（不自动外发）
  ProgressPanel 反馈表单 → POST /api/prw-progress/feedback
       → <workspace>/.dsh/feedback/feedback-YYYYMMDD-HHMMSS.md
       → 返回 file + markdown + GitHub new-issue URL（用户自行复制/提交）

离线检测/评分（不联网）
  catalog-*.json + parameter-evidence.json + nvidia-free-endpoints.json
       → bin/prw-free-models.mjs → free-models-report.json
       + model-capability-bench*.json → model-capability-ledger.json
```

- 状态文件由 Lead/PM 维护或由侧边栏写；UI 不另存数据库。
- 真实任务目录里的其他规则文件：`PLAN-FROZEN.md`（圆桌冻结）、`task-split.json` / `TASK-SPLIT`、`review.json`、`REVIEW-RULES.md`、`PAID-OVERRIDE.md`（若付费）、`HANDOFF.md`、`RUNBOOK.md`、`RESUME.md`、`decision-log.md`。

---

## 4. 免费模型门禁与评分链（固化在代码里）

```mermaid
flowchart LR
  A[provider 目录快照] --> B[提取免费候选]
  B --> C[筛选：通用文字聊天 / 工具可用 / 排除别名]
  C --> D[总参数 ≥100B + 参数证据]
  D --> E[free-models-report.json]
  E -->|当前可用的模型| F[4题探针：2推理 + JSON + 工具调用]
  E -->|当前不可用/超时/429/400/404| G[BLOCKED\n不评分]
  F --> H[五维评分\nprw-model-capability.mjs]
  H --> I[model-capability-ledger.json\n原始五维 + 加权 + L2/L3 参考]
  I --> J[Lead 选择 + allowedModels + 真实角色试用]
```

**免费判定（按 provider 不同证据）**

- OpenRouter：`pricing.prompt==0 && pricing.completion==0`；输出模态 exact `["text"]`；需工具。
- Vercel AI Gateway：`type=='language' && pricing.input==0 && pricing.output==0`；工具 via tags `tool-use`。
- OpenCode Go：`type=='chat' && cost.text.input.price==0 && cost.text.output.price==0`；tools `capabilities.tools.supported`。
- NVIDIA：`/v1/models` 无价格字段；必须读 [build.nvidia.com/models](https://build.nvidia.com/models?pageSize=96) 上明确 `Free Endpoint` 徽章的列表（当前 28 个），再用 API id 匹配。普通 Downloadable 不算。`Free Endpoint` 证据 URL 保存在候选 `freeEvidenceUrl`。

**参数与测试**

- 总参数按 MoE 的 **total**（不是 active）≥100B；证据来自 provider 描述、canonical id、HF safetensors total（`parameter-evidence.json`）。未知大小/无工具证据不入选。
- 静态合格只是候选；派发前还要当前 smoke/4 题探针实际返回成功。429/404/400 隐私限制/超时都记 `BLOCKED`，不自动选。
- `freePrw` 开关：true=`免费优先`（先扫当前免费可用），false=`默认模型`；实际运行不是免费 PRW 时必须关，切回已验证免费后再开。UI、API、规则三处一致。

**评分锚定（当前版本，见 `lib/prw-model-capability.mjs`）**

- 方向 30：`50 + 25×` 推理正确题数（2 题）
- 可行 30：`50 + 25×` JSON 格式/工具调用正确题数（2 题）
- 工程 15：`100 −` 延迟惩罚（成功任务中位 >5s −10、>30s −10、>90s −15）`− 25×` 失败/超时数（下限 0）
- 风险成本 10：默认 70；明确 contributor 训练条款 60；允许 `riskCostOverrides`
- 交付 15：严格格式完成题数 `×25`
- 加权 = Σ(分×权重%)；复用 `prw-review.mjs` 的权重与 `evaluateReview`，不另起权重；L2≥85、L3≥90 仅作参考线，方向/可行<75 不过。
- 成功任务 <3，或无当前探针 → `BLOCKED` 不评分；**初评小样本 ≠ PRW Review PASS / 角色认证**。

---

## 5. 文件树（可修改位置）

```text
dsh-pjw/
├─ package.json                 # 版本、dsh.client、bin、exports、files
├─ cordis.patch.yml             # 唯一 preset prw-lead + PRW toolkit/Host 插入行
├─ index.js                     # Host/preset 双分支：progress API + auto-resume + 角色运行时/prw_delegate
├─ client.js                    # Client：PRW 进度按钮 + 右侧栏 panel
├─ README.md / CHANGELOG.md
├─ icon.svg
├─ locale/{en,zh}.json
├─ docs/
│  ├─ ARCHITECTURE.md           # 本文件
│  ├─ ARCHITECTURE.html         # 可编辑图（contenteditable + 导出 HTML）
│  └─ PROJECT-001-PREFLIGHT.md
├─ lib/
│  ├─ prw-progress.mjs
│  ├─ prw-progress-api.mjs
│  ├─ prw-review.mjs
│  ├─ prw-task-split.mjs
│  ├─ prw-free-models.mjs
│  ├─ prw-model-capability.mjs
│  ├─ prw-auto-resume.mjs
│  └─ prw-feedback.mjs
├─ bin/
│  ├─ prw-preflight.mjs
│  ├─ prw-progress.mjs
│  └─ prw-free-models.mjs
├─ skills/
│  ├─ multiagent-pipeline/SKILL.md
│  ├─ prw-decision/SKILL.md
│  └─ review/SKILL.md
├─ templates/
│  ├─ review-L2.example.json
│  ├─ task-split.example.json
│  └─ status.example.json
└─ test/
   ├─ prw-review.test.mjs
   ├─ prw-task-split.test.mjs
   ├─ prw-progress.test.mjs
   ├─ prw-progress-api.test.mjs
   ├─ prw-free-models.test.mjs
   ├─ prw-model-capability.test.mjs
   ├─ prw-auto-resume.test.mjs
   └─ prw-feedback.test.mjs
```

**桌面 profile 侧（不属于 repo，修改前先备份）**

- `~/.dsh/profiles/desktop/cordis.patch.yml`
  - `llm-pi-ai.config.providers`: opencode-go / openrouter / vercel-ai-gateway / nvidia 等 provider 与 models。
  - `subagent-model-selection-settings.allowedModels`: 允许子代理调用的模型清单（已包含通过测试的免费 ≥100B 模型）。
- 已存在备份：`cordis.patch.yml.bak-20261226-before-prw-allowed-models`、`cordis.patch.yml.bak-20261226-before-nvidia-glm-allowed`。

---

## 6. 修改指南（改哪个文件）

| 想改什么 | 改哪里 | 注意 |
|---|---|---|
| 五维权重 / 及格线 / 扣分 | `lib/prw-review.mjs` + `skills/review/SKILL.md` + 本文件 | 权重只有这一个代码源；模型评分 `prw-model-capability.mjs` 直接 import |
| 模型评分锚定 / 题量 / BLOCKED 阈值 | `lib/prw-model-capability.mjs` + 测试 | 改后同步 README/技能；试测脚本输出也要匹配 task 名 |
| 免费判定（价格字段、Free Endpoint、≥100B） | `lib/prw-free-models.mjs` + `bin/prw-free-models.mjs` + 技能 | NVIDIA 不能把“可下载”当免费；跟 build.nvidia 列表比对 |
| 自动拉起条件/次数/文案 | `lib/prw-auto-resume.mjs`（纯逻辑）+ `index.js`（事件挂接） | 当前 3 次/10 分钟/agent；非 timeout 不触发 |
| 用户反馈表单 / 收集字段 / GitHub 预填 | `client.js` + `lib/prw-feedback.mjs` + `index.js` + `test/prw-feedback.test.mjs` | 只保存本地，不自动上传；默认日志 20 条、环境/项目摘要可取消勾选；整包脱敏；GitHub URL 只带截断正文，完整内容复制到 Issue |
| 进度字段、日志格式、HTML 快照 | `lib/prw-progress.mjs` + `templates/status.example.json` | `status.freePrw` 是布尔；日志 append-only |
| 侧边栏 UI / 文案 / 刷新间隔 | `client.js` | 用 `--dsw-alias-*` 主题；注册 slots 后需重载插件/刷新页 |
| Host API 路由 / 权限 | `index.js` | 只注册 exact route；task id 校验；同源检查 |
| 预设提示词 / 角色 | `cordis.patch.yml` 唯一 `prw-lead` preset；内部角色 `lib/prw-roles/*.mjs` + `lib/prw-role-table.mjs` + `lib/prw-role-runtime.mjs`；`skills/` | 新增内部角色只改 PRW 角色表/运行时，不加 DSH preset；改技能后同步 `~/.dsh/skills` 和 AGENTS；需重载 |
| 模型可用清单 | `~/.dsh/profiles/desktop/cordis.patch.yml` 的 provider models + allowedModels | 先备份；改后验证 YAML；`plugin_manager set_bundle target=dsh-pjw enabled=true` 重载 |
| 项目数据 | `~/.dsh/.../default-workspace/.dsh/tasks/<task-id>/` | 改状态/日志/Review 规则请走 CLI/侧边栏或同一 schema |

## 7. 修改后怎么验证

```sh
cd dsh-pjw
node --test test/*.test.mjs                # 当前 106 tests（既有 40 + 新单测 53 + 生产 QA 集成 13）
node --check index.js && node --check client.js
node bin/prw-free-models.mjs <snapshot-dir> --bench <probe.json>
node bin/prw-progress.mjs show <task-dir>
node bin/prw-progress.mjs render <task-dir>
```

- 改客户端/宿主：`plugin_manager set_bundle` 返回 `application: applied` 后，在 DSH 当前会话标题栏点「PRW 进度」验证真实侧边栏；仅槽位注册成功不等于页面可见。
- 改脚本后：对同一 snapshot 跑出的 `free-models-report.json` / `model-capability-ledger.json` 应与旧证据对齐；别把 BLOCKED 算作分数。

---

**编辑方式**

1. 纯文字/Mermaid：直接改本文件。
2. 图形版：用浏览器打开 `docs/ARCHITECTURE.html` → 右上角 **「✏️ 开启编辑」** → 直接改文字 → **「⬇️ 导出修改后的 HTML」** 保存修改版。

---

## 2026-12-27 架构更新：单 preset + PRW 角色运行时（当前实现）

- `cordis.patch.yml`：唯一 `@deepseek-ai/dsh-agent-preset` 行 `preset-prw-lead`（config.id `prw-lead`，name `PRW`）；原 `preset-prw-pm/wh/review` 三行与 `subagent` 工具行已删除。预设内新增 `prw-role-toolkit`（`dsh-pjw` 的 preset 作用域半体，仅注册继承工具 `prw_delegate`）与 `tool-document`；保留 `tool-subagent-control`（`wait_agent/list_agents/send_message` 可用；`interrupt_agent` 因当前 `interrupt:false` 不提供，`droppedUnknown` 含它）。
- `index.js`：`apply(ctx, config)` 双分支——`config.role === 'preset-toolkit'` 时只 `installRoleToolkit`；主机挂载保留自动拉起+6 条侧边栏 HTTP 路由并 `installRoleRuntime`。`roleFaults`/`roleDebug` 仅隔离测试注入/只读诊断，发布配置不设。
- `lib/prw-role-table.mjs` + `lib/prw-roles/{lead,pm,review,wh}.mjs` + `lib/prw-role-schema.mjs`：纯数据/纯校验的内部角色表（lead→pm；pm→review|wh；叶不可派），无 DSH preset 注册。
- `lib/prw-role-identity.mjs`：`$DSH_HOME/prw/role-identities.json`（可 `PRW_ROLE_STORE`）耐久 `childId→role`；`reserve` 生成 `session-<uuid>` 并原子写（fsync+rename）；仅允许子角色 pm/review/wh（child 不能声称 lead）。
- `lib/prw-delegate-policy.mjs`：纯授权/模型策略（inherit，不硬编码模型名/不传 agentOptions/agentPreset）。
- `lib/prw-role-assembly.mjs`：`planRoleAssembly(role, inheritedTools)`（allow 仅取实际继承面、缺必需工具 fail-closed、**不点名 `run_code`**、不把 scope 自身/inclusion 当掩码目标）。
- `lib/prw-role-runtime.mjs`：主机 `agent/created` listener；根 Lead 由 `agentPresets.composedPreset(agent.ctx)==='prw-lead'` 且非 subagent 识别；子代理只读自身持久记录；用 `tools.restrict({allow})` 自身校验继承面（将 `providerGated` 的 document_*/web_*/exit_plan_mode 预置 allow，仅丢弃 DSH 报 unknown 的平台缺失名），随后 `planRoleAssembly` 校验必需工具，失败/异常抛 `PRW_ROLE_ASSEMBLY_FAILED` 拒绝创建/恢复；成功才记 WeakMap 角色与审计。
- `lib/prw-delegate-tool.mjs`：plain `ToolDefinition` `prw_delegate`（无需 import `@deepseek-ai/dsh-tools`）；顺序=授权→模型策略→`reserve`→`startActivation({provider:'spawn', childId, label, parent, prompt, signal, delivery:'parent'})`；拒绝/异常审计+失败状态。
- 通知/等待/掩码边界与迁移代价见 `README.md` 同日期章节与 `docs/MIGRATION-SINGLE-ENTRY.md`；实测证据在任务目录 `work/spikes/**`（W0）与 `runs/qa/**`（生产 QA）；均为隔离 DSH_HOME + 本地 mock LLM，不触碰真实 profile/安装目录。未端到端实测：office skill 激活后 `document_*` 在 PM/Review/WH 的真实 schema/调用（仅 DSH `restrict` 接受 `providerGated` 与源码机制证据）、真实 Web UI/真实 profile 切换、真实模型等待遵从率、真实 timeout 对 PRW 子代理端到端自动拉起、PTC 根（默认 native 未启用）。
