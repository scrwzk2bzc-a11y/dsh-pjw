# 项目推进自动化插件（PRW / dsh-pjw）

> 流程名：**PRW**（原 PJW 缩写，已统一改名）；原 **JC** 角色已改名 **Review**。npm 包名、仓库链接暂沿用已发布的 `dsh-pjw`，以避免市场链接断掉。

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 它做什么

给 DeepSeek Harness 一套固定、可自驱的交付流程：

1. **红蓝规划（不走 PRW）**：蓝方出方案（实际问题、边界、需求、验收、`SAFE-SCOPE`）；红方独立提出有证据的新异议；蓝方逐条回应/修订；循环到**红方提不出新的成立异议**，冻结 `PLAN-FROZEN.md`。
2. **PRW 执行**：Lead 把冻结方案转 `task.md` → PM 拆步骤 → WH 执行 → Lead 隐藏验收 → **Review 产物门**。规划已由红蓝放行，PRW 不再重审方案；执行中事实/方案不可行才带新证据回红蓝更新冻结稿。
3. **Review 只做产物门**：是否满足 `PLAN-FROZEN.md` + 官方手册 + 验收判据；证据是否真实可复现；是否超范围/放宽验收。输出 `PASS / FAIL / BLOCKED` + 证据，不重审规划、不打分、不因风格打回。
4. **自驱 + 防卡**：授权范围内不问用户；默认每 **5 分钟**看门狗；无人值守写 `RUNBOOK.md` 并自动续跑；阻塞先自查同工作区（包括其他会话留下的成功证据）；只有外部登录/2FA、付费/额度、凭据交接、对外发布、越权/不可逆、改目标等硬停才找用户。
5. **搬家文档**：跨会话、上下文快满、交接/换机时必须有 `HANDOFF.md`（目标/边界/验收、完成与未完成、下一步唯一动作、现场路径、坑、子代理/schedule 状态、**凭据与登录方式**）。凭据只写账号、登录方法、存放位置、有效性、2FA 本人动作和换机重登；**绝不写密码、token、cookie、私钥或恢复码的实际值**。

## 包含

- **3 个技能（随包交付）**
  - `multiagent-pipeline` — PRW 主流程：红蓝入口、角色、自驱、看门狗、RUNBOOK/RESUME、搬家文档、L0 安全边界、硬停。
  - `prw-decision` — 红蓝规划方法：蓝方方案→红方有证据异议→蓝方回应，直到红方无新成立异议→冻结 `PLAN-FROZEN.md`；不套 PRW。
  - `review` — Review 的一页产物门清单（合并替代旧四份审查规则）。
- **4 个 Agent 预设**
  - `prw-lead`（主会话监督）、`prw-pm`（策划调度）、`prw-wh`（执行）、`prw-review`（产物门）。Lead 可派生 `prw-pm`；PM 可派生 `prw-wh` / `prw-review`。

## 安装与开始

要求：DSH `^0.3.0-rc.4`，Node.js ≥20。

```sh
dsh plugin --profile web add dsh-pjw
```

桌面版在 **Plugins / 插件市场** 安装；也可 `dsh plugin --profile web add dsh-pjw@latest` 更新已装版本。安装后**重启 DSH**，新建会话选 **PRW Lead**（`prw-lead`）：
把任务告诉它 → 它先走红蓝规划 → 红方无新异议冻结 → 再进 PRW 执行。

> PRW 是流程名；npm 包 `dsh-pjw` 0.1.0 已发布，但其中是旧规则。0.2.0 尚未发布（npm 登录过期，需重新登录/2FA），不能把 GitHub 上的新版当作已上架。

## 边界

- 纯预设 + 技能包，无 UI 面板、无 Host 后台进程、无模型/API Key/额度；无运行时依赖、无安装脚本、无遥测、无网络请求。
- 提示词级治理，不是 OS 级安全沙箱；实际权限来自 DSH preset/工具配置。官方手册优先、隐私/凭据不泄露、未授权不付费/不可逆。
- 静态校验（JSON/YAML、引用、pack）已过；**运行时加载/预设改名后的新会话激活尚未验证**，需重启后用新会话确认。
- 旧四份 OpenClaw 审查 skill 与历史复盘在仓库 `docs/archive/`，不随 `skills/` 加载。

## 许可证

MIT，见 [LICENSE](LICENSE)（版权署名保留历史归属 `James and PJW contributors`）。
