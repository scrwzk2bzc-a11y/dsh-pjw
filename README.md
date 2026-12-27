# PRW 项目推进自动化插件（dsh-pjw）

> 流程名：**PRW**（Project Review Workflow）；执行层审查角色叫 **Review**。npm 包名 `dsh-pjw` 与仓库 slug `dsh-pjw` 是已发布/已提交市场的稳定技术标识，继续保留以避免安装链接、Issue 和市场收录断掉；面向用户的流程、角色、文档、按钮和 CLI 均用 PRW 命名。

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 它做什么

给 DeepSeek Harness 一套固定、可自驱的交付流程：

1. **红蓝规划（不走 PRW）**：蓝方**只就方向和可行性**出方案（实际问题/目标边界/主要路线、关键前提与证据、资源约束、备选路线）；红方**只就方向和可行性**独立提出有证据的新异议；蓝方逐条回应/修订；循环到**红方提不出新的成立异议**，冻结 `PLAN-FROZEN.md`。安全/工程/交付/执行由之后的 PRW 阶段负责。
2. **PRW 执行**：Lead 把冻结方案转 `task.md` → PM 拆步骤、写方案与代码 → Review 审方案和代码 → WH 通过后执行并反馈 → Lead 最终验收。规划已由红蓝放行，PRW 不再重审方案；执行中事实/方案不可行才带新证据回红蓝更新冻结稿。
3. **Review 守界审查**：以 `PLAN-FROZEN.md` 为唯一方向，先审实施计划是否越界/偷换路线/放宽验收，再审代码/产物是否按过审计划落地；输出 `PASS / FAIL / BLOCKED` + 证据 + 沿用原五维评分（方向30/可行30/工程15/风险成本10/交付15；L2≥85、L3≥90，方向或可行<75退回）；不重审方向与可行性。
4. **自驱 + 防卡**：授权范围内不问用户；默认 **300 秒**看门狗（只查空转/停转/漂移，异常直报 Lead，正常静默）；无人值守写 `RUNBOOK.md` 并自动续跑；阻塞先自查同工作区（包括其他会话留下的成功证据）；只有外部登录/2FA、付费/额度、凭据交接、对外发布、越权/不可逆、改目标等硬停才找用户。
5. **搬家文档**：跨会话、上下文快满、交接/换机时必须有 `HANDOFF.md`（目标/边界/验收、完成与未完成、下一步唯一动作、现场路径、坑、子代理/schedule 状态、**凭据与登录方式**）。凭据只写账号、登录方法、存放位置、有效性、2FA 本人动作和换机重登；**绝不写密码、token、cookie、私钥或恢复码的实际值**。

6. **免费模型检测与选择**：圆桌冻结后→PRW 启动前扫描当前免费模型并选择；PRW 每次免费派发前重扫。按原 Review 五维维护模型能力账本，供下一轮选型。看门狗 300 秒也监测免费模型列表变化，异常报 Lead。

7. **付费模型介入与退出**：免费检测无合格模型、当前免费模型失效/下架/转收费/能力不足/连续两轮无进展/反复过不了最低质量门，且用户已授权付费档时，Lead 记 `PAID-OVERRIDE.md` 启动付费模型；未授权即硬停问用户。付费期间看门狗每 300 秒监测免费模型列表，发现可用且已验证的免费模型就报 Lead；Lead 在安全切换点写 HANDOFF/RESUME 后切回免费，付费模型退出主位。
> **圆桌新增：任务划分席（Task-Split）**：提出**任务树**和每层执行形态（并行/脉动/串行）；**优先并行、尽量多进程**，串行/脉动必须写原因。大任务可并行，每个大任务内部还可继续并行/脉动/串行；叶节点规模不得超过当前免费模型已验证最大规模（有证据/账本，无证据先最小块试）。写范围冲突的并行块不允许。输出 `TASK-SPLIT.md`。

## 三层架构

> 完整可编辑架构（2026-12-27）：[文字/Mermaid 版](docs/ARCHITECTURE.md) · [可编辑图形版](docs/ARCHITECTURE.html)（浏览器打开，点「✏️ 开启编辑」可改文字并导出修改版）。
> 想快速看懂：[PRW 一张图（可编辑思维导图）](docs/ONE-PAGE.html) · [简明文字版](docs/ONE-PAGE.md)。

- **顶层 Lead**：确定目标、顶层规划、全过程防漂移/监控、最终验收。
- **执行层**：PM（任务拆解、防漂移、做方案 & 代码）；Review（方案 & 代码审查）；WH（Review 通过后执行并反馈）。
- **监控层（300 秒看门狗）**：检查是否空转、停转、漂移；有异常直接向 Lead 汇报，无异常静默。
- **两条临时线，用完就弃**：圆桌线由 Lead 主持，产出 PLAN-FROZEN.md 后蓝红立即解散；PRW 线只用冻结案启动，交付/放弃后解散；两线不共用角色/上下文。

## 包含

- **3 个技能（随包交付）**
  - `multiagent-pipeline` — PRW 主流程：红蓝入口、角色、自驱、看门狗、RUNBOOK/RESUME、搬家文档、L0 安全边界、硬停。
  - `prw-decision` — 红蓝规划方法：蓝方方案→红方有证据异议→蓝方回应，直到红方无新成立异议→冻结 `PLAN-FROZEN.md`；不套 PRW。
  - `review` — Review 的方案 & 代码审查：实施计划门 + 代码/产物门（合并替代旧四份审查规则）。
- **4 个 Agent 预设**
  - `prw-lead`（顶层 Lead）、`prw-pm`（任务拆解、方案&代码）、`prw-wh`（Review 通过后执行并反馈）、`prw-review`（方案 & 代码审查）。Lead 可派生 `prw-pm`；PM 可派生 `prw-wh` / `prw-review`。

## 安装与开始

要求：DSH `^0.3.0-rc.4`，Node.js ≥20。

```sh
dsh plugin --profile web add dsh-pjw
```

桌面版在 **Plugins / 插件市场** 安装；也可 `dsh plugin --profile web add dsh-pjw@latest` 更新已装版本。安装后**重启 DSH**，新建会话选 **PRW Lead**（`prw-lead`）：
把任务告诉它 → 它先走红蓝规划 → 红方无新异议冻结 → 再进 PRW 执行。

> npm 包 **`dsh-pjw@0.2.0` 已发布且为 `latest`**（2026-12-26）。0.1.0 是旧规则，请用 0.2.0；本地 main 的后续改进尚未发布到 npm。

## 边界

- 纯预设 + 技能包，无 UI 面板、无 Host 后台进程、无模型/API Key/额度；无运行时依赖、无安装脚本、无遥测、无网络请求。
- 提示词级治理，不是 OS 级安全沙箱；实际权限来自 DSH preset/工具配置。官方手册优先、隐私/凭据不泄露、未授权不付费/不可逆。
- 静态校验（JSON/YAML、引用、pack）已过；**运行时加载/预设改名后的新会话激活尚未验证**，需重启后用新会话确认。
- 插件只包含以上 3 个技能，不携带旧版审查评分、旧版打回规则或历史复盘文档。



## 上实机前校验（项目 001）

插件现在包含可离线执行的 preflight 校验器，可在上实机前检查 Review 五维评分与任务划分：

```sh
node --test test/*.test.mjs
node bin/prw-preflight.mjs review templates/review-L2.example.json
node bin/prw-preflight.mjs task-split templates/task-split.example.json
```

详见 `docs/PROJECT-001-PREFLIGHT.md`。未过这些确定性检查，不进实机。

## 实时侧边栏视图

重启/重新加载插件后，新建或打开一个会话，点击会话标题栏的 **「PRW 进度」** 按钮，右侧栏会出现进度标签页（每 5 秒自动刷新）：

- 项目下拉框（扫描当前工作区 `.dsh/tasks/*/status.json`）；
- **免费 PRW 开关**：勾选显示「**免费优先**」（先检测并优先用当前免费且已验证可用的模型）；未勾选显示「**默认模型**」（用 DSH/用户默认模型）。实际运行不是免费 PRW（付费/混合/默认模型）时关闭；确认切回免费模型后再打开。
- **自定义 Review 规则**：右侧栏提供输入窗口，保存到任务目录 `REVIEW-RULES.md`；规则只能加严，不可覆盖/放宽 `PLAN-FROZEN.md`、验收判据、官方手册和安全红线。
- 当前阶段、百分比进度条、当前步骤/下一步、阻塞项；
- 任务块状态表；
- 最近项目日志，可筛选查看；
- “记一条项目日志”表单（角色、类型、内容、证据）。

Host 侧提供 `/api/prw-progress/tasks`、`/api/prw-progress/task?id=...`、`/api/prw-progress/log`、`/api/prw-progress/free-prw`；Client 侧注册 `sidebar.right.pane.tab` 与 `conversation.session.header.actions`。状态保存到任务目录的 `status.json`，日志写入前经过敏感值脱敏。

## 用户反馈（本机生成 → GitHub Issues）

在「PRW 进度」侧边栏底部展开 **「反馈 / 遇到问题」**：

- 类型：Bug / 功能建议 / 使用问题 / 其他；填写标题、描述、复现步骤、预期结果、可选联系方式。
- 默认勾选附带：环境信息（插件/DSH 版本、Node、平台、User-Agent）、当前项目进度摘要、最近 20 条项目日志；都可取消勾选。
- **不附带**完整对话记录、其它任务或凭据原值；生成的 Markdown 会先脱敏。可展开预览。
- 点「生成反馈包」只保存到本机 `<workspace>/.dsh/feedback/feedback-YYYYMMDD-HHMMSS.md`，并显示「复制完整反馈内容」与「打开 GitHub 新建 Issue」。
- **不会自动上传或提交**；只有用户点击 GitHub 页面上的提交按钮才会公开。

公开反馈入口：[GitHub Issues](https://github.com/scrwzk2bzc-a11y/dsh-pjw/issues)（已配置 Bug / 功能建议模板）。敏感或安全反馈不要发公开 Issue：只保存本地包并走私密渠道。Host API：`POST /api/prw-progress/feedback`。

## 项目进度与日志

每个任务目录可放 `status.json`（title / stage / percent / current / next / blocks / blockers / updated）和 append-only 的 `PROJECT-LOG.jsonl`（ts + actor + type + message + evidence/data；token/password 等敏感值自动脱敏）。CLI：

```sh
node bin/prw-progress.mjs show <task-dir>
node bin/prw-progress.mjs log <task-dir> --actor Lead --type stage --message "stage done" --evidence "RESULT.md"
node bin/prw-progress.mjs analyze <task-dir>
node bin/prw-progress.mjs render <task-dir>   # 生成可读的 PROGRESS.html
```

## 免费模型识别与 ≥100B 门槛

`lib/prw-free-models.mjs` / `bin/prw-free-models.mjs` 只根据**当前目录快照**判断，不联网：

- 覆盖已配置的 OpenRouter、Vercel AI Gateway、OpenCode Go、**NVIDIA Free Endpoint**（不能只扫一个 provider 就宣称没有免费模型）；
- **免费**：OpenRouter / Vercel / OpenCode Go = 输入价和输出价都严格为 0；NVIDIA `/v1/models` 无价格字段，以 `https://build.nvidia.com/models` 明确标出的 **`Free Endpoint`** 为准（当前 28 个；普通可下载≠免费端点）；名字带 `free` 不算证据，价格缺失且无 provider 免费声明不算免费；
- 只取可用的通用文字聊天候选；音乐/embedding/decision/只输出 tool-call 的专用模型、路由别名不选；
- **≥100B 按总参数**（MoE 总参数；激活参数不能冒充总参数）；参数证据取目录描述、canonical id 或 Hugging Face safetensors total；无证据（`null`）不选；
- 静态通过只是候选，派发前必须对候选实测；`429`、`404`、`400`（隐私开关拒绝）等都记 `blocked`，不能自动选。

```sh
node bin/prw-free-models.mjs <snapshot-dir> [--bench <probe.json>] [--ledger <ledger.json>]
# snapshot-dir 内含 catalog-openrouter.json / catalog-vercel-ai-gateway.json / catalog-opencode-go.json / catalog-nvidia.json
# 以及可选的 parameter-evidence.json、nvidia-free-endpoints.json（Free Endpoint 列表）；输出 free-models-report.json
# 若目录有 model-capability-bench.json 或传 --bench，还会输出 model-capability-ledger.json
```

**评分已固化进检测脚本**：`lib/prw-model-capability.mjs` 复用 `lib/prw-review.mjs` 的五维权重与 `evaluateReview`，不再另抄一套权重。四题探针的锚定：

- 方向 = 50 + 25×正确推理题数（2 题）；
- 可行性 = 50 + 25×通过 JSON 格式与工具调用题数（2 题）；
- 工程 = 100 − 耗时惩罚（成功任务中位 >5s−10、>30s−10、>90s−15）− 每次失败/超时 25（下限 0）；
- 风险成本 = 默认 70（隐私/保留条款未全核实）；有明确 contributor 训练条款的 Vercel Beam = 60；可由 `riskCostOverrides` 覆盖；
- 交付 = 完全按要求格式完成的任务数 ×25（4 题）；
- 总分 = Σ(分×权重%)，同时给出 L2≥85 / L3≥90、方向/可行性≥75 的参考判定。成功任务少于 3 个的模型写 `BLOCKED` 不评分；静态 ≥100B 但没进探针的候选也列入 `blocked`。

这是初评/能力账本，不是 PRW Review 的 PASS 结论；使用前仍需真实角色试用复评。

2026-12-26 自测（这些快照）：静态 ≥100B 候选 12 个（原 6 + NVIDIA 6）；真实 smoke 返回 `PRW_FREE_OK` 的有 5 个：
OpenRouter `prime-intellect/intellect-4:free`（284.33B）、OpenRouter `nvidia/nemotron-3.5-super-vl:free`（124.45B）、
Vercel AI Gateway `reflection/beam-contributor`（501.27B）、
NVIDIA `nvidia/nemotron-3.5-super-vl-120b-a12b`（124.45B）、NVIDIA `z-ai/glm-5.3-flash`（321.32B，约 70 秒）。
OpenRouter 两个与 Vercel Beam、NVIDIA `z-ai/glm-5.3-flash` 已在当前 profile 的 subagent allowedModels；NVIDIA super-vl 原已在列表。
同时从 allowedModels 移除了未知大小的 Iceman、已非免费/失效的 SubQ `-free`、以及 30B 的 Lightning free（保留该模型自身配置，仅不允许子代理自动选）。
`z-ai/glm-5.3:free` 静态 753.33B 但两次 429，`openrouter` `nvidia/nemotron-3-ultra-550b-a55b:free` 404，
`opencode-go/beam-contributor` 400（训练数据隐私开关未开），均不能自动选。
NVIDIA 其余：`minimaxai/minimax-m3.1-flash`（220.49B）和 `moonshotai/kimi-k3.1-pro`（2.78T）180 秒超时；
`nvidia/nemotron-3-ultra-550b-a55b`（560.52B）404；`stepfun-ai/step-5-preview`（604.34B）和 `thinkingmachines/inkling-2-small`（594.05B）150 秒超时，均暂 blocked。

## 本轮失败自动拉起

本轮运行失败（包括 `request timed out`、中断退出）不是硬停：Lead/监控线应在当前会话**立即重试并从已记录的中断点恢复**，不等用户点「继续」，也不等下一次 300 秒看门狗巡检。先短冷却同参数重试一次；仍失败则按已授权换模型或重开角色；每次写 `issue` / `decision` 项目日志。看门狗是保底，不是恢复的触发前置条件。只有外部硬停或多次重试仍不可恢复才 `BLOCKED`。

Host 插件已落代码：监听 `agent/error`，判定 timeout 类错误后等待当前 activity 到 `agent.whenIdle()`，立即 `agent.followup()` 注入 `[PRW 自动拉起]` 续跑消息（source `prw-auto-resume`）；每个 agent 10 分钟内最多自动拉起 3 次，防止坏 provider 无限循环。单元测试覆盖超时判定、限流和触发；真实超时事件尚未现场触发验证。

## 许可证

MIT，见 [LICENSE](LICENSE)（版权署名 `James and PRW contributors`）。
