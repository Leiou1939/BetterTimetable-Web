const CACHE='better-timetable-web-0.0.1-beta-compact1';
const ASSETS=['./','./index.html','./style.css','./model.js','./pdf.js','./app.js','./logo.webp','./logo-display.svg','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('better-timetable-web-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  const url=new URL(e.request.url), urls=ASSETS.map(a=>new URL(a,self.registration.scope).href);
  if(!urls.includes(url.href))return;
  e.respondWith(caches.open(CACHE).then(async cache=>{
    try{const response=await fetch(e.request);if(response.ok)await cache.put(e.request,response.clone());return response;}
    catch{return await cache.match(e.request)||Response.error();}
  }));
});
