// Supabase 무료 플랜은 한동안 요청이 없으면 자동 정지됨 → vercel.json의 cron이 하루 한 번 호출해 DB를 한 번 읽음
const URL_ = 'https://btrbzwbzljuejwtqkzho.supabase.co/rest/v1/vote_counts?select=id&limit=1';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0cmJ6d2J6bGp1ZWp3dHFremhvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc1NTU5MDIsImV4cCI6MjEwMzEzMTkwMn0.f34uxPemdGSKjHUoc1G4ibEo7tXMQUzGG0ykpx0NgiQ'; // index.html과 같은 공개(anon) 키

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const r = await fetch(URL_, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('supabase ' + r.status);
    await r.json();
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('[ping] Supabase 응답 없음:', e.message);
    res.status(503).json({ ok: false });
  }
};
