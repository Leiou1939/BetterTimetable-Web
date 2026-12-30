'use strict';
const M=window.Timetable, $=id=>document.getElementById(id);
const KEY='betterTimetable.web.v1';
let data=M.demo(), mode='demo', week=1, persisted=false;
function load(){
  try{
    const saved=localStorage.getItem(KEY);
    if(saved){
      const s=JSON.parse(saved);
      if(s.mode==='empty'){mode='empty';data=M.normalize(s.data);}
      else {data=M.normalize(s.data);mode=s.mode==='demo'?'demo':'imported';}
      persisted=true;
    }
  }catch(e){message('无法恢复本地课表，请从示例或备份文件重新导入。',true);}
  week=M.currentWeek(data);
}
function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function save(){
  try{localStorage.setItem(KEY,JSON.stringify({mode,data}));persisted=true;return true;}
  catch{persisted=false;message('浏览器无法保存课表，请导出备份，关闭页面后可能丢失。',true);return false;}
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
const colors=[
  ['#dcecff','#2d65b0','#2569d7'],['#e0f2e9','#267453','#35a777'],['#eee7fc','#6844a5','#9270da'],
  ['#fff0d9','#906023','#dda147'],['#fce6e9','#a3435b','#e57590'],['#e0f2f7','#29748c','#46a8bd'],
  ['#e9ebfd','#495ca1','#7889d8']
];
function color(c){let h=0;for(const x of c.name)h=(Math.imul(h,31)+x.codePointAt(0))|0;return colors[(h>>>0)%colors.length];}
function compactDate(s){return Number(s.slice(5,7))+'/'+Number(s.slice(8));}
function courseCard(c,lane,count){
  const b=el('button','course');b.type='button';
  const [fill,ink,accent]=color(c);
  b.style.setProperty('--fill',fill);b.style.setProperty('--ink',ink);b.style.setProperty('--accent',accent);
  b.style.top='calc(var(--period) * '+(c.periodFrom-1)+' + 3px)';
  b.style.height='calc(var(--period) * '+(c.periodTo-c.periodFrom+1)+' - 6px)';
  b.style.left='calc('+lane/count*100+'% + 3px)';
  b.style.width='calc('+100/count+'% - 6px)';
  b.dataset.short=String(c.periodFrom===c.periodTo);
  b.append(el('strong','',c.name+(c.isMakeup?' · 补':'')));
  if(c.room||c.campus)b.append(el('span','',c.campus+c.room));
  if(c.teacher)b.append(el('span','teacher',c.teacher));
  b.setAttribute('aria-label',c.name+'：第 '+c.periodFrom+' 至 '+c.periodTo+' 节，'+(c.room||'地点未填写'));
  b.addEventListener('click',()=>showCourse(c));return b;
}
function render(){
  $('term').textContent=data.student.term||'我的课表';
  $('school').textContent=(M.schools[data.schoolId]||'')+(data.student.name?(M.schools[data.schoolId]?' · ':'')+data.student.name:'')||'本地课表';
  $('notice-text').textContent=mode==='demo'?'当前为示例课表。选择高校并直接导入教务 PDF 即可开始。':mode==='empty'?'尚未导入课表，请选择教务 PDF 或备份文件。':(data.source==='ics'?'ICS 仅包含文件中的课程事件。':data.source==='pdf'?'PDF 课表已导入，请核对原表。':'')+(persisted?'已保存在本地，下次打开仍可查看。':'当前课表尚未保存，请导出备份。');
  const select=$('week');select.replaceChildren();
  for(let i=1;i<=data.totalWeeks;i++){const opt=el('option','', '第 '+i+' 周');opt.value=i;select.append(opt);}
  select.value=String(week);$('prev').disabled=week<=1;$('next').disabled=week>=data.totalWeeks;
  const start=M.dateAt(data.termStartDate,(week-1)*7);
  $('range').textContent=compactDate(start)+' – '+compactDate(M.dateAt(start,6));
  const active=M.coursesFor(data,week), fixed=active.filter(c=>!M.isExtra(c));
  const rows=Math.max(1,...data.periods.map(p=>p.index),...data.courses.filter(c=>!M.isExtra(c)).map(c=>c.periodTo));
  $('count').textContent=active.length+' 门课';$('empty-week').hidden=active.length>0;
  const g=$('grid');g.style.setProperty('--days',data.dayCount);g.style.setProperty('--rows',rows);g.replaceChildren();
  g.append(el('div','corner','节次'));
  const days=['周一','周二','周三','周四','周五','周六','周日'];
  for(let d=0;d<data.dayCount;d++){
    const date=M.dateAt(start,d), current=date===M.today();
    const head=el('div','day-head'+(current?' current':''));head.append(el('strong','',days[d]),el('span','',compactDate(date)));g.append(head);
  }
  const periods=el('div','periods');
  for(let i=1;i<=rows;i++){const p=data.periods.find(p=>p.index===i),cell=el('div','period');cell.append(el('b','',i));if(p?.start)cell.append(el('small','',p.start),el('small','',p.end));periods.append(cell);}
  g.append(periods);
  for(let d=0;d<data.dayCount;d++){
    const col=el('div','day-column'+(M.dateAt(start,d)===M.today()?' current':''));
    for(const {course,lane,count} of M.layout(fixed.filter(c=>c.day===d)))col.append(courseCard(course,lane,count));
    g.append(col);
  }
  const extras=active.filter(M.isExtra);$('extra').hidden=!extras.length;$('extra-list').replaceChildren();
  for(const c of extras){const b=el('button','extra-button',c.name);b.onclick=()=>showCourse(c);$('extra-list').append(b);}
}
function showCourse(c){
  const body=$('detail-body');body.replaceChildren(el('h2','',c.name));const [fill,ink,accent]=color(c);
  const heading=body.firstChild;heading.style.color=ink;heading.style.borderLeft='4px solid '+accent;heading.style.paddingLeft='12px';
  const startTime=c.startTime||data.periods.find(p=>p.index===c.periodFrom)?.start;
  const endTime=c.endTime||data.periods.find(p=>p.index===c.periodTo)?.end;
  const day=['周一','周二','周三','周四','周五','周六','周日'][c.day];
  const rows=[['教师',c.teacher],['地点',c.campus+c.room],['节次',M.isExtra(c)?'无固定节次':day+' · 第 '+c.periodFrom+(c.periodFrom===c.periodTo?'':'–'+c.periodTo)+' 节'],['时间',startTime&&endTime&&!M.isExtra(c)?startTime+' – '+endTime:''],['周次',c.weeks.join('、')+' 周'],['性质',c.kind],['学分',c.credits],['教学班',c.className],['备注',c.isMakeup?'补课':'']];
  for(const [label,value] of rows){if(!value)continue;const r=el('div','detail-row');r.append(el('span','',label),el('span','',value));body.append(r);}
  $('detail').querySelector('.primary').style.background=accent;$('detail').showModal();
}
function setWeek(w){week=Math.min(data.totalWeeks,Math.max(1,w));render();}
function replace(next,nextMode){data=next;mode=nextMode;week=M.currentWeek(data);const ok=save();render();return ok;}
function confirmReplace(){return mode!=='imported'||window.confirm('当前课表将被替换，请确认已备份需要保留的课表。');}
$('prev').onclick=()=>setWeek(week-1);$('next').onclick=()=>setWeek(week+1);$('today').onclick=()=>setWeek(M.currentWeek(data));$('week').onchange=e=>setWeek(Number(e.target.value));
let pendingPdf=null, selectedSchool='synu', importType='pdf', importing=false;
$('import').onclick=()=>$('import-choice').showModal();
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
  $('pdf-start').value='';$('pdf-total').min=String(result.maxWeek);$('pdf-total').value=String(Math.max(20,result.maxWeek));$('pdf-use-default').checked=false;
  $('pdf-error').hidden=true;$('pdf-preview').showModal();
}
$('file').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||importing)return;
  const isPdf=importType==='pdf'||/\.pdf$/i.test(f.name)||f.type==='application/pdf';
  if(f.size>(isPdf?window.TimetablePDF.MAX_FILE:3*1024*1024)){message('文件过大，请选择不超过 '+(isPdf?'12':'3')+' MB 的文件。',true);return;}
  importing=true;$('import').disabled=true;
  try{
    if(isPdf){message('正在本地解析 PDF，请稍候…');const result=await window.TimetablePDF.parse(await f.arrayBuffer());message('');previewPdf(result,selectedSchool);}
    else {const next=M.parse(await f.text());if(!confirmReplace())return;if(replace(next,'imported'))message('成功导入 '+next.courses.length+' 条课程安排。');}
  }catch(err){message('导入失败：'+err.message+' 原有课表未修改。',true);}
  finally{importing=false;$('import').disabled=false;}
});
$('pdf-form').onsubmit=e=>{
  e.preventDefault();if(!pendingPdf)return;
  try{
    const start=$('pdf-start').value,total=Number($('pdf-total').value);
    if(M.monday(start)!==start)throw new Error('开学日期必须为第一周的星期一。');
    const p=pendingPdf;
    if(total<p.maxWeek)throw new Error('学期总周数不能小于课程的最晚周次。');
    const maxPeriod=Math.max(10,...p.courses.map(c=>c.periodTo));
    const periods=$('pdf-use-default').checked?undefined:Array.from({length:maxPeriod},(_,i)=>({index:i+1,start:'',end:''}));
    const next=M.normalize({schemaVersion:1,source:'pdf',student:p.student,schoolId:p.schoolId,termStartDate:start,totalWeeks:total,dayCount:p.dayCount,periods,courses:p.courses});
    if(!confirmReplace())return;
    $('pdf-preview').close();pendingPdf=null;if(replace(next,'imported'))message('成功导入 '+next.courses.length+' 条 PDF 课程安排。');
  }catch(err){$('pdf-error').textContent=err.message;$('pdf-error').hidden=false;}
};
$('pdf-preview').addEventListener('close',()=>{pendingPdf=null;});
$('settings').onclick=()=>{$('start').value=data.termStartDate;$('total').value=data.totalWeeks;$('settings-dialog').showModal();};
$('settings-form').onsubmit=e=>{
  e.preventDefault();const proposed=$('start').value,total=Number($('total').value);
  try{
    if(M.monday(proposed)!==proposed)throw new Error('开学日期须为星期一');
    const next=M.normalize({...data,termStartDate:proposed,totalWeeks:total});
    $('settings-dialog').close();if(replace(next,mode))message('设置已保存。');
  }catch(err){alert(err.message+'，请保留现有课程的全部周次。');}
};
$('backup').onclick=()=>{
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');
  a.href=url;a.download='星启课表-'+M.today()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
 $('demo').onclick=()=>{if(!confirmReplace())return;$('settings-dialog').close();if(replace(M.demo(),'demo'))message('已恢复示例课表。');};
 $('clear').onclick=()=>{if(!window.confirm('确定清除当前课表？未备份的课程将无法恢复。'))return;$('settings-dialog').close();const blank={...M.demo(),student:{term:''},courses:[]};if(replace(M.normalize(blank),'empty'))message('本地课表已清除。');};
$('help').onclick=()=>$('help-dialog').showModal();
for(const b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
load();render();
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
