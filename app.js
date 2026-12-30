'use strict';
const M=window.Timetable, $=id=>document.getElementById(id);
const KEY='betterTimetable.web.v1';
const DEFAULT_TIMES=['08:20-09:05','09:10-09:55','10:10-10:55','11:00-11:45','13:15-14:00','14:05-14:50','15:00-15:45','15:50-16:35','17:30-18:15','18:25-19:10','19:15-20:00'];
function defaultPeriod(index){const t=DEFAULT_TIMES[index-1];return {index,start:t?t.slice(0,5):'',end:t?t.slice(6):''};}
function defaultPeriods(count=DEFAULT_TIMES.length){return Array.from({length:count},(_,i)=>defaultPeriod(i+1));}
function blankData(){return M.normalize({schemaVersion:1,termStartDate:M.monday(M.today()),totalWeeks:20,dayCount:7,periods:defaultPeriods(),courses:[]});}
let data=blankData(), mode='empty', week=1, persisted=false;
let snapshot=null,revision=0,localRevision=-1,mirrorRevision=-1,dbPromise=null,mirrorQueue=Promise.resolve(),storageProtected=false,storageRequestTried=false;
function hasMirror(){try{return !!window.indexedDB;}catch{return false;}}
function snapshotRevision(s){return Number.isSafeInteger(s?.revision)&&s.revision>=0?s.revision:0;}
function validatedSnapshot(s){if(!s||s.mode==='demo')return null;const d=M.normalize(s.data);return {...s,data:d,mode:s.mode==='empty'||!d.courses.length?'empty':'imported',revision:snapshotRevision(s)};}
function applySnapshot(s){snapshot=s;revision=s.revision;data=s.data;mode=s.mode;week=M.currentWeek(data);}
function writeLocal(s){try{localStorage.setItem(KEY,JSON.stringify(s));localRevision=s.revision;return true;}catch{return false;}}
function updateStorageUI(){
  const copies=Number(localRevision===revision)+Number(mirrorRevision===revision);
  $('storage-state').textContent=!snapshot?'尚未保存课表':(copies===2?'已双重保存在本机':copies===1?'已保存在本机':'尚未成功保存')+(storageProtected?' · 持久存储已开启':storageRequestTried?' · 浏览器未授权持久存储':'');
  $('protect-storage').hidden=!navigator.storage?.persist||storageProtected;
}
function openMirror(){
  if(!hasMirror())return Promise.reject(new Error('IndexedDB unavailable'));
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    let settled=false;const fail=()=>{if(!settled){settled=true;clearTimeout(timer);reject(new Error('IndexedDB unavailable'));}};
    const timer=setTimeout(fail,2500);let req;try{req=window.indexedDB.open('betterTimetable.web.data',1);}catch{fail();return;}
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('snapshots'))req.result.createObjectStore('snapshots');};
    req.onerror=fail;req.onblocked=fail;req.onsuccess=()=>{if(settled){req.result.close();return;}settled=true;clearTimeout(timer);req.result.onversionchange=()=>{req.result.close();dbPromise=null;};resolve(req.result);};
  }).catch(err=>{dbPromise=null;throw err;});
  return dbPromise;
}
async function readMirror(){const db=await openMirror();return new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readonly'),req=tx.objectStore('snapshots').get('current');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.onabort=()=>reject(tx.error);});}
async function writeMirror(s){const db=await openMirror();return new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots'),req=store.get('current');let written=false;req.onsuccess=()=>{if(!req.result||snapshotRevision(req.result)<=s.revision){store.put(s,'current');written=true;}};tx.oncomplete=()=>resolve(written);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function queueMirror(s){
  if(!hasMirror())return;
  mirrorQueue=mirrorQueue.catch(()=>{}).then(()=>writeMirror(s)).then(written=>{if(written){mirrorRevision=s.revision;if(revision===s.revision){persisted=true;if(localRevision!==revision&&$('status').textContent.startsWith('浏览器无法保存课表'))message('');}}updateStorageUI();},()=>updateStorageUI());
}
async function recoverMirror(){
  if(!hasMirror())return;const before=revision;
  try{const saved=validatedSnapshot(await readMirror());
    if(saved){mirrorRevision=saved.revision;if(revision===before&&(!snapshot||saved.revision>revision)){applySnapshot(saved);persisted=true;writeLocal(saved);message('');clearMotion();render();}}
    if(snapshot&&mirrorRevision!==revision)queueMirror(snapshot);
  }catch{}finally{updateStorageUI();}
}
async function requestPersistence(force=false){
  if(!navigator.storage?.persist||storageProtected||(!force&&storageRequestTried))return;
  storageRequestTried=true;try{storageProtected=!!(await navigator.storage.persist());}catch{}updateStorageUI();
}
function load(){
  try{
    const saved=localStorage.getItem(KEY);
    if(saved){
      const s=validatedSnapshot(JSON.parse(saved));
      if(!s)return;
      applySnapshot(s);localRevision=revision;persisted=true;
      if(s.timeDefaultsVersion!==1&&(data.source==='pdf'||mode==='empty')){
        const periods=defaultPeriods(Math.max(DEFAULT_TIMES.length,rowCount())).map(p=>{const old=data.periods.find(t=>t.index===p.index);return old?.start&&old.end?old:p;});
        data=M.normalize({...data,periods});save();
      }
    }
  }catch(e){message('无法恢复本地课表，请重新导入课表或备份文件。',true);}
  week=M.currentWeek(data);
}
function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function save(){
  revision=Math.max(Date.now(),revision+1);snapshot={mode,data,timeDefaultsVersion:1,revision};
  persisted=writeLocal(snapshot);queueMirror(snapshot);updateStorageUI();
  if(!persisted)message('浏览器无法保存课表，请导出备份，关闭页面后可能丢失。',true);
  return persisted;
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
const colors=[
  ['#dcecff','#2d65b0','#2569d7'],['#e0f2e9','#267453','#35a777'],['#eee7fc','#6844a5','#9270da'],
  ['#fff0d9','#906023','#dda147'],['#fce6e9','#a3435b','#e57590'],['#e0f2f7','#29748c','#46a8bd'],
  ['#e9ebfd','#495ca1','#7889d8']
];
function color(c){let h=0;for(const x of c.name)h=(Math.imul(h,31)+x.codePointAt(0))|0;return colors[(h>>>0)%colors.length];}
function compactDate(s){return Number(s.slice(5,7))+'/'+Number(s.slice(8));}
function rowCount(){return Math.max(1,...data.periods.map(p=>p.index),...data.courses.filter(c=>!M.isExtra(c)).map(c=>c.periodTo));}
function courseCard(c,lane,count,rows){
  const b=el('button','course');b.type='button';
  const [fill,ink,accent]=color(c);
  b.style.setProperty('--fill',fill);b.style.setProperty('--ink',ink);b.style.setProperty('--accent',accent);
  b.style.top='calc('+((c.periodFrom-1)/rows*100)+'% + 1px)';
  b.style.height='calc('+((c.periodTo-c.periodFrom+1)/rows*100)+'% - 2px)';
  b.style.left='calc('+lane/count*100+'% + 1px)';
  b.style.width='calc('+100/count+'% - 2px)';
  b.dataset.short=String(c.periodFrom===c.periodTo);
  b.append(el('strong','',c.name+(c.isMakeup?' · 补':'')));
  if(c.room||c.campus)b.append(el('span','',c.campus+c.room));
  if(c.teacher)b.append(el('span','teacher',c.teacher));
  b.setAttribute('aria-label',c.name+'：第 '+c.periodFrom+' 至 '+c.periodTo+' 节，'+(c.room||'地点未填写'));
  b.addEventListener('click',()=>showCourse(c));return b;
}
function renderDays(g,w){
  const start=M.dateAt(data.termStartDate,(w-1)*7);
  const fixed=M.coursesFor(data,w).filter(c=>!M.isExtra(c));
  const rows=rowCount();
  g.style.setProperty('--days',data.dayCount);g.style.setProperty('--rows',rows);g.replaceChildren();
  const days=['周一','周二','周三','周四','周五','周六','周日'];
  for(let d=0;d<data.dayCount;d++){
    const date=M.dateAt(start,d), current=date===M.today();
    const head=el('div','day-head'+(current?' current':''));head.append(el('strong','',days[d]),el('span','',compactDate(date)));g.append(head);
  }
  for(let d=0;d<data.dayCount;d++){
    const col=el('div','day-column'+(M.dateAt(start,d)===M.today()?' current':''));
    for(const {course,lane,count} of M.layout(fixed.filter(c=>c.day===d)))col.append(courseCard(course,lane,count,rows));
    g.append(col);
  }
}
function renderAxis(){const axis=$('time-axis'),rows=rowCount(),periods=el('div','periods');axis.style.setProperty('--rows',rows);axis.replaceChildren(el('div','corner','节次'));
  for(let i=1;i<=rows;i++){const p=data.periods.find(p=>p.index===i),cell=el('div','period');cell.append(el('b','',i),el('small','',p?.start||'--:--'),el('small','',p?.end||'--:--'));periods.append(cell);}axis.append(periods);
}
function render(){
  const empty=mode==='empty'||!data.courses.length;
  $('empty-state').hidden=!empty;$('schedule').hidden=empty;$('import').hidden=empty;
  $('backup').disabled=empty;$('clear').disabled=empty;
  if(empty){$('time-axis').replaceChildren();$('week-days').replaceChildren();return;}
  $('week').textContent='第 '+week+' 周';$('prev').disabled=week<=1;$('next').disabled=week>=data.totalWeeks;
  const start=M.dateAt(data.termStartDate,(week-1)*7);
  $('range').textContent=compactDate(start)+' – '+compactDate(M.dateAt(start,6));
  const active=M.coursesFor(data,week);
  $('empty-week').hidden=active.length>0;
  renderAxis();renderDays($('week-days'),week);
  const extras=active.filter(M.isExtra);$('extra').hidden=!extras.length;$('extra').textContent='其他 '+extras.length;$('extra-list').replaceChildren();
  for(const c of extras){const b=el('button','extra-button',c.name);b.onclick=()=>{$('extra-dialog').close();showCourse(c);};$('extra-list').append(b);}
}
function showCourse(c){
  const body=$('detail-body');body.replaceChildren(el('h2','',c.name));const [fill,ink,accent]=color(c);
  const heading=body.firstChild;heading.style.color=ink;heading.style.borderLeft='4px solid '+accent;heading.style.paddingLeft='12px';
  const startTime=data.periods.find(p=>p.index===c.periodFrom)?.start||c.startTime;
  const endTime=data.periods.find(p=>p.index===c.periodTo)?.end||c.endTime;
  const day=['周一','周二','周三','周四','周五','周六','周日'][c.day];
  const rows=[['教师',c.teacher],['地点',c.campus+c.room],['节次',M.isExtra(c)?'无固定节次':day+' · 第 '+c.periodFrom+(c.periodFrom===c.periodTo?'':'–'+c.periodTo)+' 节'],['时间',startTime&&endTime&&!M.isExtra(c)?startTime+' – '+endTime:''],['周次',c.weeks.join('、')+' 周'],['性质',c.kind],['学分',c.credits],['教学班',c.className],['备注',c.isMakeup?'补课':'']];
  for(const [label,value] of rows){if(!value)continue;const r=el('div','detail-row');r.append(el('span','',label),el('span','',value));body.append(r);}
  $('detail').querySelector('.primary').style.background=accent;$('detail').showModal();
}
const viewport=$('grid-viewport'),dayViewport=$('day-viewport');
const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
let motion=[],overlay=null,drag=null,suppressUntil=0;
function slideX(x){return 'translate3d('+x+'px,0,0)';}
function clearMotion(){for(const a of motion)a.cancel();motion=[];overlay?.remove();overlay=null;$('week-days').style.transform='';}
function makeOverlay(w){const g=el('div','week-days week-overlay');g.setAttribute('aria-hidden','true');g.inert=true;renderDays(g,w);dayViewport.append(g);return g;}
function playSlide(oldGrid,newGrid,oldFrom,oldTo,newFrom,newTo){
  const options={duration:250,easing:'cubic-bezier(.22,.75,.24,1)',fill:'both'};
  const animations=[oldGrid.animate([{transform:slideX(oldFrom)},{transform:slideX(oldTo)}],options),newGrid.animate([{transform:slideX(newFrom)},{transform:slideX(newTo)}],options)];motion=animations;
  Promise.all(animations.map(a=>a.finished)).then(()=>{if(motion===animations)clearMotion();},()=>{});
}
function setWeek(w,offset=0){
  const next=Math.min(data.totalWeeks,Math.max(1,w));if(next===week)return;
  const old=week,dir=Math.sign(next-old),width=dayViewport.clientWidth||viewport.clientWidth||0,g=$('week-days');
  clearMotion();
  const animate=width>0&&typeof g.animate==='function'&&!reducedMotion();
  if(animate)overlay=makeOverlay(old);
  week=next;render();
  if(animate)playSlide(overlay,g,offset,-dir*width,dir*width+offset,0);
}
function beginSwipe(e){
  if(e.isPrimary===false||e.button!==0||drag)return;
  clearMotion();suppressUntil=0;drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:Date.now(),width:dayViewport.clientWidth||viewport.clientWidth||0,offset:0,dir:0,active:false};
}
function moveSwipe(e){
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.active){if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){drag=null;return;}if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(dy)*1.2)return;drag.active=true;viewport.classList.toggle('dragging',true);if(e.pointerType!=='touch')viewport.setPointerCapture?.(e.pointerId);}
  e.preventDefault();const dir=dx<0?1:-1,valid=week+dir>=1&&week+dir<=data.totalWeeks;
  drag.offset=Math.max(-drag.width,Math.min(drag.width,dx))*(valid?1:.22);
  if(dir!==drag.dir){overlay?.remove();overlay=null;drag.dir=dir;if(valid&&drag.width&&!reducedMotion())overlay=makeOverlay(week+dir);}
  if(!reducedMotion()){$('week-days').style.transform=slideX(drag.offset);if(overlay)overlay.style.transform=slideX(dir*drag.width+drag.offset);}
}
function endSwipe(e,cancel=false){
  if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;viewport.classList.toggle('dragging',false);if(!d.active)return;
  suppressUntil=Date.now()+450;
  const distance=Math.abs(d.offset),threshold=Math.min(64,Math.max(30,d.width*.16));
  const valid=week+d.dir>=1&&week+d.dir<=data.totalWeeks;
  if(!cancel&&valid&&(distance>=threshold||(distance>=24&&Date.now()-d.at<220))){setWeek(week+d.dir,d.offset);return;}
  const g=$('week-days');if(overlay&&typeof g.animate==='function'&&!reducedMotion()){playSlide(g,overlay,d.offset,0,d.dir*d.width+d.offset,d.dir*d.width);}
  else if(typeof g.animate==='function'&&!reducedMotion()){const a=g.animate([{transform:slideX(d.offset)},{transform:slideX(0)}],{duration:180,easing:'ease-out',fill:'both'});motion=[a];a.finished.then(()=>{if(motion.includes(a))clearMotion();},()=>{});}
  else clearMotion();
}
// Native touch events avoid iOS implicit pointer capture and premature gesture cancellation.
const mousePointer=e=>e.pointerType!=='touch';
viewport.addEventListener('pointerdown',e=>{if(mousePointer(e))beginSwipe(e);});
viewport.addEventListener('pointermove',e=>{if(mousePointer(e))moveSwipe(e);});
viewport.addEventListener('pointerup',e=>{if(mousePointer(e))endSwipe(e);});
viewport.addEventListener('pointercancel',e=>{if(mousePointer(e))endSwipe(e,true);});
viewport.addEventListener('lostpointercapture',e=>{if(mousePointer(e)&&e.target===viewport)endSwipe(e,true);});
viewport.addEventListener('pointerleave',e=>{if(mousePointer(e)&&drag&&!drag.active)drag=null;});
const touchPointer=(e,t)=>({pointerId:t.identifier,pointerType:'touch',isPrimary:true,button:0,clientX:t.clientX,clientY:t.clientY,preventDefault:()=>{if(e.cancelable!==false)e.preventDefault();}});
const trackedTouch=list=>Array.from(list||[]).find(t=>drag&&t.identifier===drag.id);
viewport.addEventListener('touchstart',e=>{
  if(e.touches.length!==1){if(drag)endSwipe({pointerId:drag.id},true);return;}
  beginSwipe(touchPointer(e,e.touches[0]));
},{passive:true});
viewport.addEventListener('touchmove',e=>{
  if(e.touches.length!==1){if(drag)endSwipe({pointerId:drag.id},true);return;}
  const t=trackedTouch(e.touches);if(t)moveSwipe(touchPointer(e,t));
},{passive:false});
viewport.addEventListener('touchend',e=>{
  const t=trackedTouch(e.changedTouches);if(!t)return;
  const p=touchPointer(e,t);
  if(drag.active||Math.abs(p.clientX-drag.x)>=8)moveSwipe(p);
  if(drag?.active)p.preventDefault();
  endSwipe(p);
},{passive:false});
viewport.addEventListener('touchcancel',e=>{
  const t=trackedTouch(e.changedTouches);if(t)endSwipe(touchPointer(e,t),true);
},{passive:true});
viewport.addEventListener('click',e=>{if(e.detail&&Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
function replace(next,nextMode){clearMotion();data=next;mode=nextMode;week=M.currentWeek(data);const ok=save();if(ok)message('');render();if(nextMode==='imported')requestPersistence();return ok;}
function confirmReplace(){return mode!=='imported'||window.confirm('当前课表将被替换，请确认已备份需要保留的课表。');}
$('prev').onclick=()=>setWeek(week-1);$('next').onclick=()=>setWeek(week+1);$('today').onclick=()=>setWeek(M.currentWeek(data));
let pendingPdf=null, selectedSchool='synu', importType='pdf', importing=false;
$('import').onclick=()=>$('import-choice').showModal();
$('empty-import').onclick=$('import').onclick;
function pickFile(type){
  importType=type;selectedSchool=$('pdf-school').value;
  $('import-choice').close();
  $('file').accept=type==='pdf'?'.pdf,application/pdf':'.json,.ics,application/json,text/calendar';
  $('file').click();
}
$('choose-pdf').onclick=()=>pickFile('pdf');
$('choose-backup').onclick=()=>pickFile('backup');
function previewPdf(result,school){
  pendingPdf={...result,schoolId:school};
  $('pdf-summary').textContent=M.schools[school]+' · '+result.pages+' 页 · 识别到 '+result.courses.length+' 条课程安排';
  $('pdf-warnings').textContent=result.warnings.join(' ');$('pdf-warnings').hidden=!result.warnings.length;
  const list=$('pdf-list');list.replaceChildren();
  for(const c of result.courses){
    const row=el('div','pdf-course');row.append(el('strong','',c.name),el('span','', (M.isExtra(c)?'无固定节次':['周一','周二','周三','周四','周五','周六','周日'][c.day]+' · 第 '+c.periodFrom+'–'+c.periodTo+' 节')+' · '+c.weekSpec));
    const extra=[c.teacher,(c.campus||'')+(c.room||'')].filter(Boolean).join(' · ');if(extra)row.append(el('small','',extra));list.append(row);
  }
  $('pdf-start').value='';$('pdf-total').min=String(result.maxWeek);$('pdf-total').value=String(Math.max(20,result.maxWeek));
  $('pdf-error').hidden=true;$('pdf-preview').showModal();
}
$('file').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||importing)return;
  const isPdf=importType==='pdf'||/\.pdf$/i.test(f.name)||f.type==='application/pdf';
  if(f.size>(isPdf?window.TimetablePDF.MAX_FILE:3*1024*1024)){message('文件过大，请选择不超过 '+(isPdf?'12':'3')+' MB 的文件。',true);return;}
  importing=true;$('import').disabled=true;$('empty-import').disabled=true;
  try{
    if(isPdf){message('正在本地解析 PDF，请稍候…');const result=await window.TimetablePDF.parse(await f.arrayBuffer());message('');previewPdf(result,selectedSchool);}
    else {const next=M.parse(await f.text());if(!confirmReplace())return;replace(next,'imported');maybeSuggestInstall();}
  }catch(err){message('导入失败：'+err.message+' 原有课表未修改。',true);}
  finally{importing=false;$('import').disabled=false;$('empty-import').disabled=false;}
});
$('pdf-form').onsubmit=e=>{
  e.preventDefault();if(!pendingPdf)return;
  try{
    const start=$('pdf-start').value,total=Number($('pdf-total').value);
    if(M.monday(start)!==start)throw new Error('开学日期必须为第一周的星期一。');
    const p=pendingPdf;
    if(total<p.maxWeek)throw new Error('学期总周数不能小于课程的最晚周次。');
    const maxPeriod=Math.max(DEFAULT_TIMES.length,...p.courses.map(c=>c.periodTo));
    const keepTimes=mode==='empty'||data.schoolId===p.schoolId;
    const periods=Array.from({length:maxPeriod},(_,i)=>(keepTimes&&data.periods.find(t=>t.index===i+1))||defaultPeriod(i+1));
    const next=M.normalize({schemaVersion:1,source:'pdf',student:p.student,schoolId:p.schoolId,termStartDate:start,totalWeeks:total,dayCount:p.dayCount,periods,courses:p.courses});
    if(!confirmReplace())return;
    $('pdf-preview').close();pendingPdf=null;replace(next,'imported');maybeSuggestInstall();
  }catch(err){$('pdf-error').textContent=err.message;$('pdf-error').hidden=false;}
};
$('pdf-preview').addEventListener('close',()=>{pendingPdf=null;});
const settingTabs=['schedule','periods','data','about'];
let periodInputs=[];
function buildPeriodEditor(){
  const editor=$('period-editor');editor.replaceChildren();periodInputs=[];
  for(let i=1;i<=rowCount();i++){
    const p=data.periods.find(t=>t.index===i),r=el('div','period-edit-row'),start=el('input'),end=el('input');
    start.type=end.type='time';start.value=p?.start||'';end.value=p?.end||'';
    start.setAttribute('aria-label','第 '+i+' 节上课时间');end.setAttribute('aria-label','第 '+i+' 节下课时间');
    r.append(el('span','','第 '+i+' 节'),start,end);editor.append(r);periodInputs.push({index:i,start,end});
  }
  $('period-error').hidden=true;
}
let activeSettings='schedule',panelAnimation=null;
function settingsTab(name,animate=true){const dir=Math.sign(settingTabs.indexOf(name)-settingTabs.indexOf(activeSettings));activeSettings=name;$('settings-tabs').style.setProperty('--active-tab',settingTabs.indexOf(name));for(const tab of settingTabs){$('tab-'+tab).setAttribute('aria-pressed',String(name===tab));$('panel-'+tab).hidden=name!==tab;}
  panelAnimation?.cancel();const panel=$('panel-'+name);if(animate&&dir&&typeof panel.animate==='function'&&!reducedMotion())panelAnimation=panel.animate([{opacity:.15,transform:'translateX('+dir*16+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:210,easing:'cubic-bezier(.2,.75,.25,1)'});
}
for(const tab of settingTabs)$('tab-'+tab).onclick=()=>settingsTab(tab);
$('settings').onclick=()=>{$('start').value=data.termStartDate;$('total').value=data.totalWeeks;buildPeriodEditor();settingsTab('schedule',false);$('settings-dialog').showModal();};
$('default-periods').onclick=()=>{for(const p of periodInputs){const t=defaultPeriod(p.index);p.start.value=t.start;p.end.value=t.end;}$('period-error').hidden=true;};
$('period-form').onsubmit=e=>{
  e.preventDefault();
  try{
    const periods=periodInputs.map(p=>({index:p.index,start:p.start.value,end:p.end.value}));
    const next=M.normalize({...data,periods});clearMotion();data=next;const ok=save();if(ok)message('');render();$('settings-dialog').close();
  }catch(err){$('period-error').textContent=err.message;$('period-error').hidden=false;}
};
$('settings-form').onsubmit=e=>{
  e.preventDefault();const proposed=$('start').value,total=Number($('total').value);
  try{
    if(M.monday(proposed)!==proposed)throw new Error('开学日期须为星期一');
    const next=M.normalize({...data,termStartDate:proposed,totalWeeks:total});
    $('settings-dialog').close();replace(next,mode);
  }catch(err){alert(err.message+'，请保留现有课程的全部周次。');}
};
$('backup').onclick=()=>{
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');
  a.href=url;a.download='星启课表-'+M.today()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
$('restore-backup').onclick=()=>{$('settings-dialog').close();pickFile('backup');};
$('protect-storage').onclick=()=>requestPersistence(true);
const canClearCache=location.protocol!=='file:'&&!!window.caches;
$('clear-cache').hidden=!canClearCache;
$('clear-cache').onclick=async()=>{const output=$('cache-result');output.hidden=false;try{const keys=await window.caches.keys();await Promise.all(keys.filter(k=>k.startsWith('better-timetable-web-')).map(k=>window.caches.delete(k)));output.textContent='网页缓存已清理，课表数据保留。';}catch{output.textContent='未能清理网页缓存，请重试。';}};
function isIOS(){return /iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);}
let nativeInstall=null,installedNow=false,installSuggested=false;
const INSTALL_HINT_KEY='betterTimetable.web.installHint.v1';
function isStandalone(){return installedNow||navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches===true;}
function rememberInstallHint(){installSuggested=true;try{localStorage.setItem(INSTALL_HINT_KEY,'1');}catch{}}
function hasInstallHint(){if(installSuggested)return true;try{return localStorage.getItem(INSTALL_HINT_KEY)==='1';}catch{return false;}}
function updateInstall(){const standalone=isStandalone();$('install').hidden=standalone||(!isIOS()&&!nativeInstall);$('install-about').hidden=standalone;}
function maybeSuggestInstall(){
  if(!isIOS()||isStandalone()||location.protocol!=='https:'||mode==='empty'||!data.courses.length||hasInstallHint())return;
  if(document.querySelector?.('dialog[open]'))return;
  rememberInstallHint();$('install-suggestion').showModal();
}
async function openInstall(){
  if($('settings-dialog').open)$('settings-dialog').close();if($('install-suggestion').open)$('install-suggestion').close();rememberInstallHint();
  if(nativeInstall){const prompt=nativeInstall;nativeInstall=null;try{await prompt.prompt();}catch{$('install-dialog').showModal();}updateInstall();return;}
  $('install-dialog').showModal();
}
$('install').onclick=openInstall;$('install-about').onclick=openInstall;$('install-guide').onclick=openInstall;
window.addEventListener?.('beforeinstallprompt',e=>{e.preventDefault();nativeInstall=e;updateInstall();});
window.addEventListener?.('appinstalled',()=>{installedNow=true;nativeInstall=null;rememberInstallHint();updateInstall();});
window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change',updateInstall);updateInstall();
$('clear').onclick=()=>{if(!window.confirm('确定清除当前课表？未备份的课程将无法恢复。'))return;$('settings-dialog').close();replace(blankData(),'empty');};
$('extra').onclick=()=>$('extra-dialog').showModal();
$('help').onclick=()=>{$('settings-dialog').close();$('help-dialog').showModal();};
for(const b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
load();render();updateStorageUI();const startupRecovery=recoverMirror();startupRecovery.then(maybeSuggestInstall);
if(navigator.storage?.persisted)navigator.storage.persisted().then(granted=>{storageProtected=granted;updateStorageUI();}).catch(()=>{});
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
