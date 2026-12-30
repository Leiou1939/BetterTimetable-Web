// Development-only static server, bound to local loopback.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const files={'/':'index.html','/index.html':'index.html','/model.js':'model.js','/pdf.js':'pdf.js','/app.js':'app.js','/style.css':'style.css','/logo.webp':'logo.webp','/logo-display.svg':'logo-display.svg','/logo-180.png':'logo-180.png','/logo-192.png':'logo-192.png','/logo-512.png':'logo-512.png','/manifest.webmanifest':'manifest.webmanifest','/sw.js':'sw.js'};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
http.createServer((req,res)=>{
  const filename=files[new URL(req.url,'http://localhost').pathname];
  if(!filename||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(filename)],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
  if(req.method==='HEAD')res.end();else fs.createReadStream(path.join(__dirname,filename)).pipe(res);
}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'));
