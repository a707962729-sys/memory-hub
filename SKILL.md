# 记忆枢纽 (memory-hub)

**skill name:** memory-hub  
**description:** 协调者的智能记忆系统，包含规则引擎、纠错追踪、长期记忆管理。替代传统文件记忆，使用 SQLite 数据库存储规则、纠错和记忆，支持行动前自动检查。  
**version:** 1.0.0  
**trigger:** 记忆系统、记忆、规则、纠错、犯错、检查规则

---

## 功能

### 1. 规则引擎 (Rule Engine)
- 每次行动前检查规则表
- 自动验证操作是否违规
- 支持优先级排序和分类查询

### 2. 纠错追踪 (Correction Tracking)
- 记录每次犯错及正确做法
- 统计错误发生次数
- 生成预防检查清单

### 3. 记忆管理 (Memory Management)
- 日常记忆：每日会话摘要
- 长期记忆：重要决策、偏好、教训
- 用户偏好：动态更新的用户设置

### 4. 自动摘要 (Auto Summary)
- 每日结束自动生成摘要
- 重要决策自动标记
- 纠错自动提升权重

---

## 工具

### query_rules
查询规则表，支持分类和优先级筛选。

**参数：**
- category?: "dispatch" | "communication" | "technical" | "forbidden"
- min_priority?: number

### add_rule
添加新规则。

**参数：**
- category: string
- rule: string
- priority?: number (default 1)
- examples?: string[]

### record_correction
记录犯错及正确做法。

**参数：**
- error_type: "dispatch" | "communication" | "technical" | "other"
- error_desc: string
- correct_action: string
- prevention_check: string
- related_rule_id?: number

### check_before_action
行动前检查，返回可能触发的规则和历史纠错。

**参数：**
- action_type: "dispatch" | "code" | "config" | "communication"

### add_memory
添加记忆内容。

**参数：**
- content_type: "daily" | "long_term" | "decision" | "preference"
- title: string
- content: string
- tags?: string[]
- importance?: number (1-5)

### get_memory
查询记忆内容。

**参数：**
- content_type?: string
- tags?: string[]
- min_importance?: number
- limit?: number

### get_corrections
获取纠错记录。

**参数：**
- error_type?: string
- sort_by?: "occurrence" | "recent"
- limit?: number

---

## 数据库位置

`~/.openclaw/workspace-coordinator/memory-hub/memory.db`

---

## 使用流程

### 收到任务时
1. 调用 check_before_action
2. 根据返回的 rules 检查是否违规
3. 根据 corrections 检查历史错误
4. 执行任务

### 完成任务后
1. 调用 add_memory 记录要点
2. 如果有重要决策，标记 importance=5

### 犯错了
1. 调用 record_correction 记录错误
2. 自动更新 rules 表的 updated_at
3. 下次类似任务会优先检查

---

## 内置规则

| category | rule | priority |
|-----------|------|----------|
| dispatch | 收到开发任务必须派给dev-team专职Agent，不能派给subagent | 5 |
| dispatch | 只调度不执行，特殊情况用户明确说"你直接来"才破例 | 5 |
| communication | 有话直说，有问题说问题，没结果说结果 | 3 |
| technical | 使用 subagent 执行工具，不要自己调用 exec 等 | 4 |