# PRW 一张图（简明版）

> 可视化可编辑版：[ONE-PAGE.html](ONE-PAGE.html)（浏览器打开，点右上角「✏️ 开启编辑」，改完导出 HTML）。  
> 完整架构与修改指南：[ARCHITECTURE.md](ARCHITECTURE.md)。

## 一条主线

```text
① 圆桌（定方向，临时）
   Lead 主持 · 蓝方出方向/可行方案 · 红方提有证据的异议 · 任务划分席给任务树
        ↓ 红方提不出新成立异议
② PLAN-FROZEN.md（+ 任务树）→ 蓝红/任务划分席解散
        ↓ 只以冻结案启动
③ PRW 执行（临时）
   Lead 顶层负责
     └─ PM 拆解/方案/代码 → Review 方案门 → PM 实现 → Review 产物门 → WH 执行
            WH 真实反馈只报 Lead；Lead 决策后发 PM 细化；普通问题不重开圆桌
        ↓ 达标
④ Lead 验收 → 交付；完成或放弃即收尾解散
```

## 思维导图

```text
PRW
├─ ① 规划｜圆桌线（临时）
│   ├─ 蓝方：方向 + 可行性 + 证据 + 边界 + 备选路线
│   ├─ 红方：只提新异议；没证据或“我觉得”不算
│   ├─ 任务划分席：任务树；并行优先；串行/脉动写原因
│   └─ 出口：PLAN-FROZEN.md → 临时角色解散
│
├─ ② 执行｜PRW 线（临时）
│   ├─ Lead：目标 / 顶层规划 / 防漂移 / 全过程监控 / 最终验收
│   ├─ PM：任务拆解 / 实施方案 / 代码
│   ├─ Review：方案门 → 产物门（只看是否守住 PLAN-FROZEN）
│   └─ WH：Review PASS 后执行；真实反馈只报 Lead
│
├─ ③ 监控｜看门狗 + 自救
│   ├─ 300 秒只查：空转 / 停转 / 漂移 / 免费模型名单
│   ├─ 有异常才报 Lead；正常静默
│   └─ request timed out：不等用户点“继续”，立即自动拉起（3 次/10 分钟/agent）
│
└─ ④ 支撑｜DSH 插件
    ├─ 看进度：标题栏「PRW 进度」→ 右侧栏，每 5 秒刷新
    ├─ 留痕迹：status.json / PROJECT-LOG.jsonl / REVIEW-RULES.md
    ├─ 选模型：免费 + ≥100B + 工具可用 → smoke/试测 → 五维评分
    ├─ 开关：勾选=免费优先；未勾选=默认模型；实际不是免费 PRW 时关掉
    └─ 反馈：本机生成反馈包；复制完整内容或打开 GitHub Issue（不自动提交）
```

## 只需记住

1. **先圆桌，后 PRW**；冻结后不再重开规划。
2. **两条线都临时，用完即散**；唯一跨线交接是 `PLAN-FROZEN.md`。
3. **Review 两门**：方案门 → 产物门，都 PASS 才让 WH 执行。
4. **WH 真实反馈只报 Lead**；Lead 决策→PM 细化。
5. **300 秒看门狗只报异常**；`request timed out` 立即自动拉起，不等用户。
6. **硬停才找用户**：外部登录/2FA、付费未授权、凭据交接、越权/不可逆、改目标/验收。
7. **进度看侧边栏，日志/Review 规则也在侧边栏**；模型只选免费且 ≥100B、工具可用、试测通过的。

## 改哪里

- 流程/角色规则：`skills/multiagent-pipeline/SKILL.md`、`skills/review/SKILL.md`
- 侧边栏：`client.js`；Host API/自动拉起：`index.js`
- 五维权重：`lib/prw-review.mjs`
- 免费识别/≥100B：`lib/prw-free-models.mjs`；模型评分：`lib/prw-model-capability.mjs`
- 完整文件树/改哪张表：`ARCHITECTURE.md`

---

## 2026-12-27 单入口更新（当前现状）

一个用户入口 `PRW`（唯一 DSH preset `prw-lead`）；内部 PM/Review/WH 由 PRW 角色表 + 运行时在 `agent/created` 装配（职责段 + 继承工具掩码，首轮前生效、冷恢复重装、失败 fail-closed）。派发只用 `prw_delegate`（Host 授权树 lead→pm、pm→review|wh；预保留 childId 的耐久身份；DSH 托管 spawn 本地可续子代理，不传 agentPreset）。等待：中间角色须在所需结果到齐前保持 `wait_agent` 在途，超时/无关输入返回≠完成须续等；parent 通知只在直接父在线/ACTIVE/同树且未 closing 时送达，离线/释放/closing 不保证、不升级/不补发；脚本化 mock 模型实测 fast/timeout 续等通过，不构成任意模型遵从率或通知必达。掩码仅继承面、非安全沙箱。任何日志记录过 prw-pm/prw-review/prw-wh 的会话不可冷恢复（旧日志只读保留），旧 prw-lead 根可恢复。详见 README 同日章节与 docs/MIGRATION-SINGLE-ENTRY.md。
