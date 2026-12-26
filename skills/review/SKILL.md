---
name: review
description: "Review 只做 PRW 的产物门：按 PLAN-FROZEN、验收判据和官方手册判断产物是否可验收，输出 PASS/FAIL/BLOCKED。"
---

# Review（产物门）

Review 只做 PRW 的**产物门**：不审方案、不改产物或规划。

- **依据**：产物、`PLAN-FROZEN.md`、验收判据、官方手册（有则用）。
- **判定**：产物满足依据且证据可复现 → `PASS`；有真阻断并给出路径/行号/证据 → `FAIL`；缺关键证据、事实冲突或安全红线是否触碰不明 → `BLOCKED`。没跑过不写 PASS。
- **安全红线**：越权、泄密、未授权付费或不可逆等不得 PASS；是否触线证据不明判 `BLOCKED`，不猜安全。
- 官方手册明确允许的做法，或仅属风格/“可以更好”的意见，不阻断。

修复/换路不在 Review 职责内：由 `multiagent-pipeline` 的 PRW 主规则流转。
