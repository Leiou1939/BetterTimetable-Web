/* Browser-only reader for the SYNU / SAU educational-system PDF layout.
 * Based on BetterTimetable's Android PdfDocument / TimetablePdfParser.
 * No fetch, upload, OCR, PDF scripts or remote dependencies. */
(function(root){
  'use strict';
  const MAX_FILE=12*1024*1024, MAX_STREAM=16*1024*1024, MAX_TOTAL=48*1024*1024;
  const fail=m=>{throw new Error(m);};
  const latin=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return s;};
  const hexBytes=h=>{h=h.replace(/\s/g,'');if(h.length%2)h+='0';return Uint8Array.from(h.match(/../g)||[],v=>parseInt(v,16));};
  const utf16=b=>new TextDecoder('utf-16be').decode(b);
  const refs=s=>[...s.matchAll(/(\d+)\s+\d+\s+R\b/g)].map(m=>+m[1]);
  const weekdayNames=['星期一','星期二','星期三','星期四','星期五','星期六','星期日'];
  const dayOf=s=>{const t=s.trim().replace(/\s/g,'');const m=/^(?:星期|周)([一二三四五六日天])$/.exec(t);return m?(m[1]==='天'?6:'一二三四五六日'.indexOf(m[1])):-1;};
  const MARK=/[（(]\s*(\d{1,2})\s*[-~－–—至]\s*(\d{1,2})\s*节\s*[)）]/g;
  const WEEK=/((?:\d{1,2}\s*[-~－–—至]\s*\d{1,2}|\d{1,2})(?:\s*[,，]\s*(?:\d{1,2}\s*[-~－–—至]\s*\d{1,2}|\d{1,2}))*)\s*周\s*(?:[（(]\s*([单双])\s*(?:周)?\s*[)）])?/g;
  const labels={'校区':'campus','场地':'room','地点':'room','教室':'room','任课教师':'teacher','教师':'teacher','老师':'teacher','教学班':'className','课程性质简称':'kind','课程性质':'kind','总学时':'hours','学分':'credits','教学班组成':'ignore','考核方式':'ignore','课程学时组成':'ignore','周学时':'ignore','选课备注':'ignore'};
  const LABEL=new RegExp('('+Object.keys(labels).sort((a,b)=>b.length-a.length).join('|')+')\\s*[:：]','g');
  function fields(blob){const out={};const matches=[...blob.matchAll(LABEL)];for(let i=0;i<matches.length;i++){const m=matches[i],key=labels[m[1]],value=blob.slice(m.index+m[0].length,matches[i+1]?.index??blob.length).split(/[\/;；]/)[0].trim();if(key!=='ignore'&&value&&!out[key])out[key]=value;}return out;}
  function allMarks(s){return [...s.matchAll(MARK)];}
  function parseWeeks(s){const weeks=new Set();const specs=[];let previous=-1;
    for(const m of s.matchAll(WEEK)){if(previous>=0&&!/^[\s,，]*$/.test(s.slice(previous,m.index)))break;previous=m.index+m[0].length;specs.push(m[0].trim());
      for(const part of m[1].split(/[,，]/)){const n=/^\s*(\d{1,2})(?:\s*[-~－–—至]\s*(\d{1,2}))?\s*$/.exec(part);if(!n)continue;const a=+n[1],b=+(n[2]||n[1]);if(a<1||b>30||a>b)continue;for(let w=a;w<=b;w++)if(!m[2]||(m[2]==='单'?w%2===1:w%2===0))weeks.add(w);}}
    return {weeks:[...weeks].sort((a,b)=>a-b),weekSpec:specs.join(',')};
  }
  function parseCard(blob,day){const marks=allMarks(blob);if(!marks.length)return null;const m=marks[0],tail=blob.slice(m.index+m[0].length,marks[1]?.index??blob.length),head=blob.slice(0,m.index).split(/[\/;；]/).pop();
    let name=head.replace(WEEK,'').replace(/^(?:\s*星期[一二三四五六日天]|\s*周[一二三四五六日天])+/,'').replace(/^[^A-Za-z\u3400-\u9fff（(]+/,'').trim();
    if(!name||name.length>60||/[:：\uFFFD]/.test(name)||!Number.isInteger(day)||day<0||day>6)return null;
    const periodFrom=+m[1],periodTo=+m[2];if(periodFrom<1||periodTo>24||periodTo<periodFrom)return null;
    const weekInfo=parseWeeks(tail);if(!weekInfo.weeks.length)return null;
    return {name,day,periodFrom,periodTo,...weekInfo,...fields(tail)};
  }
  function cmapTable(text){const map=new Map();const key=h=>h.replace(/\s/g,'').toUpperCase();
    for(const b of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))for(const m of b[1].matchAll(/<([0-9a-f\s]+)>\s*<([0-9a-f\s]+)>/gi))map.set(key(m[1]),utf16(hexBytes(m[2])));
    for(const b of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))for(const m of b[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(<([0-9a-f]+)>|\[([^\]]*)\])/gi)){
      const a=parseInt(m[1],16),z=parseInt(m[2],16),len=m[1].length;if(z<a||z-a>65535)continue;
      const values=m[5]?[...m[5].matchAll(/<([0-9a-f]+)>/gi)].map(x=>x[1]):null;
      for(let n=a;n<=z;n++){let dst=values?values[n-a]:null;if(!values){const init=m[4];if(init.length<=8)dst=(parseInt(init,16)+n-a).toString(16).padStart(init.length,'0');}if(dst)map.set(n.toString(16).padStart(len,'0').toUpperCase(),utf16(hexBytes(dst)));}
      if(map.size>100000)fail('PDF 字体映射过大，无法安全读取。');
    }return map;
  }
  function decode(b,font){if(!b.length)return '';const map=font?.map;
    if(map?.size){const sizes=[...new Set([...map.keys()].map(k=>k.length/2))].sort((a,b)=>b-a);let t='';for(let i=0;i<b.length;){let found=false;for(const sz of sizes){if(i+sz>b.length)continue;const k=[...b.subarray(i,i+sz)].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();if(map.has(k)){t+=map.get(k);i+=sz;found=true;break;}}if(!found){t+='\uFFFD';i+=sizes.at(-1)||1;}}return t;}
    const enc=font?.encoding||'UniGB-UCS2-H';if(b[0]===254&&b[1]===255)return utf16(b.subarray(2));
    if(/UCS2|UTF16|Identity/i.test(enc))return utf16(b.subarray(0,b.length-b.length%2));
    if(/GBK|GB-EUC|GB18030/i.test(enc))return new TextDecoder('gb18030').decode(b);
    return new TextDecoder('windows-1252').decode(b);
  }
  function tokenize(s){const out=[];let i=0;const ws=c=>c!==undefined&&/\s|\x00/.test(c),delimiter=c=>c===undefined||ws(c)||'[]<>()/%'.includes(c);
    while(i<s.length){let c=s[i];if(ws(c)){i++;continue;}if(c==='%'){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue;}
      if(c==='('){i++;let depth=1,bytes=[];while(i<s.length&&depth){c=s[i++];if(c==='\\'){if(i>=s.length)break;const n=s[i++];if(/[0-7]/.test(n)){let o=n;while(o.length<3&&/[0-7]/.test(s[i]||'x'))o+=s[i++];bytes.push(parseInt(o,8)&255);}else if(n==='\r'||n==='\n'){if(n==='\r'&&s[i]==='\n')i++;}else bytes.push(({n:10,r:13,t:9,b:8,f:12})[n]??n.charCodeAt(0));}else if(c==='('){depth++;bytes.push(40);}else if(c===')'){if(--depth)bytes.push(41);}else bytes.push(c.charCodeAt(0)&255);}out.push({type:'text',value:Uint8Array.from(bytes)});continue;}
      if(c==='<'&&s[i+1]!=='<'){const end=s.indexOf('>',i+1);if(end<0)break;const h=s.slice(i+1,end);if(/^[0-9a-f\s]*$/i.test(h))out.push({type:'text',value:hexBytes(h)});i=end+1;continue;}
      if(c==='['||c===']'){out.push(c);i++;continue;}if(c==='/' ){let j=++i;while(!delimiter(s[i]))i++;out.push({type:'name',value:s.slice(j,i)});continue;}
      if(delimiter(c)){i++;continue;}let j=i++;while(!delimiter(s[i]))i++;const t=s.slice(j,i);out.push(/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(t)?Number(t):t);
      if(out.length>500000)fail('PDF 页面内容过于复杂。');
    }return out;
  }
  function textRuns(content,fonts){const runs=[],rects=[];let stack=[],arrays=[],font=null,size=12,x=0,y=0,lx=0,ly=0,leading=0,inText=false,transform=[1,0,0,1,0,0],saved=[];
    const render=(text)=>{if(!inText||!text)return;const [a,b,c,d,e,f]=transform;const X=a*x+c*y+e,Y=b*x+d*y+f,S=Math.abs(size)*Math.max(Math.hypot(a,b),Math.hypot(c,d));if(!Number.isFinite(X)||!Number.isFinite(Y)||!Number.isFinite(S))return;runs.push({x:X,y:Y,size:S||12,text});x+=size*[...text].reduce((n,ch)=>n+(/[\x00-\x7f]/.test(ch)?0.5:1),0);};
    const nums=n=>stack.slice(-n).map(Number),move=(dx,dy)=>{lx+=dx;ly+=dy;x=lx;y=ly;};
    for(const t of tokenize(content)){if(t==='['){arrays.push(stack);stack=[];continue;}if(t===']'){const a=stack;stack=arrays.pop()||[];stack.push(a);continue;}if(typeof t!=='string'){stack.push(t);continue;}if(arrays.length){stack.push(t);continue;}
      if(t==='q')saved.push([...transform]);else if(t==='Q')transform=saved.pop()||[1,0,0,1,0,0];else if(t==='cm'&&stack.length>=6){const [a,b,c,d,e,f]=transform,[g,h,i,j,k,l]=nums(6);transform=[a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f];}
      else if(t==='BT'){inText=true;x=y=lx=ly=0;}else if(t==='ET')inText=false;else if(t==='Tf'){font=fonts.get(stack.at(-2)?.value)||null;size=Math.abs(+stack.at(-1))||12;}else if(t==='Tm'&&stack.length>=6){const n=nums(6);x=lx=n[4];y=ly=n[5];}else if(t==='Td'||t==='TD'){const [dx,dy]=nums(2);if(t==='TD')leading=-dy;move(dx,dy);}else if(t==='TL')leading=+stack.at(-1)||0;else if(t==='T*')move(0,-leading);
      else if(t==='Tj'||t==="'"||t==='"'){if(t!=='Tj')move(0,-leading);const val=stack.at(-1);if(val?.type==='text')render(decode(val.value,font));}else if(t==='TJ'){const a=stack.at(-1);if(Array.isArray(a)){let text='';for(const v of a)if(v?.type==='text')text+=decode(v.value,font);render(text);}}
      else if(t==='re'&&stack.length>=4){const [rx,ry,w,h]=nums(4),[a,b,c,d,e,f]=transform;const corners=[[rx,ry],[rx+w,ry],[rx,ry+h],[rx+w,ry+h]].map(([u,v])=>[a*u+c*v+e,b*u+d*v+f]);const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]),left=Math.min(...xs),bottom=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-bottom;if(width>2&&height>2)rects.push({x:left,y:bottom,w:width,h:height});}
      stack=[];if(runs.length>60000)fail('PDF 文字数量超出支持范围。');
    }return {runs,rects};
  }
  function mergeShort(runs){if(runs.length<2||runs.filter(r=>r.text.trim().length<=2).length*10<runs.length*6)return runs;
    const sorted=[...runs].sort((a,b)=>b.y-a.y||a.x-b.x),out=[];let prev=null;for(const r of sorted){const c=out.at(-1);if(c&&prev&&Math.abs(c.y-r.y)<=Math.max(1,c.size*.5)&&r.x>=prev.x&&r.x-prev.x<=Math.max(2,prev.size*1.45)&&prev.text.trim().length<=2){c.text+=r.text;}else out.push({...r});prev=r;}return out;
  }
  async function readPDF(input){const bytes=input instanceof Uint8Array?input:new Uint8Array(input);if(bytes.length<8||bytes.length>MAX_FILE)fail('PDF 文件大小无效或超过 12 MB。');const raw=latin(bytes);if(!/%PDF-\d\.\d/.test(raw.slice(0,1024)))fail('所选文件不是有效的 PDF。');if(/\/Encrypt\s+\d+\s+\d+\s+R/.test(raw))fail('暂不支持加密 PDF，请导出未加密课表。');
    const objs=new Map();const ore=/(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;let m;
    while((m=ore.exec(raw))){const start=ore.lastIndex;let end=raw.indexOf('endobj',start);if(end<0)break;const sm=/\bstream(?:\r\n|\n|\r)/.exec(raw.slice(start,end));if(sm){const bodyStart=start+sm.index+sm[0].length,head=raw.slice(start,start+sm.index),length=/\/Length\s+(\d+)\b(?!\s+\d+\s+R)/.exec(head);let streamEnd=length?bodyStart+Number(length[1]):raw.indexOf('endstream',bodyStart);if(streamEnd<bodyStart||streamEnd>raw.length)fail('PDF 数据流长度异常。');const eos=raw.indexOf('endstream',streamEnd);if(eos<0)fail('PDF 数据流不完整。');end=raw.indexOf('endobj',eos+9);if(end<0)fail('PDF 对象不完整。');objs.set(+m[1],{head,stream:bytes.subarray(bodyStart,streamEnd)});}else objs.set(+m[1],{head:raw.slice(start,end)});ore.lastIndex=end+6;if(objs.size>20000)fail('PDF 对象数量超出支持范围。');}
    const cached=new Map();let inflated=0;async function stream(id){if(cached.has(id))return cached.get(id);const o=objs.get(id);if(!o?.stream)return '';let data=o.stream;
      if(/\/Filter\b/.test(o.head)){if(!/\/Filter\s*(?:\[\s*)?\/FlateDecode\s*(?:\])?/.test(o.head)||!/\bFlateDecode\b/.test(o.head))fail('PDF 使用了暂不支持的压缩方式。');if(typeof DecompressionStream==='undefined')fail('当前浏览器不支持 PDF 解压，请升级系统和浏览器。');let reader;try{reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();let parts=[],n=0;while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>MAX_STREAM||inflated+n>MAX_TOTAL){await reader.cancel();fail('PDF 解压内容超过安全限制。');}parts.push(value);}data=new Uint8Array(n);let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length;}}catch(e){if(e.message.includes('安全限制'))throw e;fail('PDF 数据解压失败，文件可能损坏。');}}
      if(data.length>MAX_STREAM||inflated+data.length>MAX_TOTAL)fail('PDF 解压内容超过安全限制。');inflated+=data.length;const result=latin(data);cached.set(id,result);return result;}
    const pageIds=[...objs].filter(([,o])=>/\/Type\s*\/Page\b/.test(o.head)&&!/\/Type\s*\/Pages\b/.test(o.head)).map(([id])=>id);if(!pageIds.length)fail('没有找到可读取的 PDF 页面（暂不支持对象流或扫描件）。');if(pageIds.length>30)fail('课表 PDF 页数超过支持范围。');
    const catalog=[...objs.values()].find(o=>/\/Type\s*\/Catalog\b/.test(o.head)),tree=Number(/\/Pages\s+(\d+)\s+\d+\s+R/.exec(catalog?.head||'')?.[1]),ordered=[],visited=new Set();function walk(id){if(visited.has(id)||visited.size>2000)return;visited.add(id);const o=objs.get(id);if(!o)return;if(pageIds.includes(id)){ordered.push(id);return;}const kids=/\/Kids\s*\[([^\]]*)\]/.exec(o.head);if(kids)refs(kids[1]).forEach(walk);}if(tree)walk(tree);if(ordered.length!==pageIds.length)ordered.splice(0,ordered.length,...pageIds.sort((a,b)=>a-b));
    const fontCache=new Map();async function getFont(id){if(fontCache.has(id))return fontCache.get(id);const o=objs.get(id),head=o?.head||'',encoding=/\/Encoding\s*\/([A-Za-z0-9_.-]+)/.exec(head)?.[1]||(/\/Subtype\s*\/Type0\b/.test(head)?'Identity-H':'WinAnsiEncoding'),unicode=/\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(head);const f={encoding,map:unicode?cmapTable(await stream(+unicode[1])):null};fontCache.set(id,f);return f;}
    function fontRefs(head){let d=/\/Font\s*<<([\s\S]*?)>>/.exec(head)?.[1];if(!d){const id=/\/Font\s+(\d+)\s+\d+\s+R/.exec(head);if(id)d=objs.get(+id[1])?.head;}return [...(d||'').matchAll(/\/([A-Za-z0-9_.-]+)\s+(\d+)\s+\d+\s+R/g)].map(m=>[m[1],+m[2]]);}
    const globalFonts=new Map();for(const o of objs.values())for(const [name,id] of fontRefs(o.head))if(!globalFonts.has(name))globalFonts.set(name,id);
    function resources(id){const fonts=new Map(globalFonts),chain=[],seen=new Set();while(id&&!seen.has(id)&&chain.length<20){seen.add(id);const h=objs.get(id)?.head||'';chain.unshift(h);id=Number(/\/Parent\s+(\d+)\s+\d+\s+R/.exec(h)?.[1]);}for(const h of chain){const res=/\/Resources\s+(\d+)\s+\d+\s+R/.exec(h);for(const [name,fid] of fontRefs(res?objs.get(+res[1])?.head||'':h))fonts.set(name,fid);}return fonts;}
    const pages=[];for(const id of ordered){const h=objs.get(id).head,contents=/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(h);if(!contents)continue;const fonts=new Map();for(const [name,fid] of resources(id))fonts.set(name,await getFont(fid));const parts=[];for(const cid of refs(contents[1]))parts.push(await stream(cid));pages.push(textRuns(parts.join('\n'),fonts));}return pages;
  }
  // Some campus exports store the entire landscape layout under a 90° PDF
  // graphics transform. Orient the actual weekday axis, not the page width;
  // continuation pages without a repeated header inherit its orientation.
  const rotations=[(x,y)=>[x,y],(x,y)=>[y,-x],(x,y)=>[-x,-y],(x,y)=>[-y,x]];
  function rotatePage(page,rotation){const f=rotations[rotation],runs=mergeShort(page.runs.map(r=>{const [x,y]=f(r.x,r.y);return {...r,x,y};})),rects=page.rects.map(r=>{const points=[[r.x,r.y||0],[r.x+r.w,r.y||0],[r.x,(r.y||0)+(r.h||0)],[r.x+r.w,(r.y||0)+(r.h||0)]].map(([x,y])=>f(x,y)),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);return {x:Math.min(...xs),w:Math.max(...xs)-Math.min(...xs),y:Math.min(...ys),h:Math.max(...ys)-Math.min(...ys)};});return {runs,rects};}
  function headerRow(runs){const candidates=runs.filter(r=>dayOf(r.text)>=0);let best=[];for(const anchor of candidates){const row=candidates.filter(r=>Math.abs(r.y-anchor.y)<=Math.max(4,anchor.size*.65)).sort((a,b)=>a.x-b.x);const unique=[];for(const r of row){const d=dayOf(r.text),prev=unique.at(-1);if(prev&&dayOf(prev.text)===d)continue;if(prev&&(d<=dayOf(prev.text)||r.x<=prev.x+1)){if(unique.length>best.length)best=[...unique];unique.length=0;}unique.push(r);}if(unique.length>best.length)best=unique;}return best;}
  function orientPages(input){const choices=input.map(page=>rotations.map((_,i)=>{const p=rotatePage(page,i);return {rotation:i,page:p,header:headerRow(p.runs)};}).sort((a,b)=>b.header.length-a.header.length));const anchor=choices.map(c=>c[0]).sort((a,b)=>b.header.length-a.header.length)[0];if(!anchor?.header.length)fail('未找到星期表头。请使用两校教务系统导出的文字层 PDF，扫描件或其他版式暂不支持。');if(anchor.header.length<5)fail('星期列不完整或版式无法识别。');let inherited=anchor.rotation;const pages=choices.map(c=>{if(c[0].header.length>=5){inherited=c[0].rotation;return c[0].page;}return c.find(v=>v.rotation===inherited).page;});return {pages,header:anchor.header};}
  function parsePages(input){const {pages,header}=orientPages(input),all=pages.flatMap(p=>p.runs);
    const sorted=header.map(r=>[dayOf(r.text),r.x]);
    const edges=[...new Set(pages.flatMap(p=>p.rects.flatMap(r=>[r.x,r.x+r.w])).map(n=>Math.round(n*100)/100))].sort((a,b)=>a-b),spacing=(sorted.at(-1)[1]-sorted[0][1])/(sorted.length-1);if(spacing<=5)fail('星期列无法区分。');
    const bounds=sorted.map(([day,c],i)=>{const prev=sorted[i-1]?.[1]??c-spacing,next=sorted[i+1]?.[1]??c+spacing;const left=edges.filter(x=>x<c-1&&x>prev+1).at(-1)??(prev+c)/2,right=edges.find(x=>x>c+1&&x<next-1)??(c+next)/2;return {day,c,left,right};});
    if(!all.some(r=>/^\d{1,2}$/.test(r.text.trim())&&+r.text>=1&&+r.text<=24&&r.x<bounds[0].left&&r.x>=bounds[0].left-spacing*2))fail('未找到节次编号，请确认是原始教务课表 PDF。');
    const chosen=new Map(bounds.map(b=>[b.day,[]]));pages.forEach((p,pi)=>{for(const r of p.runs){if(!r.text.trim()||dayOf(r.text)>=0)continue;let eligible=bounds.filter(b=>r.x>=b.left-1&&r.x<b.right+1);if(!eligible.length)continue;eligible.sort((a,b)=>Math.abs(r.x-a.c)-Math.abs(r.x-b.c));chosen.get(eligible[0].day).push({...r,page:pi});}});
    const courses=[],warnings=[];let unread=0;for(const [day,picked] of chosen){picked.sort((a,b)=>a.page-b.page||b.y-a.y||a.x-b.x);const groups=[];for(const r of picked){let g=groups.at(-1),last=g?.at(-1);if(!last||last.page!==r.page||last.y-r.y>Math.max(13.5,last.size*1.4))groups.push(g=[]);g.push(r);}
      const merged=[];for(const g of groups){const last=merged.at(-1),blob=g.map(r=>r.text).join('');if(last&&g[0].page===last.at(-1).page+1&&/^\s*[（(]\s*\d/.test(blob)&&!allMarks(last.map(r=>r.text).join('')).length&&last.map(r=>r.text).join('').length<=60)last.push(...g);else if(last&&g[0].page===last.at(-1).page+1&&allMarks(last.map(r=>r.text).join('')).length&&!allMarks(blob).length&&/^\s*[\u3400-\u9fff]{1,8}\s*[:：]/.test(blob)&&blob.split('/').every(t=>!t.trim()||/^[\u3400-\u9fff]{1,8}\s*[:：]/.test(t.trim())))last.push(...g);else merged.push(g);}
      for(const g of merged){const positions=g.map((r,i)=>allMarks(r.text).length?i:-1).filter(i=>i>=0),segments=[];let start=0;for(const pos of positions.slice(1)){const onLine=/^\s*[（(]/.test(g[pos].text);const boundary=Math.max(start+1,onLine?pos-1:pos);segments.push(g.slice(start,boundary));start=boundary;}segments.push(g.slice(start));for(const segment of segments){const blob=segment.map(r=>r.text).join('');const markers=allMarks(blob);if(!markers.length)continue;const c=parseCard(blob,day);if(c)courses.push(c);else unread++;if(markers.length>1)unread+=markers.length-1;}}
    }
    // Other courses are printed outside the weekday grid, often on a final
    // continuation page. Keep them without inventing a weekday or period.
    // The campus PDF may concatenate the course and teacher with no separator.
    // Only separate an explicit teacher label or a teacher name already known
    // from a scheduled course; otherwise retain the exact combined label.
    let extrasUnread=0,combined=0;
    const knownTeachers=[...new Set(courses.map(c=>c.teacher).filter(Boolean))].sort((a,b)=>b.length-a.length);
    for(const r of all){const match=/其他课程\s*[:：]\s*(.*)/.exec(r.text);if(!match)continue;
      for(const item of match[1].split(/[;；]/)){const raw=item.trim();if(!raw)continue;const m=/^(.+?)\s*[（(]\s*共\s*\d+\s*周\s*[)）]\s*[/／]\s*(.+)$/.exec(raw);if(!m){extrasUnread++;continue;}
        const weekInfo=parseWeeks(m[2]);if(!weekInfo.weeks.length){extrasUnread++;continue;}let name=m[1].trim(),teacher='';const explicit=/^(.+?)\s*(?:任课教师|教师|老师)\s*[:：]\s*(.+)$/.exec(name);if(explicit){name=explicit[1].trim();teacher=explicit[2].trim();}else{const known=knownTeachers.find(t=>name.endsWith(t)&&name.length>t.length);if(known){teacher=known;name=name.slice(0,-known.length).trim();}else{combined++;}}
        if(!name||name.length>100){extrasUnread++;continue;}courses.push({name,teacher,day:0,periodFrom:0,periodTo:0,...weekInfo});
      }
    }
    if(!courses.length)fail('未识别到有效课程。请确认课表有文字层、节次和周次信息。');if(unread)warnings.push('有 '+unread+' 个课程片段未能完整识别，请逐项核对原 PDF。');if(extrasUnread)warnings.push('有 '+extrasUnread+' 条其他课程未能完整识别。');if(combined)warnings.push('有 '+combined+' 条无固定节次课程的课程名与教师在原 PDF 中连写，暂保留原文，请核对。');
    const unique=[...new Map(courses.map(c=>[JSON.stringify([c.name,c.day,c.periodFrom,c.periodTo,c.weeks,c.teacher||'',c.room||'',c.campus||'']),c])).values()].sort((a,b)=>a.day-b.day||a.periodFrom-b.periodFrom||a.name.localeCompare(b.name,'zh-CN'));
    const student={term:'',name:'',studentId:''};for(const r of all){student.term||=r.text.match(/\d{4}\s*[-－]\s*\d{4}\s*学年\s*第?\s*\d\s*学期/)?.[0]?.replace(/\s/g,'')||'';student.studentId||=r.text.match(/学号\s*[:：]\s*([\w-]+)/)?.[1]||'';student.name||=r.text.match(/^([\u3400-\u9fff]{2,4})\s*课表$/)?.[1]||'';}
    const maxWeek=Math.max(...unique.flatMap(c=>c.weeks));return {courses:unique,student,maxWeek,dayCount:Math.max(5,...sorted.map(([day])=>day+1)),pages:pages.length,warnings};
  }
  async function parse(input){return parsePages(await readPDF(input));}
  const api={parse,parseWeeks,parseCard,parsePages,readPDF,MAX_FILE};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TimetablePDF=api;
})(globalThis);
