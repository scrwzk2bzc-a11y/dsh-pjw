# 项目推进自动化插件（dsh-pjw）

> 内部代号：PRW；npm 包名：`dsh-pjw`（npm 包名不能用中文）
>
> **v0.2.0（2026-12-26）：** 内置 `multiagent-pipeline` v0.7「自驱精简版」——固定入口：先做红蓝规划（不套 PRW；红方提不出新的成立异议就放行冻结），再转入 PRW 执行（Lead/PM/WH/Review 自动拆解、执行、验收、续跑）。普通问题不再停下来等用户，只有外部登录/2FA、付费、越权/不可逆等真硬停才找用户。
>
> **默认 5 分钟看门狗 + 阻塞自查：** 任务一启动，Lead 就设每 5 分钟自动探查（文件 mtime、子代理状态、日志/消息），停了/空转就自行重开或续跑。遇到阻塞先搜同一工作区全部可能相关的文件（`.dsh/tasks`、其它会话留下的成功脚本/报告/日志、AGENTS、skills、automation），**不因成功案例在另一个会话就当作没有**；找不到再查手册/做小实验/换预授权路径。
>
> **L0 安全边界探查：** 探查不只是查“能不能做”，也查“在哪个范围做才安全”；把 `SAFE-SCOPE` 记入 decision-log。**在已证实的安全范围内可放宽流程/运行限制**（并行、重试、扩读、自动修复、走预授权链）；范围外/未知回落严格模式，不拿“可能安全”绕过权限、凭据、付费或不可逆操作。

**一句话价值**：在 DeepSeek Harness 里装上这一套预设与技能，新会话即可按 **Lead（监督） → PM（策划调度） → Review（独立审查） / WH（执行）** 的 PRW 流程做事，并支持官方手册优先、付费红蓝对抗复核。

> 本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

English: PRW is a role-separated, evidence-first workflow for DeepSeek Harness. It ships four agent presets (Lead / PM / WH / Review) and the skills that govern delivery, manual-first review and paid red-blue verification. No models, API keys or free inference quotas are included.

## 包含什么

- **4 个 Agent 预设（`agent-preset`）**
  - `prw-lead`：主会话监督位；只能派生 `prw-pm`；不含 fork/workflow 等绕过工具。
  - `prw-pm`：策划与调度；只能派生 `prw-wh` 或 `prw-review`。
  - `prw-wh`：执行位；不派子代理。
  - `prw-review`：独立审查位；不派子代理、不改产物。
- **6 个 Skill（随包交付，无需手拷）**
  - `multiagent-pipeline` — PRW 主规则：固定入口（先红蓝→PRW）、自驱、角色、文件总线、验收门、失败隔离、5 分钟看门狗、官方手册优先。
  - `prw-decision` — 立项/重大转向的蓝红决策规划，也包含“用户指定置信阈值”的红蓝对抗复核模式。
  - `review-scoring`、`review-channel`、`anti-drift-check`、`review-rejection-brake` — Review 的定级、审查、防漂移、刹车门规则。

## 安装

DSH 版本要求：`^0.3.0-rc.4`。需要 Node.js ≥20（DSH 自带运行环境通常已满足）。

### 从插件市场 / npm（发布后）

在 DSH 的 **设置 → 插件** 中搜索 **PRW workflow** / `dsh-pjw` 安装；或命令行：

```sh
dsh plugin --profile web add dsh-pjw
```

桌面版使用 **Plugins → Add plugin / 插件市场** 安装。安装后新建会话，在预设（preset）里选择 **PRW Lead**；由 Lead 按规则派生 PM、WH、Review。

### 本地目录安装（开发/自用）

在 **Plugins → Add plugin → 本地目录** 选择本目录；或在支持 `plugin_manager` 的会话里使用：
`plugin_manager action=install_bundle target=<本目录绝对路径>`。

> 安装/启用本 bundle 会在 Host 进程中加载四个预设（只是配置与提示词）；不安装依赖、不运行 npm 构建脚本、不联网。

## 怎么开始

1. 新建会话，选择预设 **PRW Lead**。
2. 告诉它你的任务；它会先加载 `multiagent-pipeline`，写申请/计划，再按批准范围派生 PM。
3. PM 出方案 → Review 审方案 → WH 实施 → 独立验收（文件、测试或 Docker 等）→ 结论写入任务目录。
4. 用户直接问红蓝复核时，Lead 加载 `prw-decision`：蓝红独立轮 → 交叉回应 → 按用户阈值收敛。

## 模型：付费 / 免费

**本插件不含模型、API Key、额度或计费。** 预设可搭配 DSH 中配置的任何模型。若要走“免费优先”，请另外配置可用的免费 provider、子代理允许清单与凭据，并在派工时写明模型/预算/回退规则。建议在 设置 → Subagent delegation（子代理）里配置可选的 provider/model 列表；否则 `subagent` 可选的路线可能与你的预期不一致。

## 权限与边界

- 这是**流程/提示词级治理**，不是 OS 级沙箱或权限系统；各项权限来自 DSH 的 preset、工具注册与文件访问控制。
- `prw-lead`、`prw-pm`、`prw-wh`、`prw-review` 继承 DSH 官方 cordis 工具组合，并依角色限制了可派生的子代理类型。
- 不包含自动模型路由、自动付费切换、免费模型探测/计分脚本（那些属于使用者本机的运行脚本，因 provider、路径、凭据而异）。
- 不保证模型会 100% 遵守提示词；重要操作仍需按 DSH 的权限/审批要求执行。
- 不收集遥测、不读取凭据、不发起外部网络请求。

## 已知限制与验证状态

- 当前版本 `0.2.0` 为纯预设 + 技能包，不含 UI 面板、工具或 Host 后台任务。
- 在 DSH `0.3.0-rc.4` 上：manifest / YAML / 图标 / 打包文件清单静态校验通过；本地 `plugin_manager install_bundle` 已接受此包（`changed=true, enabled=true`），返回 `application=restart-required (package-moved)`——需要重启 DSH 才能由运行中的进程加载新 bundle；本机重启后/全新会话内的运行时效果尚未验证。
- 详情页/图标未在浏览器中做视觉验收；元数据、安装与技能目录的验证以新进程的插件管理器/会话为准。不同 DSH 版本可能需要调整 `engines.dsh` 或插件名。

## 许可证

MIT，见 [LICENSE](LICENSE)。
