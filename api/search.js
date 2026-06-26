export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const { user_id, query } = await request.json();
    if (!user_id || !query) {
      return new Response(JSON.stringify({ error: "缺少 user_id 或 query" }), {
        status: 400, headers: { 'Content-Type': 'application/json' }
      });
    }
    const embedRes = await fetch("https://api.siliconflow.cn/v1/embeddings", {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.SF_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "BAAI/bge-large-zh-v1.5", input: query })
    });
    const embedData = await embedRes.json();
    const embedding = embedData.data[0].embedding;

    const sbRes = await fetch(`${env.SB_URL}/rest/v1/rpc/match_documents`, {
      method: "POST",
      headers: {
        "apikey": env.SB_SERVICE_KEY,
        "Authorization": `Bearer ${env.SB_SERVICE_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        query_embedding: embedding,
        match_count: 10,
        filter_user_id: user_id
      })
    });
    const matches = await sbRes.json();

    if (!matches || matches.length <= 3) {
      return new Response(JSON.stringify({ memories: matches || [] }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    const rerankRes = await fetch("https://api.siliconflow.cn/v1/rerank", {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.SF_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "BAAI/bge-reranker-v2-m3",
        query: query,
        documents: matches.map(m => m.content)
      })
    });
    const rerankData = await rerankRes.json();
    const top3 = rerankData.results.slice(0, 3)
      .map(item => matches[item.index]).filter(Boolean);

    return new Response(JSON.stringify({ memories: top3 }), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500, headers: { 'Content-Type': 'application/json' }
    });
  }
}
