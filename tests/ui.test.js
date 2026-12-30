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
function boot(saved,failSave=false){
  class Element{constructor(){this.children=[];this.textContent='';this.hidden=false;this.dataset={};this.attributes={};this.style={setProperty(){}};this.classList={toggle(){}};}append(...els){this.children.push(...els);}replaceChildren(...els){this.children=els;}setAttribute(k,v){this.attributes[k]=v;}addEventListener(){}showModal(){this.open=true;}close(){this.open=false;}}
  const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  let stored=saved;const context=vm.createContext({window:{Timetable:M},document:{getElementById:id=>{assert.ok(nodes[id],`missing #${id}`);return nodes[id];},createElement:()=>new Element(),querySelectorAll:()=>[]},localStorage:{getItem:()=>stored?JSON.stringify(stored):null,setItem:(_,v)=>{if(failSave)throw Error('storage blocked');stored=JSON.parse(v);}},navigator:{},location:{protocol:'file:'}});
  vm.runInContext(script,context);return {nodes,context,getSaved:()=>stored};
}
test('restored timetable opens directly without personal header or success banner',()=>{
  const {nodes}=boot({mode:'imported',data:{...M.demo(),source:'pdf',student:{name:'测试学生',term:'测试学期'},schoolId:'synu'}});
  assert.ok(nodes.grid.children.length>0);assert.equal(nodes.status.textContent,'');assert.ok(nodes['empty-state'].hidden);assert.equal(nodes.schedule.hidden,false);assert.ok(!nodes.term&&!nodes.school&&!nodes['notice-text']);assert.match(html,/<header[^>]*>[\s\S]*?id="import"[\s\S]*?<\/header>/);
});
test('settings categories, editable periods, saved times, and plain week label',()=>{
  const d=M.demo();const {nodes,context,getSaved}=boot({mode:'imported',data:d});
  assert.match(nodes.week.textContent,/第 1 周/);assert.doesNotMatch(html,/<select id="week"|清除浏览器数据、无痕模式或更换设备可能导致课表丢失/);
  nodes.next.onclick();assert.equal(nodes.week.textContent,'第 2 周');
  nodes.settings.onclick();assert.equal(nodes['panel-schedule'].hidden,false);nodes['tab-periods'].onclick();assert.equal(nodes['panel-schedule'].hidden,true);assert.equal(nodes['panel-periods'].hidden,false);assert.equal(nodes['tab-periods'].attributes['aria-pressed'],'true');
  const inputs=nodes['period-editor'].children[0].children;inputs[1].value='08:30';inputs[2].value='08:20';nodes['period-form'].onsubmit({preventDefault(){}});assert.equal(nodes['period-error'].hidden,false);assert.equal(getSaved().data.periods[0].start,d.periods[0].start);
  inputs[2].value='09:10';nodes['period-form'].onsubmit({preventDefault(){}});assert.equal(getSaved().data.periods[0].start,'08:30');assert.equal(getSaved().data.periods[0].end,'09:10');assert.equal(nodes.week.textContent,'第 2 周');
  const periods=nodes.grid.children[1+d.dayCount];assert.equal(periods.children[0].children[1].textContent,'08:30');assert.equal(periods.children[0].children[2].textContent,'09:10');
  const restored=boot(getSaved());assert.equal(restored.nodes.grid.children[1+d.dayCount].children[0].children[1].textContent,'08:30');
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
    const {nodes,context}=boot(saved);assert.equal(nodes.schedule.hidden,true);assert.equal(nodes['empty-state'].hidden,false);assert.equal(nodes.grid.children.length,0);assert.equal(vm.runInContext('data.courses.length',context),0);nodes['empty-import'].onclick();assert.equal(nodes['import-choice'].open,true);assert.equal(nodes.import.hidden,true);
  }
  assert.doesNotMatch(html,/恢复示例课表|当前支持两校的文字层 PDF|直接选择教务系统导出的原始课表文件|PDF 通常不含具体上下课时间|pdf-use-default/);
  const css=fs.readFileSync(path.join(__dirname,'../style.css'),'utf8');assert.match(css,/\.schedule-card,\.schedule-card \*[^{]*\{[^}]*-webkit-user-select:none;user-select:none/);
});
test('PDF submission stores untimed lesson periods and immediately displays the imported schedule',()=>{
  const {nodes,context}=boot(null);const d=M.demo();context.sample={student:{},schoolId:'synu',dayCount:5,maxWeek:20,courses:d.courses,pages:1,warnings:[]};
  vm.runInContext("previewPdf(sample,'synu')",context);nodes['pdf-start'].value=d.termStartDate;nodes['pdf-form'].onsubmit({preventDefault(){}});
  assert.equal(nodes.schedule.hidden,false);assert.equal(nodes['empty-state'].hidden,true);assert.ok(vm.runInContext('data.periods.every(p=>!p.start&&!p.end)',context));assert.equal(nodes['pdf-preview'].open,false);
});
test('course cards scale with the row count and extra courses do not extend the calendar',()=>{
  const d=M.demo(),data={...d,courses:[{id:'late',name:'晚课',day:0,periodFrom:10,periodTo:11,weeks:[1]},{id:'extra',name:'其他课程',day:0,periodFrom:0,periodTo:0,weeks:[1]}]};
  const {nodes,context}=boot({mode:'imported',data});
  const last=vm.runInContext("courseCard({name:'晚课',periodFrom:10,periodTo:11},0,1,11)",context);
  const pct=s=>Number(s.match(/([\d.]+)%/)[1]);assert.ok(Math.abs(pct(last.style.top)+pct(last.style.height)-100)<1e-9);assert.equal(nodes.extra.hidden,false);assert.equal(nodes.extra.textContent,'其他 1');assert.equal(nodes['extra-list'].children.length,1);assert.match(html,/<dialog id="extra-dialog">/);assert.doesNotMatch(html,/<footer>/);
});
