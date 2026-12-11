importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAcQoWYFj_-p9P8yclovHwTATmDvwZC9F4",
  authDomain: "chatku-fc77e.firebaseapp.com",
  projectId: "chatku-fc77e",
  messagingSenderId: "912569028963",
  appId: "1:912569028963:web:31271813eb23260bd58356"
});

// Notifikasi yang dikirim server ditampilkan otomatis oleh browser
// saat ChatKu sedang ditutup atau berada di latar belakang.
firebase.messaging();

// Diperlukan agar ChatKu bisa dipasang sebagai aplikasi (PWA).
self.addEventListener('fetch', () => {});

// Klik pada notifikasi buatan aplikasi: fokuskan jendela dan buka chat-nya.
self.addEventListener('notificationclick', (event) => {
  const d = event.notification.data || {};
  if (d.FCM_MSG) return; // notifikasi dari server ditangani Firebase
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          if (d.gid) c.postMessage({ type: 'open', gid: d.gid });
          return c.focus();
        }
      }
      return clients.openWindow('/');
    })
  );
});
