# 单入口迁移说明（PRW 4 → 1）

## 发生了什么

- DSH 全局 `agentPresets` 名册中只保留 **一个** PRW 预设：`prw-lead`（显示名 `PRW`）。
- `prw-pm`、`prw-review`、`prw-wh` 的 `@deepseek-ai/dsh-agent-preset` 注册与 `subagent` 的 `agent_preset` 枚举已删除；它们是 PRW 内部角色 id（`pm`/`review`/`wh`），只存在于 `lib/prw-roles/*.mjs` + `lib/prw-role-table.mjs`，由运行时在 `agent/created` 装配。
- 内部角色经唯一 PRW 工具 `prw_delegate({role, task, label?})` 派发；子代理仍是 DSH 托管本地可续子代理（`provider: spawn`、不传 `agentPreset`、预保留 childId）。没有 hidden preset，也没有 UI 过滤替代方案。

## 已知迁移代价（如实告知）

- **任何会话日志记录过 `prw-pm`、`prw-review` 或 `prw-wh` 的会话，下一次冷恢复会因 preset 缺失/不可解析而被拒**。这包括：
  - 旧任务里的内部角色子会话（PM/Review/WH 子代理日志记录的 preset 是这三个 id 之一）；
  - 用户历史上手动选择 `PRW PM`/`PRW Review`/`PRW WH` 模式创建的**根会话**。
- 这不是删除文本：旧会话日志/证据文件仍在磁盘上、仍只读可查；不能冷恢复 ≠ 数据丢失。
- **旧 `prw-lead` 根会话仍可恢复**：恢复时运行时按根身份重新装配 `lead` 角色段与工具掩码（不写旧 preset 的假兼容层）。
- **回滚警示（如实告知）**：旧版本插件（git 基线 `89dffce` 及之前）重新装回只恢复旧的四个全局 preset 定义；旧版**没有** PRW 角色运行时、**不读取** `$DSH_HOME/prw/role-identities.json`，也**不会**给新版本产生的子代理重装 `pm/review/wh` 角色段或工具掩码。新版本子会话的 DSH preset **记录为 `prw-lead`**（`origin: subagent`、`parentSession` 指向直接父）；内部角色 `pm/review/wh` 只存在独立角色身份存储与 PRW 运行时里，不在 DSH preset 字段中。旧版看到 `prw-lead` 存在，可能不会按新语义拒绝，而是以**无角色约束的旧 `prw-lead` 组合**恢复它——这是回滚的已知风险，不是兼容保证。**不要把新版本产生的子会话（尤其内部角色子会话）交给旧版恢复**；确需回滚请先在隔离环境验证/清理，并在旧版中新建会话。回滚只影响之后新启动的进程，不能恢复旧版本未曾记录的日志字段；升级/回滚切换点避开正在运行的 PRW 任务。

## 升级前检查 / 步骤（由安装者执行，本仓库不自动改 profile）

1. 确认没有正在运行的 PRW 任务；保存需要在旧模式继续的会话收尾。
2. 安装新版本 `dsh-pjw`（保持 `prw-lead` id 不变）。
3. 重启 DSH 新会话，模式列表应只剩 `PRW`。`prw-pm`/`prw-review`/`prw-wh` 不再出现。
4. 如必须回滚：切回旧版包并重启；旧版不读 PRW 角色身份存储、不装配 `pm/review/wh` 角色掩码/职责段；新版本子会话的 DSH preset 记录仍是 `prw-lead`，旧版可能以无角色约束的旧 `prw-lead` 组合恢复它们。**不要用旧版恢复新版本产生的子会话**（先在隔离环境验证/清理，旧版新建会话）；回滚不是无损降级。

## 运行期已知边界

- **通知（R4/N2）**：`parent` 完成通知仅在子结算时直接父仍在线、fiber ACTIVE、同树且未进入 closing 时有 DSH 投递路径；离线/已释放/非同树/closing 不保证，无排队、无持久化、无重试、无向根/祖先升级、无恢复后补发。处于 closing 的直接父即使 fiber 仍 ACTIVE，DSH 也只 `inject` 不唤醒（源码边界）。负向对照实测：PM 不等待即结束被释放后，WH 的完成通知静默丢失且根 Lead 从未收到。
- **中间角色等待（U9 / 路线 (a)）**：唯一机制是角色硬规则 + 掩码保留 `wait_agent`；一次 `wait_agent` 返回（超时/无关输入）不等于子完成，未到齐须再次等待，不得派完即结束轮次。实测证据来自真实 DSH 0.3.0-rc.4 运行时 + 隔离 mock LLM 的**脚本化模型**（fast 与 timeout 续等均送达并消费）；它不证明任意真实模型都会遵从角色规则，也不构成“通知必达”。若 (a) 在真实使用中不可靠，只能由 Lead 显式决定采纳 (b) PRW 持久中继（新增机制/承诺，需范围确认）或转路线 A；本版本未实现 (b)，不把离线重投/根升级写成已有能力。
- **工具掩码（R3）**：`agent.ctx.tools.restrict({allow})` 只保证被掩的**继承**工具 schema/条目不可见、直接调用在派发前被拒；scope 自身注册/inclusion、独立注册的提示文本、skill 目录、PTC `run_code` transport 不在承诺内（PRW 默认 native 根，未启用 PTC）。它是角色约束，不是安全沙箱。
- **N1 单 preset 工具面**：取旧四角色工具真并集（含旧 Lead 缺的 `tool-document`，保留 `tool-subagent-control` 的 `wait_agent/list_agents/send_message`；`interrupt_agent` 因当前 `interrupt:false` 不提供）；旧 `subagent`/`agent_preset` 工具由 `prw_delegate` 取代，不属于保留并集。`tool-document` 是 DSH per-Agent provider：`document_*` 在 office skill 激活/历史 header 声明后才出现在 Agent 的 schema；PRW 运行时用 DSH `tools.restrict({allow})` 自身校验继承面，将这类已注册但按 Agent 延后激活的工具预置入 allow（`providerGated`），不因首轮不可见而判缺；必需工具真缺失时装配 fail-closed。`$DSH_HOME/prw/role-identities.json` 是运行期角色身份状态文件（非凭据、非会话文本），可经 `PRW_ROLE_STORE` 重定向。**未端到端实测**：没有实际加载 office skill 后再请求确认 `document_*` 进入 PM/Review/WH 的真实 schema 或被调用；当前证据是 DSH `tools.restrict` 接受该继承注册（`providerGated`）与 DSH 源码机制。
- **测试注入**：主机插件 `config.roleFaults` / `config.roleDebug` 仅供隔离测试注入装配故障或读取只读审计；发布配置不设置它们。
