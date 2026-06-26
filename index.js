const express = require('express');
const app = express();
app.use(express.json());

// 简单 CORS，方便后续 Obsidian bridge-server 跨域调用
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// ============ /api/upsert ============
app.post('/api/upsert', async (req, res) => {
  try {
    const { user_id, content } = req.body;
    if (!user_id || !content) {
      return res.status(400).json({ error: "缺少 user_id 或 content" });
    }

    // 1. 调硅基流动获取向量
    const embedRes = await fetch("https://api.siliconflow.cn/v1/embeddings", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.SF_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ model: "BAAI/bge-large-zh-v1.5", input: content })
    });
    const embedData = await embedRes.json();
    const embedding = embedData.data[0].embedding;

    // 2. 存入 Supabase
    const sbRes = await fetch(`${process.env.SB_URL}/rest/v1/memories`, {
      method: "POST",
      headers: {
        "apikey": process.env.SB_SERVICE_KEY,
        "Authorization": `Bearer ${process.env.SB_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      },
      body: JSON.stringify({ user_id, content, embedding })
    });
    if (!sbRes.ok) {
      const errText = await sbRes.text();
      throw new Error(`Supabase 写入失败: ${sbRes.status} ${errText}`);
    }

    res.json({ success: true, message: "记忆已存入" });
  } catch (error) {
    console.error('详细错误:', error.cause || error);
res.status(500).json({ error: error.message, cause: error.cause?.code || String(error.cause || '') });

  }
});

// ============ /api/search ============
app.post('/api/search', async (req, res) => {
  try {
    const { user_id, query } = req.body;
    if (!user_id || !query) {
      return res.status(400).json({ error: "缺少 user_id 或 query" });
    }

    // 1. 获取查询向量
    const embedRes = await fetch("https://api.siliconflow.cn/v1/embeddings", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.SF_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ model: "BAAI/bge-large-zh-v1.5", input: query })
    });
    const embedData = await embedRes.json();
    const embedding = embedData.data[0].embedding;

    // 2. 查 Supabase，捞 10 条
    const sbRes = await fetch(`${process.env.SB_URL}/rest/v1/rpc/match_documents`, {
      method: "POST",
      headers: {
        "apikey": process.env.SB_SERVICE_KEY,
        "Authorization": `Bearer ${process.env.SB_SERVICE_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        query_embedding: embedding,
        match_count: 10,
        filter_user_id: user_id
      })
    });
    const matches = await sbRes.json();

    // 3. 结果 <= 3 条，跳过 rerank
    if (!matches || matches.length <= 3) {
      return res.json({ memories: matches || [] });
    }

    // 4. rerank 精排
    const rerankRes = await fetch("https://api.siliconflow.cn/v1/rerank", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.SF_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "BAAI/bge-reranker-v2-m3",
        query: query,
        documents: matches.map(m => m.content)
      })
    });
    const rerankData = await rerankRes.json();

    // 5. 取 top 3
    const top3 = rerankData.results.slice(0, 3)
      .map(item => matches[item.index]).filter(Boolean);

    res.json({ memories: top3 });
  } catch (error) {
    console.error('详细错误:', error.cause || error);
res.status(500).json({ error: error.message, cause: error.cause?.code || String(error.cause || '') });

  }
});

// Zeabur 会注入 PORT 环境变量，必须监听它
const port = process.env.PORT || 8080;
app.listen(port, () => console.log(`Memory API running on port ${port}`));
