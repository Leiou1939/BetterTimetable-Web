const test=require('node:test');
const assert=require('node:assert/strict');
const {deflateSync}=require('node:zlib');
const PDF=require('../pdf');
const M=require('../model');

// All fixtures are purpose-built, synthetic class data, not a student's PDF.
const be=s=>Buffer.from(s,'utf16le').swap16().toString('hex');
function fixture({mapping=false,compressed=true,multiple=false,scan=false,invalid=false,rotated=false,continuationNoHeader=false}={}){
  const chars=new Map();
  function encoded(s){if(!mapping)return be(s);return Array.from(s,ch=>{if(!chars.has(ch))chars.set(ch,chars.size+1);return chars.get(ch).toString(16).padStart(4,'0');}).join('');}
  const text=(x,y,s)=>`1 0 0 1 ${x} ${y} Tm\n<${encoded(s)}> Tj\n`;
  const header=()=>['星期一','星期二','星期三','星期四','星期五','星期六','星期日'].map((s,i)=>text(85+i*100,720,s)).join('');
  const rects=Array.from({length:7},(_,i)=>`${60+i*100} 180 100 570 re S\n`).join('');
  let p=rects+'BT\n/F1 10 Tf\n'+text(50,780,'2026-2027学年第1学期')+header()+text(35,680,'1')+text(35,620,'2');
  p+=text(65,680,'高等数学')+text(65,668,'(1-2节)1-16周(单)')+text(65,656,'/教师:测试教师/场地:A101')+text(165,650,'程序设计(3-4节)2-16周(双)/教室:B202');
  p+=text(65,600,'大学英语(5-6节)3-4周,6-8周/教师:示例教师')+'ET\n';
  let p2=rects+'BT\n/F1 10 Tf\n'+(continuationNoHeader?'':header())+text(35,670,'7')+text(265,680,'大学物理')+text(265,668,'(7-8节)10-12周/教师:示例教师/地点:C303')+'ET\n';
  if(scan)p='q /Im0 Do Q';if(invalid)p='BT /F1 10 Tf '+text(35,680,'普通说明文档')+' ET';
  if(rotated){p='q 0 1 -1 0 850 0 cm\n'+p+'Q\n';p2='q 0 1 -1 0 850 0 cm\n'+p2+'Q\n';}
  function stream(content,flate=compressed){let b=Buffer.from(content,'latin1');if(flate)b=deflateSync(b);return Buffer.concat([Buffer.from(`<< /Length ${b.length}${flate?' /Filter /FlateDecode':''} >>\nstream\n`),b,Buffer.from('\nendstream')]);}
  const objs=[null,'<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Count ${multiple?2:1} /Kids [3 0 R${multiple?' 6 0 R':''}] >>`, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 850] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',`<< /Type /Font /Subtype /Type0 /BaseFont /TestFont /Encoding /${mapping?'Identity-H':'UniGB-UCS2-H'}${mapping?' /ToUnicode 8 0 R':''} >>`,stream(p)];
  if(multiple){objs[6]='<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents [7 0 R] >>';objs[7]=stream(p2);}
  if(mapping){const pairs=[...chars].map(([ch,n])=>`<${n.toString(16).padStart(4,'0')}> <${be(ch)}>`).join('\n');objs[8]=stream(`${chars.size} beginbfchar\n${pairs}\nendbfchar`);}
  const chunks=[Buffer.from('%PDF-1.4\n')],offsets=[0];let cursor=chunks[0].length;
  for(let i=1;i<objs.length;i++){if(objs[i]===undefined){offsets[i]=0;continue;}offsets[i]=cursor;const b=Buffer.concat([Buffer.from(`${i} 0 obj\n`),Buffer.isBuffer(objs[i])?objs[i]:Buffer.from(objs[i]),Buffer.from('\nendobj\n')]);chunks.push(b);cursor+=b.length;}
  chunks.push(Buffer.from(`xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map(o=>o?String(o).padStart(10,'0')+' 00000 n ':'0000000000 00000 f ').join('\n')}\ntrailer\n<< /Root 1 0 R /Size ${objs.length} >>\nstartxref\n${cursor}\n%%EOF\n`));return Buffer.concat(chunks);
}
test('direct uncompressed Chinese PDF: weekday, periods, room, parity and split weeks',async()=>{
  const p=await PDF.parse(fixture({compressed:false}));assert.equal(p.courses.length,3);assert.equal(p.student.term,'2026-2027学年第1学期');
  const a=p.courses.find(c=>c.name==='高等数学');assert.deepEqual(a.weeks,[1,3,5,7,9,11,13,15]);assert.equal(a.day,0);assert.equal(a.periodFrom,1);assert.equal(a.room,'A101');assert.equal(a.teacher,'测试教师');
  assert.deepEqual(p.courses.find(c=>c.name==='大学英语').weeks,[3,4,6,7,8]);assert.deepEqual(p.courses.find(c=>c.name==='程序设计').weeks,[2,4,6,8,10,12,14,16]);
});
test('compressed PDF with ToUnicode font mapping and a second page',async()=>{
  const p=await PDF.parse(fixture({mapping:true,multiple:true}));assert.equal(p.pages,2);assert.equal(p.courses.length,4);const c=p.courses.find(c=>c.name==='大学物理');assert.equal(c.day,2);assert.equal(c.periodTo,8);assert.equal(c.room,'C303');assert.deepEqual(c.weeks,[10,11,12]);
});
test('rotated landscape PDF preserves weekdays and continuation without header',async()=>{
  const p=await PDF.parse(fixture({mapping:true,multiple:true,rotated:true,continuationNoHeader:true}));assert.equal(p.courses.length,4);assert.equal(p.courses.find(c=>c.name==='高等数学').day,0);assert.equal(p.courses.find(c=>c.name==='大学物理').day,2);assert.equal(p.courses.find(c=>c.name==='大学物理').periodFrom,7);
});
test('unscheduled footer courses preserve week ranges and never invent periods',async()=>{
  const pages=await PDF.readPDF(fixture({rotated:true}));pages.push({rects:[],runs:[{x:20,y:10,size:12,text:'其他课程：选修实践测试教师(共2周)/5-6周/无;示例创新课程某教师(共3周)/7-9周/无;'}]});const p=PDF.parsePages(pages);const items=p.courses.filter(c=>M.isExtra(c));assert.equal(items.length,2);assert.deepEqual(items.find(c=>c.name==='选修实践').weeks,[5,6]);assert.equal(items.find(c=>c.name==='选修实践').teacher,'测试教师');assert.equal(items.find(c=>c.name.includes('示例创新')).periodFrom,0);assert.ok(p.warnings.some(s=>s.includes('保留原文')));
});
test('PDF data fits the persistent model and round-trips as JSON backup',async()=>{
  const p=await PDF.parse(fixture());const d=M.normalize({schemaVersion:1,source:'pdf',schoolId:'synu',termStartDate:'2026-08-31',totalWeeks:20,student:p.student,courses:p.courses,dayCount:p.dayCount});assert.equal(d.source,'pdf');assert.deepEqual(M.parse(JSON.stringify(d)),d);assert.equal(M.coursesFor(d,1).length,1);
});
test('reject image-only, wrong layout and non-PDF without generating courses',async()=>{
  await assert.rejects(PDF.parse(fixture({scan:true})),/星期表头/);await assert.rejects(PDF.parse(fixture({invalid:true})),/星期表头/);await assert.rejects(PDF.parse(Buffer.from('not a PDF')),/PDF/);
});
test('per-segment week parity and unsupported week / period validation',()=>{
  assert.deepEqual(PDF.parseWeeks('1-5周(单),6-10周(双)').weeks,[1,3,5,6,8,10]);assert.equal(PDF.parseCard('示例(2-1节)1-4周',0),null);assert.equal(PDF.parseCard('示例(1-2节)31-40周',0),null);assert.equal(PDF.parseCard('示例(1-2节)/教师:示例',0),null);
});
