# PRW 事件复盘与优化方向 — 2026-12-23/24「幼儿园」对话迁出包

- 记录时间：2026-12-24 10:04 +08:00（用户 09:37："今天事件记录到pjw里面一下，作为接下来的优化方向"）。
- 性质：**事件记录 + 待评估的优化池，不是已生效的硬规则**；要变成正式条款须由用户裁决后再改 SKILL.md 正文。
- 原始证据：`C:\Users\Administrator\Documents\deepseek-harness\archive-organized\07_kindergarten\.dsh\tasks\2026-12-23-kindergarten-export\`（`approval.md`、`task.md` v3、`reviews\plan-v1..v3.md`、`reviews\result-v1.md`、`artifacts\runner-requests\REQ-01..07.md`、`artifacts\runner-logs\`、`artifacts\checks\check-report.json`、`artifacts\runner-logs\DELIVER-01.md`）。
- 相关半成品事实：本机 profile 临时挂载的 WH 加固 bundle 为 `@local/dsh-prw-wh-sandbox-temp` 与 `@local/dsh-wh-tool-allowlist`（在 `~/.dsh/profiles/desktop/package.json` 的 `dsh.profile.bundles` / `dependencies` 可只读核对）；不能假设它们会自动消失。

## 1. 结果（先看）

- **PASS（L2 无条件）**：plan-v3 PASS 93.0；result-v1 PASS 87.85（方向 96 / 可行性 92，真阻塞 0，防漂移六类通过）；`check-report.json` 32/32 PASS、`CHECKS OK`（REQ-07 exit 0）。
- 内容：工作区「幼儿园」账本 **30/30 条**顶层对话（29 条历史 + 本次打包会话），**1,731 events**；30 份原始 `session.v4.jsonl.zstd` 逐字节冻结 + 30 份规范化 JSONL + manifest + README + `restore.mjs`。冻结时刻 **2026-12-23T14:17:08.359Z**；当时打包会话 694,922 B / 737 events，之后继续增长未入包并已披露。
- 4 个历史附件对象缺失（仅 `f0cf0b80-…` seq 30/36/42/73），在 manifest/README/桌面说明中如实列明，未伪造。
- 桌面最终交付（用户明确指定位置）：
  - `C:\Users\Administrator\Desktop\kindergarten-export-2026-12-23.zip` — 4,788,467 B，SHA-256 `56da502005631a8973455521cf0d5287ff13fbe3cc2369447193b56a15316b1b`
  - `C:\Users\Administrator\Desktop\幼儿园对话迁出包-使用说明.md` — 2,940 B，SHA-256 `b65399d3beafa5a268b8e281667fe1b4df34bb5b849bc5bc5b55aafedfd7164e`
- 已知限制：真实目标 DSH 启动后的界面/标题重建未实测（README/说明已写停 DSH→还原→重启验证）；隔离还原/幂等/冲突/停机闸门/损坏账本等 A5 a–k 在隔离目录全过。

## 2. 时间线（+08:00）

- 12-23 21:17 用户提出「将本工作区内的对话全部打包，我要挪到另外一个dsh中」；21:25:52 用户签字「同意，文件请放到桌面上」。
- 21:26 PM（`prw-pm`，opencode-go `deepseek-v4.1-flash` high）开工，写 `task.md` v1 → **plan-v1 21:34 FAIL**（3 个真阻塞：B1 header 主键应是 `id` 不是 `sessionId`；B2 还原前必须停目标 DSH；B3 同 workspace id 冲突未定义）→ v2 → **plan-v2 21:38 PASS**。
- 21:43 旧 WH 回报 **BLOCKED**：当晚早先的 WH 安全加固把 `prw-wh` 限为 8 个纯文本工具（apply_patch/edit/glob/grep/read/skill/todo_write/write）；无 shell/terminal；`cua_run_code` 执行期返回 `WH_TOOL_DENIED:cua_run_code`；WH 只能写文本，写不了二进制 raw/ZIP，且不能写桌面。PM 如实停报并写 `RESUME.md`。
- 21:53:28 用户在一道选项卡中选择 **A**：不改全局配置，授权 **Lead 当确定性执行器**（写入 `approval.md` 追加授权）；task.md 升 **v3**（21:55，§10 runner 协议）→ **plan-v3 21:57 无条件 PASS 93.0** → 新 WH `wh-kg-v3` 按 v3 继续。
- 22:03–22:43 共 7 个 REQ：
  - `REQ-01` 22:05 exit 3：只读探针把工作区目录编码选成 `…-07-kindergarten--`（把下划线也换了），实际是 `…-07_kindergarten--` → 30 条全 MISSING。
  - `REQ-02` 22:08 exit 0：按实际目录 + 30 id 命中，30/30 读到。
  - `REQ-03` 22:17 exit 2：先冻结 30 份 raw（1,074,621 B），随后 build 报 `frozen event/line count mismatch`——`frozen-meta.json` 把 `lines`/`events` 存成数组（Object[]），而 build 脚本用数字比较；meta 因此 9,026,640 B。
  - `REQ-04` 22:20 exit 0：归一化 meta 为数值（63,439 B）、不重冻 raw，interim ZIP 4,751,629 B / 62 entries / `5a40f1b8…a6076`。
  - `REQ-05`：先补 README、`restore.mjs`；22:29 首次用子 PowerShell 包装两条命令**假成功**（exit 0 但 stdout 空、dist 未更新）；把该次日志保留为 `REQ-05.attempt1-empty.*`；22:30 改用 .NET 逐条等待式执行：语法检查 exit 0（82ms），最终构建 exit 0 → final ZIP 4,788,256 B / 64 entries / `fa29d738…d086ce`。
  - `REQ-06` 22:39 exit 1：syntax 0、rebuild 0（新 `restore.mjs` 28,047 B，ZIP 4,788,467 B / `56da5020…6b1b`）、check 31/32：唯一 FAIL 是检查脚本自己把断言写反 `if (!('sessionId' in header)) perErrors.push(...unexpected…)`。
  - `REQ-07` 22:42 exit 0：只改检查脚本为 `if ('sessionId' in header)` 后重跑，**32/32 PASS，CHECKS OK**（最终 ZIP 不变）。
- 22:27 用户反馈「这种任务这么慢就有点说不过去了，走标准流程就好了吧」；Lead 向 PM 传达压缩收尾（合批 REQ、勿为非阻塞小问题返工）。
- 12-24 09:26:23 `DELIVER-01`：Lead 按用户授权以 `danger-full-access` 把 dist 两个最终文件逐字节复制到桌面（目标原先不存在，无覆盖），读回大小/SHA-256 一致；回执 `artifacts\runner-logs\DELIVER-01.md`。09:27–09:36 新 Review 做 result 审查，给出无条件 PASS；09:37 左右 PM 最终报告。
- 跨夜：构建/自检证据 22:03:56–22:42:30，桌面交付次日 09:26:23，跨夜约 10 小时 43 分；task.md v3、approval 追加授权与 pass 版本未变，跨夜不失效。`RESUME.md` 是旧 BLOCKED 时点的续跑卡，不代表最终状态。

## 3. 根因与代价

1. **执行环境与角色配置脱节（主因）**：当晚早先为别的任务做的 WH 安全加固让 `prw-wh` 变成纯文本只读/写文件工具；而派工申请与 plan-v2 都按“WH 能 shell 构建”写。直到 plan PASS 后 WH 才报告无执行能力 → 停报 BLOCKED → 向用户请示改通道 → task v3 重新过方案门 + 另开新 WH。至少损失了一整轮门/往返。
2. **REQ 往返偏多**：WH 的脚本错误（目录编码、meta 计数类型、检查断言方向）每次都要 WH 文本改 → PM 转 → Lead 执行 → 回传 → 再读日志；虽然每次执行本身 <4s，但每轮 LLM 生成/转发耗时。合批能省不少。
3. **Windows runner 假成功坑**：在 Windows PowerShell 5.1 的**子** PowerShell 里用 `& '...DeepSeek Harness.exe' script.mjs`，GUI 子系统 exe 可能不被等待，命令立刻返回、`$LASTEXITCODE=0`、stdout 空、产物没更新。Lead 靠核对 dist 的 mtime/hash 才发现，已把空跑记成 attempt1，而不是成功。`.ps1` 还被执行策略（未签名）拦过一次 → 改用 scriptblock/`-ExecutionPolicy Bypass` 等价方式。
4. **L2 双门的收益是真实的**：plan-v1 的 3 个 blocker（header `id` 字段、停 DSH 前提、冲突语义）与 result 的独立核验确实拦住了会坏数据的方案；不能因为慢就简单说“门没用”。但用户感知是 1 个简单打包做了很久（约 1.5 小时活跃工作 + 10.7 小时挂起），说明存在可压缩的开销。
5. **跨夜挂起**：22:43 到次日 09:26 之间 API/会话被暂停（非模型失败）；交付跨到次日。恢复后我们重验桌面两文件哈希仍一致，Review 报告如实记录 10h43m 时间跨度。

## 4. 优化池（待评估；不自动生效）

1. **派工前先做工具/执行通道预检（最高优先）**：Lead 在写派工申请前只读看当前 profile 的 bundle/覆盖（例如 `~/.dsh/profiles/desktop/package.json` + 覆盖 YAML），确认 `prw-wh` 实际可用工具（有无 shell/pwsh、能否写二进制、能否写工作区外）；申请里直接写明本任务的执行通道：正常 WH / 受限 WH + Lead 确定性 runner / 其他。若出现 BLOCKED 才补签，至少要重过方案门。
2. **把「Lead 确定性 runner」正式化成模板**（本任务已验证）：适用触发条件（WH 无 shell/不能写二进制或桌面）、需用户签字并追加 `approval.md`、`task.md` 增 v3 协议：WH 只写脚本/请求（`artifacts/runner-requests/REQ-NN.md` 含脚本绝对路径/精确命令/cwd/允许读写范围/期望输出/日志落点）；PM 审范围后转发；Lead 用 .NET `ProcessStartInfo` 原样执行：设 `ELECTRON_RUN_AS_NODE=1`、stdout/stderr 分开原始落盘、记录真实 exitCode/时间/命令、超时 kill；`artifacts/runner-logs/REQ-NN.{stdout.txt,stderr.txt,exit.json}`；声明失败/空跑也落盘（如 attempt 名）不回填成功；只读源、不改全局配置；最后用户授权下由 Lead 送桌面并写 DELIVER 回执。
3. **Windows runner 可靠执行要点进模板**：不要依赖子 PowerShell 的 `&` 等 GUI 子系统 exe；用 .NET Process（`WaitForExit` + 异步读 stdout/stderr + `UseShellExecute=false`）或 `| Out-String`；如果结果不等待，核对产物 mtime/size/hash 再下结论；`.ps1` 未签名被执行策略拦时用 scriptblock 或 `-ExecutionPolicy Bypass`；`--check` 等参数通过真正的 `ProcessStartInfo.Arguments` 传递；`ELECTRON_RUN_AS_NODE=1` 必须传给子进程。
4. **小步合批、减少往返**：同一阶段可合并的「syntax check → build → check/隔离还原」放到 1–2 个 REQ；WH 一次把能自测的检查一起落盘；不要每个小步骤都 PM→Lead→WH 一轮；有错先 batch 改再请求，避免无修改重复同一失败 REQ。
5. **在 task.md 附「本机易错事实清单」**：真实 session header 主键是 `id`，没有 `sessionId`；workspace 会话目录按实际枚举匹配（保留 `07_kindergarten` 下划线）；zstd 是独立帧串联、首帧单行 header、后续帧追加；`frozen-meta` 的 lines/events 等要存数值（count），不要存数组；check 断言写成正向并做自测/对照；脚本 stdout 首行打印自身 bytes/sha 便于确认跑的版本。
6. **低风险、只读源、产物仅新建的数据搬运/打包类任务：预置轻量标准模板**（回应“走标准流程就好了吧”）：draft 清单 → 冻结/快照 → 规范 JSONL/Manifest → ZIP → 自检+隔离还原 → 桌面交付；可参考本任务 `task.md` v3/checks 直接复用。是否降到 L1/economy 档由用户/`review-scoring` 决定，**不得私自降级**；完整性、缺失披露、独立校验不能省。
7. **暂停/跨夜恢复**：恢复时重验源/目标哈希与阶段状态，不把挂起当模型失败；时间跨度如实写进 review；`RESUME.md` 过时要在收尾时更新或注明；不因为签字隔夜而重来已通过阶段。
8. **沟通与时效**：普通进展不做无谓播报；用户明显嫌慢时，Lead 应立即压缩后续（合批、停非必要文档轮次、缩短报告）；同时在申请阶段就选最短可验收路径，避免“流程完备但用户等太久”。

