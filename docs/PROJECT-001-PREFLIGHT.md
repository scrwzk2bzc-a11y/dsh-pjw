# 项目 001：PRW 上实机前校验器（Preflight）

这是项目推进自动化插件的第一个 dogfood 项目：**把“实机之前的规则”落成可执行代码，全部通过后才允许上实机。**

## 范围（初始）
- `lib/prw-review.mjs`：原 review-scoring 五维权重/扣分/放行线的确定性实现。
- `lib/prw-task-split.mjs`：任务划分席输出的确定性检查——支持嵌套任务树；优先并行；非并行必须给 `modeReason`；检查依赖、并行写冲突、**叶节点规模不得超过免费模型已验证最大规模**。
- `bin/prw-preflight.mjs`：`review` / `task-split` / `project` 三命令校验，退出码 0/1/2。
- `test/`：上述规则的单元测试；全部通过才可进入实机。
- `templates/`：review 与 task-split 的填写样例。

## 尚未做（实机前还要补）
- 免费模型目录扫描器与 `MODEL-SELECTION.md` 生成器（需要真实 provider 目录/鉴权）；
- 任务目录/看门狗/schedule 创建器（需要宿主运行态 API）；
- 全流程端到端 sandbox（先通过 preflight，再另行立项）。

## 运行

```sh
node --test test/*.test.mjs
node bin/prw-preflight.mjs review templates/review-L2.example.json
node bin/prw-preflight.mjs task-split templates/task-split.example.json
```

所有校验只读、无网络、无模型调用，可完全离线跑。
