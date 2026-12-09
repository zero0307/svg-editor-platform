# ADR-0002 CI门槛与公开协作

状态：Accepted  
日期：2026-11-15  
依据：维护者授权配置CI、主分支保护和任务Issues，并在GitHub提示私有仓库需升级套餐后，明确选择公开仓库继续配置。

## 决策

仓库改为公开，main采用PR、至少一位非作者审阅、解决讨论和严格CI检查。GitHub Actions在Ubuntu/Windows与Node22/24四组运行现有验证；固定汇总检查 `CI required` 作为保护门槛，管理员最终同样受保护，不允许force push或删除main。

保留merge commit以保存实验过程，禁用squash和rebase合并，不要求线性历史，也不自动删除全部分支。任务按F/C/B/T/V/D/Q板块创建、保持未分配并写清硬依赖；使用GitHub原生依赖和正文链接表示同一关系。

配置文件、任务定义与真实Issue索引纳入仓库。现有src/test布局保持，目标工作区由单独任务迁移。自动文档检查纳入根check，精确保留原规格缺图例外，防止断链和构建缓存进入提交。

## 实施顺序与验证

先让配置PR通过真实CI与独立审阅，合入后再绑定正式保护，避免引用不存在的检查而锁住所有PR。配置引导结束后不保留管理员免审例外。读取仓库实际设置、required check来源及Issue依赖复核；不把提交JSON文件等同于远程规则已生效。

操作规则见 [GitHub协作配置](../process/github-operations.md)，实际CI运行和PR记录以GitHub为准。公开决定由维护者明确作出，后续不能未经授权更改仓库可见性。
