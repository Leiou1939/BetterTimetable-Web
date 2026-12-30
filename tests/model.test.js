const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../model');
const fixture=()=>({schemaVersion:1,student:{term:'����ѧ��'},termStartDate:'2026-08-31',totalWeeks:20,dayCount:5,schoolId:'sie',periods:[{index:1,start:'08:20',end:'09:05'},{index:2,start:'09:10',end:'09:55'}],courses:[{id:'a',name:'�ߵ���ѧ',teacher:'����ʦ',room:'A101',day:0,periodFrom:1,periodTo:2,weeks:[1,3,5]},{id:'b',name:'ʵ����',day:0,periodFrom:0,periodTo:0,weeks:[2]},{id:'c',name:'��ĩ�γ�',day:6,periodFrom:1,periodTo:1,weeks:[1]}]});
test('Android JSON and roundtrip',()=>{const d=M.parse(JSON.stringify(fixture()));assert.equal(d.courses[0].name,'�ߵ���ѧ');assert.equal(d.dayCount,7);assert.deepEqual(M.parse(JSON.stringify(d)),d);});
test('week dates, before/after term and leap year',()=>{const d=M.normalize(fixture());assert.equal(M.weekOf(d,'2026-08-30'),0);assert.equal(M.weekOf(d,'2026-09-07'),2);assert.equal(M.dateAt('2028-02-28',1),'2028-02-29');assert.equal(M.monday('2026-12-30'),'2026-12-28');});
test('week filtering and extra courses',()=>{const d=M.normalize(fixture());assert.deepEqual(M.coursesFor(d,2).map(c=>c.name),['ʵ����']);assert.equal(M.isExtra(d.courses[1]),true);assert.equal(M.coursesFor(d,3).length,1);});
test('invalid input rejected',()=>{assert.throws(()=>M.parse('bad'));assert.throws(()=>M.normalize({...fixture(),termStartDate:'2026-02-30'}));assert.throws(()=>M.normalize({...fixture(),termStartDate:'2026-09-01'}));assert.throws(()=>M.normalize({...fixture(),totalWeeks:2}));assert.throws(()=>M.normalize({...fixture(),schemaVersion:2}));});
test('overlaps use different lanes; separate blocks use one lane',()=>{const l=M.layout([{periodFrom:1,periodTo:2},{periodFrom:2,periodTo:3},{periodFrom:5,periodTo:5}]);assert.deepEqual(l.map(x=>[x.lane,x.count]),[[0,2],[1,2],[0,1]]);});
test('demo reflects actual current week',()=>{const d=M.demo();assert.equal(M.currentWeek(d),1);assert.equal(d.courses.length,13);});
test('Android ICS UTC conversion, folded lines, repeated weeks, alarm exclusion',()=>{
 const event=(date,w)=>['BEGIN:VEVENT','DTSTART:'+date+'T002000Z','DTEND:'+date+'T020500Z','SUMMARY:[�γ̱�] �ߵ���ѧ @A101','LOCATION:A101','DESCRIPTION:�� '+w+' ��  �� 1-2 ��\\n��ʦ������ʦ\\n��',' �أ�A101','BEGIN:VALARM','DESCRIPTION:����','END:VALARM','END:VEVENT'].join('\r\n');
 const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//�γ̱� App//Timetable//CN','X-WR-CALNAME:����ѧ��','X-WR-TIMEZONE:Asia/Shanghai',event('20260907',2),event('20260921',4),'END:VCALENDAR'].join('\r\n');
 const d=M.parse(ics);assert.equal(d.termStartDate,'2026-08-31');assert.equal(d.totalWeeks,4);assert.equal(d.courses.length,1);assert.equal(d.courses[0].name,'�ߵ���ѧ');assert.equal(d.courses[0].teacher,'����ʦ');assert.deepEqual(d.courses[0].weeks,[2,4]);assert.equal(d.courses[0].startTime,'08:20');assert.equal(d.courses[0].endTime,'09:55');assert.equal(M.parse(JSON.stringify(d)).source,'ics');
});
test('unrelated ICS fails rather than inventing schedule',()=>assert.throws(()=>M.parse('BEGIN:VCALENDAR\nEND:VCALENDAR')));
