const CACHE='better-timetable-web-0.1.0-beta-fix2';
const ASSETS=['./','./index.html','./style.css','./model.js','./pdf.js','./app.js','./logo.webp','./logo-display.svg','./logo-180.png','./logo-192.png','./logo-512.png','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await Promise.all(ASSETS.map(async a=>{const url=new URL(a,self.registration.scope),r=await fetch(url,{credentials:'same-origin',cache:'reload'});if(!r.ok||r.redirected)throw new Error('Asset requires login');await c.put(url,r);}));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('better-timetable-web-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  const url=new URL(e.request.url), urls=ASSETS.map(a=>new URL(a,self.registration.scope).href);
  if(!urls.includes(url.href))return;
  e.respondWith((async()=>{
    try{const response=await fetch(e.request);if(response.ok&&!response.redirected){try{const cache=await caches.open(CACHE);await cache.put(e.request,response.clone());}catch{}}return response;}
    catch{try{const r=await (await caches.open(CACHE)).match(e.request);return r&&!r.redirected?r:Response.error();}catch{return Response.error();}}
  })());
});
