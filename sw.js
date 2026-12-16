/* Service worker. Bump the version in C (stores-shell-vN) whenever you upload new files.
   FILES lists everything cached for offline start-up: every file must exist on the server.
   Lets the app install and open even with a weak connection. Live data comes from Firebase. */
const C='stores-shell-v8',FILES=['./','index.html','styles.css','app.js','manifest.webmanifest','logo.png','logo-color.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put(r,cp));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))))});
self.addEventListener('notificationclick',e=>{e.notification.close();const rid=e.notification.data&&e.notification.data.rid;
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{const c=cs[0];if(c){c.postMessage({rid});return c.focus()}return clients.openWindow('./')}))});
