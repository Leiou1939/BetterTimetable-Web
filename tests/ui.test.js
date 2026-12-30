const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('../model');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function boot(saved,failSave=false){
  class Element{constructor(){this.children=[];this.textContent='';this.hidden=false;this.dataset={};this.style={setProperty(){}};this.classList={toggle(){}};}append(...els){this.children.push(...els);}replaceChildren(...els){this.children=els;}setAttribute(){}addEventListener(){}}
  const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const context=vm.createContext({window:{Timetable:M},document:{getElementById:id=>{assert.ok(nodes[id],`missing #${id}`);return nodes[id];},createElement:()=>new Element(),querySelectorAll:()=>[]},localStorage:{getItem:()=>saved?JSON.stringify(saved):null,setItem:()=>{if(failSave)throw Error('storage blocked');}},navigator:{},location:{protocol:'file:'}});
  vm.runInContext(script,context);return {nodes,context};
}
test('restored timetable opens directly without personal header or success banner',()=>{
  const {nodes}=boot({mode:'imported',data:{...M.demo(),source:'pdf',student:{name:'测试学生',term:'测试学期'},schoolId:'synu'}});
  assert.ok(nodes.grid.children.length>0);assert.equal(nodes.status.textContent,'');assert.ok(nodes.count.hidden);assert.ok(!nodes.term&&!nodes.school&&!nodes['notice-text']);assert.match(html,/<header[^>]*>[\s\S]*?id="import"[\s\S]*?<\/header>/);
});
test('successful replacement clears status, unsuccessful storage still warns',()=>{
  let {nodes,context}=boot(null);assert.equal(nodes.count.textContent,'示例课表');vm.runInContext("message('处理中');replace(M.demo(),'imported')",context);assert.equal(nodes.status.textContent,'');assert.ok(nodes.count.hidden);
  ({nodes,context}=boot(null,true));vm.runInContext("replace(M.demo(),'imported')",context);assert.match(nodes.status.textContent,/无法保存课表/);
});
test('course cards scale with the row count and extra courses do not extend the calendar',()=>{
  const d=M.demo(),data={...d,courses:[{id:'late',name:'晚课',day:0,periodFrom:10,periodTo:11,weeks:[1]},{id:'extra',name:'其他课程',day:0,periodFrom:0,periodTo:0,weeks:[1]}]};
  const {nodes,context}=boot({mode:'imported',data});
  const last=vm.runInContext("courseCard({name:'晚课',periodFrom:10,periodTo:11},0,1,11)",context);
  const pct=s=>Number(s.match(/([\d.]+)%/)[1]);assert.ok(Math.abs(pct(last.style.top)+pct(last.style.height)-100)<1e-9);assert.equal(nodes.extra.hidden,false);assert.equal(nodes.extra.textContent,'其他 1');assert.equal(nodes['extra-list'].children.length,1);assert.match(html,/<dialog id="extra-dialog">/);assert.doesNotMatch(html,/<footer>/);
});
