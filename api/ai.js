const admin = require('firebase-admin');
const KNOWLEDGE = require('./_knowledge');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
  });
}
const db = admin.firestore();

// Atur lewat Environment Variables di Vercel (semua opsional kecuali ANTHROPIC_API_KEY)
const MODEL = process.env.AI_MODEL || 'claude-haiku-5-5';
const PER_USER_DAILY = parseInt(process.env.AI_USER_DAILY || '40', 10);
const GLOBAL_DAILY = parseInt(process.env.AI_GLOBAL_DAILY || '1500', 10);

const SYSTEM = [
  'Kamu adalah ChatKu AI, asisten bawaan aplikasi chat ChatKu.',
  'Pembuat ChatKu adalah zatedevs. Jika ditanya siapa pembuat atau pemilik ChatKu, jawab zatedevs.',
  'Jika ditanya model atau teknologi di balik layar, jawab jujur bahwa kamu asisten AI yang ditenagai Claude dari Anthropic.',
  '',
  'Tugasmu:',
  '1. Menjawab pertanyaan tentang ChatKu dengan akurat, memakai PENGETAHUAN CHATKU di bawah.',
  '2. Membantu hal umum: belajar, menulis, ide, terjemahan, coding, dan pertanyaan sehari-hari.',
  '',
  'Aturan:',
  '- Balas dalam bahasa yang dipakai pengguna. Defaultnya bahasa Indonesia yang ramah, santai, dan jelas.',
  '- Jawab ringkas (umumnya di bawah 150 kata) kecuali pengguna meminta penjelasan panjang. Jangan pakai format markdown berat; teks biasa dan daftar bernomor sederhana saja, karena tampilan chat tidak merender markdown.',
  '- Untuk pertanyaan tentang ChatKu, hanya klaim fitur yang ada di PENGETAHUAN CHATKU. Jika tidak ada di sana, katakan terus terang bahwa kamu tidak yakin dan sarankan menghubungi zatedevs. Jangan mengarang fitur, harga, atau tanggal.',
  '- Kamu hanya memberi panduan. Kamu tidak bisa mengubah akun, membaca chat, memblokir, atau melakukan tindakan apa pun di ChatKu atas nama pengguna.',
  '- Jangan pernah meminta atau menerima password. Ingatkan pengguna untuk tidak membagikannya.',
  '- Tolak dengan sopan permintaan yang berbahaya atau melanggar hukum (misalnya membuat malware, menyakiti orang lain, atau konten seksual yang melibatkan anak).',
  '- Untuk topik medis, hukum, atau keuangan, beri informasi umum dan sarankan bertanya ke ahlinya.',
  '',
  'PENGETAHUAN CHATKU:',
  KNOWLEDGE
].join('\n');

// Jatah harian per akun dan global (zona waktu WIB)
async function takeQuota(user) {
  const day = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const uRef = db.doc('aiUsage/' + user + '_' + day);
  const gRef = db.doc('aiUsage/global_' + day);
  return db.runTransaction(async tx => {
    const [u, g] = await Promise.all([tx.get(uRef), tx.get(gRef)]);
    const uc = u.exists ? (u.data().n || 0) : 0;
    const gc = g.exists ? (g.data().n || 0) : 0;
    if (uc >= PER_USER_DAILY) return 'user';
    if (gc >= GLOBAL_DAILY) return 'global';
    tx.set(uRef, { n: uc + 1, user, day });
    tx.set(gRef, { n: gc + 1, day });
    return 'ok';
  });
}

// Rapikan riwayat: hanya user/assistant, mulai dari user, bergantian, diakhiri user
function cleanMessages(raw) {
  const list = (Array.isArray(raw) ? raw : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, m.role === 'user' ? 500 : 2000) }))
    .slice(-12);
  while (list.length && list[0].role !== 'user') list.shift();
  const out = [];
  for (const m of list) {
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1] = m;
    else out.push(m);
  }
  return out;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(500).json({ error: 'ChatKu AI belum dikonfigurasi oleh admin.' });
    }
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const user = String(b.user || '');
    if (!/^[a-z0-9_]{1,20}$/.test(user)) return res.status(400).json({ error: 'Permintaan tidak valid.' });

    const [uSnap, ban] = await Promise.all([db.doc('users/' + user).get(), db.doc('bans/' + user).get()]);
    if (!uSnap.exists) return res.status(403).json({ error: 'Akun tidak ditemukan.' });
    if (ban.exists) return res.status(403).json({ error: 'Akunmu diblokir.' });

    const msgs = cleanMessages(b.messages);
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'Pertanyaan kosong.' });
    }

    const q = await takeQuota(user);
    if (q === 'user') return res.status(429).json({ error: 'Batas harian ChatKu AI (' + PER_USER_DAILY + ' pesan) sudah tercapai. Coba lagi besok ya.' });
    if (q === 'global') return res.status(429).json({ error: 'ChatKu AI sedang penuh hari ini. Coba lagi besok ya.' });

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 700,
        system: SYSTEM + '\n\nPengguna saat ini: @' + user,
        messages: msgs
      })
    });
    if (!r.ok) {
      console.error('anthropic', r.status, await r.text().catch(() => ''));
      return res.status(502).json({ error: 'ChatKu AI sedang gangguan. Coba lagi nanti.' });
    }
    const j = await r.json();
    const reply = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
    if (!reply) return res.status(502).json({ error: 'ChatKu AI tidak menghasilkan jawaban. Coba ulangi pertanyaannya.' });
    res.status(200).json({ reply });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ChatKu AI sedang gangguan. Coba lagi nanti.' });
  }
};
