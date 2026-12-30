const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('../model');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
test('browser favicon and Web header use the transparent original logo',()=>{
  assert.match(html,/<link rel="icon" type="image\/svg\+xml" sizes="any" href="logo-display\.svg">/);
  assert.match(html,/<div class="brand"><img src="logo-display\.svg"/);
  const svg=fs.readFileSync(path.join(__dirname,'../logo-display.svg'),'utf8');
  const bitmap=fs.readFileSync(path.join(__dirname,'../logo.webp'));
  assert.match(svg,/<clipPath id="logo-outer">/);assert.match(svg,/<image[^>]+clip-path="url\(#logo-outer\)"/);
  assert.equal(Buffer.from(svg.match(/data:image\/webp;base64,([^" ]+)/)[1],'base64').compare(bitmap),0);
});
function boot(saved,failSave=false,env={}){
  class Element{constructor(){this.children=[];this.textContent='';this.hidden=false;this.dataset={};this.attributes={};this.listeners={};this.style={setProperty(){}};this.classList={toggle(){}};}append(...els){for(const e of els){e.parent=this;this.children.push(e);}}replaceChildren(...els){this.children=[];this.append(...els);}remove(){if(this.parent)this.parent.children=this.parent.children.filter(e=>e!==this);}setAttribute(k,v){this.attributes[k]=v;}addEventListener(name,fn){this.listeners[name]=fn;}showModal(){this.open=true;}close(){this.open=false;}}
  const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  let stored=saved;const meta=env.meta||new Map();const context=vm.createContext({window:{Timetable:M,confirm:()=>true,...env.window},document:{getElementById:id=>{assert.ok(nodes[id],`missing #${id}`);return nodes[id];},createElement:()=>new Element(),querySelectorAll:()=>[]},localStorage:{getItem:k=>k==='betterTimetable.web.v1'?(stored?JSON.stringify(stored):null):meta.get(k)||null,setItem:(k,v)=>{if(failSave)throw Error('storage blocked');if(k==='betterTimetable.web.v1')stored=JSON.parse(v);else meta.set(k,v);}},navigator:env.navigator||{},location:{protocol:env.protocol||'file:'},setTimeout,clearTimeout});
  vm.runInContext(script,context);return {nodes,context,getSaved:()=>stored};
}
test('restored timetable opens directly without personal header or success banner',()=>{
  const {nodes}=boot({mode:'imported',data:{...M.demo(),source:'pdf',student:{name:'测试学生',term:'测试学期'},schoolId:'synu'}});
  assert.ok(nodes['week-days'].children.length>0);assert.equal(nodes.status.textContent,'');assert.ok(nodes['empty-state'].hidden);assert.equal(nodes.schedule.hidden,false);assert.ok(!nodes.term&&!nodes.school&&!nodes['notice-text']);assert.match(html,/<header[^>]*>[\s\S]*?id="import"[\s\S]*?<\/header>/);
});
function mockIndexedDB(initial=null){
  let current=initial;const copy=v=>v==null?v:JSON.parse(JSON.stringify(v));
  const db={close(){},transaction(){const tx={objectStore(){return {get(){const req={};setImmediate(()=>{req.result=copy(current);req.onsuccess?.();setImmediate(()=>tx.oncomplete?.());});return req;},put(value){current=copy(value);}};}};return tx;}};
  return {api:{open(){const req={result:db};setImmediate(()=>req.onsuccess?.());return req;}},get:()=>copy(current)};
}
async function finishStorage(context){await vm.runInContext('startupRecovery',context);await vm.runInContext('mirrorQueue',context);}
test('cache clearing is isolated, IndexedDB restores missing localStorage, and an explicit clear cannot resurrect old courses',async()=>{
  const mirror=mockIndexedDB();const deleted=[];const caches={keys:async()=>['better-timetable-web-0.0.1-beta-fit6','unrelated-cache'],delete:async k=>{deleted.push(k);return true;}};
  const saved={mode:'imported',data:M.demo(),timeDefaultsVersion:1,revision:10},env={protocol:'https:',window:{indexedDB:mirror.api,caches}};
  const first=boot(saved,false,env);await finishStorage(first.context);assert.equal(mirror.get().data.courses.length,saved.data.courses.length);assert.match(first.nodes['storage-state'].textContent,/双重/);
  await first.nodes['clear-cache'].onclick();assert.deepEqual(deleted,['better-timetable-web-0.0.1-beta-fit6']);assert.equal(first.getSaved().data.courses.length,saved.data.courses.length);assert.equal(mirror.get().data.courses.length,saved.data.courses.length);
  const restored=boot(null,false,env);await finishStorage(restored.context);assert.equal(restored.nodes.schedule.hidden,false);assert.equal(restored.getSaved().data.courses.length,saved.data.courses.length);
  restored.nodes.clear.onclick();await finishStorage(restored.context);assert.equal(mirror.get().mode,'empty');assert.equal(mirror.get().data.courses.length,0);
  const stale=boot(saved,false,env);await finishStorage(stale.context);assert.equal(stale.nodes.schedule.hidden,true);assert.equal(stale.getSaved().mode,'empty');
});
test('IndexedDB can save when localStorage is blocked',async()=>{
  const mirror=mockIndexedDB(),env={window:{indexedDB:mirror.api}};const first=boot(null,true,env);await finishStorage(first.context);
  vm.runInContext("replace(M.demo(),'imported')",first.context);await finishStorage(first.context);assert.equal(first.nodes.status.textContent,'');assert.ok(mirror.get().data.courses.length>0);assert.match(first.nodes['storage-state'].textContent,/已保存在本机/);
});
test('iOS installation guide, standalone detection, and persistence request',async()=>{
  const {nodes}=boot(null,false,{protocol:'https:',navigator:{userAgent:'iPhone',storage:{persist:async()=>true}}});assert.equal(nodes.install.hidden,false);nodes.install.onclick();assert.equal(nodes['install-dialog'].open,true);assert.ok(!nodes['install-local']);
  await nodes['protect-storage'].onclick();assert.equal(nodes['protect-storage'].hidden,true);
  const installed=boot(null,false,{protocol:'https:',navigator:{userAgent:'iPhone',standalone:true}});assert.equal(installed.nodes.install.hidden,true);assert.equal(installed.nodes['install-about'].hidden,true);
  const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../manifest.webmanifest'),'utf8'));assert.equal(manifest.display,'standalone');assert.deepEqual(manifest.icons.map(i=>i.sizes),['192x192','512x512']);for(const n of [180,192,512]){const img=fs.readFileSync(path.join(__dirname,`../logo-${n}.png`));assert.equal(img.readUInt32BE(16),n);assert.equal(img.readUInt32BE(20),n);}assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="logo-180.png"/);
});
test('settings uses a fixed clipped content viewport and the install guide omits the two removed paragraphs',()=>{
  assert.match(html,/id="settings-content" class="settings-content"/);assert.doesNotMatch(html,/本地 HTML 测试版不能安装为完整网页应用|若从主屏幕打开后没有原课表/);
  const css=fs.readFileSync(path.join(__dirname,'../style.css'),'utf8');assert.match(css,/#settings-dialog\[open\]\{height:min\(540px,calc\(100vh - 24px\)\)/);assert.match(css,/\.settings-content\{flex:1;min-height:0;position:relative;overflow:hidden\}/);
});
test('iOS HTTPS proactively suggests installation only once after a schedule exists',async()=>{
  const meta=new Map(),env={protocol:'https:',navigator:{userAgent:'iPhone'},meta},saved={mode:'imported',data:M.demo()};
  const empty=boot(null,false,env);await finishStorage(empty.context);assert.ok(!empty.nodes['install-suggestion'].open);
  const first=boot(saved,false,env);await finishStorage(first.context);assert.equal(first.nodes['install-suggestion'].open,true);assert.equal(meta.get('betterTimetable.web.installHint.v1'),'1');first.nodes['install-guide'].onclick();assert.equal(first.nodes['install-suggestion'].open,false);assert.equal(first.nodes['install-dialog'].open,true);
  const again=boot(saved,false,env);await finishStorage(again.context);assert.ok(!again.nodes['install-suggestion'].open);
  const installed=boot(saved,false,{protocol:'https:',navigator:{userAgent:'iPhone',standalone:true}});await finishStorage(installed.context);assert.ok(!installed.nodes['install-suggestion'].open);
  const local=boot(saved,false,{protocol:'file:',navigator:{userAgent:'iPhone'}});await finishStorage(local.context);assert.ok(!local.nodes['install-suggestion'].open);
});
test('supported browsers request the native install prompt only from an install button action',async()=>{
  const listeners={};const {nodes}=boot(null,false,{protocol:'https:',window:{addEventListener:(name,fn)=>{listeners[name]=fn;}}});let prompted=0,prevented=false;
  listeners.beforeinstallprompt({preventDefault(){prevented=true;},prompt:async()=>{prompted++;}});assert.equal(prevented,true);assert.equal(nodes.install.hidden,false);assert.equal(prompted,0);await nodes.install.onclick();assert.equal(prompted,1);assert.ok(!nodes['install-dialog'].open);listeners.appinstalled();assert.equal(nodes.install.hidden,true);assert.equal(nodes['install-about'].hidden,true);
});
test('settings categories, editable periods, saved times, and plain week label',()=>{
  const d=M.demo();const {nodes,context,getSaved}=boot({mode:'imported',data:d});
  assert.match(nodes.week.textContent,/第 1 周/);assert.doesNotMatch(html,/<select id="week"|清除浏览器数据、无痕模式或更换设备可能导致课表丢失/);
  nodes.next.onclick();assert.equal(nodes.week.textContent,'第 2 周');
  nodes.settings.onclick();assert.equal(nodes['panel-schedule'].hidden,false);nodes['tab-periods'].onclick();assert.equal(nodes['panel-schedule'].hidden,true);assert.equal(nodes['panel-periods'].hidden,false);assert.equal(nodes['tab-periods'].attributes['aria-pressed'],'true');
  const inputs=nodes['period-editor'].children[0].children;inputs[1].value='08:30';inputs[2].value='08:20';nodes['period-form'].onsubmit({preventDefault(){}});assert.equal(nodes['period-error'].hidden,false);assert.equal(getSaved().data.periods[0].start,d.periods[0].start);
  inputs[2].value='09:10';nodes['period-form'].onsubmit({preventDefault(){}});assert.equal(getSaved().data.periods[0].start,'08:30');assert.equal(getSaved().data.periods[0].end,'09:10');assert.equal(nodes.week.textContent,'第 2 周');
  const periods=nodes['time-axis'].children[1];assert.equal(periods.children[0].children[1].textContent,'08:30');assert.equal(periods.children[0].children[2].textContent,'09:10');
  const restored=boot(getSaved());assert.equal(restored.nodes['time-axis'].children[1].children[0].children[1].textContent,'08:30');
});
test('manual times entered before importing PDF survive import',()=>{
  const {nodes,context}=boot(null);nodes.settings.onclick();const row=nodes['period-editor'].children[0].children;row[1].value='08:15';row[2].value='09:00';nodes['period-form'].onsubmit({preventDefault(){}});
  const d=M.demo();context.sample={student:{},dayCount:5,maxWeek:20,courses:d.courses,pages:1,warnings:[]};vm.runInContext("previewPdf(sample,'synu')",context);nodes['pdf-start'].value=d.termStartDate;nodes['pdf-form'].onsubmit({preventDefault(){}});assert.equal(vm.runInContext('data.periods[0].start',context),'08:15');
});
test('successful replacement clears status, unsuccessful storage still warns',()=>{
  let {nodes,context}=boot(null);assert.equal(nodes.schedule.hidden,true);vm.runInContext("message('处理中');replace(M.demo(),'imported')",context);assert.equal(nodes.status.textContent,'');assert.equal(nodes.schedule.hidden,false);assert.ok(nodes['empty-state'].hidden);
  ({nodes,context}=boot(null,true));vm.runInContext("replace(M.demo(),'imported')",context);assert.match(nodes.status.textContent,/无法保存课表/);
});
test('fresh, cleared, and previously saved demo states show only the import action',()=>{
  for(const saved of [null,{mode:'demo',data:M.demo()},{mode:'empty',data:{...M.demo(),courses:[]}}]){
    const {nodes,context}=boot(saved);assert.equal(nodes.schedule.hidden,true);assert.equal(nodes['empty-state'].hidden,false);assert.equal(nodes['week-days'].children.length,0);assert.equal(vm.runInContext('data.courses.length',context),0);nodes['empty-import'].onclick();assert.equal(nodes['import-choice'].open,true);assert.equal(nodes.import.hidden,true);
  }
  assert.doesNotMatch(html,/恢复示例课表|当前支持两校的文字层 PDF|直接选择教务系统导出的原始课表文件|PDF 通常不含具体上下课时间|pdf-use-default/);
  const css=fs.readFileSync(path.join(__dirname,'../style.css'),'utf8');assert.match(css,/\.schedule-card,\.schedule-card \*[^{]*\{[^}]*-webkit-user-select:none;user-select:none/);
});
test('PDF submission uses the eleven supplied default lesson times and immediately displays the imported schedule',()=>{
  const {nodes,context}=boot(null);const d=M.demo();context.sample={student:{},schoolId:'synu',dayCount:5,maxWeek:20,courses:d.courses,pages:1,warnings:[]};
  vm.runInContext("previewPdf(sample,'synu')",context);nodes['pdf-start'].value=d.termStartDate;nodes['pdf-form'].onsubmit({preventDefault(){}});
  assert.equal(nodes.schedule.hidden,false);assert.equal(nodes['empty-state'].hidden,true);assert.equal(vm.runInContext('data.periods.map(p=>p.start+"-"+p.end).join(",")',context),'08:20-09:05,09:10-09:55,10:10-10:55,11:00-11:45,13:15-14:00,14:05-14:50,15:00-15:45,15:50-16:35,17:30-18:15,18:25-19:10,19:15-20:00');assert.equal(nodes['pdf-preview'].open,false);
});
test('legacy PDF gets missing defaults without overwriting manually set times; reset fills the editor',()=>{
  const d=M.demo(),periods=[{index:1,start:'08:00',end:'08:45'},{index:2,start:'',end:''}];const {nodes,context,getSaved}=boot({mode:'imported',data:{...d,source:'pdf',periods}});
  assert.equal(getSaved().timeDefaultsVersion,1);assert.equal(vm.runInContext('data.periods[0].start',context),'08:00');assert.equal(vm.runInContext('data.periods[1].start',context),'09:10');assert.equal(vm.runInContext('data.periods.length',context),11);
  nodes.settings.onclick();nodes['default-periods'].onclick();assert.equal(nodes['period-editor'].children[0].children[1].value,'08:20');assert.equal(nodes['period-editor'].children[10].children[2].value,'20:00');
});
test('horizontal gestures change weeks, reject vertical gestures, enforce semester bounds and suppress swipe clicks',()=>{
  const {nodes,context}=boot({mode:'imported',data:M.demo()});const v=nodes['grid-viewport'];v.clientWidth=390;
  const fire=(name,x,y)=>v.listeners[name]({pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y,preventDefault(){}});
  const swipe=(from,to,dy=0)=>{fire('pointerdown',from,100);fire('pointermove',to,100+dy);fire('pointerup',to,100+dy);};
  swipe(100,220);assert.equal(nodes.week.textContent,'第 1 周');swipe(250,100);assert.equal(nodes.week.textContent,'第 2 周');
  let blocked=false;v.listeners.click({detail:1,preventDefault(){blocked=true;},stopImmediatePropagation(){}});assert.equal(blocked,true);
  swipe(100,250);assert.equal(nodes.week.textContent,'第 1 周');swipe(250,245,100);assert.equal(nodes.week.textContent,'第 1 周');
  vm.runInContext('setWeek(data.totalWeeks)',context);swipe(250,100);assert.equal(nodes.week.textContent,'第 20 周');
  fire('pointerdown',150,100);fire('pointermove',250,100);fire('pointercancel',250,100);assert.equal(nodes.week.textContent,'第 20 周');
});
test('mobile touch drag survives pointer cancellation, supports short swipes, and cancels pinch',()=>{
  const {nodes}=boot({mode:'imported',data:M.demo()});const v=nodes['grid-viewport'];v.clientWidth=390;nodes['day-viewport'].clientWidth=340;
  let prevented=0;const t=(x,y=100,id=7)=>({identifier:id,clientX:x,clientY:y});
  const event=(touches,changedTouches=[])=>({touches,changedTouches,cancelable:true,preventDefault(){prevented++;}});
  const tap=t(260);v.listeners.touchstart(event([tap]));v.listeners.touchend(event([],[tap]));assert.equal(prevented,0);
  v.listeners.touchstart(event([t(260)]));v.listeners.touchmove(event([t(240)]));
  v.listeners.lostpointercapture({pointerType:'touch',pointerId:7,target:nodes['week-days']});
  v.listeners.pointercancel({pointerType:'touch',pointerId:7});
  v.listeners.touchmove(event([t(195)]));assert.equal(nodes['week-days'].style.transform,'translate3d(-65px,0,0)');
  v.listeners.touchend(event([],[t(195)]));assert.equal(nodes.week.textContent,'第 2 周');assert.ok(prevented>0);
  v.listeners.touchstart(event([t(260)]));v.listeners.touchmove(event([t(230)]));v.listeners.touchstart(event([t(230),t(100,100,8)]));v.listeners.touchend(event([],[t(100)]));assert.equal(nodes.week.textContent,'第 2 周');
  v.listeners.touchstart(event([t(260)]));v.listeners.touchmove(event([t(255,180)]));v.listeners.touchend(event([],[t(100,180)]));assert.equal(nodes.week.textContent,'第 2 周');
});
test('mobile controls suppress native tap highlight while retaining keyboard focus',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../style.css'),'utf8');
  assert.match(css,/-webkit-tap-highlight-color:transparent/);
  assert.match(css,/button:focus:not\(:focus-visible\)\{outline:none\}/);
  assert.match(css,/\.grid-scroll\{touch-action:pinch-zoom/);
});
test('button and swipe paging animate the same day layer without moving the lesson-time column; about animates',()=>{
  const {nodes}=boot({mode:'imported',data:M.demo()});const viewport=nodes['grid-viewport'],days=nodes['week-days'],axis=nodes['time-axis'],records=[];
  const mock=(label)=>function(frames,options){records.push({label,frames,options});return {cancel(){},finished:new Promise(()=>{})};};
  Object.getPrototypeOf(days).animate=mock('overlay');days.animate=mock('days');axis.animate=mock('axis');nodes['panel-about'].animate=mock('about');nodes['day-viewport'].clientWidth=340;
  nodes.next.onclick();assert.equal(records.find(r=>r.label==='days').frames[0].transform,'translate3d(340px,0,0)');assert.ok(!records.some(r=>r.label==='axis'));
  records.length=0;const fire=(name,x)=>viewport.listeners[name]({pointerId:1,isPrimary:true,button:0,clientX:x,clientY:100,preventDefault(){}});fire('pointerdown',250);fire('pointermove',130);assert.equal(days.style.transform,'translate3d(-120px,0,0)');fire('pointerup',130);assert.equal(records.find(r=>r.label==='days').frames[0].transform,'translate3d(220px,0,0)');assert.equal(nodes.week.textContent,'第 3 周');assert.ok(!records.some(r=>r.label==='axis'));
  nodes.settings.onclick();nodes['tab-about'].onclick();assert.equal(nodes['panel-about'].hidden,false);assert.ok(records.some(r=>r.label==='about'));
});
test('course cards scale with the row count and extra courses do not extend the calendar',()=>{
  const d=M.demo(),data={...d,courses:[{id:'late',name:'晚课',day:0,periodFrom:10,periodTo:11,weeks:[1]},{id:'extra',name:'其他课程',day:0,periodFrom:0,periodTo:0,weeks:[1]}]};
  const {nodes,context}=boot({mode:'imported',data});
  const last=vm.runInContext("courseCard({name:'晚课',periodFrom:10,periodTo:11},0,1,11)",context);
  const pct=s=>Number(s.match(/([\d.]+)%/)[1]);assert.ok(Math.abs(pct(last.style.top)+pct(last.style.height)-100)<1e-9);assert.equal(nodes.extra.hidden,false);assert.equal(nodes.extra.textContent,'其他 1');assert.equal(nodes['extra-list'].children.length,1);assert.match(html,/<dialog id="extra-dialog">/);assert.doesNotMatch(html,/<footer>/);
});
