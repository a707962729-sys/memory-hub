// 记忆枢纽 - 协调者智能记忆系统

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// 数据库路径
const DB_PATH = process.env.MEMORY_HUB_DB || 
  path.join(process.env.HOME || process.env.USERPROFILE, '.openclaw', 'workspace-coordinator', 'memory-hub', 'memory.db');

// 初始化数据库
function initDb() {
  const dbDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  
  const db = new Database(DB_PATH);
  
  // 创建表
  db.exec(`
    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      rule TEXT NOT NULL,
      priority INTEGER DEFAULT 1,
      examples TEXT,
      source TEXT DEFAULT 'user',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE TABLE IF NOT EXISTS corrections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      error_type TEXT,
      error_desc TEXT,
      correct_action TEXT,
      prevention_check TEXT,
      related_rule_id INTEGER,
      occurrence_count INTEGER DEFAULT 1,
      last_occurred_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (related_rule_id) REFERENCES rules(id)
    );
    
    CREATE TABLE IF NOT EXISTS content (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      content_type TEXT NOT NULL,
      title TEXT,
      content TEXT NOT NULL,
      tags TEXT,
      importance INTEGER DEFAULT 1,
      related_rule_ids TEXT,
      source_session TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE TABLE IF NOT EXISTS daily_summary (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date DATE NOT NULL UNIQUE,
      summary TEXT,
      key_decisions TEXT,
      tasks_completed TEXT,
      mistakes_made TEXT,
      user_preferences TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    CREATE TABLE IF NOT EXISTS user_preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      preference_key TEXT NOT NULL UNIQUE,
      preference_value TEXT,
      context TEXT,
      confirmed INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);
  
  // 初始化内置规则
  const existingRules = db.prepare('SELECT COUNT(*) as count FROM rules').get();
  if (existingRules.count === 0) {
    const insertRule = db.prepare('INSERT INTO rules (category, rule, priority, source) VALUES (?, ?, ?, ?)');
    insertRule.run('dispatch', '收到开发任务必须派给dev-team专职Agent，不能派给subagent', 5, 'system');
    insertRule.run('dispatch', '只调度不执行，特殊情况用户明确说"你直接来"才破例', 5, 'system');
    insertRule.run('communication', '有话直说，有问题说问题，没结果说结果', 3, 'system');
    insertRule.run('technical', '使用 subagent 执行工具，不要自己调用 exec 等', 4, 'system');
  }
  
  return db;
}

let db = null;

// 工具定义
const tools = {
  // 查询规则
  query_rules: {
    description: '查询规则表，支持分类和优先级筛选',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', enum: ['dispatch', 'communication', 'technical', 'forbidden'] },
        min_priority: { type: 'number' }
      }
    },
    handler: async ({ category, min_priority }) => {
      db = db || initDb();
      let sql = 'SELECT * FROM rules WHERE 1=1';
      const params = [];
      if (category) { sql += ' AND category = ?'; params.push(category); }
      if (min_priority) { sql += ' AND priority >= ?'; params.push(min_priority); }
      sql += ' ORDER BY priority DESC';
      return db.prepare(sql).all(...params);
    }
  },
  
  // 添加规则
  add_rule: {
    description: '添加新规则',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string' },
        rule: { type: 'string' },
        priority: { type: 'number', default: 1 },
        examples: { type: 'array', items: { type: 'string' } }
      },
      required: ['category', 'rule']
    },
    handler: async ({ category, rule, priority = 1, examples }) => {
      db = db || initDb();
      const stmt = db.prepare('INSERT INTO rules (category, rule, priority, examples) VALUES (?, ?, ?, ?)');
      const result = stmt.run(category, rule, priority, JSON.stringify(examples || []));
      return { id: result.lastInsertRowid, success: true };
    }
  },
  
  // 记录纠错
  record_correction: {
    description: '记录犯错及正确做法',
    parameters: {
      type: 'object',
      properties: {
        error_type: { type: 'string' },
        error_desc: { type: 'string' },
        correct_action: { type: 'string' },
        prevention_check: { type: 'string' },
        related_rule_id: { type: 'number' }
      },
      required: ['error_type', 'error_desc', 'correct_action']
    },
    handler: async ({ error_type, error_desc, correct_action, prevention_check, related_rule_id }) => {
      db = db || initDb();
      
      // 检查是否已存在类似错误
      const existing = db.prepare('SELECT * FROM corrections WHERE error_desc = ?').get(error_desc);
      if (existing) {
        db.prepare('UPDATE corrections SET occurrence_count = occurrence_count + 1, last_occurred_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(existing.id);
        return { id: existing.id, updated: true, occurrence_count: existing.occurrence_count + 1 };
      }
      
      const stmt = db.prepare('INSERT INTO corrections (error_type, error_desc, correct_action, prevention_check, related_rule_id) VALUES (?, ?, ?, ?, ?)');
      const result = stmt.run(error_type, error_desc, correct_action, prevention_check, related_rule_id || null);
      return { id: result.lastInsertRowid, success: true };
    }
  },
  
  // 行动前检查
  check_before_action: {
    description: '行动前检查，返回可能触发的规则和历史纠错',
    parameters: {
      type: 'object',
      properties: {
        action_type: { type: 'string', enum: ['dispatch', 'code', 'config', 'communication'] }
      },
      required: ['action_type']
    },
    handler: async ({ action_type }) => {
      db = db || initDb();
      
      // 映射 action_type 到 category
      const categoryMap = {
        dispatch: 'dispatch',
        code: 'technical',
        config: 'technical',
        communication: 'communication'
      };
      
      const category = categoryMap[action_type] || 'technical';
      
      // 获取相关规则
      const rules = db.prepare('SELECT * FROM rules WHERE category = ? AND priority >= 3 ORDER BY priority DESC').all(category);
      
      // 获取相关纠错
      const corrections = db.prepare('SELECT * FROM corrections WHERE error_type = ? ORDER BY occurrence_count DESC LIMIT 5').all(action_type);
      
      return { rules, corrections, warning: corrections.length > 0 ? `该类型历史上已有 ${corrections.length} 次错误记录` : null };
    }
  },
  
  // 添加记忆
  add_memory: {
    description: '添加记忆内容',
    parameters: {
      type: 'object',
      properties: {
        content_type: { type: 'string', enum: ['daily', 'long_term', 'decision', 'preference'] },
        title: { type: 'string' },
        content: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        importance: { type: 'number', minimum: 1, maximum: 5 }
      },
      required: ['content_type', 'content']
    },
    handler: async ({ content_type, title, content, tags, importance = 1 }) => {
      db = db || initDb();
      const stmt = db.prepare('INSERT INTO content (content_type, title, content, tags, importance) VALUES (?, ?, ?, ?, ?)');
      const result = stmt.run(content_type, title || null, content, JSON.stringify(tags || []), importance);
      return { id: result.lastInsertRowid, success: true };
    }
  },
  
  // 获取记忆
  get_memory: {
    description: '查询记忆内容',
    parameters: {
      type: 'object',
      properties: {
        content_type: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        min_importance: { type: 'number' },
        limit: { type: 'number', default: 20 }
      }
    },
    handler: async ({ content_type, tags, min_importance, limit = 20 }) => {
      db = db || initDb();
      let sql = 'SELECT * FROM content WHERE 1=1';
      const params = [];
      if (content_type) { sql += ' AND content_type = ?'; params.push(content_type); }
      if (min_importance) { sql += ' AND importance >= ?'; params.push(min_importance); }
      sql += ' ORDER BY importance DESC, created_at DESC LIMIT ?';
      params.push(limit);
      return db.prepare(sql).all(...params);
    }
  },
  
  // 获取纠错记录
  get_corrections: {
    description: '获取纠错记录',
    parameters: {
      type: 'object',
      properties: {
        error_type: { type: 'string' },
        sort_by: { type: 'string', enum: ['occurrence', 'recent'] },
        limit: { type: 'number', default: 10 }
      }
    },
    handler: async ({ error_type, sort_by = 'occurrence', limit = 10 }) => {
      db = db || initDb();
      let sql = 'SELECT * FROM corrections WHERE 1=1';
      const params = [];
      if (error_type) { sql += ' AND error_type = ?'; params.push(error_type); }
      sql += sort_by === 'occurrence' 
        ? ' ORDER BY occurrence_count DESC' 
        : ' ORDER BY last_occurred_at DESC';
      sql += ' LIMIT ?';
      params.push(limit);
      return db.prepare(sql).all(...params);
    }
  },
  
  // 从文件导入
  import_from_files: {
    description: '从现有 memory 文件导入数据',
    parameters: {
      type: 'object',
      properties: {
        memory_file: { type: 'string' },
        type: { type: 'string', enum: ['daily', 'long_term'] }
      },
      required: ['memory_file', 'type']
    },
    handler: async ({ memory_file, type }) => {
      if (!fs.existsSync(memory_file)) {
        return { error: '文件不存在' };
      }
      
      const content = fs.readFileSync(memory_file, 'utf-8');
      db = db || initDb();
      
      const stmt = db.prepare('INSERT INTO content (content_type, title, content, importance) VALUES (?, ?, ?, ?)');
      const result = stmt.run(type, path.basename(memory_file), content, type === 'long_term' ? 4 : 1);
      
      return { imported: true, id: result.lastInsertRowid };
    }
  }
};

// 注册工具
module.exports = { tools, initDb };