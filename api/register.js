const admin = require('firebase-admin');
const crypto = require('crypto');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
  });
}
const db = admin.firestore();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Mendaftarkan akun baru dan memindahkan akun lama (sebelum Firebase Authentication).
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const u = String(b.username || '').toLowerCase();
    const p = String(b.password || '');
    const mode = b.mode === 'login' ? 'login' : 'reg';

    if (!/^[a-z0-9_]{1,20}$/.test(u) || p.length < 6 || p.length > 128) {
      return res.status(400).json({ error: 'Data tidak valid.' });
    }
    const email = u + '@chatku.app';

    // Kalau akun Authentication sudah ada, tidak ada yang perlu dibuat.
    try {
      await admin.auth().getUserByEmail(email);
      return res.status(mode === 'login' ? 401 : 409).json({ error: 'Username sudah dipakai.' });
    } catch (e) {
      if (e.code !== 'auth/user-not-found') throw e;
    }

    const legacy = await db.doc('users/' + u).get();

    if (mode === 'login') {
      // Pindahkan akun lama, hanya kalau password lamanya cocok.
      if (!legacy.exists || legacy.data().passHash !== sha(u + ':' + p)) {
        return res.status(401).json({ error: 'Username atau password salah.' });
      }
      await admin.auth().createUser({ email, password: p });
      const d = legacy.data();
      await db.doc('profiles/' + u).set({
        username: u,
        bio: String(d.bio || '').slice(0, 120),
        avatar: d.avatar || '',
        banner: d.banner || '',
        createdAt: d.createdAt || Date.now()
      }, { merge: true });
      await db.doc('users/' + u).delete();
      return res.status(200).json({ ok: true });
    }

    // Akun baru
    if (legacy.exists) return res.status(409).json({ error: 'Username sudah dipakai.' });
    if (u.length < 5 || p.length < 8) return res.status(400).json({ error: 'Username minimal 5 dan password minimal 8 karakter.' });
    await admin.auth().createUser({ email, password: p });
    await db.doc('profiles/' + u).set({ username: u, bio: '', createdAt: Date.now() });
    res.status(200).json({ ok: true });
  } catch (e) {
    if (e && e.code === 'auth/email-already-exists') return res.status(409).json({ error: 'Username sudah dipakai.' });
    res.status(500).json({ error: 'Gagal, coba lagi.' });
  }
};
