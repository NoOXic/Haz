// HAZ: network first, saved copy when offline
var C = 'haz-v3';
self.addEventListener('install', function(e){ self.skipWaiting(); });
self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== C; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function(e){
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  var key = (u.pathname.endsWith('/') || /\.html$/i.test(u.pathname)) ? (u.origin + u.pathname) : e.request;
  e.respondWith(fetch(e.request).then(function(r){
    if (r && r.ok){
      var copy = r.clone();
      e.waitUntil(caches.open(C).then(function(c){ return c.put(key, copy); }).catch(function(){}));
    }
    return r;
  }).catch(function(){ return caches.match(key, {ignoreSearch: true}); }));
});
