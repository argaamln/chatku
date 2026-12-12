const admin = require('firebase-admin');
const crypto = require('crypto');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
  });
}
const db = admin.firestore();

// Memberi tanda tangan unggah ke Cloudinary, hanya untuk pengguna yang sudah login dan tidak diblokir.
module.exports = async (req, res) => {
  // Pemeriksaan cepat: buka /api/sign di browser untuk melihat variabel mana yang sudah terbaca (hanya ya/tidak).
  if (req.method === 'GET') {
    return res.status(200).json({
      CLOUDINARY_CLOUD_NAME: !!process.env.CLOUDINARY_CLOUD_NAME,
      CLOUDINARY_API_KEY: !!process.env.CLOUDINARY_API_KEY,
      CLOUDINARY_API_SECRET: !!process.env.CLOUDINARY_API_SECRET
    });
  }
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const idt = String(req.headers.authorization || '').replace(/^Bearer /, '');
    const dec = await admin.auth().verifyIdToken(idt);
    const user = String(dec.email || '').split('@')[0];
    if ((await db.doc('bans/' + user).get()).exists) return res.status(403).end();

    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    const key = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloud || !key || !secret) return res.status(501).json({ error: 'belum diatur' });

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'chatku/' + user;
    const signature = crypto.createHash('sha1')
      .update('folder=' + folder + '&timestamp=' + timestamp + secret)
      .digest('hex');
    res.status(200).json({ cloud, key, timestamp, folder, signature });
  } catch (e) {
    res.status(401).end();
  }
};
