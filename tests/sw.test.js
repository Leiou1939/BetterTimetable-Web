const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');
const scope='https://test.example/ios/app/';
function worker(network,cached){
  const handlers={},puts=[];
  const cache={put:async(...a)=>puts.push(a),match:async()=>cached};
  const self={registration:{scope},location:{origin:'https://test.example'},addEventListener:(n,f)=>handlers[n]=f};
  vm.runInNewContext(source,{self,URL,caches:{open:async()=>cache},fetch:network,Response});
  return {puts,request:()=>{let result;handlers.fetch({request:{method:'GET',url:scope+'index.html'},respondWith:p=>result=p});return result;}};
}
test('login redirects and authentication errors are not cached or bypassed',async()=>{
  const cached=new Response('old app');
  const redirect={ok:true,redirected:true};
  const a=worker(async()=>redirect,cached);assert.equal(await a.request(),redirect);assert.equal(a.puts.length,0);
  const denied=new Response('',{status:401});const b=worker(async()=>denied,cached);assert.equal(await b.request(),denied);assert.equal(b.puts.length,0);
});
test('offline loads a previously cached app without replacing it',async()=>{
  const saved=new Response('app');const w=worker(async()=>{throw new Error('offline')},saved);
  assert.equal(await w.request(),saved);assert.equal(w.puts.length,0);
});
