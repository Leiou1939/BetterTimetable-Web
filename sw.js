const CACHE='better-timetable-web-0.0.1-beta-fit7';
const ASSETS=['./','./index.html','./style.css','./model.js','./pdf.js','./app.js','./logo.webp','./logo-display.svg','./logo-180.png','./logo-192.png','./logo-512.png','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('better-timetable-web-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  const url=new URL(e.request.url), urls=ASSETS.map(a=>new URL(a,self.registration.scope).href);
  if(!urls.includes(url.href))return;
  e.respondWith((async()=>{
    try{const response=await fetch(e.request);if(response.ok){try{const cache=await caches.open(CACHE);await cache.put(e.request,response.clone());}catch{}}return response;}
    catch{try{return await (await caches.open(CACHE)).match(e.request)||Response.error();}catch{return Response.error();}}
  })());
});
