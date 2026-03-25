# openclaw-memory-hub

协调者的智能记忆系统插件 for OpenClaw。

## 功能

- **规则引擎**：每次行动前检查规则表，自动验证操作是否违规
- **纠错追踪**：记录每次犯错及正确做法，统计错误发生次数
- **记忆管理**：日常记忆、长期记忆、重要决策、用户偏好
- **行动前检查**：自动检查相关规则和历史纠错

## 安装

```bash
cd ~/.openclaw/skills
git clone https://github.com/你的用户名/openclaw-memory-hub.git
openclaw gateway restart
```

或手动复制到 skills 目录：

```bash
cp -r openclaw-memory-hub ~/.npm-global/lib/node_modules/openclaw/skills/
openclaw gateway restart
```

## 配置

数据库位置：`~/.openclaw/workspace-coordinator/memory-hub/memory.db`

可通过环境变量自定义：
```bash
export MEMORY_HUB_DB=/path/to/your/database.db
```

## 内置示例规则

| category | rule | priority |
|-----------|------|----------|
| dispatch | 收到开发任务必须派给专职Agent，不能派给subagent | 5 |
| dispatch | 只调度不执行 | 5 |
| communication | 有话直说 | 3 |
| technical | 使用 subagent 执行工具 | 4 |

## 使用

安装后会自动注册以下工具：

- `query_rules` - 查询规则表
- `add_rule` - 添加新规则
- `record_correction` - 记录犯错
- `check_before_action` - 行动前检查
- `add_memory` - 添加记忆
- `get_memory` - 查询记忆
- `get_corrections` - 获取纠错记录

## 贡献

欢迎提交 PR！

## 许可证

MIT