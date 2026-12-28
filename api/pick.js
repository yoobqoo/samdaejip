// samdae.zip/@아이디 → 앱 화면(index.html)에 그 사람의 제목·공유 미리보기를 넣어 응답 (vercel.json rewrites)
const fs = require('fs'), path = require('path');
const API = 'https://btrbzwbzljuejwtqkzho.supabase.co/rest/v1/rpc/get_public_profile';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0cmJ6d2J6bGp1ZWp3dHFremhvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc1NTU5MDIsImV4cCI6MjEwMzEzMTkwMn0.f34uxPemdGSKjHUoc1G4ibEo7tXMQUzGG0ykpx0NgiQ'; // 공개(anon) 키
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

module.exports = async (req, res) => {
  const handle = String((req.query && req.query.handle) || '').toLowerCase();
  let html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8'), data = null, failed = false;
  if (/^[a-z0-9][a-z0-9._]{1,18}[a-z0-9_]$/.test(handle)) {
    try {
      const r = await fetch(API, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_handle: handle }), signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error('supabase ' + r.status);
      data = await r.json();
    } catch (e) { console.error('[pick]', e.message); failed = true; }
  }
  const put = (re, tag) => { html = html.replace(re, () => tag); };
  put(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex" />');   // 개인 페이지는 검색에 노출하지 않음
  if (data) {
    const t = esc(`${data.nickname}님의 3대 맛집 | 삼대집`), lists = data.picks.map((p) => p.list_id);
    const d = esc(`${lists.length ? lists.slice(0, 3).join(', ') + (lists.length > 3 ? ' 등' : '') + ', ' : ''}${data.nickname}님은 이렇게 뽑았어요. 당신의 3곳은?`);
    put(/<title>.*?<\/title>/, `<title>${t}</title>`);
    for (const [k, v] of [['name="description"', d], ['property="og:title"', t], ['property="og:description"', d], ['property="og:url"', `https://samdae.zip/@${data.handle}`], ['name="twitter:title"', t], ['name="twitter:description"', d]]) put(new RegExp(`<meta ${k}[^>]*>`), `<meta ${k} content="${v}" />`);
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', data ? 'public, max-age=0, s-maxage=30' : 'no-store');
  res.status(data || failed ? 200 : 404).send(html);
};
