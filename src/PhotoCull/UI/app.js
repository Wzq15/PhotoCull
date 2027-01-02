'use strict';
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const set=(id,value)=>{$(id).innerHTML=value};
const cls=(id,k,value)=>$(id).classList.toggle(k,value);
const btn=(cmd,title,on=false)=>`<button class="btn ${on?'active':''}" data-cmd="${cmd}">${esc(title)}</button>`;
const send=(type,data={})=>chrome.webview.postMessage({type,...data});
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
let img=(p,kind='thumb')=>`img/${p.id}/${kind}`;
const photo=(p,kind='thumb')=>`<img draggable="false" alt="暂时无法预览" src="${img(p,kind)}">`;
const active=id=>$(id).classList.contains('open');
const initialColors=['#eb6868','#e9ab42','#4abe91','#5e9fff','#b68ae9'];
let colors=JSON.parse(localStorage.getItem('palette')||'null')||initialColors.slice();
let eyeOnly=false,order='name',burst=false,band='',exact=-1,runId=0,job=null,update={},catColors=[];
const autoColors=[...initialColors,'#50bfca','#e386a8','#abc157','#aa917d','#919beb'];
const painted=p=>catColors[cats.indexOf(p.cat)]||colors[p.color];
const dot=color=>`<i class="dot" style="background:${/^#[\da-f]{6}$/i.test(color)?color:'transparent'}"></i>`;
const catBtn=(p,i)=>`<button class="btn ${p.cat===cats[i]?'active':''}" data-cmd="cat-${i}">${dot(catColors[i])} ${esc(cats[i])}</button>`;
const eyeText=e=>!e?'':e.suspects.length?'疑似闭眼 '+e.suspects.length+' 人':!e.checkedFaces?'无法判断':e.uncertain?'部分无法判断':'未见明显闭眼';
let tint=null,analysis=null,topThree=false,group='',legacy=[],archive=[],editIndex=-1;
const sources={primary:'主文件 EXIF',primaryXmp:'主文件 XMP',partner:'JPEG EXIF',partnerXmp:'JPEG XMP',side:'同名 XMP',stars:'本地改星'};
const fields={camera:'机身',lens:'镜头',date:'拍摄时间',focal:'焦距',equiv:'等效焦距',shutter:'快门',aperture:'光圈',iso:'ISO',ev:'曝光补偿',program:'曝光程序',meter:'测光模式',flash:'闪光灯',space:'色彩空间'};
const bindings={
 gallery:['画廊','G'],loupe:['大图','Enter'],compare:['对比','C'],
 prev:['上一张','ArrowLeft'],next:['下一张','ArrowRight'],promote:['提升候选','ArrowUp'],
 clear:['取消分类','D'],
 ...Object.fromEntries(Array.from({length:6},(_,i)=>['rate'+i,[i?i+' 星':'清除评分','']])),
 undo:['撤销','Ctrl+Z'],film:['胶片条','B'],rail:['分类栏','K'],hud:['参数浮层','I'],
 full:['全屏','F'],panels:['侧栏','Tab'],chrome:['隐藏面板','Shift+Tab'],light:['关灯','L'],
 filter:['属性筛选','\\'],theme:['切换主题','T'],settings:['设置','Ctrl+,'],open:['打开目录','Ctrl+O'],
 actual:['原始尺寸 / 适应','Space']
};
const defaults={theme:'dark',gridWidth:285,folded:['groupList','starInfo','eyeInfo','fileInfo'],advance:false,film:true,hud:true,ai:true,xmp:false,preload:true,memory:96,keys:{},device:'cpu',scheme:'num',auto:true,preview:true,center:false,turn:false,cameraFirst:false,sync:true,marks:false};
const read=k=>JSON.parse(localStorage.getItem(k)||'null');
let opt={...defaults,...read('options')};
let shots=[],byId=new Map(),visible=[],selected=new Set(),undo=[],cats=[],mode='gallery',folderKey='',current,anchor,pin;
let origin='all',minStars=0,tag='',attr=false,full=false,loading=false,indexed=false,done=0,restore='',exporting=false;
let zoom=1,cx=.5,cy=.5,toastTimer,refreshTimer,record='',section=0,viewSeq=0;
function notify(text){
 $('toast').onclick=null;$('toast').textContent=text; cls('toast','show',true);
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>cls('toast','show',false),3000);
}
function write(key,value){
 try{localStorage.setItem(key,JSON.stringify(value))}
 catch{notify('本机记录空间不足，本次更改无法保存')}
}
function save(){
 write('options',opt);
 if(folderKey)write('v2:'+folderKey,{cats,catColors,archive,current:restore||current?.id});
}
function classified(p){return !!p.cat}
function colorDot(i){
 const color=colors[i];
 return `<i class="dot" style="background:${color||'transparent'}"></i>`;
}
function colorButtons(){
 return colors.map((color,i)=>`<button class="swatch ${current?.color===i?'chosen':''}" style="--ink:${color}" data-cmd="color-${i}" title="颜色标记 ${i+1}"></button>`).join('')+btn('noColor','清除颜色');
}
function rating(p,from=origin){
 const i=p.info;
 if(from==='local')return p.stars;
 if(from==='side')return i.side;
 const camera=i.primaryXmp??i.primary??i.partnerXmp??i.partner;
 return from==='all'?p.stars??(opt.cameraFirst?camera??i.side:i.side??camera):camera;
}
function conflict(p){
 return new Set(['primary','primaryXmp','partner','partnerXmp','side'].map(k=>p.info[k]).filter(v=>v!=null)).size>1;
}
function change(p,values){
 Object.assign(p,values);
 write('v2:s'+p.id,{color:p.color,cat:p.cat,stars:p.stars});
}
function batch(values,advance=false,items=[...selected]){
 if(!items.length)return;
 undo.push(items.map(p=>[p,{color:p.color,cat:p.cat,stars:p.stars}]));
 if(undo.length>80)undo.shift();
 const pos=visible.indexOf(current);
 for(const p of items)change(p,values);
 if(advance&&items.length===1&&visible[pos+1])focusShot(visible[pos+1]);
 render(true);
}
function focusShot(p){
 if(!p)return;
 selected=new Set([p]);current=anchor=p;restore='';save();
}
function select(p,e){
 if(!p)return;
 restore='';
 if(e.shiftKey&&visible.includes(anchor)){
  const a=visible.indexOf(anchor),b=visible.indexOf(p);
  selected=new Set(visible.slice(Math.min(a,b),Math.max(a,b)+1));current=p;
 }else if(e.ctrlKey){
  if(selected.has(p)&&selected.size>1)selected.delete(p);else selected.add(p);
  current=anchor=selected.has(p)?p:[...selected].at(-1);
 }else focusShot(p);
 save();render(true);
}
function navigate(step){
 if(!visible.length)return;
 let i=visible.indexOf(current);
 do{i=(i+step+visible.length)%visible.length}while(mode==='compare'&&visible[i]===pin&&visible.length>1);
 focusShot(visible[i]);render(true);
}
function resetZoom(){zoom=1;cx=cy=.5}
function view(next){
 if(!current&&next!=='gallery')return;
 cancelUpgrades();
 if(next==='compare'){
  if(visible.length<2)return notify('请先打开至少两张照片');
  const group=selected.size>1?visible.filter(p=>selected.has(p)):[current,visible[(visible.indexOf(current)+1)%visible.length]];
  pin=group[0];focusShot(group[1]);
 }else if(next==='loupe')focusShot(current);
 mode=next;resetZoom();render(true);
}
const bands={'high':'90 分及以上','mid':'80 – 89 分','low':'80 分以下','none':'未评分'};
const level=p=>!p.q?'none':p.q.score>=90?'high':p.q.score>=80?'mid':'low';
function compareScore(a,b,asc=false){
 if(!a.q||!b.q)return Number(!!b.q)-Number(!!a.q);
 return asc?a.q.score-b.q.score:b.q.score-a.q.score;
}
function rankGroups(){
 analysis?.groups.forEach((g,i)=>{
  const items=g.ids.map(id=>byId.get(id)).sort((a,b)=>compareScore(a,b));
  g.best=items[0].id;
  items.forEach((p,n)=>{p.group=String(i);p.rank=n+1;p.ai=p.q&&!n?'组内最高分':''});
 });
}
function filterShots(){
 const old=visible.indexOf(current);
 visible=shots.filter(p=>(!eyeOnly||p.eye?.suspects.length)&&(!tag||p.cat===tag)&&(tint===null||p.color===tint)
  &&(!group||p.group===group&&(!topThree||p.q&&p.rank<=3))&&(!band||level(p)===band)
  &&(exact<0||Number(rating(p,'all')||0)===exact)
  &&(!minStars&&origin==='all'||Number(rating(p))>=minStars));
 if(order==='high'||order==='low')visible.sort((a,b)=>compareScore(a,b,order==='low'));
 if(order==='date')visible.sort((a,b)=>(a.info.date||'~').localeCompare(b.info.date||'~'));
 if(order==='stars')visible.sort((a,b)=>(rating(b,'all')||0)-(rating(a,'all')||0));
 if(burst||group){
  const blocks=new Map();
  for(const p of visible){
   const key=p.group??p;
   if(!blocks.has(key))blocks.set(key,[]);
   blocks.get(key).push(p);
  }
  visible=[...blocks.values()].flatMap(items=>items.sort((a,b)=>compareScore(a,b,order==='low')));
 }
 const shown=new Set(visible);
 selected=new Set([...selected].filter(p=>shown.has(p)));
 if(!visible.includes(current)){
  current=visible[clamp(old,0,visible.length-1)];
  if(current)selected= new Set([current]);
  anchor=current;
 }
 if(!visible.includes(anchor))anchor=current;
 if(!current||mode==='compare'&&(!visible.includes(pin)||current===pin))mode='gallery';
}
chrome.webview.addEventListener('message',({data:m})=>{
 switch(m.type){
 case 'reset':{
  cancelUpgrades();clearTimeout(refreshTimer);refreshTimer=null;folderKey='f'+m.key;
  const old=read('v2:'+folderKey)||read(folderKey)||{};
  restore=old.current||'';cats=(old.cats||[]).slice(0,10);
  catColors=autoColors.map((c,i)=>old.catColors?.[i]||c);
  job=null;eyeOnly=false;order='name';band='';exact=-1;burst=false;
  archive=old.archive||old.cats?.slice(10)||[];
  legacy=[];analysis=null;group='';galleryReturn=null;tint=null;
  shots=[];byId.clear();visible=[];selected.clear();undo=[];origin='all';tag='';minStars=0;
  current=anchor=pin=null;mode='gallery';loading=true;indexed=false;done=0;
  $('sourceLabel').textContent=m.folder||'照片目录';render();break;
 }
 case 'add':
  for(const p of m.items){
   const prior=read('s'+p.id);
   const saved=read('v2:s'+p.id)||prior;
   Object.assign(p,{info:{},color:null,cat:'',ratio:1.5},saved);
   if(prior?.mark==='pick')legacy.push(p);
   if(!cats.includes(p.cat)&&!archive.includes(p.cat))p.cat='';
   shots.push(p);byId.set(p.id,p);
  }
  if(restore&&byId.has(restore))focusShot(byId.get(restore));
  render(true);break;
 case 'indexed':indexed=true;restore='';render(true);break;
 case 'meta':
  for(const {id,info} of m.items){
   const p=byId.get(id);if(!p)continue;
   p.info=info;done++;
   if(+info.width&&+info.height&&!p.measured)p.ratio=+info.orientation>=5?info.height/info.width:info.width/info.height;
  }
  if(!refreshTimer)refreshTimer=setTimeout(()=>{refreshTimer=null;metadataUpdate()},260);
  break;
 case 'failed':notify(m.text);
 case 'ready':loading=false;clearTimeout(refreshTimer);refreshTimer=null;metadataUpdate();break;
 case 'progress':$('btnExport').textContent=m.count+' / '+m.total;break;
 case 'idle':exporting=false;render();break;
 case 'result':dialog('已导出 '+m.ok+' 组 · 跳过 '+m.errors.length+' 组',
   m.errors.length?'<div class="errors">'+m.errors.map(esc).join('<br>')+'</div>':'原格式已保留。');break;
 case 'analyzing':
  if(job?.run!==m.run)break;
  job.count=m.count;
  for(const [id,q] of Object.entries(m.scores)){
   const p=byId.get(id);p.q=q;delete p.scoreError;
  }
  for(const [id,eye] of Object.entries(m.eyes))byId.get(id).eye=eye;
  taskProgress();
  if(job.kind!=='analyze'&&job.count<job.total&&(!job.lastPaint||performance.now()-job.lastPaint>700)){
   job.lastPaint=performance.now();
   if(mode==='gallery'&&$('scroll'))paint();
   inspect();
  }
  break;
 case 'analysis':
  if(job?.run!==m.run)break;
  if(m.kind==='analyze'){
   clearGroups();analysis=m;burst=true;
   if(opt.folded.includes('aiList'))action('fold-aiList');
  }
  if(m.kind==='score'){
   for(const [id,error] of Object.entries(m.failures||{}))byId.get(id).scoreError=error;
   if(opt.folded.includes('qualityInfo'))action('fold-qualityInfo');
  }
  if(m.kind==='eyes'&&opt.folded.includes('eyeInfo'))action('fold-eyeInfo');
  const total=job.total;
  const estimates=m.kind==='score'?job.ids.filter(id=>byId.get(id).q?.embedded).length:0;
  job=null;rankGroups();render(true);
  if(m.kind==='score'&&m.skipped){
   notify('已评分 '+(total-m.skipped)+' / '+total+' 张 · '+m.skipped+' 张失败，详见技术质量');
   break;
  }
  notify((m.kind==='analyze'?m.groups.length+' 个相似组':jobNames[m.kind]+'完成')+' · '+m.device+
   (estimates?' · 预览估分 '+estimates:'')+(m.reused?' · 复用 '+m.reused:'')+(m.skipped?' · 跳过 '+m.skipped:'')+
   (m.recoveries?' · 进程重试 '+m.recoveries:'')+(m.uncached?' · 未缓存 '+m.uncached:''));
  break;
 case 'analysisError':
  if(job?.run===m.run){
   if(job.kind==='score')for(const id of job.ids)if(!byId.get(id).q)byId.get(id).scoreError=m.text;
   job=null;rankGroups();render();notify(m.text);
  }break;
 case 'update':
  update=m;
  if(active('settingsBg')&&(sections[section][0]==='软件更新'||$('setSearch').value))settings();
  if(m.alert){
   notify('发现 '+m.tag+'，点击查看更新');
   $('toast').onclick=()=>action('updates');
  }
  break;
 case 'notice':notify(m.text);break;
 case 'decoder':dialog('无法加载 RAW 解码器','请检查 Microsoft Visual C++ v14 x64 运行库。解码器已内置，如问题持续，请重新安装或从官方发布页获取完整便携包。普通图片仍可浏览。');break;
 }
});
function metadataUpdate(){
 if(minStars||exact>=0||order!=='name'||origin!=='all'||!shots.length)render();
 else{
  sidebar();inspect();status();
  all('.star-btn').forEach((b,i)=>b.classList.toggle('on',i<Number(rating(current,'all'))));
  if(mode==='gallery')layout();else hud();
 }
}
function row(cmd,name,count,on,dot=''){
 return `<button class="nav-row ${on?'active':''}" data-cmd="${cmd}"><span class="nav-l"><i class="dot ${dot}"></i><span class="truncate">${esc(name)}</span></span><span class="num">${count}</span></button>`;
}
function sidebar(){
 const cc=new Map();
 for(const p of shots)cc.set(p.cat,(cc.get(p.cat)||0)+1);
 $('btnAddCat').disabled=!indexed||cats.length>=10;
 set('catList',cats.map((name,i)=>`<div class="catrow">
  <button class="nav-row ${tag===name?'active':''}" data-cmd="tag-${i}" title="筛选 · ${esc(name)}">
  ${dot(catColors[i])}<span class="truncate">${esc(name)}</span><span class="num">${cc.get(name)||0}</span></button>
  <button class="btn" data-cmd="cat-${i}" title="将选中照片归入此类，再点取消">${current?.cat===name?'✓':'＋'}</button>
  <button class="btn" data-cmd="edit-${i}" title="编辑分类">···</button></div>`).join('')||
  '<div class="hint">可创建 1 到 10 个分类</div>');
 $('colorList').parentElement.hidden=!opt.marks;
 set('colorList',colors.map((color,i)=>`<button class="swatch ${tint===i?'chosen':''}" style="--ink:${color}" data-cmd="tint-${i}" title="筛选颜色 ${i+1}"></button>`).join('')+btn('resetFilters','重置'));
 const counts=Array(6).fill(0);
 for(const p of shots)counts[Number(rating(p,'all')||0)]++;
 set('starList',[5,4,3,2,1,0].map(n=>`<button class="nav-row ${exact===n?'active':''}" data-cmd="exact-${n}" title="${n} 星">
  <span class="truncate">${n?'★'.repeat(n)+'<i>'+'★'.repeat(5-n)+'</i>':'未标星'}</span><span class="num">${counts[n]}</span></button>`).join(''));
 aiSidebar();
 set('groupList',[['all','全部来源'],['camera','机内已标星'],['side','XMP 旁车'],['local','本地改星']].map(([k,n])=>
  row('origin-'+k,n,shots.filter(p=>k==='all'||Number(rating(p,k))>0).length,origin===k)).join(''));
}
function status(){
 $('fileCount').textContent=shots.length?shots.length+' 张':'';
 $('sortBy').value=order;
 cls('groupToggle','active',burst);
 $('statusStats').textContent=(loading?'读取中 '+done+' / '+shots.length+'　':'')+(current?visible.indexOf(current)+1:0)+' / '+visible.length+' 张　已选 '+selected.size+'　已分类 '+shots.filter(classified).length;
 $('btnUndo').disabled=!undo.length;
 $('btnExport').disabled=!indexed||exporting||!shots.length;
 if(!exporting)$('btnExport').textContent='导出';
}
function toolbar(){
 set('topCenter',btn('gallery','画廊',mode==='gallery'));
 cls('attrBar','hidden',!attr);
 set('attrBar','星级　'+[0,1,2,3,4,5].map(i=>btn('min-'+i,i?i+' ★ 以上':'不限',minStars===i)).join('')+btn('resetFilters','清除筛选'));
 const inGrid=mode==='gallery';
 cls('cullBar','hidden',!current||inGrid);
 set(inGrid?'cullBar':'galleryTools','');
 set(inGrid?'galleryTools':'cullBar',current?`${opt.marks&&mode==='gallery'?'<div class="tools">'+colorButtons()+'</div>':''}
  <div class="tools">${[1,2,3,4,5].map(i=>`<button class="star-btn ${i<=Number(rating(current,'all'))?'on':''}" data-cmd="rate${i}">★</button>`).join('')}${btn('rate0','清星')}</div>
  <button class="btn categoryBtn" data-cmd="rail">${dot(painted(current))} ${esc(current.cat||'分类')}　⌃</button>
  ${mode==='gallery'?'':`<div class="zoomtools">${btn('minus','−')}<input type="range" id="zoom" min="100" max="800" value="${zoom*100}">
  ${btn('plus','＋')}<span id="percent"></span>${btn('fit','适应')}${btn('actual','1:1')}</div>`}`:'');
 set('statusLeft',mode==='gallery'?`列宽 <input type="range" min="130" max="420" id="density" value="${opt.gridWidth}"> ${btn('filter','筛选',attr||!!minStars)}`:
  btn('gallery','返回画廊')+btn('film','胶片条',opt.film)+btn('hud','信息',opt.hud));
}
function render(reveal=false){
 document.documentElement.dataset.theme=opt.theme;
 filterShots();$('previewSec').hidden=mode!=='gallery';sidebar();toolbar();status();inspect();
 if(!current){
  set('stageMain',`<div class="welcome"><span class="brand-icon"></span><h2>${loading?'正在读取照片…':shots.length?'没有符合条件的照片':folderKey?'这里没有可识别的照片':'从一组照片开始'}</h2>
   <p>${shots.length?'试试清除当前筛选条件':'从存储卡或硬盘直接浏览，标记不会改动原片。'}</p>
   <button class="btn primary" data-cmd="${shots.length?'resetFilters':'open'}">${shots.length?'清除筛选':'打开照片文件夹'}</button>
   <small>RAW　 /　 JPEG　 /　 TIFF　 /　 PNG　 /　 WebP</small></div>`);
 }else if(mode==='gallery')gallery(reveal);
 else viewer();
 filmstrip(reveal);
}

let positions=[],galleryReturn=null;
function gallery(reveal){
 if(!$('scroll')){
  set('stageMain','<div id="scroll"><div id="wall"></div></div>');
  $('scroll').onscroll=paint;
 }
 layout();
 const rect=positions[visible.indexOf(current)],box=$('scroll');
 if(!group&&galleryReturn){
  box.scrollTop=galleryReturn.top;galleryReturn=null;
 }else if(reveal&&rect&&(rect.y<box.scrollTop||rect.y+rect.h>box.scrollTop+box.clientHeight))
  box.scrollTop=rect.y-10;
 paint();
}
function layout(){
 if(!$('scroll'))return;
 const width=$('scroll').clientWidth-24,n=Math.max(1,Math.round((width+10)/(opt.gridWidth+10)));
 const dense=['leftPanel','rightPanel'].every(id=>$(id).classList.contains('collapsed'));
 const w=Math.floor((width-10*(n-1))/n),h=Math.round(w/1.5)+(dense?46:26);
 cls('wall','dense',dense);
 positions=visible.map((p,i)=>({p,y:10+Math.floor(i/n)*(h+10),x:12+i%n*(w+10),h,w}));
 $('wall').style.height=(10+Math.ceil(visible.length/n)*(h+10))+'px';
 paint();
}
function paint(){
 const box=$('scroll'),wall=$('wall');if(!box)return;
 const old=new Map([...wall.children].map(el=>[el.dataset.id,el]));
 for(const {p,x,y,w,h} of positions){
  if(y+h<box.scrollTop-350||y>box.scrollTop+box.clientHeight+350)continue;
  let el=old.get(p.id);
  if(!el){
   el=document.createElement('div');el.dataset.id=p.id;
   el.innerHTML=photo(p)+'<div class="g-meta"></div>';
   wall.append(el);
  }
  old.delete(p.id);
  el.className='g-cell '+(selected.has(p)?'selected ':'');
  el.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  const stars=Math.max(0,Number(rating(p,'all'))||0);
  const i=p.info;
  const meta=`<div class="grid-caption">${dot(painted(p))}<span class="truncate">${esc(p.name)}${p.pair?' + JPEG':''}</span>
   ${p.group!=null?`<button class="group-link" data-cmd="ai-${p.group}" title="${group?'退出':'打开'}相似组 ${+p.group+1}">▱ ${+p.group+1}</button>`:''}
   ${p.eye?.suspects.length?'<em class="blink">疑闭眼</em>':''}
   <b>${'★'.repeat(stars)}<i>${'★'.repeat(5-stars)}</i></b>${p.q?`<strong class="${p.ai?'best':''}">${p.q.embedded?'≈':''}${p.q.score}</strong>`:p.scoreError?'<small class="score-error">失败</small>':''}</div>
   <div class="technical">${[i.focal,i.aperture,i.shutter,i.iso?'ISO '+i.iso:'',p.cat].filter(Boolean).map(esc).join('　')}</div>`;
  el.title=[p.name,p.cat,p.ai,p.scoreError,p.q?.embedded?'内嵌预览估分':''].filter(Boolean).join(' · ');
  if(el.caption!==meta){el.lastChild.innerHTML=meta;el.caption=meta}
 }
 old.forEach(el=>el.remove());
}
function filmstrip(reveal){
 const box=$('filmstrip'),show=mode!=='gallery'&&opt.film;
 cls('filmstrip','hidden',!show);
 if(!show){box.replaceChildren();return}
 const index=visible.indexOf(current);
 if(box.children.length!==visible.length||visible.some((p,i)=>box.children[i].dataset.id!==p.id))
  set('filmstrip',visible.map(p=>`<div class="f-item" data-id="${p.id}" title="${esc(p.name)}"><img loading="lazy" draggable="false" src="${img(p)}"><small></small></div>`).join(''));
 for(const p of new Set([current,pin,...(box.lastPainted||[])])){
  if(!p)continue;
  const el=box.children[visible.indexOf(p)];if(!el)continue;
  el.classList.toggle('pinned',mode==='compare'&&p===pin);
 }
 box.lastPainted=[current,pin];
 for(let i=0;i<visible.length;i++){
  const p=visible[i],el=box.children[i],value=Number(rating(p,'all'))||0;
  const color=painted(p),flag=!!p.eye?.suspects.length;
  if(el.color===color&&el.stars===value&&el.flag===flag)continue;
  el.color=color;el.stars=value;el.flag=flag;
  const small=el.querySelector('small');
  small.style.display=!color&&!value&&!flag?'none':'flex';
  small.innerHTML=(color?dot(color):'')+(value?'★ '+value:'')+(flag?' !':'');
 }
 box.querySelectorAll('.active').forEach(el=>el.classList.remove('active'));
 box.children[index].classList.add('active');
 if(reveal)box.children[index].scrollIntoView({inline:'center',block:'nearest'});
}
$('filmstrip').onwheel=e=>{e.preventDefault();$('filmstrip').scrollLeft+=e.deltaY||e.deltaX};
function kv(name,value){
 return `<div class="kv"><span class="kv-k">${esc(name)}</span><span class="kv-v">${esc(value??'—')}</span></div>`;
}
function fileSize(p){
 return p.bytes<1048576?Math.ceil(p.bytes/1024)+' KB':(p.bytes/1048576).toFixed(1)+' MB';
}
function dimensions(p){
 const i=p.info;
 return i.width&&i.height?i.width+' × '+i.height:p.size||'—';
}
function inspect(){
 const p=current;
 $('btnPreviewOpen').disabled=!p;
 if(!p){
  for(const k of ['previewFrame','previewFoot','previewSize','exifBar','expNote','qualityInfo','eyeInfo','exposureInfo','histBox','fileInfo','starInfo','conflictNote'])set(k,'');
  set('previewFrame','<span class="hint">选中照片后预览</span>');return;
 }
 const i=p.info;
 if($('previewFrame').dataset.id!==p.id||!$('previewFrame').querySelector('img')){
  $('previewFrame').dataset.id=p.id;
  set('previewFrame',photo(p,'view'));set('histBox','');
  const image=$('previewFrame').firstChild;
  image.onload=()=>{
   if(current!==p)return;
   p.hist=histogram(image);
   set('histBox',p.hist);hud();
  };
 }
 set('previewFoot','<span class="truncate">'+esc(p.name)+'</span>'+dot(painted(p))+'<span class="truncate">'+esc(p.cat)+'</span>');
 set('previewSize',esc(dimensions(p))+'　·　'+fileSize(p)+(p.pair?'　+ JPEG':''));
 set('exifBar',[i.aperture,i.shutter,i.iso?'ISO '+i.iso:'',i.focal].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join(''));
 set('exposureInfo',Object.entries(fields).filter(([k])=>i[k]&&['camera','lens','ev','meter','date'].includes(k)).map(([k,n])=>kv(n,i[k])).join('')||'<div class="hint">'+(loading?'正在读取…':'无拍摄参数')+'</div>');
 const q=p.q, scoring=job?.kind==='score'&&job.targets.has(p.id);
 const failed=!scoring&&p.scoreError;
 set('qualityInfo',(scoring?'<div class="hint">评分中…</div>':failed?
  '<div class="score-error">'+esc(failed)+(q?'，保留上次分数':'')+'</div>':'')+(q?kv('技术评分',q.score+' / 100')+
  [['细节',q.detail],['画质',q.natural],['曝光',q.exposure],['噪声控制',q.noise]].map(([name,n])=>
    `<div class="metric"><span>${name}</span><meter max="100" value="${n}"></meter>${n}</div>`).join('')+
  `<div class="hint">${q.embedded?'内嵌预览估分 · ':q.paired?'配对 JPEG · ':'原图 · '}${q.subject?'主体区域':'多区域采样'}</div>`:'')+
  (p.group!=null?kv('相似组 '+(+p.group+1),scoring?'评分中':failed?'评分失败':q?'第 '+p.rank+' 名 / '+analysis.groups[p.group].ids.length+' 张':'未评分'):'')+
  (opt.ai?btn('score',(failed?'重新评分':'精细评分')+' · '+selected.size)+(p.group!=null?btn('scoreGroup','整组评分'):''):''));
 set('eyeInfo',(p.eye?kv('闭眼检查',eyeText(p.eye))+kv('可判断 · 不确定',p.eye.checkedFaces+' · '+p.eye.uncertain)+p.eye.suspects.map((_,i)=>btn('face-'+i,'查看人脸 '+(i+1))).join(''):'')+
  (opt.ai?btn('eyes','检查所选 · '+selected.size):''));
 set('fileInfo',
   (p.color!=null?kv('独立色标',colors[p.color]):'')+(p.ai?kv('AI 提示',p.ai):'')+(p.cat?kv('分类',p.cat):'')+kv('文件',p.name)+(p.pair?kv('配对',p.pair):'')+kv('合计',fileSize(p))+kv('像素',dimensions(p))+Object.entries(fields).filter(([k])=>i[k]&&['equiv','program','flash','space'].includes(k)).map(([k,n])=>kv(n,i[k])).join(''));
 set('starInfo',Object.entries(sources).filter(([k])=>p.pair||!k.startsWith('partner')).map(([k,n])=>kv(n,k==='stars'?p.stars:i[k])).join(''));
 set('conflictNote',[conflict(p)?'文件评分不同，已分别保留':'',i.error,i.primaryError,i.partnerError,p.ambiguous?'同名文件，未自动归并':''].filter(Boolean).map(esc).join('<br>'));
}
function histogram(image){
 const c=document.createElement('canvas');c.width=256;c.height=180;
 const ctx=c.getContext('2d');ctx.drawImage(image,0,0,256,180);
 const pixels=ctx.getImageData(0,0,256,180).data;
 const bins=[0,1,2].map(()=>Array(128).fill(0));
 for(let i=0;i<pixels.length;i+=4)for(let j=0;j<3;j++)bins[j][pixels[i+j]>>1]++;
 const max=Math.sqrt(Math.max(...bins.flat()));
 return '<svg viewBox="0 0 128 60" preserveAspectRatio="none">'+bins.map((b,j)=>
  `<path d="M0 60 ${b.map((v,x)=>x+' '+(60-58*Math.sqrt(v)/max).toFixed(1)).join(' ')} L128 60Z" fill="${['#ff5050','#52df84','#478bff'][j]}" opacity=".68" style="mix-blend-mode:screen"/>`).join('')+'</svg>';
}
function hud(){
 if(!$('hud'))return;
 const p=current,i=p.info;
 set('hud',!opt.hud?'':`<strong>${esc(p.name)}</strong>　${visible.indexOf(p)+1} / ${visible.length}<br>
  ${fileSize(p)}${p.q?'　'+(p.q.embedded?'≈':'')+p.q.score+' 分':''}${p.eye?'　'+eyeText(p.eye):''}　${esc(dimensions(p))}　${Math.round(zoom*100)}%<br>
  ${Object.keys(fields).filter(k=>i[k]).map(k=>esc(fields[k]+' '+i[k])).join('<br>')}
  <div class="hud-hist">${p.hist||''}</div>`);
}
function categoryPopup(){
 if(!current)return;
 const button=document.querySelector('.categoryBtn');
 const box=button.getBoundingClientRect();
 showMenu(cats.map((_,i)=>catBtn(current,i)).join('')+
  btn('clear','取消分类')+(cats.length<10?btn('addCat','＋ 新建分类'):''),box.right,box.top,true);
}
function showMenu(html,x,y,above=false){
 const menu=$('ctxMenu');
 set('ctxMenu',html);cls('ctxMenu','open',true);
 menu.style.left=clamp(above?x-menu.offsetWidth:x,8,innerWidth-menu.offsetWidth-8)+'px';
 menu.style.top=clamp(above?y-menu.offsetHeight-6:y,8,innerHeight-menu.offsetHeight-8)+'px';
}
function pane(p,title){
 return `<div class="pane" data-id="${p.id}">${photo(p,'view')}${title?`<div class="caption">${title}　${esc(p.name)}</div>`:''}</div>`;
}
// Keep the working preview until the replacement has decoded in a separate element.
function nearlyBlank(image){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=40;
 const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,40,40);
 const data=ctx.getImageData(0,0,40,40).data;
 let lit=0;
 for(let i=0;i<data.length;i+=4)if(data[i]+data[i+1]+data[i+2]>18)lit++;
 return lit<3;
}
function syncPreviewBadge(el){
 if(!el?.isConnected)return;
 let badge=el.querySelector('.preview-state');
 const loading=el.dataset.detail==='loading';
 if(!loading&&el.dataset.detail!=='preview'){badge?.remove();return}
 if(!badge){
  badge=document.createElement('div');
  badge.className='preview-state';
  badge.setAttribute('role','status');
  el.append(badge);
 }
 const source=el.fallback==='paired'?'配对 JPEG':el.fallback==='embedded'?'内嵌预览':'当前预览';
 badge.innerHTML=loading?'正在加载原图…':`原图加载失败 · ${source} <button class="btn" data-cmd="retryDetail">重试</button>`;
}
function cancelDetail(el){
 clearTimeout(el.pending);
 el.reqSeq=0;el.detailRequested=false;el.wantPixel=false;
 if(el.dataset.detail==='loading')el.dataset.detail=el.fallback?'preview':'';
 syncPreviewBadge(el);
}
function cancelUpgrades(){
 all('.pane').forEach(cancelDetail);
}
function upgrade(el,actual=false,retry=false){
 if(!el?.isConnected)return;
 const preview=el.firstChild;
 el.wantPixel=actual;el.detailRequested=true;
 const fit=()=>{
  const pic=el.firstChild;
  if(el.wantPixel&&pic.naturalWidth&&el.clientWidth&&el.clientHeight)
   zoom=Math.max(pic.naturalWidth/el.clientWidth,pic.naturalHeight/el.clientHeight)/devicePixelRatio;
  transform();
 };
 if(el.dataset.detail==='full'){fit();return}
 if(el.dataset.detail==='loading'||!preview.complete)return;
 if(!retry&&el.dataset.detail==='preview'&&performance.now()-el.failedAt<900)return;
 const id=el.dataset.id,seq=++viewSeq;
 el.reqSeq=seq;
 const valid=()=>el.isConnected&&el.reqSeq===seq&&el.dataset.id===id&&el.detailRequested;
 el.dataset.detail='loading';syncPreviewBadge(el);
 el.pending=setTimeout(async()=>{
  if(!valid())return;
  const p=byId.get(id);
  // A single in-flight request serves all wheel events for this pane.
  const order=['full'];
  if(p.pair)order.push('paired');
  if(p.raw)order.push('embedded');
  for(const kind of order){
   if(!valid())return;
   const high=new Image();high.draggable=false;high.src=img(p,kind);
   try{await high.decode()}catch{continue}
   if(!valid())return;
   if(high.naturalWidth<preview.naturalWidth||high.naturalHeight<preview.naturalHeight||
      kind==='embedded'&&high.naturalWidth===preview.naturalWidth&&high.naturalHeight===preview.naturalHeight||
      preview.naturalWidth&&nearlyBlank(high)&&!nearlyBlank(preview))continue;
   el.replaceChild(high,preview);
   if(kind==='full'){
    el.dataset.detail='full';el.fallback='';syncPreviewBadge(el);fit();return;
   }
   el.fallback=kind;break;
  }
  if(!valid())return;
  el.failedAt=performance.now();
  el.dataset.detail='preview';syncPreviewBadge(el);fit();
 },retry?0:80);
}
function viewer(){
 const compare=mode==='compare';
 const panes=all('.pane');
 if(panes.length===(compare?2:1)&&panes.at(-1).dataset.id===current.id&&(!compare||panes[0].dataset.id===pin.id)){
  panes.forEach(syncPreviewBadge);
  transform();return;
 }
 cancelUpgrades();
 set('stageMain',`<div class="panes">${compare?pane(pin,'选定'):''}${pane(current,compare?'候选':'')}</div>
  ${compare?'':'<div class="loupe-hud" id="hud"></div>'}
  <button class="nav-btn prev" data-cmd="prev">‹</button><button class="nav-btn next" data-cmd="next">›</button>
  <div class="minimap" id="map">${photo(current)}<div id="box"></div></div>
  ${compare?`<div class="compareTools">${btn('prev','‹')}${btn('swap','交换')}${btn('promote','提升候选')}${btn('toggleSync','同步缩放',opt.sync)}${btn('next','›')}${btn('loupe','退出对比')}</div>`:''}`);
 hud();
 all('.pane img').forEach(pic=>{
  const el=pic.parentElement;
  pic.onload=()=>{transform();if(zoom>1||el.detailRequested)upgrade(el,!!el.wantPixel,true)};
  pic.onerror=()=>{
   if(!el.isConnected)return;
   if(!el.triedThumb){el.triedThumb=true;pic.src=img(byId.get(el.dataset.id),'thumb')}
   else if(zoom>1||el.detailRequested)upgrade(el,!!el.wantPixel,true);
  };
  if(pic.complete&&pic.naturalWidth)pic.onload();
 });
 transform();
 if(opt.preload&&visible.length>1){
  const next=visible[(visible.indexOf(current)+1)%visible.length];
  const warm=new Image();warm.src=img(next,'view');
 }
}
function transform(){
 if(!$('zoom'))return;
 $('zoom').value=zoom*100;$('percent').textContent=Math.round(100*zoom)+'%';
 for(const el of all('.pane')){
  const pic=el.firstChild;
  if(!pic.naturalWidth)continue;
  const w=el.clientWidth,h=el.clientHeight;
  const locked=mode==='compare'&&!opt.sync&&el.dataset.id===pin.id;
  const scale=Math.min(w/pic.naturalWidth,h/pic.naturalHeight)*(locked?1:zoom);
  const W=pic.naturalWidth*scale,H=pic.naturalHeight*scale;
  const x=W<=w?(w-W)/2:clamp(w/2-cx*W,w-W,0),y=H<=h?(h-H)/2:clamp(h/2-cy*H,h-H,0);
  pic.style.cssText=`width:${W}px;height:${H}px;left:${x}px;top:${y}px`;
  el.style.cursor=zoom>1?'grab':'zoom-in';
  if(el.dataset.id===current.id){
   cls('map','visible',zoom>1.001);
   $('box').style.cssText=`width:${Math.min(1,w/W)*100}%;height:${Math.min(1,h/H)*100}%;left:${Math.max(0,-x/W)*100}%;top:${Math.max(0,-y/H)*100}%`;
  }
 }
 hud();
}
function magnify(n,e){
 const vp=!opt.center&&e?.target.closest('.pane'),z=clamp(n,1,8);
 if(vp){
  const r=vp.firstChild.getBoundingClientRect(),b=vp.getBoundingClientRect();
  if(r.width&&r.height){
   cx=clamp((e.clientX-r.left-(e.clientX-b.left-b.width/2)*zoom/z)/r.width,0,1);
   cy=clamp((e.clientY-r.top-(e.clientY-b.top-b.height/2)*zoom/z)/r.height,0,1);
  }
 }
 zoom=z;if(zoom===1)resetZoom();
 for(const el of all('.pane')){
  if(zoom>1)upgrade(el);
  else {cancelDetail(el);el.failedAt=-Infinity}
 }
 transform();
}
$('stageMain').onwheel=e=>{
 if(!e.target.closest('.pane'))return;
 e.preventDefault();
 if(opt.turn&&!e.ctrlKey)return navigate(e.deltaY>0?1:-1);
 magnify(zoom*Math.exp(-e.deltaY*.0015),e);
};
$('stageMain').onpointerdown=e=>{
 const el=e.target.closest('.pane,#map');
 if(!el||e.button!==0||zoom===1||e.target.closest('button'))return;
 const r=el.firstChild.getBoundingClientRect(),b=el.getBoundingClientRect();
 const x=(b.left+b.width/2-r.left)/r.width,y=(b.top+b.height/2-r.top)/r.height;
 el.setPointerCapture(e.pointerId);
 el.onpointermove=t=>{
  cx=clamp(el.id==='map'?(t.clientX-r.left)/r.width:x-(t.clientX-e.clientX)/r.width,0,1);
  cy=clamp(el.id==='map'?(t.clientY-r.top)/r.height:y-(t.clientY-e.clientY)/r.height,0,1);
  transform();
 };
 if(el.id==='map')el.onpointermove(e);
 el.onlostpointercapture=()=>el.onpointermove=null;
};
new ResizeObserver(()=>{layout();transform()}).observe($('stageMain'));

function dialog(title,body,ok='',label='确定'){
 set('modalBox',`<h3>${esc(title)}</h3><div class="content">${body}</div><div class="actions">${btn('close',ok?'取消':'关闭')}${ok?`<button class="btn primary" data-cmd="${ok}">${label}</button>`:''}</div>`);
 cls('modalBg','open',true);
}
const colorNames=['红','橙','绿','蓝','紫','青','粉','黄绿','棕','灰'];
function editCategory(i=-1){
 if(!indexed)return notify('请先打开照片文件夹并等待索引完成');
 if(i===-1&&cats.length>=10)return notify('最多设置 10 个分类');
 editIndex=i;
 const index=i<0?cats.length:i;
 const preset=autoColors.includes(catColors[index])?catColors[index]:null;
 dialog(i===-1?'新建分类':'编辑分类',`<input class="nameInput" maxlength="120" id="nameInput"
  placeholder="输入分类名称" value="${esc(cats[i])}"><div class="cat-label">分类颜色</div>
  <div class="cat-palette" role="radiogroup" aria-label="分类颜色">
   ${autoColors.map((color,n)=>`<input type="radio" name="catColor" aria-label="${colorNames[n]}" title="${colorNames[n]}"
    value="${color}" style="--ink:${color}" ${color===preset?'checked':''}>`).join('')}
  </div>
  ${preset?'':'<p>未选新颜色时保留原配色</p>'}
  ${i>=0?btn('askRemove','移除此分类'):''}`,'saveCat','保存');
 $('nameInput').focus();$('nameInput').select();
}
function commitCategory(remove=false){
 const name=remove?'':$('nameInput').value.trim();
 if(!remove&&(!name||cats.some((c,i)=>i!==editIndex&&c.toUpperCase()===name.toUpperCase())))
  return notify('请输入不重复的分类名称');
 if(remove){
  catColors.splice(editIndex,1);
  catColors.splice(cats.length-1,0,autoColors[cats.length-1]);
 }
 else {
  const choice=$('modalBox').querySelector('input[name=catColor]:checked');
  if(choice)catColors[editIndex<0?cats.length:editIndex]=choice.value;
 }
 if(editIndex<0)cats.push(name);
 else{
  const old=cats[editIndex];
  for(const p of shots)if(p.cat===old)change(p,{cat:name});
  if(tag===old)tag=name;
  if(remove)cats.splice(editIndex,1);else cats[editIndex]=name;
  undo=[];
 }
 save();action('close');render();
}
function editColors(){
 dialog('自定义颜色标记',`<p>点击色块选色。调整后，使用该色标的照片会一起更新。</p>
  <div class="palette">${colors.map((v,i)=>`<input type="color" aria-label="色标 ${i+1}" value="${v}">`).join('')}</div>
  ${btn('defaultColors','恢复默认色板')}`,'saveColors','保存');
}
function exportFolders(){
 // Display names are free text. Only export folder names follow Windows rules.
 const used=new Set(),result=new Map();
 for(const name of new Set([...cats,...archive])){
  let base=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100).trim().replace(/[. ]+$/,'')||'分类';
  if(/^(con|nul|prn|aux|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(base))base='_'+base;
  let folder=base,n=2;
  while(used.has(folder.toUpperCase()))folder=base+' ('+(n++)+')';
  used.add(folder.toUpperCase());result.set(name,folder);
 }
 return result;
}
function exportDialog(){
 const scopes=[['已分类',shots.filter(classified)],['当前选中',[...selected]],['当前筛选结果',visible],['旧版入选记录',legacy]]
  .filter(([,items])=>items.length);
 if(!scopes.length)return notify('请先选择照片');
 dialog('导出原片',`<select id="scope" class="cat-select">${scopes.map(([label,items],i)=>`<option value="${i}">${label} · ${items.length} 组</option>`).join('')}</select>
  <p>按分类建立子文件夹，未分类的照片放在目标目录。文件夹名称中的非法字符会被替换。重名文件整组跳过。</p>
  <label><input id="move" type="checkbox"> 同盘移动原片和已有 XMP（会移出源目录）</label>
  <label><input id="xmp" type="checkbox" ${opt.xmp?'checked':''}> 复制时将本地改星写入目标 XMP</label>`,'transfer','选择目标文件夹…');
 $('scope').scopes=scopes;
 $('move').onchange=()=>$('xmp').disabled=$('move').checked;
}
function transfer(){
 const move=$('move').checked,folders=exportFolders(),scope=$('scope');
 if(move&&job)return notify('请先停止分析，再移动原片');
 const items=scope.scopes[+scope.value][1].map(p=>({id:p.id,cat:folders.get(p.cat)||'',stars:!move&&$('xmp').checked?p.stars??null:null}));
 cls('modalBg','open',false);exporting=true;status();send('export',{move,items});
}
const jobNames={eyes:'闭眼检查',score:'精细评分',analyze:'快速分组'};
function taskProgress(){
 set('taskLine',job?`${jobNames[job.kind]}　${job.count} / ${job.total}
  <progress max="${job.total}" value="${job.count}"></progress>`+btn('pauseAI',job.paused?'继续':'暂停')+btn('stopAI','停止'):'');
}
function aiSidebar(){
 taskProgress();
 for(const id of ['qualityList','eyesList','aiList','qualityInfo','eyeInfo'])$(id).closest('.panel-sec').hidden=!opt.ai;
 $('groupToggle').hidden=!opt.ai;
 $('sortBy').querySelectorAll('[value=high],[value=low]').forEach(el=>el.hidden=!opt.ai);
 if(!opt.ai)return;
 const a=analysis,eyes=shots.filter(p=>p.eye),flagged=eyes.filter(p=>p.eye.suspects.length);
 set('qualityList',Object.entries(bands).map(([k,name])=>row('band-'+k,name,shots.filter(p=>level(p)===k).length,band===k)).join('')+
  btn('score','精细评分 · '+selected.size));
 // Keep the scroll container and row nodes when only the selection changes.
 const list=$('aiList');
 if(list.model!==a){
  list.model=a;
  set('aiList',a?`<div class="hint">${a.groups.length} 组 · 跳过 ${a.skipped} · ${esc(a.device)}</div>
   <div class="aiGroups">${a.groups.map((g,i)=>row('ai-'+i,'相似组 '+(i+1),g.ids.length,false)).join('')}</div>
   <div id="groupActions"></div>`+btn('analyze','重新分组'):btn('analyze','快速分组'));
 }
 if(a){
  const rows=list.querySelector('.aiGroups');
  rows.querySelector('.active')?.classList.remove('active');
  if(group)rows.children[Number(group)]?.classList.add('active');
  set('groupActions',group?btn('allAI','退出组')+btn('scoreGroup','整组评分')+
   btn('topThree','仅前三张',topThree)+btn('topPair','对比前两张'):'');
 }
 set('eyesList',row('eyeOnly','疑似闭眼',flagged.length,eyeOnly)+btn('eyes','检查所选 · '+selected.size)+
  (eyes.length?`<div class="hint">已查 ${eyes.length} 张 · 无法判断 ${eyes.filter(p=>!p.eye.checkedFaces||p.eye.uncertain).length}</div>`:''));
}
function groupItems(){
 const keys=new Set([...selected].map(p=>p.group).filter(k=>k!=null));
 if(group)keys.add(group);
 return [...keys].flatMap(k=>analysis.groups[k].ids.map(id=>byId.get(id)));
}
function startJob(cmd,refresh){
 if(!opt.ai)return notify('请在设置中启用本地分析');
 if(!indexed||exporting||job)return notify('请先打开照片并等待当前任务结束');
 const kind=cmd.startsWith('analyze')?'analyze':cmd.startsWith('eye')?'eyes':'score';
 const items=cmd==='analyze'||cmd.endsWith('All')?shots:cmd==='scoreGroup'?groupItems():
  cmd==='scoreFiltered'?visible:[...selected];
 if(!items.length)return notify('没有符合条件的照片');
 if(kind==='analyze'&&items.length<2)return notify('请选择至少两张照片');
 const ids=items.map(p=>p.id);
 job={kind,count:0,total:ids.length,ids,targets:new Set(ids),run:++runId,paused:false};
 if(kind==='score'){
  if(items.some(p=>p.scoreError))refresh=true;
  inspect();
 }
 taskProgress();
 send(kind,{ids,run:job.run,refresh,device:opt.device});
}
function stopJob(){if(job)send('stopAI');job=null;rankGroups()}
function clearGroups(){
 analysis=null;group='';galleryReturn=null;burst=false;
 shots.forEach(p=>{delete p.ai;delete p.group;delete p.rank});
}
function clearScores(){
 topThree=false;band='';if(order==='high'||order==='low')order='name';
 shots.forEach(p=>{delete p.q;delete p.scoreError});rankGroups();
}
function clearEyes(){eyeOnly=false;shots.forEach(p=>delete p.eye)}
function clearAI(){stopJob();clearGroups();clearScores();clearEyes()}
function checkUpdates(action){send('update',{action,preview:opt.preview})}
function updatePanel(){
 const more=update.working?btn('update-cancel','取消'):btn('update-check','立即检查')+
  (update.tag?btn('update-install',update.installed?'下载并安装':'下载并打开新版',true):'');
 return `<div class="release"><b>PhotoCull ${esc(update.version)} · ${update.installed?'安装版':'便携版'}</b>
 <p>从 GitHub Release 获取更新，校验通过后再启动。${update.installed?'沿用安装位置，升级时退出应用。':'新版另存到下载目录并启动，保留旧版。'}</p>
 <p>${esc(update.location||'首次下载时选择保存位置')} ${update.working?'':btn('update-folder','选择下载目录')}</p>
 <p>${esc(update.message)}</p>${more}</div>`;
}
const schemes={num:'1–0',alt:'Alt + 数字',ctrl:'Ctrl + 数字',fn:'F1–F10'};
function catKeys(scheme=opt.scheme){
 return Array.from({length:10},(_,i)=>scheme==='fn'?'F'+(i+1):(scheme==='ctrl'?'Ctrl+':scheme==='alt'?'Alt+':'')+(i+1)%10);
}
const sections=[
 ['通用与外观',[['theme','日间模式'],['hud','大图参数与 RGB 直方图']]],
 ['浏览与选片',[['advance','标记后自动前进'],['film','显示胶片条'],['marks','独立颜色标记（兼容旧版）'],['scheme','分类快捷键'],['turn','滚轮翻页，按住 Ctrl 缩放'],['center','以画面中心缩放'],['sync','同步缩放对比照片'],['cameraFirst','星级冲突时优先机内记录']]],
 ['本地辅助分析',[['ai','启用本地分析'],['device','分组计算设备'],['later','MobileNetV2 只做快速分组。设备不可用时回退到 CPU。评分和闭眼检查使用 CPU。'],['later','技术评分依据主体或多区域细节 45%、BRISQUE 画质 30%、曝光 15%、噪声控制 10%。按住 Shift 启动可重新计算。闭眼检查需手动启动，单独显示结果。']]],
 ['导出与原片保护',[['xmp','默认将本地改星写入导出副本的 XMP'],['later','默认复制原片，移动需要再次确认。']]],
 ['性能与缓存',[['preload','预读下一张照片'],['memory','压缩预览内存缓存上限'],['cache','清理本机缩略图缓存'],['analysisCache','清理本机分析缓存（分组特征、评分和闭眼结果）']]],
 ['软件更新',[['auto','启动时自动检查（每天一次）'],['preview','接收预览版'],['release','GitHub Release']]],
 ['快捷键',Object.entries(bindings).map(([k,[name]])=>['key-'+k,name])]
];
function catIndex(key,scheme=opt.scheme){
 return catKeys(scheme).indexOf(key.replace(/(^|\+)Shift\+/,'$1'));
}
function hasConflict(scheme){
 return Object.keys(bindings).some(a=>catIndex(keyFor(a),scheme)>=0);
}
function keyFor(k){return opt.keys[k]||bindings[k][1]}
function settings(){
 cls('settingsBg','open',true);
 set('setTabs',sections.map(([n],i)=>`<button class="set-tab ${section===i?'active':''}" data-cmd="tab-${i}">${n}</button>`).join(''));
 const q=$('setSearch').value.trim().toLowerCase();
 $('setHeadTitle').textContent=q?'搜索结果':sections[section][0];
 set('setBody',sections.flatMap(([title,rows],i)=>rows.filter(([,n])=>q?(title+n).toLowerCase().includes(q):i===section)
 .map(([k,n])=>{
  let ctrl='';
  if(k==='release')return updatePanel();
  if(k==='scheme'||k==='device'){
   const values=k==='scheme'?schemes:{cpu:'CPU',auto:'自动',gpu:'GPU',npu:'NPU'};
   ctrl=Object.entries(values).map(([v,label])=>btn('choose-'+k+'-'+v,label,opt[k]===v)).join('');
  }
  else if(k.startsWith('key-'))ctrl=btn('record-'+k.slice(4),record===k.slice(4)?'按下组合键…':keyFor(k.slice(4))||'未设置');
  else if(k==='cache'||k==='analysisCache')ctrl=btn(k,'清理');
  else if(k==='memory')ctrl=[48,96,192].map(v=>btn('memory-'+v,v+' MB',opt.memory===v)).join('');
  else if(k!=='later'){
   const on=k==='theme'?opt.theme==='light':opt[k];
   ctrl=`<button class="switch" role="switch" aria-label="${esc(n)}" aria-checked="${!!on}" data-cmd="option-${k}"></button>`;
  }
  return `<div class="set-row"><div class="set-name">${esc(n)}</div><div class="set-ctrl">${ctrl}</div></div>`;
 })).join('')||'没有匹配项');
}
function resetFilters(){origin='all';minStars=0;tag='';tint=null;group='';eyeOnly=false;band='';exact=-1;render(true)}
const panelKey=el=>[...el.children].find(x=>x.id).id;
function fold(id,hide){
 const sec=$(id).closest('.panel-sec');
 sec.classList.toggle('folded',hide);
 sec.querySelector('.fold').setAttribute('aria-expanded',String(!hide));
}
function menu(i,el){
 const groups=i===4?groupItems().length:0;
 const choices=[
  [['open','打开文件夹'],['export','导出…']],
  [['undo','撤销'],['selectAll','全选当前结果'],['resetFilters','清除筛选']],
  [['gallery','画廊'],['left','左侧栏'],['right','参数面板'],['panels','同时切换侧栏'],['film','胶片条'],['hud','参数浮层'],['full','全屏'],['theme','切换主题']],
  [['loupe','打开大图'],['compare','对比'],['addCat','新建分类'],['clear','取消分类'],['rate0','清星']],
  !opt.ai?[['settings','本地分析已关闭 · 设置']]:job?[[ 'pauseAI',job.paused?'继续':'暂停'],['stopAI','停止']]:
   [['analyze','快速分组 · 全部'],['analyzeSelected','快速分组 · 所选'],['score','精细评分 · 所选 '+selected.size+' 张'],
    ...(groups?[['scoreGroup','整组评分 · '+groups+' 张']]:[]),['scoreFiltered','评分 · 筛选结果 '+visible.length+' 张'],
    ['scoreAll','评分 · 全部 '+shots.length+' 张'],['eyes','闭眼检查 · 所选'],['eyeAll','闭眼检查 · 全部'],
    ['clearGroups','清除分组'],['clearScores','清除本次评分'],['clearEyes','清除本次闭眼结果']],
  [['filter','星级筛选'],['colors','自定义色标'],['settings','设置…']],
  [['updates','版本与更新'],['shortcuts','快捷键']]
 ];
 const box=el.getBoundingClientRect();
 showMenu(choices[i].map(([cmd,text])=>btn(cmd,text)).join(''),box.left,box.bottom);
}
let darkness=0;
function action(cmd,e={}){
 if(!cmd)return;
 if(cmd.startsWith('menu-'))return menu(+cmd.slice(5),e.target.closest('button'));
 if(cmd.startsWith('fold-')){
  const key=cmd.slice(5),hidden=opt.folded.includes(key);
  opt.folded=hidden?opt.folded.filter(k=>k!==key):[...opt.folded,key];
  fold(key,!hidden);return save();
 }
 if(cmd.startsWith('band-')){band=band===cmd.slice(5)?'':cmd.slice(5);return render(true)}
 if(cmd.startsWith('exact-')){const n=+cmd.slice(6);exact=exact===n?-1:n;minStars=0;origin='all';return render(true)}
 if(cmd==='update-install'&&exporting)return notify('请等待导出完成');
 if((cmd==='option-preview'||cmd==='reset')&&update.working)return notify('请等待当前更新操作完成');
 if(cmd.startsWith('update-'))return checkUpdates(cmd.slice(7));
 if(cmd.startsWith('face-')){
  const [x,y]=current.eye.suspects[+cmd.slice(5)];
  view('loupe');cx=x;cy=y;return magnify(5);
 }
 if(cmd.startsWith('choose-')){
  const [,k,v]=cmd.split('-');
  if(k==='scheme'&&hasConflict(v))return notify('与已有快捷键冲突，请先修改快捷键');
  opt[k]=v;save();return settings();
 }
 if(cmd.startsWith('tab-')){section=+cmd.slice(4);record='';$('setSearch').value='';return settings()}
 if(cmd.startsWith('record-')){record=cmd.slice(7);return settings()}
 if(cmd.startsWith('memory-')){
  opt.memory=Number(cmd.slice(7));send('memory',{mb:opt.memory});save();return settings();
 }
 if(cmd.startsWith('option-')){
  const k=cmd.slice(7);if(k==='theme')action(k);else opt[k]=!opt[k];
  if(k==='ai'&&!opt.ai)clearAI();
  if(k==='marks'&&!opt.marks)tint=null;
  if(k==='preview')checkUpdates('check');
  save();settings();return render();
 }
 if(cmd.startsWith('edit-'))return editCategory(+cmd.slice(5));
 if(cmd.startsWith('color-'))return batch({color:+cmd.slice(6)});
 if(cmd.startsWith('tint-')){const i=+cmd.slice(5);tint=tint===i?null:i;return render(true)}
 if(cmd.startsWith('ai-')){
  const i=cmd.slice(3);
  if(!group&&$('scroll'))galleryReturn={top:$('scroll').scrollTop};
  group=group===i?'':i;
  topThree=false;
  if(group){exact=-1;band='';eyeOnly=false;tag='';minStars=0;tint=null;origin='all';focusShot(byId.get(analysis.groups[i].best))}
  return view('gallery');
 }
 if(cmd.startsWith('tag-')){const name=cats[+cmd.slice(4)];tag=tag===name?'':name;return render(true)}
 if(cmd.startsWith('origin-')){exact=-1;origin=cmd.slice(7);minStars=origin==='all'?0:1;attr=true;return render(true)}
 if(cmd.startsWith('min-')){exact=-1;minStars=+cmd.slice(4);return render(true)}
 if(cmd.startsWith('cat-')){
  const cat=cats[+cmd.slice(4)]||'';
  return batch({cat:[...selected].every(p=>p.cat===cat)?'':cat},opt.advance||e.shiftKey);
 }
 if(cmd.startsWith('rate'))return batch({stars:+cmd.slice(4)},opt.advance||e.shiftKey);
 switch(cmd){
 case 'open':return send('open');
 case 'gallery':case 'loupe':case 'compare':return view(cmd);
 case 'prev':case 'next':return navigate(cmd==='prev'?-1:1);
 case 'promote':if(mode==='compare'){pin=current;navigate(1)}return;
 case 'rail':return categoryPopup();
 case 'clear':return batch({cat:''});
 case 'addCat':return editCategory();
 case 'saveCat':return commitCategory();
 case 'askRemove':return dialog('移除此分类？','本类照片将取消分类，原片和颜色标记保留。','removeCat','移除');
 case 'removeCat':return commitCategory(true);
 case 'noColor':return batch({color:null});
 case 'colors':return editColors();
 case 'defaultColors':return all('.palette input').forEach((el,i)=>el.value=initialColors[i]);
 case 'saveColors':
  colors=all('.palette input').map(el=>el.value);write('palette',colors);action('close');break;
 case 'groupToggle':
  if(!analysis)return startJob('analyze',!!e.shiftKey);
  burst=!burst;group='';break;
 case 'analyze':case 'analyzeSelected':case 'eyes':case 'eyeAll':
 case 'score':case 'scoreGroup':case 'scoreFiltered':case 'scoreAll':
  return startJob(cmd,!!e.shiftKey);
 case 'selectAll':selected=new Set(visible);break;
 case 'topThree':
  if(!topThree&&!groupItems().some(p=>p.q))return notify('请先给本组照片评分');
  topThree=!topThree;break;
 case 'topPair':{
  const pair=visible.filter(p=>p.q).sort((a,b)=>compareScore(a,b)).slice(0,2);
  if(pair.length<2)return notify('需要至少两张已评分的照片');
  order='high';filterShots();selected=new Set(pair);return view('compare');
 }
 case 'clearGroups':clearGroups();break;
 case 'clearScores':clearScores();break;
 case 'clearEyes':clearEyes();break;
 case 'stopAI':stopJob();break;
 case 'pauseAI':if(job){job.paused=!job.paused;send('pauseAI',{paused:job.paused});taskProgress()}return;
 case 'shortcuts':section=sections.length-1;$('setSearch').value='';return settings();
 case 'eyeOnly':eyeOnly=!eyeOnly;if(eyeOnly){band='';exact=-1;group='';tag='';origin='all';minStars=0;tint=null}break;
 case 'updates':section=sections.findIndex(([t])=>t==='软件更新');$('setSearch').value='';return settings();
 case 'swap':{const next=pin;pin=current;focusShot(next);break}
 case 'toggleSync':opt.sync=!opt.sync;cancelUpgrades();$('stageMain').replaceChildren();break;
 case 'allAI':group='';break;
 case 'undo':{
  const last=undo.pop();if(!last)return;
  for(const [p,values] of last)change(p,values);
  selected=new Set(last.map(([p])=>p));current=last[0][0];break;
 }
 case 'filter':attr=!attr;break;
 case 'resetFilters':return resetFilters();
 case 'film':case 'hud':opt[cmd]=!opt[cmd];break;
 case 'theme':opt.theme=opt.theme==='dark'?'light':'dark';break;
 case 'full':
  if(!full&&mode==='gallery'&&current)view('loupe');
  full=!full;cls('app','immersive',full);send('full');break;
 case 'left':case 'right':return $(cmd+'Panel').classList.toggle('collapsed');
 case 'panels':{
  const hide=!$('leftPanel').classList.contains('collapsed');cls('leftPanel','collapsed',hide);cls('rightPanel','collapsed',hide);return;
 }
 case 'chrome':return $('app').classList.toggle('chrome-hidden');
 case 'light':darkness=(darkness+1)%3;cls('app','lights-dim',darkness===1);cls('app','lights-out',darkness===2);return;
 case 'fit':return magnify(1);
 case 'retryDetail':return upgrade(e.target.closest('.pane'),false,true);
 case 'actual':{
  if(zoom!==1&&!e.target?.closest?.('[data-cmd=actual]'))return magnify(1);
  const panes=all('.pane');
  panes.forEach(el=>upgrade(el,el===panes.at(-1),true));
  return;
 }
 case 'plus':case 'minus':return magnify(zoom+(cmd==='plus'?.25:-.25));
 case 'settings':return settings();
 case 'analysisCache':
  if(job)return notify('请先停止分析');
  return send('analysisCache');
 case 'cache':return send('cache',{mb:0});
 case 'reset':opt={...defaults,keys:{}};all('.panel-sec').map(panelKey).forEach(k=>fold(k,opt.folded.includes(k)));tint=null;checkUpdates('check');send('memory',{mb:opt.memory});record='';settings();break;
 case 'export':return exportDialog();
 case 'transfer':return transfer();
 case 'close':record='';cls('modalBg','open',false);cls('settingsBg','open',false);return;
 default:return;
 }
 save();render(true);
}
all('.panel-sec').forEach(sec=>{
 const key=panelKey(sec),span=sec.querySelector('.sec-head>span');
 span.outerHTML=`<button class="fold" data-cmd="fold-${key}">${span.textContent}</button>`;
 fold(key,opt.folded.includes(key));
});
$('sortBy').onchange=e=>{
 order=e.target.value;
 if(!group)burst=false;
 e.target.blur();render(true);
};
for(const [id,cmd] of Object.entries({BrandHome:'gallery',Source:'open',ToggleLeft:'left',Undo:'undo',Theme:'theme',ToggleRight:'right',
 Settings:'settings',Export:'export',AddCat:'addCat',AllGroups:'resetFilters',
 PreviewOpen:'loupe',Immersive:'full',ExitImm:'full',ResetSettings:'reset',CloseSettings:'close'}))$('btn'+id).dataset.cmd=cmd;
document.onclick=e=>{
 cls('ctxMenu','open',false);
 const cmd=e.target.closest('[data-cmd]')?.dataset.cmd;
 if(cmd)return action(cmd,e);
 if(['modalBg','settingsBg'].includes(e.target.id))return action('close');
 const el=e.target.closest('[data-id]');
 if(!el||el.closest('.pane,#previewFrame'))return;
 const p=byId.get(el.dataset.id);
 if(mode==='compare'&&p===pin)return;
 select(p,e);
};
document.ondblclick=e=>{
 if(e.target.closest('.group-link,.preview-state'))return;
 if(e.target.closest('.g-cell,.f-item,#previewFrame'))view('loupe');
 else if(e.target.closest('.pane'))action('actual');
};
document.oncontextmenu=e=>{
 e.preventDefault();
 const el=e.target.closest('[data-id]');
 if(!el||!current)return;
 const p=byId.get(el.dataset.id);
 if(!p)return;
 if(!selected.has(p)){if(p===pin&&mode==='compare')pin=current;focusShot(p);render()}
 showMenu(btn('loupe','打开大图')+btn('compare','对比')+(opt.ai?btn('score','精细评分 · '+selected.size)+(groupItems().length?btn('scoreGroup','整组评分 · '+groupItems().length):'')+btn('eyes','检查所选照片闭眼'):'')+(opt.marks?'<div class="tools">'+colorButtons()+'</div>':'')+
  cats.map((c,i)=>catBtn(p,i)).join('')+btn('clear','取消分类')+(cats.length<10?btn('addCat','＋ 新建分类'):''),e.clientX,e.clientY);
};
document.oninput=e=>{
 const t=e.target;
 if(t.id==='zoom')magnify(t.value/100);
 if(t.id==='density'){opt.gridWidth=+t.value;save();if(current)gallery(true)}
 if(t.id==='setSearch')settings();
};
document.onkeydown=e=>{
 if(e.key==='Enter'&&active('modalBg')&&$('nameInput')&&!e.isComposing){e.preventDefault();return commitCategory()}
 if(e.key==='Escape'){
  if(record){record='';return settings()}
  if(active('ctxMenu'))return cls('ctxMenu','open',false);
  if(active('modalBg')||active('settingsBg'))return action('close');
  if(full)return action('full');
  if(zoom!==1)return magnify(1);
  return view('gallery');
 }
 if(e.isComposing||['Control','Shift','Alt','Meta'].includes(e.key))return;
 let k=/^Digit[0-9]$/.test(e.code)?e.code.slice(-1):e.code==='Space'?'Space':e.key.length===1?e.key.toUpperCase():e.key;
 const base=(e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'');
 const key=base+(e.shiftKey?'Shift+':'')+k;
 const find=v=>Object.keys(bindings).find(a=>keyFor(a)===v);
 if(record){
  e.preventDefault();
  if(catIndex(key)>=0)return notify('已用于分类，请更换组合键');
  if(find(key)&&find(key)!==record)return notify('该键已用于'+bindings[find(key)][0]);
  opt.keys[record]=key;record='';save();return settings();
 }
 if(active('modalBg')||active('settingsBg')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 // Saved operations always take precedence, including bindings from 0.2.
 const direct=find(key);
 if(direct){e.preventDefault();if(!e.repeat||['prev','next'].includes(direct))action(direct,e);return}
 const index=catIndex(key);
 if(index>=0&&find(base+k)){e.preventDefault();return}
 if(index>=0&&cats[index]){e.preventDefault();if(!e.repeat)action('cat-'+index,e);return}
 const alt=find(base+k);
 const cmd=(e.shiftKey&&(alt==='clear'||alt?.startsWith('rate'))?alt:null);
 if(cmd){e.preventDefault();if(!e.repeat||['prev','next'].includes(cmd))action(cmd,e)}
};
let revealTimer;
document.onmousemove=e=>{
 if(!full)return;
 cls('app','imm-reveal',true);
 clearTimeout(revealTimer);revealTimer=setTimeout(()=>cls('app','imm-reveal',false),1800);
};
if(hasConflict(opt.scheme))notify('分类键与已保存操作冲突，优先执行原操作。可在设置中更换分类键。');
send('memory',{mb:opt.memory});
checkUpdates('info');
if(opt.auto&&Date.now()-(read('lastUpdate')||0)>86400000){
 write('lastUpdate',Date.now());checkUpdates('auto');
}
render();
