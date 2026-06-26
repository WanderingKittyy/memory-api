export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const { user_id, content } = await request.json();
    if (!user_id || !content) {
      return new Response(JSON.stringify({ error: "缺少 user_id 或 content" }), {
        status: 400, headers: { 'Content-Type': 'application/json' }
      });
    }
    const embedRes = await fetch("https://api.siliconflow.cn/v1/embeddings", {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.SF_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "BAAI/bge-large-zh-v1.5", input: content })
    });
    const embedData = await embedRes.json();
    const embedding = embedData.data[0].embedding;

    const sbRes = await fetch(`${env.SB_URL}/rest/v1/memories`, {
      method: "POST",
      headers: {
        "apikey": env.SB_SERVICE_KEY,
        "Authorization": `Bearer ${env.SB_SERVICE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      },
      body: JSON.stringify({ user_id, content, embedding })
    });
    if (!sbRes.ok) throw new Error("Supabase 写入失败");
    return new Response(JSON.stringify({ success: true, message: "记忆已存入" }), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500, headers: { 'Content-Type': 'application/json' }
    });
  }
}
