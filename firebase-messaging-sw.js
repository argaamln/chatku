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
