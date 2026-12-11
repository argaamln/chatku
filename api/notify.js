const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))
  });
}
const db = admin.firestore();

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const idt = String(req.headers.authorization || '').replace(/^Bearer /, '');
    let from = '';
    try { from = String((await admin.auth().verifyIdToken(idt)).email || '').split('@')[0]; }
    catch (e) { return res.status(401).end(); }
    if ((await db.doc('bans/' + from).get()).exists) return res.status(403).end();
    let to = [], title = 'ChatKu', body = '', tag = 'req';

    if (b.kind === 'msg') {
      const g = await db.doc('groups/' + b.gid).get();
      if (!g.exists) return res.status(404).end();
      const d = g.data(), members = d.members || [];
      if (!members.includes(from)) return res.status(403).end();
      to = members.filter(u => u !== from);
      title = d.dm ? from : from + ' - ' + d.name;
      body = String(b.text || '').slice(0, 100);
      tag = String(b.gid);
    } else if (b.kind === 'req') {
      const id = b.type === 'friend' ? 'f_' + from + '_' + b.to : 'g_' + b.gid + '_' + b.to;
      const r = await db.doc('requests/' + id).get();
      if (!r.exists) return res.status(403).end();
      to = [String(b.to)];
      title = b.type === 'friend' ? 'Permintaan pertemanan' : 'Undangan grup';
      body = b.type === 'friend'
        ? '@' + from + ' ingin berteman denganmu'
        : '@' + from + ' mengundangmu ke grup ' + String(r.data().gname || '');
    } else {
      return res.status(400).end();
    }

    const bl = await Promise.all(to.map(u => db.doc('blocks/' + u).get()));
    to = to.filter((u, i) => !(bl[i].exists && (bl[i].data().list || []).includes(from)));
    const snaps = await Promise.all(to.map(u => db.doc('tokens/' + u).get()));
    const tokens = [];
    snaps.forEach(s => {
      if (!s.exists) return;
      const dd = s.data();
      if (b.kind === 'msg' && (dd.muted || []).includes(String(b.gid))) return;
      (dd.list || []).forEach(t => tokens.push({ t, u: s.id }));
    });
    if (!tokens.length) return res.status(200).json({ sent: 0 });

    const origin = req.headers.origin || ('https://' + req.headers.host);
    const r = await admin.messaging().sendEachForMulticast({
      tokens: tokens.map(x => x.t),
      notification: { title, body },
      android: { priority: 'high' },
      webpush: {
        headers: { Urgency: 'high', TTL: '3600' },
        notification: { title, body, tag, icon: origin + '/icons/icon-192.png' },
        fcmOptions: { link: origin }
      }
    });

    // hapus token yang sudah tidak berlaku
    const dead = {};
    r.responses.forEach((x, i) => {
      const code = (x.error && x.error.code) || '';
      if (!x.success && /not-registered|invalid-registration|invalid-argument/.test(code)) {
        (dead[tokens[i].u] = dead[tokens[i].u] || []).push(tokens[i].t);
      }
    });
    await Promise.all(Object.keys(dead).map(u =>
      db.doc('tokens/' + u).update({ list: admin.firestore.FieldValue.arrayRemove(...dead[u]) })
    ));

    res.status(200).json({ sent: r.successCount });
  } catch (e) {
    res.status(500).json({ error: 'gagal' });
  }
};
