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
  }catch(e){message('�޷��ָ����ؿα����Ѵ�ʾ����ԭʼ�ļ������µ��롣',true);}
  week=M.currentWeek(data);
}
function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function save(){
  try{localStorage.setItem(KEY,JSON.stringify({mode,data}));persisted=true;return true;}
  catch{persisted=false;message('������޷�����α����뵼�����ݣ��ر�ҳ�����ܶ�ʧ��',true);return false;}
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
  b.append(el('strong','',c.name+(c.isMakeup?' �� ��':'')));
  if(c.room||c.campus)b.append(el('span','',c.campus+c.room));
  if(c.teacher)b.append(el('span','teacher',c.teacher));
  b.setAttribute('aria-label',c.name+'���� '+c.periodFrom+' �� '+c.periodTo+' �ڣ�'+(c.room||'�ص�δ��д'));
  b.addEventListener('click',()=>showCourse(c));return b;
}
function render(){
  $('term').textContent=data.student.term||'�ҵĿα�';
  $('school').textContent=(M.schools[data.schoolId]||'')+(data.student.name?(M.schools[data.schoolId]?' �� ':'')+data.student.name:'')||'���ؿα�';
  $('notice-text').textContent=mode==='demo'?'��ǰΪʾ���α��������Լ����ļ����ɿ�ʼʹ�á�':mode==='empty'?'��δ����α�����ѡ�� JSON ��׿�� ICS �ļ���':data.source==='ics'?'ICS �������ļ��еĿγ��¼���'+(persisted?'�ѱ����ڱ��ء�':'����������δ���档'):(persisted?'�α��ѱ����ڱ��أ����´���������ɲ鿴��':'�α����ڵ�ǰҳ�棬�뵼�����ݡ�');
  const select=$('week');select.replaceChildren();
  for(let i=1;i<=data.totalWeeks;i++){const opt=el('option','', '�� '+i+' ��');opt.value=i;select.append(opt);}
  select.value=String(week);$('prev').disabled=week<=1;$('next').disabled=week>=data.totalWeeks;
  const start=M.dateAt(data.termStartDate,(week-1)*7);
  $('range').textContent=compactDate(start)+' �C '+compactDate(M.dateAt(start,6));
  const active=M.coursesFor(data,week), fixed=active.filter(c=>!M.isExtra(c));
  const rows=Math.max(1,...data.periods.map(p=>p.index),...data.courses.filter(c=>!M.isExtra(c)).map(c=>c.periodTo));
  $('count').textContent=active.length+' �ſ�';$('empty-week').hidden=active.length>0;
  const g=$('grid');g.style.setProperty('--days',data.dayCount);g.style.setProperty('--rows',rows);g.replaceChildren();
  g.append(el('div','corner','�ڴ�'));
  const days=['��һ','�ܶ�','����','����','����','����','����'];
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
  const day=['��һ','�ܶ�','����','����','����','����','����'][c.day];
  const rows=[['��ʦ',c.teacher],['�ص�',c.campus+c.room],['�ڴ�',M.isExtra(c)?'�޹̶��ڴ�':day+' �� �� '+c.periodFrom+(c.periodFrom===c.periodTo?'':'�C'+c.periodTo)+' ��'],['ʱ��',startTime&&endTime&&!M.isExtra(c)?startTime+' �C '+endTime:''],['�ܴ�',c.weeks.join('��')+' ��'],['����',c.kind],['ѧ��',c.credits],['��ѧ��',c.className],['��ע',c.isMakeup?'����':'']];
  for(const [label,value] of rows){if(!value)continue;const r=el('div','detail-row');r.append(el('span','',label),el('span','',value));body.append(r);}
  $('detail').querySelector('.primary').style.background=accent;$('detail').showModal();
}
function setWeek(w){week=Math.min(data.totalWeeks,Math.max(1,w));render();}
function replace(next,nextMode){data=next;mode=nextMode;week=M.currentWeek(data);const ok=save();render();return ok;}
function confirmReplace(){return mode!=='imported'||window.confirm('��ǰ�α������滻����ȷ���ѱ�����Ҫ�����Ŀα���������');}
$('prev').onclick=()=>setWeek(week-1);$('next').onclick=()=>setWeek(week+1);$('today').onclick=()=>setWeek(M.currentWeek(data));$('week').onchange=e=>setWeek(Number(e.target.value));
$('import').onclick=()=>$('file').click();
$('file').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  if(f.size>3*1024*1024){message('��ѡ�񲻳��� 3 MB �Ŀα��ļ���',true);return;}
  try{const next=M.parse(await f.text());if(!confirmReplace())return;if(replace(next,'imported'))message('�ɹ����� '+next.courses.length+' ���γ̰��š�');}
  catch(err){message('����ʧ�ܣ�'+err.message+'��ԭ�пα�δ�޸ġ�',true);}
});
$('settings').onclick=()=>{$('start').value=data.termStartDate;$('total').value=data.totalWeeks;$('settings-dialog').showModal();};
$('settings-form').onsubmit=e=>{
  e.preventDefault();const proposed=$('start').value,total=Number($('total').value);
  try{
    if(M.monday(proposed)!==proposed)throw new Error('��ѧ����ӦΪ����һ');
    const next=M.normalize({...data,termStartDate:proposed,totalWeeks:total});
    $('settings-dialog').close();if(replace(next,mode))message('�����ѱ��档');
  }catch(err){alert(err.message+'�������������пγ̵�����ܴΣ�');}
};
$('backup').onclick=()=>{
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');
  a.href=url;a.download='�����α�-'+M.today()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
$('demo').onclick=()=>{if(!confirmReplace())return;$('settings-dialog').close();if(replace(M.demo(),'demo'))message('�ѻָ�ʾ���α���');};
$('clear').onclick=()=>{if(!window.confirm('ȷ�������ǰ�α���δ���ݵĿγ̽��޷��ָ���'))return;$('settings-dialog').close();const blank={...M.demo(),student:{term:''},courses:[]};if(replace(M.normalize(blank),'empty'))message('���ؿα��������');};
$('help').onclick=()=>$('help-dialog').showModal();
for(const b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
load();render();
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
