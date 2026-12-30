/* Android schemaVersion 1 and Android calendar export. No network APIs. */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const schools = { synu: '沈阳师范大学', sau: '沈阳航空航天大学', sie: '沈阳工程学院' };
  const defaultPeriods = ['08:20-09:05','09:10-09:55','10:10-10:55','11:00-11:45','13:15-14:00','14:05-14:50','15:00-15:45','15:50-16:35','17:30-18:15','18:25-19:10'].map((v,i)=>({index:i+1,start:v.slice(0,5),end:v.slice(6)}));
  const fail = msg => { throw new Error(msg); };
  const str = v => typeof v === 'string' ? v.trim() : '';
  const int = (v,min,max,label) => Number.isInteger(v) && v>=min && v<=max ? v : fail(label+'不合法');
  const stamp = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) fail('开学日期格式不正确');
    const n = Date.parse(s+'T00:00:00Z');
    if (!Number.isFinite(n) || new Date(n).toISOString().slice(0,10)!==s) fail('日期不合法');
    return n;
  };
  const dateAt = (s,d=0) => new Date(stamp(s)+d*DAY).toISOString().slice(0,10);
  const today = () => { const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); };
  const monday = s => dateAt(s,-((new Date(stamp(s)).getUTCDay()+6)%7));
  const weekOf = (data,s=today()) => Math.floor((stamp(s)-stamp(data.termStartDate))/DAY/7)+1;
  const currentWeek = d => Math.min(d.totalWeeks,Math.max(1,weekOf(d)));
  const isExtra = c => c.periodFrom===0 || c.periodTo===0;
  const validTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  function normalize(raw) {
    if (!raw || typeof raw!=='object' || Array.isArray(raw) || raw.schemaVersion!==1 || !Array.isArray(raw.courses)) fail('请选择星启课表 schemaVersion 1 的 JSON 文件');
    const start = str(raw.termStartDate);
    stamp(start);
    if (monday(start)!==start) fail('开学日期应为第一周的星期一');
    const totalWeeks = int(raw.totalWeeks,1,30,'学期周数');
    let dayCount = int(raw.dayCount??7,5,7,'每周天数');
    if(raw.courses.length>2000) fail('课程数量超出 Beta 支持范围');
    const periods = (Array.isArray(raw.periods)&&raw.periods.length?raw.periods:defaultPeriods).map(p=>{
      if (!p || typeof p!=='object') fail('作息时间格式错误');
      const index=int(p.index,1,24,'节次'), start=str(p.start), end=str(p.end);
      if ((start||end) && (!validTime(start)||!validTime(end)||start>=end)) fail('第 '+index+' 节时间不合法');
      return {index,start,end};
    }).sort((a,b)=>a.index-b.index);
    if(new Set(periods.map(p=>p.index)).size!==periods.length) fail('节次重复');
    const courses=raw.courses.map((c,i)=>{
      if(!c||typeof c!=='object'||!str(c.name)) fail('第 '+(i+1)+' 门课程缺少名称');
      const day=int(c.day,0,6,'星期'), periodFrom=int(c.periodFrom,0,24,'开始节次'), periodTo=int(c.periodTo,0,24,'结束节次');
      if (periodFrom>0&&periodTo>0&&periodFrom>periodTo) fail('课程结束节次早于开始节次');
      if(!Array.isArray(c.weeks)) fail('课程缺少上课周次');
      const weeks=[...new Set(c.weeks.map(w=>int(w,1,totalWeeks,'课程周次')))].sort((a,b)=>a-b);
      if (periodFrom && periodTo) dayCount=Math.max(dayCount,day+1);
      const fields={}; for (const k of ['name','teacher','room','campus','className','kind','credits','hours','weekSpec']) fields[k]=str(c[k]);
      const course={...fields,id:str(c.id)||'course-'+i,day,periodFrom,periodTo,weeks,isMakeup:c.isMakeup===true};
      if (validTime(c.startTime)&&validTime(c.endTime)&&c.startTime<c.endTime) Object.assign(course,{startTime:c.startTime,endTime:c.endTime});
      return course;
    });
    return {schemaVersion:1, student:{name:str(raw.student?.name),studentId:str(raw.student?.studentId),term:str(raw.student?.term)},termStartDate:start,totalWeeks,dayCount,schoolId:str(raw.schoolId),periods,courses,source:['ics','pdf'].includes(raw.source)?raw.source:'json'};
  }
  const unescapeICS = s => s.replace(/\\([nN,;\\])/g,(_,c)=>c.toLowerCase()==='n'?'\n':c);
  function parseICS(text) {
    const lines=text.replace(/^\uFEFF/,'').replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
    if(!lines.includes('BEGIN:VCALENDAR')||!lines.some(l=>/^PRODID:-\/\/(?:课程表|星启课表) App\/\/Timetable\/\/CN$/.test(l))) fail('仅支持星启课表 Android 版导出的 ICS 文件');
    const timezone=lines.find(l=>l.startsWith('X-WR-TIMEZONE:'))?.slice(14)||'Asia/Shanghai';
    let fmt; try {fmt=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});} catch {fail('无法识别 ICS 时区');}
    function local(s,subtract=0) {
      const m=/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s||'');
      if(!m) fail('ICS 中存在不支持的日期时间');
      const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6])-subtract*60000);
      const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));
      return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
    }
    let event=null, alarm=false, termStart=null, maxWeek=1;
    const groups=new Map(), slots=new Map();
    const addTime=(i,k,v)=>{if(!slots.has(i))slots.set(i,{index:i,start:new Set(),end:new Set()}); slots.get(i)[k].add(v);};
    for(const line of lines) {
      if(line==='BEGIN:VEVENT'){event={}; alarm=false;continue;}
      if(!event)continue;
      if(line==='BEGIN:VALARM'){alarm=true;continue;} if(line==='END:VALARM'){alarm=false;continue;}
      if(line==='END:VEVENT'){
        const e=event;event=null;
        const desc=unescapeICS(e.DESCRIPTION||''), match=/第\s*(\d+)\s*周\s+第\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*节/.exec(desc);
        if(!match)fail('ICS 事件缺少星启课表周次或节次信息');
        const week=int(+match[1],1,30,'周次'), from=int(+match[2],1,24,'开始节次'), to=int(+(match[3]||match[2]),from,24,'结束节次');
        const s=local(e.DTSTART), t=local(e.DTEND,10); // Android adds 10 minutes to event end
        if(s.date!==t.date||s.time>=t.time)fail('ICS 上课时间不合法');
        const start=dateAt(monday(s.date),-(week-1)*7);
        if(termStart&&start!==termStart)fail('ICS 周次与日期不一致，无法可靠还原');
        termStart=start;maxWeek=Math.max(maxWeek,week);
        const day=(new Date(stamp(s.date)).getUTCDay()+6)%7;
        const room=unescapeICS(e.LOCATION||''), teacher=/教师[:：]([^\n]+)/.exec(desc)?.[1]||'';
        let name=unescapeICS(e.SUMMARY||'').replace(/^\s*\[(?:课程表|星启课表)\]\s*/,'');
        if(room) name=name.replace(/\s+@[^@]+$/,'').trim();
        if(!name)fail('ICS 课程名称为空');
        const key=JSON.stringify([name,teacher,room,day,from,to,s.time,t.time]);
        if(!groups.has(key))groups.set(key,{id:'ics-'+groups.size,name,teacher,room,day,periodFrom:from,periodTo:to,weeks:[],startTime:s.time,endTime:t.time});
        groups.get(key).weeks.push(week);
        addTime(from,'start',s.time);addTime(to,'end',t.time);
        continue;
      }
      if(alarm)continue;
      const colon=line.indexOf(':');if(colon>0)event[line.slice(0,colon).split(';')[0]]=line.slice(colon+1);
    }
    if(!groups.size||event)fail('ICS 文件没有完整的课程事件');
    const last=Math.max(...[...groups.values()].map(c=>c.periodTo));
    const periods=Array.from({length:last},(_,i)=>{
      const p=slots.get(i+1), s=p&&p.start.size===1?[...p.start][0]:'', t=p&&p.end.size===1?[...p.end][0]:'';
      return {index:i+1,start:s&&t&&s<t?s:'',end:s&&t&&s<t?t:''};
    });
    return normalize({schemaVersion:1,source:'ics',student:{term:unescapeICS(lines.find(l=>l.startsWith('X-WR-CALNAME:'))?.slice(13)||'')},termStartDate:termStart,totalWeeks:maxWeek,dayCount:7,periods,courses:[...groups.values()]});
  }
  function parse(text) {const clean=text.replace(/^\uFEFF/,'').trim(); if(clean.startsWith('BEGIN:VCALENDAR'))return parseICS(clean); let raw;try{raw=JSON.parse(clean);}catch{fail('无法读取文件，请使用 PDF、JSON 或 Android 版导出的 ICS');}return normalize(raw);}
  const coursesFor=(d,w)=>d.courses.filter(c=>c.weeks.includes(w));
  function layout(courses) {
    const sorted=[...courses].sort((a,b)=>a.periodFrom-b.periodFrom||a.periodTo-b.periodTo);
    let groups=[],cluster=[],end=0;
    for(const c of sorted){if(cluster.length&&c.periodFrom>end){groups.push(cluster);cluster=[];end=0;}cluster.push(c);end=Math.max(end,c.periodTo);}
    if(cluster.length)groups.push(cluster);
    return groups.flatMap(g=>{const lanes=[];const out=g.map(c=>{let lane=lanes.findIndex(e=>e<c.periodFrom);if(lane<0)lane=lanes.length;lanes[lane]=c.periodTo;return {course:c,lane};});return out.map(e=>({...e,count:lanes.length}));});
  }
  function demo() {
    const start=monday(today()), weeks=Array.from({length:20},(_,i)=>i+1);
    const entries=[['高等数学','张老师','教学楼 A201',0,1,2],['程序设计基础','李老师','实验楼 302',1,1,2],['大学英语','王老师','教学楼 B104',2,1,2],['离散数学','赵老师','教学楼 A203',3,1,2],['大学物理','陈老师','教学楼 C101',4,1,2],['大学物理','陈老师','教学楼 C101',0,3,4],['线性代数','刘老师','教学楼 A305',2,3,4],['体育','周老师','操场',1,5,6],['程序设计基础','李老师','实验楼 302',3,5,6],['大学英语','王老师','教学楼 B104',4,3,4],['物理实验','陈老师','实验楼 105',0,7,8],['线性代数','刘老师','教学楼 A305',2,7,8],['计算机导论','孙老师','教学楼 B201',4,5,6]];
    return normalize({schemaVersion:1,student:{term:'示例课表'},termStartDate:start,totalWeeks:20,dayCount:5,schoolId:'',periods:defaultPeriods,courses:entries.map(([name,teacher,room,day,periodFrom,periodTo],i)=>({id:'demo-'+i,name,teacher,room,day,periodFrom,periodTo,weeks:i===10?weeks.filter(w=>w%2===1):weeks}))});
  }
  const api={normalize,parse,parseICS,stamp,dateAt,today,monday,weekOf,currentWeek,coursesFor,isExtra,layout,demo,schools};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Timetable=api;
})(globalThis);
