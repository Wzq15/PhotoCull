'use strict';
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const set=(id,value)=>{$(id).innerHTML=value};
const cls=(id,k,value)=>$(id).classList.toggle(k,value);
const btn=(cmd,title,on=false,iconName='')=>`<button type="button" class="btn ${on?'active':''}" data-cmd="${cmd}">${iconName?ic(iconName):''}${esc(title)}</button>`;
const send=(type,data={})=>chrome.webview.postMessage({type,...data});
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
let img=(p,kind='thumb')=>`img/${p.id}/${kind}`;
const photo=(p,kind='thumb')=>`<img draggable="false" alt="暂时无法预览" src="${img(p,kind)}">`;
const active=id=>$(id).classList.contains('open');

// Unified Lucide-style monoline SVG icon system (1.75px stroke, 24x24 grid)
const IC={
 folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
 flag:'<path d="M4 21V4"/><path d="M4 4h11l-2.2 4.5L15 13H4"/>',
 reject:'<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
 x:'<path d="M18 6 6 18M6 6l12 12"/>',
 check:'<polyline points="20 6 9 17 4 12"/>',
 star:'<polygon points="12 2.6 15 8.7 21.7 9.7 16.8 14.4 18 21.1 12 17.9 6 21.1 7.2 14.4 2.3 9.7 9 8.7 12 2.6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 minus:'<path d="M5 12h14"/>',
 more:'<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
 chevDown:'<polyline points="6 9 12 15 18 9"/>',
 chevRight:'<polyline points="9 6 15 12 9 18"/>',
 chevLeft:'<polyline points="15 6 9 12 15 18"/>',
 arrowUp:'<path d="M12 19V5"/><polyline points="5 12 12 5 19 12"/>',
 swap:'<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
 link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
 unlink:'<path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><line x1="2" y1="2" x2="22" y2="22"/>',
 layers:'<path d="m12 3 9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
 tag:'<path d="M12 2H4a2 2 0 0 0-2 2v8l9.29 9.29a2 2 0 0 0 2.83 0l6.17-6.17a2 2 0 0 0 0-2.83Z"/><circle cx="7" cy="7" r="1.3" fill="currentColor" stroke="none"/>',
 sliders:'<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2" fill="var(--bg-bar)"/><circle cx="15" cy="12" r="2" fill="var(--bg-bar)"/><circle cx="11" cy="18" r="2" fill="var(--bg-bar)"/>',
 film:'<rect x="2" y="4" width="20" height="16" rx="2"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="17" y1="4" x2="17" y2="20"/><line x1="2" y1="9" x2="7" y2="9"/><line x1="2" y1="15" x2="7" y2="15"/><line x1="17" y1="9" x2="22" y2="9"/><line x1="17" y1="15" x2="22" y2="15"/>',
 info:'<circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><circle cx="12" cy="8.2" r="0.8" fill="currentColor" stroke="none"/>',
 eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
 eyeOff:'<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/>',
 gauge:'<path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
 image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-4.5-4.5L7 20"/>',
 barChart:'<path d="M3 19h18"/><path d="M5 19v-5l4-6 4 4 3-7 3 6v8"/>',
 aperture:'<circle cx="12" cy="12" r="9"/><path d="m14.31 8 5.74 9.94M9.69 8h11.48M7.38 12l5.74-9.94M9.69 16 3.95 6.06M14.31 16H2.83M16.62 12l-5.74 9.94"/>',
 fileText:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
 palette:'<circle cx="13.5" cy="6.5" r="1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="6.5" cy="12.5" r="1" fill="currentColor" stroke="none"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6Z"/>',
 cpu:'<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="0.5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
 shield:'<path d="M12 3 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6Z"/><polyline points="9 12 11 14 15 10"/>',
 hardDrive:'<line x1="22" y1="12" x2="2" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/><circle cx="6" cy="16" r="0.8" fill="currentColor" stroke="none"/><circle cx="10" cy="16" r="0.8" fill="currentColor" stroke="none"/>',
 download:'<path d="M12 3v12"/><polyline points="7 11 12 16 17 11"/><path d="M4 19h16"/>',
 keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M9 13h6M7 16h10"/>',
 gridSm:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 gridLg:'<rect x="4" y="4" width="16" height="16" rx="2"/>',
 scan:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>',
 history:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'
};
const ic=(name,clsName='ic')=>`<svg class="${clsName}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[name]||''}</svg>`;
const starsHtml=(n,max=5)=>`<span class="stars-inline">${Array.from({length:max},(_,k)=>`<svg class="star-svg ${k<n?'on':''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">${IC.star}</svg>`).join('')}</span>`;
const folderSvg=ic('folder','ic-sm');
const panelIcons={
 folderList:'folder',markList:'flag',catList:'tag',colorList:'palette',aiList:'layers',
 starList:'star',qualityList:'gauge',eyesList:'eye',groupList:'history',
 previewFrame:'image',histBox:'barChart',exposureInfo:'aperture',qualityInfo:'gauge',
 eyeInfo:'eye',fileInfo:'fileText',starInfo:'star'
};
const setTabIcons=['palette','sliders','cpu','shield','hardDrive','download','keyboard'];

const initialColors=['#eb6868','#e9ab42','#4abe91','#5e9fff','#b68ae9'];
let colors=JSON.parse(localStorage.getItem('palette')||'null')||initialColors.slice();
let eyeOnly=false,order='name',sortDir=1,burst=false,band='',exact=-1,runId=0,job=null,update={},catColors=[];
let groupSortOverride=false,subfoldersOn=false,folderFilter='',markFilter='all',formatFilter='all';
let expandedFolders=new Set(['']),collapsedSections=new Set(),catRailQuery='';
const autoColors=[...initialColors,'#50bfca','#e386a8','#abc157','#aa917d','#919beb'];
const colorForCat=i=>catColors[i]||autoColors[i%autoColors.length];
const painted=p=>{const idx=cats.indexOf(p.cat);return idx>=0?colorForCat(idx):colors[p.color]};
const dot=color=>`<i class="dot" style="background:${/^#[\da-f]{6}$/i.test(color)?color:'transparent'}"></i>`;
const sortLabels={name:'按名称',date:'按拍摄时间',high:'按分值（高→低）',low:'按分值（低→高）',stars:'按星级',size:'按文件体积'};
const ctxHead=(title,sub='')=>`<div class="ctx-title"><span>${esc(title)}</span>${sub?`<span class="ctx-sub">${esc(sub)}</span>`:''}</div>`;
const ctxGrp=label=>`<div class="ctx-grp-lbl">${esc(label)}</div>`;
const ctxSep='<div class="ctx-sep"></div>';
function ctxRow(cmd,label,{icon='',dotCol='',key='',count='',active:on=false,danger=false}={}){
 const lead=dotCol?dot(dotCol):icon?`<span class="ctx-ic">${ic(icon)}</span>`:'';
 const tail=(count!==''?`<span class="ctx-k">${esc(count)}</span>`:'')+
  (key?`<span class="ctx-k">${esc(key)}</span>`:'')+
  (on?`<span class="ctx-chk">${ic('check','ic-xs')}</span>`:'');
 return `<button type="button" class="btn ${on?'active':''} ${danger?'danger':''}" data-cmd="${cmd}"><span class="ctx-l">${lead}<span>${esc(label)}</span></span>${tail?`<span class="ctx-r">${tail}</span>`:''}</button>`;
}
const catBtn=(p,i,key='')=>ctxRow('cat-'+i,cats[i],{dotCol:colorForCat(i),key,active:p.cat===cats[i]});
const eyeText=e=>!e?'':e.suspects.length?'疑似闭眼 '+e.suspects.length+' 人':!e.checkedFaces?'无法判断':e.uncertain?'部分无法判断':'未见明显闭眼';
let tint=null,analysis=null,topThree=false,group='',legacy=[],archive=[],editIndex=-1;
const sources={primary:'主文件 EXIF',primaryXmp:'主文件 XMP',partner:'JPEG EXIF',partnerXmp:'JPEG XMP',side:'同名 XMP',stars:'本地改星'};
const fields={camera:'机身',lens:'镜头',date:'拍摄时间',focal:'焦距',equiv:'等效焦距',shutter:'快门',aperture:'光圈',iso:'ISO',ev:'曝光补偿',program:'曝光程序',meter:'测光模式',flash:'闪光灯',space:'色彩空间'};

const bindings={
 gallery:['画廊','G'],loupe:['大图','Enter'],compare:['对比','C'],survey:['多图筛选','N'],
 layout:['切换瀑布流 / 高效网格','V'],
 pick:['标记保留','P'],reject:['标记淘汰','X'],unmark:['清除初筛标记','U'],
 prev:['上一张','ArrowLeft'],next:['下一张','ArrowRight'],promote:['提升候选','ArrowUp'],
 clear:['取消分类','D'],
 ...Object.fromEntries(Array.from({length:6},(_,i)=>['rate'+i,[i?i+' 星':'清除评分','']])),
 undo:['撤销','Ctrl+Z'],film:['胶片条','B'],rail:['分类栏','K'],hud:['参数浮层','I'],
 full:['全屏','F'],panels:['侧栏','Tab'],chrome:['隐藏面板','Shift+Tab'],light:['关灯','L'],
 filter:['属性筛选','\\'],theme:['切换主题','T'],settings:['设置','Ctrl+,'],open:['打开目录','Ctrl+O'],
 actual:['原始尺寸 / 适应','Space']
};
const defaults={theme:'dark',layout:'waterfall',gridWidth:285,folded:['qualityList','eyesList','groupList','starInfo','eyeInfo','fileInfo'],advance:false,film:true,hud:true,catRail:false,lockZoom:false,ai:true,xmp:false,preload:true,memory:96,keys:{},device:'auto',scheme:'num',auto:true,preview:true,center:false,turn:false,cameraFirst:false,sync:true,marks:false};
const read=k=>JSON.parse(localStorage.getItem(k)||'null');
let opt={...defaults,...read('options')};
let shots=[],byId=new Map(),visible=[],selected=new Set(),undo=[],cats=[],mode='gallery',folderKey='',current,anchor,pin;
let origin='all',minStars=0,tag='',attr=false,full=false,loading=false,indexed=false,done=0,restore='',exporting=false;
let zoom=1,cx=.5,cy=.5,pinZoom=1,pinCx=.5,pinCy=.5,activeSlot='cand',toastTimer,hudTimer,refreshTimer,record='',section=0,viewSeq=0;
let pendingHeroOpen=null,pendingStepDir=0,activeMenuBtn=null,heroClosingId=null,heroAbort=null,adoptedCats=false;

function notify(text){
 $('toast').onclick=null;$('toast').textContent=text; cls('toast','show',true);
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>cls('toast','show',false),3000);
}
function pulseAction(iconName,text,tone=''){
 const el=$('actionHud');if(!el)return;
 el.className='action-hud'+(tone?' tone-'+tone:'');
 el.innerHTML=(iconName?ic(iconName):'')+`<span>${esc(text)}</span>`;
 void el.offsetWidth;
 el.classList.add('show');
 clearTimeout(hudTimer);
 hudTimer=setTimeout(()=>el.classList.remove('show'),900);
}
function pulseCard(items,kind='accent'){
 if(mode!=='gallery')return;
 requestAnimationFrame(()=>{
  for(const p of items){
   const cell=document.querySelector(`.g-cell[data-id="${p.id}"]`);
   if(!cell)continue;
   cell.classList.remove('pulse-pick','pulse-reject','pulse-accent');
   void cell.offsetWidth;
   cell.classList.add('pulse-'+kind);
  }
 });
}
function settleStage(){
 const w=$('wall');if(!w)return;
 w.classList.remove('stage-settle');
 void w.offsetWidth;
 w.classList.add('stage-settle');
}
function write(key,value){
 try{localStorage.setItem(key,JSON.stringify(value))}
 catch{notify('本机记录空间不足，本次更改无法保存')}
}
function syncGlobalCatColors(){
 const map=read('v2:catColors')||{};
 let dirty=false;
 cats.forEach((name,i)=>{
  const k=name.toUpperCase(),col=colorForCat(i);
  if(map[k]!==col){map[k]=col;dirty=true}
 });
 if(dirty)write('v2:catColors',map);
}
function save(){
 write('options',opt);
 syncGlobalCatColors();
 if(folderKey)write('v2:'+folderKey,{cats,catColors,archive,current:restore||current?.id});
}
function isRejected(p){return p.mark==='reject'}
function classified(p){return !isRejected(p)&&!!p.cat}
function isKept(p){return !isRejected(p)&&(p.mark==='pick'||!!p.cat)}
function colorButtons(){
 return colors.map((color,i)=>`<button type="button" class="swatch ${current?.color===i?'chosen':''}" style="--ink:${color}" data-cmd="color-${i}" title="颜色标记 ${i+1}"></button>`).join('')+btn('noColor','清除颜色');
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
 write('v2:s'+p.id,{color:p.color,cat:p.cat,stars:p.stars,mark:p.mark||''});
}
function batch(values,advance=false,items=[...selected]){
 if(!items.length)return;
 undo.push(items.map(p=>[p,{color:p.color,cat:p.cat,stars:p.stars,mark:p.mark||''}]));
 if(undo.length>80)undo.shift();
 const pos=visible.indexOf(current);
 for(const p of items){
  const next={...values};
  if(next.cat&&!p.mark&&next.mark===undefined)next.mark='pick';
  change(p,next);
 }
 if(advance&&items.length===1&&visible[pos+1])focusShot(visible[pos+1]);
 render(true);
 // Tactile feedback across Gallery, Loupe & Compare
 const nLabel=items.length>1?`${items.length} 张`:items[0].name;
 if('mark' in values){
  if(values.mark==='pick'){pulseAction('flag',`已保留 · ${nLabel}`,'pick');pulseCard(items,'pick')}
  else if(values.mark==='reject'){pulseAction('reject',`已淘汰 · ${nLabel}`,'reject');pulseCard(items,'reject')}
  else pulseAction('history',`已清除初筛 · ${nLabel}`);
 }else if('stars' in values){
  pulseAction('star',values.stars?`${values.stars} 星 · ${nLabel}`:`已清除评分 · ${nLabel}`,values.stars?'star':'');
  if(values.stars){
   requestAnimationFrame(()=>all('.star-btn.on').forEach(b=>{b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop')}));
  }
 }else if('cat' in values){
  pulseAction('tag',values.cat?`归入「${values.cat}」· ${nLabel}`:`已取消分类 · ${nLabel}`);
  pulseCard(items,'accent');
 }
}
function focusShot(p){
 if(!p)return;
 selected=new Set([p]);current=anchor=p;restore='';save();
}
function visiblePool(){
 return mode==='gallery'&&collapsedSections.size?visible.filter(x=>!collapsedSections.has(x.folder||'')):visible;
}
function select(p,e){
 if(!p)return;
 restore='';
 if(e.shiftKey&&visible.includes(anchor)){
  const pool=visiblePool();
  if(pool.includes(anchor)&&pool.includes(p)){
   const a=pool.indexOf(anchor),b=pool.indexOf(p);
   selected=new Set(pool.slice(Math.min(a,b),Math.max(a,b)+1));current=p;
  }else focusShot(p);
 }else if(e.ctrlKey){
  if(selected.has(p)&&selected.size>1)selected.delete(p);else selected.add(p);
  current=anchor=selected.has(p)?p:[...selected].at(-1);
 }else focusShot(p);
 save();render(true);
}
function resetZoom(){zoom=1;cx=cy=.5;pinZoom=1;pinCx=pinCy=.5}
function navigate(step){
 const pool=visiblePool().length?visiblePool():visible;
 if(!pool.length)return;
 cancelUpgrades();
 let i=pool.indexOf(current);
 if(i<0)i=step>0?-1:0;
 do{i=(i+step+pool.length)%pool.length}while(mode==='compare'&&pool[i]===pin&&pool.length>1);
 if(mode==='loupe'&&!opt.lockZoom)resetZoom();
 pendingStepDir=mode==='loupe'?step:0;
 focusShot(pool[i]);render(true);
}
function captureThumbSource(p,fromEl){
 if(!p)return null;
 const el=fromEl?.querySelector?.('img')||fromEl||document.querySelector(`.g-cell[data-id="${p.id}"] img`)||document.querySelector('#previewFrame img');
 if(!el)return null;
 if(el.naturalWidth&&el.naturalHeight){p.ratio=el.naturalWidth/el.naturalHeight;p.measured=true}
 const r=el.getBoundingClientRect();
 if(r.width<=16||r.height<=16)return null;
 return {rect:r,src:el.currentSrc||el.src||img(p,'thumb')};
}
function computeLoupeFitRect(paneEl,p){
 const b=paneEl.getBoundingClientRect();
 const ratio=p?.ratio||1.5;
 let w=b.width,h=w/ratio;
 if(h>b.height){h=b.height;w=h*ratio}
 return {left:b.left+(b.width-w)/2,top:b.top+(b.height-h)/2,width:w,height:h};
}
function cancelHeroAnim(){
 if(heroAbort){const fn=heroAbort;heroAbort=null;fn()}
 heroClosingId=null;
 document.querySelectorAll('.hero-fly').forEach(el=>el.remove());
 document.querySelectorAll('.hero-hidden').forEach(el=>el.classList.remove('hero-hidden'));
}
function playHeroOpen(paneEl,hero,p){
 if(!paneEl||!hero?.rect)return;
 cancelHeroAnim();
 const toRect=computeLoupeFitRect(paneEl,p);
 if(toRect.width<16||toRect.height<16)return;
 paneEl.classList.add('hero-hidden');
 const fly=document.createElement('div');
 fly.className='hero-fly from-cover';
 fly.innerHTML=`<img draggable="false" src="${hero.src}">`;
 fly.style.left=toRect.left.toFixed(1)+'px';fly.style.top=toRect.top.toFixed(1)+'px';
 fly.style.width=toRect.width.toFixed(1)+'px';fly.style.height=toRect.height.toFixed(1)+'px';
 const fromRect=hero.rect;
 const dx=(fromRect.left+fromRect.width/2)-(toRect.left+toRect.width/2);
 const dy=(fromRect.top+fromRect.height/2)-(toRect.top+toRect.height/2);
 const sx=fromRect.width/toRect.width,sy=fromRect.height/toRect.height;
 fly.style.transform=`translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
 document.querySelectorAll('.loupe-hud,.cat-float-dock,.cat-float-tab').forEach(el=>el.classList.add('hero-fade'));
 document.body.appendChild(fly);
 void fly.offsetWidth;
 let cleaned=false,timer=0,waitTimer=0;
 const finishNow=()=>{
  if(cleaned)return;cleaned=true;
  clearTimeout(timer);clearTimeout(waitTimer);
  if(heroAbort===abort)heroAbort=null;
  paneEl.classList.remove('hero-hidden');
  requestAnimationFrame(()=>fly.remove());
 };
 const abort=()=>{
  if(cleaned)return;cleaned=true;
  clearTimeout(timer);clearTimeout(waitTimer);
  paneEl.classList.remove('hero-hidden');
  fly.remove();
 };
 const onFlightDone=()=>{
  if(cleaned)return;
  const imgEl=paneEl.firstChild;
  if(imgEl&&imgEl.tagName==='IMG'&&!(imgEl.complete&&imgEl.naturalWidth)){
   imgEl.addEventListener('load',finishNow,{once:true});
   imgEl.addEventListener('error',finishNow,{once:true});
   waitTimer=setTimeout(finishNow,180);
  }else finishNow();
 };
 heroAbort=abort;
 requestAnimationFrame(()=>{
  if(cleaned)return;
  fly.classList.add('go-open');
  fly.style.transform='translate3d(0,0,0) scale(1,1)';
  fly.addEventListener('transitionend',onFlightDone,{once:true});
  timer=setTimeout(onFlightDone,295);
 });
}
function playHeroClose(p,fromRect,src){
 if(!p||!fromRect||fromRect.width<16)return;
 cancelHeroAnim();
 const cell=document.querySelector(`.g-cell[data-id="${p.id}"]`);
 const pic=cell?.querySelector('img');
 if(!pic)return;
 const toRect=pic.getBoundingClientRect();
 if(toRect.width<16||toRect.height<16)return;
 heroClosingId=p.id;
 cell.classList.add('hero-hidden');
 const fly=document.createElement('div');
 fly.className='hero-fly from-cover';
 fly.innerHTML=`<img draggable="false" src="${src}">`;
 fly.style.left=toRect.left.toFixed(1)+'px';fly.style.top=toRect.top.toFixed(1)+'px';
 fly.style.width=toRect.width.toFixed(1)+'px';fly.style.height=toRect.height.toFixed(1)+'px';
 const dx=(fromRect.left+fromRect.width/2)-(toRect.left+toRect.width/2);
 const dy=(fromRect.top+fromRect.height/2)-(toRect.top+toRect.height/2);
 const sx=fromRect.width/toRect.width,sy=fromRect.height/toRect.height;
 fly.style.transform=`translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
 document.body.appendChild(fly);
 void fly.offsetWidth;
 let cleaned=false,timer=0;
 const revealCell=()=>{
  if(heroClosingId===p.id)heroClosingId=null;
  document.querySelector(`.g-cell[data-id="${p.id}"]`)?.classList.remove('hero-hidden');
  cell.classList.remove('hero-hidden');
 };
 const cleanup=()=>{
  if(cleaned)return;cleaned=true;
  clearTimeout(timer);
  if(heroAbort===abort)heroAbort=null;
  revealCell();
  requestAnimationFrame(()=>fly.remove());
 };
 const abort=()=>{
  if(cleaned)return;cleaned=true;
  clearTimeout(timer);
  revealCell();
  fly.remove();
 };
 heroAbort=abort;
 requestAnimationFrame(()=>{
  if(cleaned)return;
  fly.classList.add('go-close');
  fly.style.transform='translate3d(0,0,0) scale(1,1)';
  fly.addEventListener('transitionend',cleanup,{once:true});
  timer=setTimeout(cleanup,265);
 });
}
function view(next,opts={}){
 if(!current&&next!=='gallery')return;
 const prevMode=mode,prevPhoto=current;
 let closeRect=null,closeSrc='';
 if(prevMode==='gallery'&&next==='loupe'&&!opts.noAnim){
  pendingHeroOpen=captureThumbSource(current,opts.fromEl);
 }else if(prevMode==='loupe'&&next==='gallery'&&!opts.noAnim){
  const curImg=document.querySelector('.pane img');
  const activeFly=document.querySelector('.hero-fly');
  if(activeFly){closeRect=activeFly.getBoundingClientRect();closeSrc=activeFly.querySelector('img')?.src||''}
  else if(curImg&&curImg.naturalWidth){closeRect=curImg.getBoundingClientRect();closeSrc=curImg.currentSrc||curImg.src}
  pendingHeroOpen=null;
 }else pendingHeroOpen=null;
 cancelHeroAnim();
 cancelUpgrades();
 if(next==='compare'){
  if(visible.length<2)return notify('请先打开至少两张照片');
  const pair=opts.pair||(selected.size>1?visible.filter(p=>selected.has(p)):[current,visible[(visible.indexOf(current)+1)%visible.length]]);
  pin=pair[0];activeSlot='cand';focusShot(pair[1]);
 }else if(next==='survey'){
  if(selected.size<2){
   const pool=current.group!=null?visible.filter(p=>p.group===current.group):visible.slice(0,4);
   if(pool.length<2)return notify('请先框选或 Ctrl 多选至少两张照片');
   selected=new Set(pool.slice(0,9));
  }
 }else if(next==='loupe')focusShot(current);
 mode=next;resetZoom();render(true);
 if(closeRect)playHeroClose(prevPhoto,closeRect,closeSrc);
}
const bands={'high':'90 分及以上','mid':'80 – 89 分','low':'80 分以下','none':'未评分'};
const level=p=>!p.q?'none':p.q.score>=90?'high':p.q.score>=80?'mid':'low';
function compareScore(a,b,asc=false){
 if(!a.q||!b.q)return Number(!!b.q)-Number(!!a.q);
 return asc?a.q.score-b.q.score:b.q.score-a.q.score;
}
function sortList(items,by){
 const d=sortDir;
 if(by==='high'||by==='low'){
  const asc=by==='low'?(d>0):(d<0);
  return items.sort((a,b)=>compareScore(a,b,asc));
 }
 if(by==='date')return items.sort((a,b)=>d*(a.info.date||'~').localeCompare(b.info.date||'~')||a.name.localeCompare(b.name));
 if(by==='stars')return items.sort((a,b)=>d*((rating(b,'all')||0)-(rating(a,'all')||0))||a.name.localeCompare(b.name));
 if(by==='size')return items.sort((a,b)=>d*((b.bytes||0)-(a.bytes||0))||a.name.localeCompare(b.name));
 return items.sort((a,b)=>d*((a.folder||'').localeCompare(b.folder||'')||a.name.localeCompare(b.name)));
}
function activeFilterCount(){
 return [folderFilter,markFilter!=='all',formatFilter!=='all',eyeOnly,tag,tint!==null,group,band,exact>=0,minStars>0,origin!=='all'].filter(Boolean).length;
}
function rankGroups(){
 analysis?.groups.forEach((g,i)=>{
  const items=g.ids.map(id=>byId.get(id)).filter(Boolean).sort((a,b)=>compareScore(a,b));
  if(!items.length)return;
  g.best=items[0].id;
  items.forEach((p,n)=>{p.group=String(i);p.rank=n+1;p.ai=p.q&&!n?'组内最高分':''});
 });
}
function matchFolder(p,dir){
 if(!dir)return true;
 const f=p.folder||'';
 return f===dir||f.startsWith(dir+'/');
}
function buildFolderTree(){
 const root={path:'',name:$('sourceLabel').textContent||'文件夹',children:new Map(),count:0};
 for(const p of shots){
  root.count++;
  const rel=p.folder||'';
  if(!rel)continue;
  const parts=rel.split('/');
  let cur=root,acc='';
  for(const part of parts){
   acc=acc?acc+'/'+part:part;
   if(!cur.children.has(part))cur.children.set(part,{path:acc,name:part,children:new Map(),count:0});
   cur=cur.children.get(part);
   cur.count++;
  }
 }
 return root;
}
function filterShots(){
 const old=visible.indexOf(current);
 visible=shots.filter(p=>matchFolder(p,folderFilter)
  &&(markFilter==='all'||(markFilter==='pick'?isKept(p):markFilter==='reject'?isRejected(p):!isKept(p)&&!isRejected(p)))
  &&(formatFilter==='all'||(formatFilter==='raw'?p.raw:formatFilter==='pair'?!!p.pair:!p.raw))
  &&(!eyeOnly||p.eye?.suspects.length)&&(!tag||(p.cat===tag&&(markFilter==='reject'||!isRejected(p))))&&(tint===null||p.color===tint)
  &&(!group||p.group===group&&(!topThree||p.q&&p.rank<=3))&&(!band||level(p)===band)
  &&(exact<0||Number(rating(p,'all')||0)===exact)
  &&(!minStars&&origin==='all'||Number(rating(p))>=minStars));
 // Issue #25 & BUG 05: entering a similar group defaults to technical score high→low regardless of gallery sortDir,
 // while explicit user sort always takes over.
 if(group){
  if(groupSortOverride)sortList(visible,order);
  else visible.sort((a,b)=>compareScore(a,b,false));
 }else if(burst){
  const blocks=new Map();
  for(const p of visible){
   const key=p.group??p;
   if(!blocks.has(key))blocks.set(key,[]);
   blocks.get(key).push(p);
  }
  visible=[...blocks.values()].flatMap(items=>groupSortOverride?sortList(items,order):items.sort((a,b)=>compareScore(a,b,order==='low')));
 }else{
  sortList(visible,order);
 }
 // BUG 04: align visible order with multi-folder gallery section display order so Shift-select, arrows and batch ops match screen order.
 if(!group){
  const fm=new Map();
  for(const p of visible){
   const f=p.folder||'';
   if(!fm.has(f))fm.set(f,[]);
   fm.get(f).push(p);
  }
  if(fm.size>1)visible=[...fm.values()].flat();
 }
 const shown=new Set(visible);
 selected=new Set([...selected].filter(p=>shown.has(p)));
 if(!visible.includes(current)){
  current=visible[clamp(old,0,visible.length-1)];
  if(current)selected=new Set([current]);
  anchor=current;
 }
 if(!visible.includes(anchor))anchor=current;
 if(!current||mode==='compare'&&(!visible.includes(pin)||current===pin))mode='gallery';
 if(mode==='survey'&&selected.size<1)mode='gallery';
}
chrome.webview.addEventListener('message',({data:m})=>{
 switch(m.type){
 case 'reset':{
  cancelHeroAnim();cancelUpgrades();clearTimeout(refreshTimer);refreshTimer=null;folderKey='f'+m.key;
  const v2=read('v2:'+folderKey);
  const old=v2||read(folderKey)||{};
  restore=old.current||'';
  cats=v2?(old.cats||[]).slice():(old.cats||[]).slice(0,10);
  catColors=Array.from({length:Math.max(10,cats.length)},(_,i)=>old.catColors?.[i]||autoColors[i%autoColors.length]);
  job=null;eyeOnly=false;order='name';sortDir=1;groupSortOverride=false;band='';exact=-1;burst=false;
  markFilter='all';formatFilter='all';folderFilter='';subfoldersOn=!!m.subfolders;expandedFolders=new Set(['']);collapsedSections=new Set();
  archive=old.archive||(!v2?old.cats?.slice(10):[])||[];
  legacy=[];analysis=null;group='';galleryReturn=null;tint=null;adoptedCats=false;
  shots=[];byId.clear();visible=[];selected.clear();undo=[];origin='all';tag='';minStars=0;
  current=anchor=pin=null;mode='gallery';loading=true;indexed=false;done=0;
  $('sourceLabel').textContent=m.folder||'照片目录';render();break;
 }
 case 'subfolders':
  subfoldersOn=!!m.enabled;sidebar();break;
 case 'add':{
  const colorMap=read('v2:catColors')||{};
  for(const p of m.items){
   const prior=read('s'+p.id);
   const saved=read('v2:s'+p.id)||prior;
   Object.assign(p,{info:{},color:null,cat:'',mark:'',ratio:1.5,folder:p.folder||''},saved);
   if(prior?.mark==='pick')legacy.push(p);
   // BUG 02: preserve existing photo categories when opening from parent/child folders by adopting them with consistent color.
   if(p.cat&&!cats.includes(p.cat)&&!archive.includes(p.cat)){
    const ci=cats.findIndex(c=>c.toUpperCase()===p.cat.toUpperCase());
    if(ci>=0)p.cat=cats[ci];
    else{
     const idx=cats.length;
     cats.push(p.cat);
     catColors[idx]=colorMap[p.cat.toUpperCase()]||autoColors[idx%autoColors.length];
     adoptedCats=true;
    }
   }
   shots.push(p);byId.set(p.id,p);
   if(p.folder){
    const parts=p.folder.split('/');
    let acc='';
    for(const part of parts){acc=acc?acc+'/'+part:part;expandedFolders.add(acc)}
   }
  }
  if(restore&&byId.has(restore))focusShot(byId.get(restore));
  render(true);break;
 }
 case 'indexed':indexed=true;restore='';if(adoptedCats){adoptedCats=false;save()}render(true);break;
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
 case 'progress':$('btnExport').querySelector('span').textContent=m.count+' / '+m.total;break;
 case 'idle':exporting=false;render();break;
 case 'result':dialog('已导出 '+m.ok+' 组 · 跳过 '+m.errors.length+' 组',
   m.errors.length?'<div class="errors">'+m.errors.map(esc).join('<br>')+'</div>':'原格式已保留，已按分类自动建立子文件夹。');break;
 case 'analyzing':
  if(job?.run!==m.run)break;
  job.count=m.count;
  for(const [id,q] of Object.entries(m.scores)){
   const p=byId.get(id);if(!p)continue;p.q=q;delete p.scoreError;job.doneIds?.add(id);
  }
  for(const [id,eye] of Object.entries(m.eyes)){
   const p=byId.get(id);if(!p)continue;p.eye=eye;delete p.eyeError;job.doneIds?.add(id);
  }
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
   const jobScope=job.scope||'';
   clearGroups();analysis={...m,scope:jobScope};burst=true;groupSortOverride=false;
   if(opt.folded.includes('aiList'))action('fold-aiList');
  }
  if(m.kind==='score'){
   for(const [id,error] of Object.entries(m.failures||{})){const p=byId.get(id);if(p)p.scoreError=error}
   if(opt.folded.includes('qualityInfo'))action('fold-qualityInfo');
  }
  // Issue #26: failed eye re-check clears stale eye result for failed targets only and records explicit error.
  if(m.kind==='eyes'){
   for(const [id,error] of Object.entries(m.failures||{})){
    const p=byId.get(id);if(!p)continue;
    delete p.eye;p.eyeError=error;
   }
   if(opt.folded.includes('eyeInfo'))action('fold-eyeInfo');
  }
  const total=job.total;
  const estimates=m.kind==='score'?job.ids.filter(id=>byId.get(id)?.q?.embedded).length:0;
  job=null;rankGroups();render(true);
  if(m.kind==='score'&&m.skipped){
   notify('已评分 '+(total-m.skipped)+' / '+total+' 张 · '+m.skipped+' 张失败，详见技术质量');
   break;
  }
  if(m.kind==='eyes'&&m.skipped){
   notify('闭眼检查 '+(total-m.skipped)+' / '+total+' 张 · '+m.skipped+' 张失败，详见闭眼检查');
   break;
  }
  notify((m.kind==='analyze'?m.groups.length+' 个相似组':jobNames[m.kind]+'完成')+' · '+m.device+
   (estimates?' · 预览估分 '+estimates:'')+(m.reused?' · 复用 '+m.reused:'')+(m.skipped?' · 跳过 '+m.skipped:'')+
   (m.recoveries?' · 进程重试 '+m.recoveries:'')+(m.uncached?' · 未缓存 '+m.uncached:''));
  break;
 case 'analysisError':
  if(job?.run===m.run){
   if(job.kind==='score')for(const id of job.ids){const p=byId.get(id);if(p&&!job.doneIds?.has(id))p.scoreError=m.text}
   if(job.kind==='eyes')for(const id of job.ids){
    const p=byId.get(id);
    if(p&&!job.doneIds?.has(id)){if(job.refresh)delete p.eye;p.eyeError=m.text}
   }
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
function row(cmd,name,count,on,dotCol=''){
 return `<button type="button" class="nav-row ${on?'active':''}" data-cmd="${cmd}"><span class="nav-l">${dotCol?dot(dotCol):''}<span class="truncate">${esc(name)}</span></span><span class="num">${count}</span></button>`;
}
function renderFolderTree(){
 const sec=$('folderSec');
 sec.hidden=!shots.length;
 cls('btnSubfolders','active',subfoldersOn);
 if(!shots.length){set('folderList','');return}
 const tree=buildFolderTree();
 const draw=node=>{
  const kids=[...node.children.values()].sort((a,b)=>a.name.localeCompare(b.name));
  const hasKids=kids.length>0,exp=expandedFolders.has(node.path),on=folderFilter===node.path;
  return `<div class="ftree-node">
   <div class="ftree-row">
    <button type="button" class="ftree-exp ${hasKids?(exp?'':'shut'):'leaf'}" data-fexp="${esc(node.path)}">${ic('chevDown','ic-xs')}</button>
    <button type="button" class="ftree-btn ${on?'active':''}" data-cmd="folder-${esc(node.path)}" title="${esc(node.path||node.name)}">
     <span class="ftree-l">${folderSvg}<span>${esc(node.name)}</span></span><span class="num">${node.count}</span>
    </button>
   </div>
   ${hasKids&&exp?`<div class="ftree-children">${kids.map(draw).join('')}</div>`:''}
  </div>`;
 };
 set('folderList',draw(tree));
}
function sidebar(){
 renderFolderTree();
 const keptN=shots.filter(isKept).length,rejN=shots.filter(isRejected).length,unmarkedN=Math.max(0,shots.length-keptN-rejN);
 set('markList',[
  ['all','全部',shots.length],['pick','已保留',keptN],['reject','已淘汰',rejN],['unmarked','未初筛',unmarkedN]
 ].map(([k,n,c])=>row('markFilter-'+k,n,c,markFilter===k)).join(''));
 const cc=new Map();
 for(const p of shots)if(!isRejected(p)&&p.cat)cc.set(p.cat,(cc.get(p.cat)||0)+1);
 $('btnAddCat').disabled=!indexed;
 set('catList',cats.map((name,i)=>{
  const col=colorForCat(i),assigned=current?.cat===name;
  return `<div class="catrow">
   <button type="button" class="nav-row ${tag===name?'active':''}" data-cmd="tag-${i}" title="筛选 · ${esc(name)}">
   ${dot(col)}<span class="truncate">${esc(name)}</span><span class="num">${cc.get(name)||0}</span></button>
   <button type="button" class="btn cat-edit" data-cmd="edit-${i}" title="重命名 / 换色 / 删除">${ic('more','ic-xs')}</button>
   <button type="button" class="btn cat-act ${assigned?'on':''}" style="${assigned?`color:${col}`:''}" data-cmd="cat-${i}" title="将选中照片归入此类，再点取消">${ic(assigned?'check':'plus','ic-xs')}</button></div>`;
 }).join('')||'<div class="hint">可自由新建任意数量分类（前 10 类支持快捷键）</div>');
 $('colorList').parentElement.hidden=!opt.marks;
 set('colorList',colors.map((color,i)=>`<button type="button" class="swatch ${tint===i?'chosen':''}" style="--ink:${color}" data-cmd="tint-${i}" title="筛选颜色 ${i+1}"></button>`).join('')+btn('resetFilters','重置'));
 const counts=Array(6).fill(0);
 for(const p of shots)counts[Number(rating(p,'all')||0)]++;
 set('starList',[5,4,3,2,1,0].map(n=>`<button type="button" class="nav-row ${exact===n?'active':''}" data-cmd="exact-${n}" title="${n} 星">
  <span class="truncate">${n?starsHtml(n):'未标星'}</span><span class="num">${counts[n]}</span></button>`).join(''));
 aiSidebar();
 set('groupList',[['all','全部来源'],['camera','机内已标星'],['side','XMP 旁车'],['local','本地改星']].map(([k,n])=>
  row('origin-'+k,n,shots.filter(p=>k==='all'||Number(rating(p,k))>0).length,origin===k)).join(''));
}
function status(){
 $('fileCount').textContent=shots.length?shots.length+' 张':'';
 const effectiveOrder=group&&!groupSortOverride?'high':order;
 $('sortBy').value=effectiveOrder;
 if($('sortLabel'))$('sortLabel').textContent=sortLabels[effectiveOrder]||'按名称';
 cls('btnSortDir','flipped',!(group&&!groupSortOverride)&&sortDir<0);
 cls('groupToggle','active',burst);
 cls('btnToggleLeft','active',!$('leftPanel').classList.contains('collapsed'));
 cls('btnToggleRight','active',!$('rightPanel').classList.contains('collapsed'));
 all('#layoutSeg button').forEach(b=>b.classList.toggle('active',b.dataset.cmd==='layout-'+opt.layout));
 $('statusStats').textContent=(loading?'读取中 '+done+' / '+shots.length+'　':'')+
  (mode==='gallery'
   ?(current?visible.indexOf(current)+1:0)+' / '+visible.length+' 张　已选 '+selected.size+'　已保留 '+shots.filter(isKept).length+'　已分类 '+shots.filter(classified).length
   :current?`${dimensions(current)} · ${fileSize(current)}`:'');
 $('btnUndo').disabled=!undo.length;
 $('btnExport').disabled=!indexed||exporting||!shots.length;
 if(!exporting)$('btnExport').querySelector('span').textContent='导出';
}
function folderShots(){
 return folderFilter?shots.filter(p=>matchFolder(p,folderFilter)):shots;
}
function renderInlineFilters(){
 const show=mode==='gallery'&&shots.length>0&&$('leftPanel').classList.contains('collapsed');
 if(!show){set('inlineFilters','');return}
 const catIdx=cats.indexOf(tag);
 set('inlineFilters',
  `<button type="button" class="c-pill ${tag?'on':''}" data-cmd="quickCat">${tag?dot(colorForCat(catIdx))+esc(tag):'全部分类'}${ic('chevDown','ic-xs')}</button>`+
  `<button type="button" class="c-pill ${exact>=0||minStars>0?'on':''}" data-cmd="quickStar">${ic('star','ic-xs')}${exact>=0?exact+' 星':minStars?minStars+' 星以上':'星级不限'}${ic('chevDown','ic-xs')}</button>`+
  (opt.ai?`<button type="button" class="c-pill ${band?'on':''}" data-cmd="quickBand">${band?bands[band]:'评分不限'}${ic('chevDown','ic-xs')}</button>`:''));
}
function toolbar(){
 renderInlineFilters();
 if(mode==='gallery'){
  set('topCenter','画廊');
 }else if(mode==='loupe'){
  set('topCenter',`${btn('gallery','画廊',false,'chevLeft')}<span style="font-family:var(--font-mono);font-size:12px">${esc(current?.name||'')}</span><span class="num">${current?visible.indexOf(current)+1:0} / ${visible.length}</span>`);
 }else if(mode==='survey'){
  set('topCenter',`${btn('gallery','画廊',false,'chevLeft')}<span>多图筛选</span><span class="num">${selected.size} 张</span>`);
 }else{
  set('topCenter',`${btn('gallery','画廊',false,'chevLeft')}${btn('loupe','大图')}<span style="font-family:var(--font-mono);font-size:11.5px;color:var(--text-2)">${esc(pin?.name||'')} vs ${esc(current?.name||'')}</span>`);
 }

 cls('attrBar','hidden',!attr);
 const fltN=activeFilterCount();
 const catIdxAttr=cats.indexOf(tag);
 set('attrBar',`<div class="attr-row">
   <div class="attr-grp"><span class="attr-lbl">初筛</span><div class="flt-seg">${[['all','全部',''],['pick','保留','flag'],['reject','淘汰','reject'],['unmarked','未筛','']].map(([k,l,icon])=>btn('markFilter-'+k,l,markFilter===k,icon)).join('')}</div></div>
   <div class="attr-grp"><span class="attr-lbl">格式</span><div class="flt-seg">${[['all','全部'],['raw','RAW'],['nonraw','JPG/其他'],['pair','RAW+JPG']].map(([k,l])=>btn('format-'+k,l,formatFilter===k)).join('')}</div></div>
   <div class="attr-grp"><span class="attr-lbl">星级</span><div class="flt-stars">${btn('min-0','不限',minStars===0&&exact<0)}${[1,2,3,4,5].map(i=>`<button type="button" class="flt-star-btn ${minStars>=i?'on':''}" data-cmd="min-${i}" title="${i} 星及以上">${ic('star','ic-xs')}</button>`).join('')}${btn('exact-0','未标星',exact===0)}</div></div>
   ${cats.length?`<button type="button" class="c-pill ${tag?'on':''}" data-cmd="quickCat">${tag?dot(colorForCat(catIdxAttr))+esc(tag):'全部分类'}${ic('chevDown','ic-xs')}</button>`:''}
   ${opt.ai?`<div class="attr-grp"><span class="attr-lbl">分值</span><div class="flt-seg">${[['','不限'],['high','≥90'],['mid','80-89'],['low','<80']].map(([k,l])=>btn(k?'band-'+k:'bandClear',l,band===k)).join('')}</div></div>`:''}
  </div>
  <div class="attr-row">
   <span class="num">${visible.length} / ${shots.length} 张</span>
   <button type="button" class="btn subtle flt-reset ${fltN?'lit':''}" data-cmd="resetFilters">${ic('history','ic-xs')}重置${fltN?` (${fltN})`:''}</button>
  </div>`);

 const curZ=mode==='compare'&&!opt.sync&&activeSlot==='pin'?pinZoom:zoom;
 const maxSlider=Math.max(800,Math.ceil(curZ*100));
 const inGrid=mode==='gallery'||mode==='survey';

 set('statusLeft',inGrid
  ?`<div class="density-wrap" title="拖动或 Ctrl+滚轮 调整缩略图列宽">${ic('gridLg','ic-sm')}<input type="range" min="130" max="420" id="density" value="${opt.gridWidth}">${ic('gridSm','ic-sm')}</div><button type="button" class="btn ${attr||fltN?'active':''}" data-cmd="filter">${ic('sliders')}筛选${fltN?`<span class="flt-badge">${fltN}</span>`:''}</button>`
  :btn('gallery','返回画廊',false,'chevLeft')+btn('film','胶片条',opt.film,'film')+(mode==='loupe'?btn('hud','信息',opt.hud,'info'):''));

 set('galleryTools',current?`${opt.marks&&inGrid?'<div class="tools">'+colorButtons()+'</div>':''}
  <div class="pill-grp">${btn('pick','保留',current.mark==='pick','flag')}${btn('reject','淘汰',current.mark==='reject','reject')}</div>
  <div class="pill-grp">${[1,2,3,4,5].map(i=>`<button type="button" class="star-btn ${i<=Number(rating(current,'all'))?'on':''}" data-cmd="rate${i}" title="${i} 星">${ic('star','ic-sm')}</button>`).join('')}${inGrid?btn('rate0','清星'):''}</div>
  <button type="button" class="btn categoryBtn" data-cmd="rail">${dot(painted(current))} ${esc(current.cat||'分类')} ${ic('chevDown','ic-xs')}</button>
  ${inGrid?'':`<div class="pill-grp"><button type="button" class="btn icon" style="width:22px;height:22px" data-cmd="minus" title="缩小 (-)">${ic('minus','ic-xs')}</button><input type="range" id="zoom" min="100" max="${maxSlider}" value="${Math.round(curZ*100)}"><button type="button" class="btn icon" style="width:22px;height:22px" data-cmd="plus" title="放大 (+)">${ic('plus','ic-xs')}</button><span id="percent">${Math.round(curZ*100)}%</span>${btn('fit','适应',false,'scan')}${btn('actual','1:1')}</div>`}`:'');
}
function render(reveal=false){
 document.documentElement.dataset.theme=opt.theme;
 filterShots();$('previewSec').hidden=mode!=='gallery';sidebar();toolbar();status();inspect();
 // Update filmstrip visibility BEFORE gallery/viewer so stageMain already has final height for FLIP hero rects.
 filmstrip(reveal);
 if(!current){
  set('stageMain',`<div class="welcome">
   <div class="welcome-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-5 5-3-3-5 5"/></svg></div>
   <h2>${loading?'正在读取照片…':shots.length?'没有符合条件的照片':folderKey?'这里没有可识别的照片':'从一组照片开始'}</h2>
   <p>${shots.length?'试试清除当前筛选条件，或切换到其他文件夹':'直接读取存储卡或本地照片目录，所有初筛、分类与改星均不改动原片。'}</p>
   <button type="button" class="btn primary" data-cmd="${shots.length?'resetFilters':'open'}">${shots.length?'清除筛选':'打开照片文件夹'}</button>
   <div class="welcome-hints">
    <span class="welcome-hint"><span class="key-chip">Ctrl+O</span>打开目录</span>
    <span class="welcome-hint"><span class="key-chip">V</span>瀑布流 / 网格</span>
    <span class="welcome-hint"><span class="key-chip">P / X</span>保留 / 淘汰</span>
    <span class="welcome-hint"><span class="key-chip">Ctrl+,</span>设置</span>
   </div>
   <small>RAW · JPEG · TIFF · PNG · WebP</small></div>`);
 }else if(mode==='gallery')gallery(reveal);
 else if(mode==='survey')surveyView();
 else viewer();
}

let positions=[],sectionHeaders=[],galleryReturn=null;
function gallery(reveal){
 if(!$('scroll')){
  set('stageMain','<div id="scroll"><div id="wall"></div></div>');
  $('scroll').onscroll=paint;
  $('scroll').addEventListener('wheel',e=>{
   if(!e.ctrlKey)return;
   e.preventDefault();
   opt.gridWidth=clamp(opt.gridWidth+(e.deltaY<0?28:-28),130,420);
   if($('density'))$('density').value=opt.gridWidth;
   save();layout();
  },{passive:false});
 }
 layout();
 const rect=positions.find(pos=>pos.p===current),box=$('scroll');
 if(!group&&galleryReturn){
  box.scrollTop=galleryReturn.top;galleryReturn=null;
 }else if(reveal&&rect&&(rect.y<box.scrollTop||rect.y+rect.h>box.scrollTop+box.clientHeight))
  box.scrollTop=Math.max(0,rect.y-10);
 paint();
}
function layout(){
 if(!$('scroll'))return;
 const width=$('scroll').clientWidth-24,gap=10;
 const n=Math.max(1,Math.round((width+gap)/(opt.gridWidth+gap)));
 const dense=['leftPanel','rightPanel'].every(id=>$(id).classList.contains('collapsed'));
 const isWf=opt.layout==='waterfall';
 const w=Math.floor((width-gap*(n-1))/n);
 cls('wall','dense',dense&&!isWf);
 cls('wall','waterfall',isWf);

 const folderMap=new Map();
 for(const p of visible){
  const f=p.folder||'';
  if(!folderMap.has(f))folderMap.set(f,[]);
  folderMap.get(f).push(p);
 }
 const useSections=folderMap.size>1||(folderFilter&&folderMap.size===1);
 positions=[];sectionHeaders=[];
 let cursorY=12;

 const placeBlock=(items,startY)=>{
  if(isWf){
   const heights=new Array(n).fill(startY);
   for(const p of items){
    let best=0;
    for(let c=1;c<n;c++)if(heights[c]<heights[best]-0.5)best=c;
    const h=Math.max(70,Math.round(w/(p.ratio||1.5)));
    positions.push({p,x:12+best*(w+gap),y:heights[best],w,h});
    heights[best]+=h+gap;
   }
   return Math.max(...heights,startY);
  }
  const h=Math.round(w/1.5)+46;
  items.forEach((p,i)=>{
   positions.push({p,x:12+(i%n)*(w+gap),y:startY+Math.floor(i/n)*(h+gap),w,h});
  });
  return startY+Math.ceil(items.length/n)*(h+gap);
 };

 if(!useSections){
  cursorY=placeBlock(visible,cursorY);
 }else{
  for(const [dir,items] of folderMap.entries()){
   const collapsed=collapsedSections.has(dir);
   sectionHeaders.push({dir,label:dir||$('sourceLabel').textContent,count:items.length,y:cursorY,collapsed});
   cursorY+=38;
   if(!collapsed)cursorY=placeBlock(items,cursorY)+8;
  }
 }
 $('wall').style.height=cursorY+'px';
 paint();
}
function paint(){
 const box=$('scroll'),wall=$('wall');if(!box)return;
 const oldCards=new Map([...wall.querySelectorAll('.g-cell')].map(el=>[el.dataset.id,el]));
 const oldHeads=new Map([...wall.querySelectorAll('.folder-sec-head')].map(el=>[el.dataset.fhead,el]));
 const multi=selected.size>1;

 for(const h of sectionHeaders){
  if(h.y+36<box.scrollTop-350||h.y>box.scrollTop+box.clientHeight+350)continue;
  let el=oldHeads.get(h.dir);
  if(!el){el=document.createElement('div');el.className='folder-sec-head';el.dataset.fhead=h.dir;wall.append(el)}
  oldHeads.delete(h.dir);
  el.style.top=h.y+'px';
  const html=`<button type="button" class="btn folder-sec-title" data-secfold="${esc(h.dir)}">${ic(h.collapsed?'chevRight':'chevDown','ic-xs')}${folderSvg}<span>${esc(h.label)}</span></button>
   <div class="tools"><span class="folder-sec-count">${h.count} 张</span>${btn(folderFilter===h.dir&&h.dir?'folder-':'folder-'+h.dir,folderFilter===h.dir&&h.dir?'查看全部':'仅看此目录')}</div>`;
  if(el.rendered!==html){el.innerHTML=html;el.rendered=html}
 }
 oldHeads.forEach(el=>el.remove());

 for(const {p,x,y,w,h} of positions){
  if(y+h<box.scrollTop-350||y>box.scrollTop+box.clientHeight+350)continue;
  let el=oldCards.get(p.id);
  if(!el){
   el=document.createElement('div');el.dataset.id=p.id;
   el.innerHTML=photo(p)+'<div class="g-meta"></div><div class="q-tools"></div><span class="badge-slot"></span>';
   wall.append(el);
  }
  oldCards.delete(p.id);
  const isSel=selected.has(p),isPri=p===current;
  el.className='g-cell'+(isSel?' selected':'')+(multi&&isSel?' multi-sel':'')+(isPri?' primary-sel':'')+(p.mark==='reject'?' is-reject':'')+(heroClosingId===p.id?' hero-hidden':'');
  el.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  const stars=Math.max(0,Number(rating(p,'all'))||0);
  const i=p.info;
  const meta=`<div class="grid-caption">${dot(painted(p))}<span class="truncate">${esc(p.name)}${p.pair?' + JPG':''}</span>
   ${p.group!=null?`<button type="button" class="group-link" data-cmd="ai-${p.group}" title="${group?'退出':'打开'}相似组 ${+p.group+1}">${ic('layers','ic-xs')}${+p.group+1}</button>`:''}
   ${p.eye?.suspects.length?`<em class="blink">${ic('eyeOff','ic-xs')}闭眼</em>`:''}
   ${starsHtml(stars)}${p.q?`<strong class="${p.ai?'best':''}">${p.q.embedded?'≈':''}${p.q.score}</strong>`:p.scoreError?'<small class="score-error">失败</small>':''}</div>
   <div class="technical"><span>${[i.shutter,i.aperture,i.iso?'ISO '+i.iso:''].filter(Boolean).map(esc).join('  ')}</span><span>${esc(i.focal||p.cat||'')}</span></div>`;
  const qtools=`<button type="button" class="q-btn pick ${p.mark==='pick'?'on':''}" data-qmark="pick" data-qpid="${p.id}" title="保留 (P)">${ic('flag','ic-xs')}</button><button type="button" class="q-btn reject ${p.mark==='reject'?'on':''}" data-qmark="reject" data-qpid="${p.id}" title="淘汰 (X)">${ic('x','ic-xs')}</button>`;
  const badge=multi&&isSel?`<span class="sel-badge">${ic('check','ic-xs')}</span>`:p.mark?`<span class="mark-pill ${p.mark}"></span>`:'';
  el.title=[p.name,p.folder,p.cat,p.ai,p.scoreError,p.eyeError,p.q?.embedded?'内嵌预览估分':''].filter(Boolean).join(' · ');
  if(el.caption!==meta){el.children[1].innerHTML=meta;el.caption=meta}
  if(el.qtools!==qtools){el.children[2].innerHTML=qtools;el.qtools=qtools}
  if(el.badge!==badge){el.children[3].innerHTML=badge;el.badge=badge}
 }
 oldCards.forEach(el=>el.remove());
}
function surveyView(){
 const items=visible.filter(p=>selected.has(p));
 set('stageMain',`<div class="viewer-wrap">
  <div class="cmp-bar">
   <div class="cmp-bar-grp">${btn('gallery','返回画廊',false,'chevLeft')}<span class="hint">点击右上角关闭按钮移出候选，双击任意张查看大图</span></div>
   <span class="num">同屏筛选 ${items.length} 张</span>
  </div>
  <div class="sv-grid">${items.map(p=>`<div class="sv-card ${p===current?'active':''}" data-id="${p.id}">
   <button type="button" class="sv-remove" data-svrm="${p.id}" title="移出当前对比">${ic('x','ic-xs')}</button>
   <div class="sv-pic">${photo(p,'view')}<div class="caption">${dot(painted(p))}<span>${esc(p.name)}</span>${p.q?`<span>${p.q.score}</span>`:''}</div></div>
  </div>`).join('')}</div>
 </div>`);
}
function filmstrip(reveal){
 const box=$('filmstrip'),show=(mode==='loupe'||mode==='compare')&&opt.film&&!full;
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
  small.innerHTML=(color?dot(color):'')+(value?`<svg class="star-svg on" style="width:9px;height:9px" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5">${IC.star}</svg>${value}`:'')+(flag?ic('eyeOff','ic-xs'):'');
 }
 box.querySelectorAll('.active').forEach(el=>el.classList.remove('active'));
 if(box.children[index]){
  box.children[index].classList.add('active');
  if(reveal)box.children[index].scrollIntoView({inline:'center',block:'nearest'});
 }
}
$('filmstrip').onwheel=e=>{e.preventDefault();$('filmstrip').scrollLeft+=e.deltaY||e.deltaX};
function kv(name,value){
 return `<div class="kv"><span class="kv-k">${esc(name)}</span><span class="kv-v" title="${esc(value??'')}">${esc(value??'—')}</span></div>`;
}
function fileSize(p){
 return p.bytes<1048576?Math.ceil(p.bytes/1024)+' KB':(p.bytes/1048576).toFixed(1)+' MB';
}
function dimensions(p){
 const i=p.info;
 return i.width&&i.height?i.width+' × '+i.height:p.size||'—';
}
function inspect(){
 const p=mode==='compare'&&!opt.sync&&activeSlot==='pin'&&pin?pin:current;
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
   if(current!==p&&pin!==p)return;
   p.hist=histogram(image);
   set('histBox',p.hist);hud();
  };
 }else if(p.hist)set('histBox',p.hist);
 set('previewFoot','<span class="truncate" style="font-family:var(--font-mono)">'+esc(p.name)+'</span>'+dot(painted(p))+'<span class="truncate" style="color:var(--text-2);font-weight:400">'+esc(p.cat||'未分类')+'</span>');
 set('previewSize',esc(dimensions(p))+' · '+fileSize(p)+(p.pair?' + JPG':''));
 set('exifBar',[i.focal,i.aperture,i.shutter,i.iso?'ISO '+i.iso:''].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join(''));
 set('exposureInfo',Object.entries(fields).filter(([k])=>i[k]&&['camera','lens','focal','aperture','shutter','iso','ev','meter','date'].includes(k)).map(([k,n])=>kv(n,i[k])).join('')||'<div class="hint">'+(loading?'正在读取…':'无拍摄参数')+'</div>');
 const q=p.q,scoring=job?.kind==='score'&&job.targets.has(p.id);
 const failed=!scoring&&p.scoreError;
 set('qualityInfo',(scoring?'<div class="hint">评分中…</div>':failed?
  '<div class="score-error">'+esc(failed)+(q?'，保留上次分数':'')+'</div>':'')+
  (q?`<div class="tq-head"><div class="tq-big">${q.embedded?'≈':''}${q.score}<small>/ 100</small></div>${p.group!=null?`<span class="tq-rank">组内第 ${p.rank} / ${analysis.groups[p.group].ids.length} 名</span>`:''}</div>
   <div class="tq-bars">${[['清晰度',q.detail],['画质',q.natural],['曝光',q.exposure],['噪声控制',q.noise]].map(([name,n])=>
    `<div class="tq-row"><span>${name}</span><div class="tq-track"><div class="tq-fill ${n>=85?'hi':n<65?'lo':''}" style="width:${n}%"></div></div><span class="tq-val">${n}</span></div>`).join('')}</div>
   <div class="hint">${q.embedded?'内嵌预览估分 · ':q.paired?'配对 JPEG · ':'原图 · '}${q.subject?'主体区域':'多区域采样'}</div>`
   :(p.group!=null?kv('相似组 '+(+p.group+1),scoring?'评分中':failed?'评分失败':'未评分'):''))+
  (opt.ai?btn('score',(failed?'重新评分':'精细评分')+' · '+selected.size)+(p.group!=null?btn('scoreGroup','整组评分'):''):''));
 const eyeChecking=job?.kind==='eyes'&&job.targets.has(p.id);
 const eyeFailed=!eyeChecking&&p.eyeError;
 set('eyeInfo',(eyeChecking?'<div class="hint">闭眼检查中…</div>':eyeFailed?
  '<div class="score-error">'+esc(eyeFailed)+'</div>':'')+
  (p.eye?kv('闭眼检查',eyeText(p.eye))+kv('可判断 · 不确定',p.eye.checkedFaces+' · '+p.eye.uncertain)+p.eye.suspects.map((_,idx)=>btn('face-'+idx,'查看人脸 '+(idx+1))).join(''):'')+
  (opt.ai?btn('eyes',(eyeFailed?'重新检查':'检查所选')+' · '+selected.size):''));
 set('fileInfo',
  (p.folder?kv('所在目录',p.folder):'')+(p.mark?kv('初筛状态',p.mark==='pick'?'已保留':'已淘汰'):'')+(p.color!=null?kv('独立色标',colors[p.color]):'')+(p.ai?kv('AI 提示',p.ai):'')+(p.cat?kv('分类',p.cat):'')+kv('文件',p.name)+(p.pair?kv('配对',p.pair):'')+kv('合计',fileSize(p))+kv('像素',dimensions(p))+Object.entries(fields).filter(([k])=>i[k]&&['equiv','program','flash','space'].includes(k)).map(([k,n])=>kv(n,i[k])).join(''));
 set('starInfo',Object.entries(sources).filter(([k])=>p.pair||!k.startsWith('partner')).map(([k,n])=>kv(n,k==='stars'?p.stars:i[k])).join(''));
 set('conflictNote',[conflict(p)?'文件评分不同，已分别保留':'',i.error,i.primaryError,i.partnerError,p.ambiguous?'同名文件，未自动归并':''].filter(Boolean).map(esc).join('<br>'));
}
function histogram(image){
 const c=document.createElement('canvas');c.width=256;c.height=180;
 const ctx=c.getContext('2d');ctx.drawImage(image,0,0,256,180);
 const pixels=ctx.getImageData(0,0,256,180).data;
 const bins=[0,1,2].map(()=>Array(128).fill(0));
 for(let i=0;i<pixels.length;i+=4)for(let j=0;j<3;j++)bins[j][pixels[i+j]>>1]++;
 const max=Math.sqrt(Math.max(...bins.flat(),1));
 return '<svg viewBox="0 0 128 60" preserveAspectRatio="none">'+bins.map((b,j)=>
  `<path d="M0 60 ${b.map((v,x)=>x+' '+(60-58*Math.sqrt(v)/max).toFixed(1)).join(' ')} L128 60Z" fill="${['#ff5050','#52df84','#478bff'][j]}" opacity=".68" style="mix-blend-mode:screen"/>`).join('')+'</svg>';
}
function hud(){
 if(!$('hud'))return;
 const p=current,i=p.info;
 set('hud',!opt.hud?'':`<strong>${esc(p.name)}</strong>　[${visible.indexOf(p)+1}/${visible.length}]<br>
  ${fileSize(p)}${p.q?'　'+(p.q.embedded?'≈':'')+p.q.score+' 分':''}${p.eye?'　'+eyeText(p.eye):''}　${esc(dimensions(p))}　${Math.round(zoom*100)}%<br>
  ${Object.keys(fields).filter(k=>i[k]).map(k=>esc(fields[k]+'：'+i[k])).join('<br>')}
  <div class="hud-hist">${p.hist||''}</div>`);
}
function categoryPopup(){
 if(!current)return;
 const button=document.querySelector('.categoryBtn');
 const box=button.getBoundingClientRect();
 const keys=catKeys();
 showMenu(ctxHead('归入分类',cats.length?cats.length+' 类':'未创建')+
  (cats.length?cats.map((_,i)=>catBtn(current,i,i<10?keys[i]:'')).join(''):'<div class="ctx-grp-lbl">暂未创建分类</div>')+
  ctxSep+
  ctxRow('clear','取消分类',{icon:'x',key:keyFor('clear')})+
  ctxRow('addCat','新建分类…',{icon:'plus'}),box.right,box.top,true,button);
}
function closeMenu(){
 cls('ctxMenu','open',false);
 if(activeMenuBtn){activeMenuBtn.classList.remove('menu-open');activeMenuBtn=null}
}
function showMenu(html,x,y,above=false,triggerEl=null){
 closeMenu();
 const m=$('ctxMenu');
 set('ctxMenu',html);cls('ctxMenu','open',true);
 if(triggerEl){activeMenuBtn=triggerEl;triggerEl.classList.add('menu-open')}
 const left=clamp(above?x-m.offsetWidth:x,8,innerWidth-m.offsetWidth-8);
 const top=clamp(above?y-m.offsetHeight-6:y,8,innerHeight-m.offsetHeight-8);
 m.style.transformOrigin=`${clamp(x-left,0,m.offsetWidth)}px ${clamp(y-top,0,m.offsetHeight)}px`;
 m.style.left=left+'px';m.style.top=top+'px';
}
function pane(p,title,slot){
 return `<div class="pane ${mode==='compare'&&!opt.sync&&activeSlot===slot?'active-slot':''}" data-id="${p.id}" data-slot="${slot}">${photo(p,'view')}${title?`<div class="caption">${title}　${esc(p.name)}${p.q?' · '+p.q.score:''}</div>`:''}</div>`;
}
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
 const isLoad=el.dataset.detail==='loading';
 if(!isLoad&&el.dataset.detail!=='preview'){badge?.remove();return}
 if(!badge){
  badge=document.createElement('div');
  badge.className='preview-state';
  badge.setAttribute('role','status');
  el.append(badge);
 }
 const source=el.fallback==='paired'?'配对 JPEG':el.fallback==='embedded'?'内嵌预览':'当前预览';
 badge.innerHTML=isLoad?'正在加载原图…':`原图加载失败 · ${source} <button type="button" class="btn" data-cmd="retryDetail">重试</button>`;
}
function cancelDetail(el){
 clearTimeout(el.pending);
 el.reqSeq=0;el.detailRequested=false;el.wantPixel=false;
 if(el.dataset.detail==='loading')el.dataset.detail=el.fallback?'preview':'';
 syncPreviewBadge(el);
}
function cancelUpgrades(){
 const panes=all('.pane');
 const hadLoading=panes.some(el=>el.dataset.detail==='loading'||el.detailRequested);
 panes.forEach(cancelDetail);
 if(hadLoading)send('cancelView');
}
function upgrade(el,actual=false,retry=false){
 if(!el?.isConnected)return;
 const preview=el.firstChild;
 el.wantPixel=actual;el.detailRequested=true;
 const fit=()=>{
  const pic=el.firstChild;
  if(el.wantPixel&&pic.naturalWidth&&el.clientWidth&&el.clientHeight){
   const z11=clamp(Math.max(pic.naturalWidth/el.clientWidth,pic.naturalHeight/el.clientHeight)/devicePixelRatio,1,16);
   if(mode==='compare'&&!opt.sync&&el.dataset.slot==='pin')pinZoom=z11;
   else zoom=z11;
  }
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
  const seqOrder=['full'];
  if(p.pair)seqOrder.push('paired');
  if(p.raw)seqOrder.push('embedded');
  for(const kind of seqOrder){
   if(!valid())return;
   const high=new Image();high.draggable=false;high.src=img(p,kind);
   try{await high.decode()}catch{continue}
   if(!valid())return;
   if(high.naturalWidth<preview.naturalWidth||high.naturalHeight<preview.naturalHeight||
      kind==='embedded'&&high.naturalWidth===preview.naturalWidth&&high.naturalHeight===preview.naturalHeight||
      preview.naturalWidth&&nearlyBlank(high)&&!nearlyBlank(preview))continue;
   el.replaceChild(high,preview);
   if(kind==='full'){
    el.dataset.detail='full';el.fallback='';syncPreviewBadge(el);
    if(p===current){try{p.hist=histogram(high);set('histBox',p.hist);hud()}catch{}}
    fit();return;
   }
   el.fallback=kind;break;
  }
  if(!valid())return;
  el.failedAt=performance.now();
  el.dataset.detail='preview';syncPreviewBadge(el);fit();
 },retry?0:80);
}
function renderCatRailHtml(){
 if(mode!=='loupe'||!cats.length)return '';
 if(!opt.catRail)return `<button type="button" class="cat-float-tab" data-cmd="toggleCatRail" title="展开右侧悬浮分类栏 (K)">${ic('chevLeft','ic-xs')}<span>归类</span></button>`;
 const q=catRailQuery.trim().toLowerCase();
 const keys=catKeys();
 const listHtml=cats.map((name,i)=>{
  if(q&&!name.toLowerCase().includes(q))return '';
  const on=current?.cat===name,col=colorForCat(i);
  return `<button type="button" class="cat-pill-btn ${on?'active':''}" style="${on?`background:${col}22;border-color:${col}77`:''}" data-cmd="cat-${i}" title="${esc(name)}">
   <span style="display:flex;align-items:center;gap:5px;min-width:0">${dot(col)}${i<10?`<span class="key-chip">${esc(keys[i])}</span>`:''}<span class="truncate">${esc(name)}</span></span>
   ${on?`<span style="color:${col};display:inline-flex">${ic('check','ic-xs')}</span>`:''}
  </button>`;
 }).join('');
 return `<aside class="cat-float-dock" id="catFloatDock">
  <div class="cat-float-head"><span>归入分类 (${cats.length})</span><button type="button" class="btn icon" style="height:20px;width:20px" data-cmd="toggleCatRail" title="收起 (K)">${ic('chevRight','ic-xs')}</button></div>
  ${cats.length>6?`<input type="text" class="cat-float-search" id="catRailSearch" placeholder="筛选分类…" value="${esc(catRailQuery)}">`:''}
  <div class="cat-float-list">${listHtml}</div>
  <div class="cat-float-foot">${current?.cat?btn('clear','不分类'):''}${btn('addCat','新建',false,'plus')}</div>
 </aside>`;
}
function viewer(){
 const compare=mode==='compare';
 const panes=all('.pane');
 if(panes.length===(compare?2:1)&&panes.at(-1).dataset.id===current.id&&(!compare||panes[0].dataset.id===pin.id)){
  panes.forEach(syncPreviewBadge);
  if(!compare){
   const oldDock=$('catFloatDock')||document.querySelector('.cat-float-tab');
   const html=renderCatRailHtml();
   if(oldDock)oldDock.outerHTML=html;
   else if(html)$('stageMain').insertAdjacentHTML('beforeend',html);
   wireCatRailSearch();
  }
  transform();return;
 }
 cancelUpgrades();
 const cmpBar=compare?`<div class="cmp-bar">
  <div class="cmp-bar-grp">${btn('loupe','退出对比',false,'chevLeft')}${btn('promote','候选设为选定',false,'arrowUp')}${btn('swap','交换',false,'swap')}</div>
  <div class="cmp-bar-grp">${btn('prev','上一候选',false,'chevLeft')}<button type="button" class="btn" data-cmd="next">下一候选${ic('chevRight')}</button><div class="v-sep"></div>${btn('toggleSync','同步缩放：'+(opt.sync?'开':'关'),opt.sync,opt.sync?'link':'unlink')}</div>
 </div>`:'';
 set('stageMain',`<div class="viewer-wrap ${compare?'is-compare':''}">${cmpBar}
  <div class="panes">${compare?pane(pin,'选定','pin'):''}${pane(current,compare?'候选':'','cand')}</div>
 </div>
  ${compare?'':`<div class="loupe-hud" id="hud"></div><button type="button" class="nav-btn prev" data-cmd="prev" title="上一张 (←)">${ic('chevLeft','ic-lg')}</button><button type="button" class="nav-btn next" data-cmd="next" title="下一张 (→)">${ic('chevRight','ic-lg')}</button>`}
  ${renderCatRailHtml()}
  <div class="minimap" id="map">${photo(current)}<div id="box"></div></div>`);
 wireCatRailSearch();
 hud();
 const heroData=pendingHeroOpen;pendingHeroOpen=null;
 const stepDir=pendingStepDir;pendingStepDir=0;
 if(heroData&&!compare){
  const candPane=document.querySelector('.pane[data-slot="cand"]');
  if(candPane)playHeroOpen(candPane,heroData,current);
 }
 all('.pane img').forEach(pic=>{
  const el=pic.parentElement;
  pic.onload=()=>{
   transform();
   if(!heroData&&stepDir&&el.dataset.slot==='cand')pic.classList.add(stepDir>0?'step-next':'step-prev');
   const z=compare&&!opt.sync&&el.dataset.slot==='pin'?pinZoom:zoom;
   if(z>1||el.detailRequested)upgrade(el,!!el.wantPixel,true);
  };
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
function wireCatRailSearch(){
 const rs=$('catRailSearch');
 if(rs)rs.oninput=()=>{catRailQuery=rs.value;viewer()};
}
function transform(){
 const activeZ=mode==='compare'&&!opt.sync&&activeSlot==='pin'?pinZoom:zoom;
 if($('zoom')){
  const maxV=Math.max(800,Math.ceil(activeZ*100));
  if(+$('zoom').max!==maxV)$('zoom').max=maxV;
  $('zoom').value=Math.round(activeZ*100);
  $('percent').textContent=Math.round(100*activeZ)+'%';
 }
 for(const el of all('.pane')){
  const pic=el.firstChild;
  const isPin=mode==='compare'&&!opt.sync&&el.dataset.slot==='pin';
  el.classList.toggle('active-slot',mode==='compare'&&!opt.sync&&activeSlot===el.dataset.slot);
  if(!pic.naturalWidth)continue;
  const w=el.clientWidth,h=el.clientHeight;
  const z=isPin?pinZoom:zoom,px=isPin?pinCx:cx,py=isPin?pinCy:cy;
  const scale=Math.min(w/pic.naturalWidth,h/pic.naturalHeight)*z;
  const W=pic.naturalWidth*scale,H=pic.naturalHeight*scale;
  const x=W<=w?(w-W)/2:clamp(w/2-px*W,w-W,0),y=H<=h?(h-H)/2:clamp(h/2-py*H,h-H,0);
  pic.style.cssText=`width:${W}px;height:${H}px;left:${x}px;top:${y}px`;
  el.style.cursor=z>1?'grab':'zoom-in';
  if(el.dataset.id===current.id){
   cls('map','visible',zoom>1.001);
   $('box').style.cssText=`width:${Math.min(1,w/W)*100}%;height:${Math.min(1,h/H)*100}%;left:${Math.max(0,-x/W)*100}%;top:${Math.max(0,-y/H)*100}%`;
  }
 }
 hud();
}
function magnify(n,e){
 const vpEl=e?.target?.closest?.('.pane');
 if(vpEl&&mode==='compare'&&!opt.sync)activeSlot=vpEl.dataset.slot||'cand';
 const isPin=mode==='compare'&&!opt.sync&&activeSlot==='pin';
 const oldZ=isPin?pinZoom:zoom;
 const z=clamp(n,1,16);
 if(!opt.center&&vpEl){
  const r=vpEl.firstChild.getBoundingClientRect(),b=vpEl.getBoundingClientRect();
  if(r.width&&r.height){
   const nx=clamp((e.clientX-r.left-(e.clientX-b.left-b.width/2)*oldZ/z)/r.width,0,1);
   const ny=clamp((e.clientY-r.top-(e.clientY-b.top-b.height/2)*oldZ/z)/r.height,0,1);
   if(isPin){pinCx=nx;pinCy=ny}else{cx=nx;cy=ny}
  }
 }
 if(isPin){pinZoom=z;if(pinZoom===1){pinCx=pinCy=.5}}
 else{zoom=z;if(zoom===1){cx=cy=.5}}
 for(const el of all('.pane')){
  const paneZ=mode==='compare'&&!opt.sync&&el.dataset.slot==='pin'?pinZoom:zoom;
  if(paneZ>1)upgrade(el);
  else{cancelDetail(el);el.failedAt=-Infinity}
 }
 transform();
}
$('stageMain').onwheel=e=>{
 if(!e.target.closest('.pane'))return;
 e.preventDefault();
 if(opt.turn&&!e.ctrlKey)return navigate(e.deltaY>0?1:-1);
 const vpEl=e.target.closest('.pane');
 const isPin=mode==='compare'&&!opt.sync&&vpEl.dataset.slot==='pin';
 const curZ=isPin?pinZoom:zoom;
 magnify(curZ*Math.exp(-e.deltaY*.0015),e);
};
$('stageMain').onpointerdown=e=>{
 const el=e.target.closest('.pane,#map');
 if(!el||e.button!==0||e.target.closest('button'))return;
 if(el.classList.contains('pane')&&mode==='compare'&&!opt.sync&&activeSlot!==el.dataset.slot){
  activeSlot=el.dataset.slot;inspect();transform();
 }
 const isPin=el.classList.contains('pane')&&mode==='compare'&&!opt.sync&&el.dataset.slot==='pin';
 const curZ=isPin?pinZoom:zoom;
 if(curZ===1)return;
 const r=el.firstChild.getBoundingClientRect(),b=el.getBoundingClientRect();
 const x=(b.left+b.width/2-r.left)/r.width,y=(b.top+b.height/2-r.top)/r.height;
 el.setPointerCapture(e.pointerId);
 el.onpointermove=t=>{
  const nx=clamp(el.id==='map'?(t.clientX-r.left)/r.width:x-(t.clientX-e.clientX)/r.width,0,1);
  const ny=clamp(el.id==='map'?(t.clientY-r.top)/r.height:y-(t.clientY-e.clientY)/r.height,0,1);
  if(isPin){pinCx=nx;pinCy=ny}else{cx=nx;cy=ny}
  transform();
 };
 if(el.id==='map')el.onpointermove(e);
 el.onlostpointercapture=()=>el.onpointermove=null;
};
new ResizeObserver(()=>{layout();transform()}).observe($('stageMain'));

function dialog(title,body,ok='',label='确定'){
 set('modalBox',`<h3>${esc(title)}</h3><div class="content">${body}</div><div class="actions">${btn('close',ok?'取消':'关闭')}${ok?`<button type="button" class="btn primary" data-cmd="${ok}">${label}</button>`:''}</div>`);
 cls('modalBg','open',true);
}
const colorNames=['红','橙','绿','蓝','紫','青','粉','黄绿','棕','灰'];
function editCategory(i=-1){
 if(!indexed)return notify('请先打开照片文件夹并等待索引完成');
 editIndex=i;
 const index=i<0?cats.length:i;
 const curCol=colorForCat(index);
 const preset=autoColors.includes(curCol)?curCol:null;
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
function batchCategories(){
 if(!indexed)return notify('请先打开照片文件夹并等待索引完成');
 dialog('批量编辑分类目录',`<p>每行一个分类名（支持任意数量，自动配发标识色并同步到左侧目录栏与大图右侧悬浮栏）。</p>
  <textarea id="bulkCatsInput" placeholder="例如：\n飞鸟\n栖息\n环境\n特写">${esc(cats.join('\n'))}</textarea>`,'saveBatchCats','保存目录');
 $('bulkCatsInput').focus();
}
function commitBatchCategories(){
 const lines=$('bulkCatsInput').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const seen=new Set(),next=[],nextCols=[],renameMap=new Map();
 for(const name of lines){
  const u=name.toUpperCase();if(seen.has(u))continue;seen.add(u);
  const oldIdx=cats.findIndex(c=>c.toUpperCase()===u);
  if(oldIdx>=0&&cats[oldIdx]!==name)renameMap.set(cats[oldIdx],name);
  next.push(name);
  nextCols.push(oldIdx>=0?colorForCat(oldIdx):autoColors[(next.length-1)%autoColors.length]);
 }
 const valid=new Set([...next,...archive]);
 const remap=c=>!c?'':renameMap.has(c)?renameMap.get(c):valid.has(c)?c:'';
 for(const p of shots){
  const mapped=remap(p.cat);
  if(mapped!==p.cat)change(p,{cat:mapped});
 }
 // BUG 07: keep undo history synchronized with batch category renames and deletions.
 for(const entry of undo)for(const [,vals] of entry)if(vals.cat)vals.cat=remap(vals.cat);
 if(tag)tag=remap(tag);
 cats=next;catColors=nextCols;
 save();action('close');render();notify(`已更新 ${cats.length} 个分类目录`);
}
function commitCategory(remove=false){
 const name=remove?'':$('nameInput').value.trim();
 if(!remove&&(!name||cats.some((c,i)=>i!==editIndex&&c.toUpperCase()===name.toUpperCase())))
  return notify('请输入不重复的分类名称');
 if(remove){
  catColors.splice(editIndex,1);
  if(catColors.length<10)catColors.push(autoColors[catColors.length%autoColors.length]);
 }else{
  const choice=$('modalBox').querySelector('input[name=catColor]:checked');
  const idx=editIndex<0?cats.length:editIndex;
  catColors[idx]=choice?choice.value:autoColors[idx%autoColors.length];
 }
 if(editIndex<0)cats.push(name);
 else{
  const old=cats[editIndex];
  for(const p of shots)if(p.cat===old)change(p,{cat:name});
  if(tag===old)tag=name;
  for(const entry of undo)for(const [,vals] of entry)if(vals.cat===old)vals.cat=name;
  if(remove)cats.splice(editIndex,1);else cats[editIndex]=name;
 }
 save();action('close');render();
}
function editColors(){
 dialog('自定义颜色标记',`<p>点击色块选色。调整后，使用该色标的照片会一起更新。</p>
  <div class="palette">${colors.map((v,i)=>`<input type="color" aria-label="色标 ${i+1}" value="${v}">`).join('')}</div>
  ${btn('defaultColors','恢复默认色板')}`,'saveColors','保存');
}
function exportFolders(){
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
 const allowRej=markFilter==='reject';
 const scopes=[
  ['已保留 / 已分类',shots.filter(isKept)],
  ['已分类',shots.filter(classified)],
  ['当前选中',allowRej?[...selected]:[...selected].filter(p=>!isRejected(p))],
  ['当前筛选结果',allowRej?visible:visible.filter(p=>!isRejected(p))],
  ['旧版入选记录',legacy.filter(p=>!isRejected(p))]
 ].filter(([,items])=>items.length);
 if(!scopes.length)return notify('没有可导出的照片（已淘汰照片默认不参与导出）');
 dialog('导出原片',`<select id="scope" class="sr-select">${scopes.map(([label,items],i)=>`<option value="${i}">${label} · ${items.length} 组</option>`).join('')}</select>
  <button type="button" class="btn dropdown-trigger" id="btnScopeMenu" data-cmd="scopeMenu"><span class="ctx-l">${ic('layers','ic-sm')}<span id="scopeLabel">${esc(scopes[0][0])} · ${scopes[0][1].length} 组</span></span>${ic('chevDown','ic-xs')}</button>
  <p>选定目标目录后，将按分类自动建立子文件夹，未分类的照片放在目标根目录。重名文件整组跳过。</p>
  <div class="export-preview" id="exportPreview"></div>
  <label><input id="move" type="checkbox"> 同盘移动原片和已有 XMP（会移出源目录）</label>
  <label><input id="xmp" type="checkbox" ${opt.xmp?'checked':''}> 复制时将本地改星写入目标 XMP</label>`,'transfer','选择目标文件夹…');
 $('scope').scopes=scopes;
 const renderPreview=()=>{
  const idx=+$('scope').value;
  if($('scopeLabel')&&scopes[idx])$('scopeLabel').textContent=`${scopes[idx][0]} · ${scopes[idx][1].length} 组`;
  const folders=exportFolders(),items=scopes[idx][1];
  const counts=new Map();
  for(const p of items){
   const dir=folders.get(p.cat)||'（目标根目录）';
   counts.set(dir,(counts.get(dir)||0)+1);
  }
  set('exportPreview',[...counts.entries()].map(([d,n])=>`<div class="export-preview-row"><span style="display:inline-flex;align-items:center;gap:6px">${folderSvg}${esc(d)}</span><span class="num">${n} 组</span></div>`).join(''));
 };
 renderPreview();
 $('scope').onchange=renderPreview;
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
 const scopeCmd=folderFilter?'analyzeFolder':'analyze';
 const scopeLabel=folderFilter?`快速分组 · 当前目录 (${folderShots().length})`:'快速分组';
 const rerunLabel=folderFilter?`重新分组 · 当前目录 (${folderShots().length})`:'重新分组';
 const modelKey=a?a:scopeLabel;
 if(list.model!==modelKey){
  list.model=modelKey;
  set('aiList',a?`<div class="hint">${a.scope?esc(a.scope)+' · ':''}${a.groups.length} 组 · 跳过 ${a.skipped} · ${esc(a.device)}</div>
   <div class="aiGroups">${a.groups.map((g,i)=>row('ai-'+i,'相似组 '+(i+1),g.ids.length,false)).join('')}</div>
   <div id="groupActions"></div>`+btn(scopeCmd,rerunLabel):btn(scopeCmd,scopeLabel));
 }else if(a){
  const rerunBtn=list.querySelector('[data-cmd=analyze],[data-cmd=analyzeFolder]');
  if(rerunBtn){rerunBtn.dataset.cmd=scopeCmd;rerunBtn.textContent=rerunLabel}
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
 return [...keys].flatMap(k=>analysis.groups[k].ids.map(id=>byId.get(id)).filter(Boolean));
}
function startJob(cmd,refresh){
 if(!opt.ai)return notify('请在设置中启用本地分析');
 if(!indexed||exporting||job)return notify('请先打开照片并等待当前任务结束');
 const kind=cmd.startsWith('analyze')?'analyze':cmd.startsWith('eye')?'eyes':'score';
 const items=cmd==='analyze'||cmd.endsWith('All')?shots:cmd.endsWith('Folder')?folderShots():
  cmd==='scoreGroup'?groupItems():cmd==='scoreFiltered'?visible:[...selected];
 if(!items.length)return notify('没有符合条件的照片');
 if(kind==='analyze'&&items.length<2)return notify('请选择至少两张照片');
 const ids=items.map(p=>p.id);
 if(kind==='score'&&items.some(p=>p.scoreError))refresh=true;
 if(kind==='eyes'&&items.some(p=>p.eyeError))refresh=true;
 const scope=cmd.endsWith('Folder')&&folderFilter?folderFilter:'';
 job={kind,count:0,total:ids.length,ids,targets:new Set(ids),doneIds:new Set(),refresh:!!refresh,run:++runId,paused:false,scope};
 if(kind==='score'||kind==='eyes')inspect();
 taskProgress();
 send(kind,{ids,run:job.run,refresh:!!refresh,device:opt.device});
}
function stopJob(){if(job)send('stopAI');job=null;rankGroups()}
function clearGroups(){
 analysis=null;group='';galleryReturn=null;burst=false;groupSortOverride=false;
 shots.forEach(p=>{delete p.ai;delete p.group;delete p.rank});
}
function clearScores(){
 topThree=false;band='';if(order==='high'||order==='low')order='name';
 shots.forEach(p=>{delete p.q;delete p.scoreError});rankGroups();
}
function clearEyes(){eyeOnly=false;shots.forEach(p=>{delete p.eye;delete p.eyeError})}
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
 ['通用与外观',[
  ['theme','日间模式','切换中性灰暗房与日间浅色工作台（快捷键 T）'],
  ['layoutMode','默认画廊视图','在现代瀑布流 (E) 与高效网格 (C) 之间切换（快捷键 V）'],
  ['hud','大图参数与 RGB 直方图','在大图左上角显示拍摄参数与色彩直方图（快捷键 I）'],
  ['catRail','大图右侧悬浮彩色分类栏','打开大图时在右上角直接点选归类，超过 6 类自动支持搜索']
 ]],
 ['浏览与选片',[
  ['advance','标记后自动前进','打星、标保留或归类后自动切换到下一张'],
  ['film','显示胶片条','在大图与对比模式底部显示缩略图条（快捷键 B）'],
  ['lockZoom','切图保持缩放与位置','连拍放大查对焦时按左右键保持当前倍率和位置'],
  ['marks','独立颜色标记（兼容旧版）','额外保留 5 色独立色标栏，与彩色分类互不覆盖'],
  ['scheme','分类快捷键','前 10 个分类的防冲突快捷键方案（分类数量本身不设上限）'],
  ['turn','滚轮翻页，按住 Ctrl 缩放','默认滚轮直接缩放，开启后改为滚轮翻页'],
  ['center','以画面中心缩放','关闭时以鼠标光标所在位置为中心缩放'],
  ['sync','同步缩放对比照片','开启时左右联动缩放，关闭时可各自独立缩放拖动'],
  ['cameraFirst','星级冲突时优先机内记录','同名 XMP 与机内星级不一致时优先显示机内评分']
 ]],
 ['本地辅助分析',[
  ['ai','启用本地分析','关闭后隐藏所有 AI 面板，纯人工选片不依赖独显或 NPU'],
  ['device','计算加速设备','自动：相似分组优先 Intel NPU → DirectML GPU → CPU；评分与闭眼优先 DirectML GPU → CPU，异常单张自动回退 CPU'],
  ['later','相似分组（MobileNetV2）支持 Intel NPU（带本地编译缓存）、DirectML GPU 与自适应多线程 CPU，按子目录边界独立分组。'],
  ['later','技术评分（YOLOX + BRISQUE + 局部指标）与闭眼检查（YuNet + FaceMesh）均支持 DirectML GPU 与自适应多线程 CPU；按住 Shift 启动可强制重算。']
 ]],
 ['导出与原片保护',[
  ['xmp','默认将本地改星写入导出副本的 XMP','只写导出副本，绝不修改源目录原片和原有旁车'],
  ['later','默认复制原片并按分类自动建立子文件夹，移动需要再次确认。']
 ]],
 ['性能与缓存',[
  ['preload','预读下一张照片','翻页前后台预加载相邻预览，提升连拍切换速度'],
  ['memory','压缩预览内存缓存上限','调小后立即释放超限缓存，减少高像素原图内存占用'],
  ['cache','清理本机缩略图缓存','清理磁盘缩略图缓存，不影响任何选片记录'],
  ['analysisCache','清理本机分析缓存（分组特征、评分和闭眼结果）','下次分析时重新计算']
 ]],
 ['软件更新',[
  ['auto','启动时自动检查（每天一次）'],
  ['preview','接收预览版'],
  ['release','GitHub Release']
 ]],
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
 set('setTabs',sections.map(([n],i)=>`<button type="button" class="set-tab ${section===i?'active':''}" data-cmd="tab-${i}">${ic(setTabIcons[i]||'sliders','ic-sm')}<span>${n}</span></button>`).join(''));
 const q=$('setSearch').value.trim().toLowerCase();
 $('setHeadTitle').textContent=q?'搜索结果':sections[section][0];
 set('setBody',sections.flatMap(([title,rows],i)=>rows.filter(([,n,d])=>q?(title+n+(d||'')).toLowerCase().includes(q):i===section)
 .map(([k,n,desc])=>{
  let ctrl='';
  if(k==='release')return updatePanel();
  if(k==='layoutMode')ctrl=btn('layout-waterfall','瀑布流',opt.layout==='waterfall')+btn('layout-grid','高效网格',opt.layout==='grid');
  else if(k==='scheme'||k==='device'){
   const values=k==='scheme'?schemes:{auto:'自动（推荐）',gpu:'GPU',npu:'NPU',cpu:'CPU'};
   ctrl=Object.entries(values).map(([v,label])=>btn('choose-'+k+'-'+v,label,opt[k]===v)).join('');
  }
  else if(k.startsWith('key-'))ctrl=btn('record-'+k.slice(4),record===k.slice(4)?'按下组合键…':keyFor(k.slice(4))||'未设置');
  else if(k==='cache'||k==='analysisCache')ctrl=btn(k,'清理');
  else if(k==='memory')ctrl=[48,96,192].map(v=>btn('memory-'+v,v+' MB',opt.memory===v)).join('');
  else if(k!=='later'){
   const on=k==='theme'?opt.theme==='light':opt[k];
   ctrl=`<button type="button" class="switch" role="switch" aria-label="${esc(n)}" aria-checked="${!!on}" data-cmd="option-${k}"></button>`;
  }
  return `<div class="set-row"><div><div class="set-name">${esc(n)}</div>${desc?`<div class="set-desc">${esc(desc)}</div>`:''}</div><div class="set-ctrl">${ctrl}</div></div>`;
 })).join('')||'没有匹配项');
}
function resetFilters(){origin='all';minStars=0;tag='';tint=null;group='';folderFilter='';markFilter='all';formatFilter='all';eyeOnly=false;band='';exact=-1;groupSortOverride=false;render(true);settleStage()}
const panelKey=el=>[...el.children].find(x=>x.id).id;
function fold(id,hide){
 const sec=$(id).closest('.panel-sec');
 sec.classList.toggle('folded',hide);
 sec.querySelector('.fold').setAttribute('aria-expanded',String(!hide));
}
function menu(i,el){
 const groups=i===4?groupItems().length:0;
 const fCount=folderShots().length;
 const leftOpen=!$('leftPanel').classList.contains('collapsed');
 const rightOpen=!$('rightPanel').classList.contains('collapsed');
 const sep=null;
 const choices=[
  [
   ['open','打开文件夹…',{icon:'folder',key:keyFor('open')}],
   ['toggleSubfolders','包含子文件夹扫描',{icon:'layers',active:subfoldersOn}],
   sep,
   ['export','导出原片…',{icon:'download'}]
  ],
  [
   ['undo','撤销上一步',{icon:'history',key:keyFor('undo')}],
   ['selectAll','全选当前结果',{icon:'check',count:visible.length?visible.length+' 张':''}],
   sep,
   ['batchCats','批量编辑分类目录…',{icon:'tag'}],
   ['resetFilters','清除全部筛选',{icon:'sliders'}]
  ],
  [
   ['gallery','画廊',{icon:'gridSm',key:keyFor('gallery'),active:mode==='gallery'}],
   ['loupe','查看大图',{icon:'image',key:keyFor('loupe'),active:mode==='loupe'}],
   ['compare','并排对比',{icon:'swap',key:keyFor('compare'),active:mode==='compare'}],
   ['survey','多图筛选',{icon:'layers',key:keyFor('survey'),active:mode==='survey'}],
   sep,
   ['layout-waterfall','现代瀑布流 (E)',{icon:'image',active:opt.layout==='waterfall'}],
   ['layout-grid','高效网格 (C)',{icon:'gridSm',active:opt.layout==='grid'}],
   sep,
   ['left','左侧栏',{icon:'folder',active:leftOpen}],
   ['right','参数面板',{icon:'info',active:rightOpen}],
   ['panels','同时切换侧栏',{icon:'sliders',key:keyFor('panels')}],
   ['film','胶片条',{icon:'film',key:keyFor('film'),active:opt.film}],
   ['hud','参数浮层',{icon:'aperture',key:keyFor('hud'),active:opt.hud}],
   sep,
   ['light','关灯模式',{icon:'eye',key:keyFor('light'),active:darkness>0}],
   ['full','全屏沉浸',{icon:'scan',key:keyFor('full'),active:full}],
   ['theme',opt.theme==='dark'?'切换日间模式':'切换深色暗房',{icon:'palette',key:keyFor('theme')}]
  ],
  [
   ['loupe','打开大图',{icon:'image',key:keyFor('loupe')}],
   ['compare','并排对比',{icon:'swap',key:keyFor('compare')}],
   ['survey','多图筛选',{icon:'layers',key:keyFor('survey')}],
   sep,
   ['pick','标记保留',{icon:'flag',key:keyFor('pick'),active:current?.mark==='pick'}],
   ['reject','标记淘汰',{icon:'reject',key:keyFor('reject'),active:current?.mark==='reject'}],
   ['rate0','清除星级',{icon:'star'}],
   sep,
   ['addCat','新建分类…',{icon:'plus'}],
   ['clear','取消分类',{icon:'x',key:keyFor('clear')}]
  ],
  !opt.ai?[
   ['settings','本地分析已关闭 · 前往设置',{icon:'cpu'}]
  ]:job?[
   ['pauseAI',job.paused?'继续当前分析':'暂停当前分析',{icon:'cpu'}],
   ['stopAI','停止分析任务',{icon:'x',danger:true}]
  ]:[
   ...(folderFilter?[['analyzeFolder','快速分组 · 当前目录',{icon:'layers',count:fCount+' 张'}]]:[]),
   ['analyze','快速分组 · 全部',{icon:'layers',count:shots.length+' 张'}],
   ['analyzeSelected','快速分组 · 所选',{icon:'layers',count:selected.size+' 张'}],
   sep,
   ['score','精细评分 · 所选',{icon:'gauge',count:selected.size+' 张'}],
   ...(folderFilter?[['scoreFolder','评分 · 当前目录',{icon:'gauge',count:fCount+' 张'}]]:[]),
   ...(groups?[['scoreGroup','整组评分',{icon:'gauge',count:groups+' 张'}]]:[]),
   ['scoreFiltered','评分 · 筛选结果',{icon:'gauge',count:visible.length+' 张'}],
   ['scoreAll','评分 · 全部',{icon:'gauge',count:shots.length+' 张'}],
   sep,
   ['eyes','闭眼检查 · 所选',{icon:'eye',count:selected.size+' 张'}],
   ...(folderFilter?[['eyeFolder','闭眼检查 · 当前目录',{icon:'eye',count:fCount+' 张'}]]:[]),
   ['eyeAll','闭眼检查 · 全部',{icon:'eye',count:shots.length+' 张'}],
   sep,
   ['clearGroups','清除分组',{icon:'x'}],
   ['clearScores','清除本次评分',{icon:'x'}],
   ['clearEyes','清除本次闭眼结果',{icon:'x'}]
  ],
  [
   ['filter','属性筛选条',{icon:'sliders',key:keyFor('filter'),active:attr}],
   ['colors','自定义颜色标记…',{icon:'palette'}],
   sep,
   ['settings','偏好设置…',{icon:'cpu',key:keyFor('settings')}]
  ],
  [
   ['updates','版本与更新',{icon:'download'}],
   ['shortcuts','快捷键一览',{icon:'keyboard'}]
  ]
 ];
 const html=choices[i].map(item=>item?ctxRow(item[0],item[1],item[2]):ctxSep).join('');
 const box=el.getBoundingClientRect();
 showMenu(html,box.left,box.bottom+4,false,el);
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
 if(cmd.startsWith('layout-')){opt.layout=cmd.slice(7);save();if(active('settingsBg'))settings();render(true);settleStage();pulseAction(opt.layout==='waterfall'?'image':'gridSm',opt.layout==='waterfall'?'现代瀑布流':'高效网格');return}
 if(cmd==='layout'){opt.layout=opt.layout==='grid'?'waterfall':'grid';save();render(true);settleStage();pulseAction(opt.layout==='waterfall'?'image':'gridSm',opt.layout==='waterfall'?'现代瀑布流':'高效网格');return}
 if(cmd==='sortDir'){
  if(group&&!groupSortOverride){order='high';sortDir=-1;groupSortOverride=true}
  else{sortDir=-sortDir;groupSortOverride=true}
  render(true);settleStage();pulseAction('swap',sortDir>0?'默认方向':'反向排序');return;
 }
 if(cmd.startsWith('setSort-')){
  order=cmd.slice(8);sortDir=1;groupSortOverride=true;
  if(!group)burst=false;
  render(true);settleStage();
  pulseAction('sliders',sortLabels[order]||'已更新排序');
  return;
 }
 if(cmd.startsWith('setScope-')){
  const idx=cmd.slice(9);
  if($('scope')){$('scope').value=idx;$('scope').onchange?.()}
  return;
 }
 if(cmd==='tagClear'){tag='';render(true);settleStage();return}
 if(cmd.startsWith('format-')){formatFilter=cmd.slice(7);render(true);settleStage();return}
 if(cmd==='bandClear'){band='';render(true);settleStage();return}
 if(cmd.startsWith('folder-')){folderFilter=cmd.slice(7);render(true);settleStage();return}
 if(cmd.startsWith('markFilter-')){markFilter=cmd.slice(11);render(true);settleStage();return}
 if(cmd.startsWith('band-')){band=band===cmd.slice(5)?'':cmd.slice(5);render(true);settleStage();return}
 if(cmd.startsWith('exact-')){const n=+cmd.slice(6);exact=exact===n?-1:n;minStars=0;origin='all';render(true);settleStage();return}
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
 if(cmd.startsWith('tab-')){section=+cmd.slice(4);record='';$('setSearch').value='';settings();const sb=$('setBody');sb.classList.remove('tab-swap');void sb.offsetWidth;sb.classList.add('tab-swap');return}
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
  groupSortOverride=false;
  if(group){exact=-1;band='';eyeOnly=false;tag='';minStars=0;tint=null;origin='all';markFilter='all';folderFilter='';focusShot(byId.get(analysis.groups[i].best))}
  return view('gallery',{noAnim:true});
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
 case 'toggleSubfolders':
  if(!indexed||exporting)return;
  subfoldersOn=!subfoldersOn;
  return send('toggleSubfolders',{enabled:subfoldersOn});
 case 'sortMenu':{
  const el=e.target.closest('button')||$('btnSortMenu');
  const r=el.getBoundingClientRect();
  const opts=[
   ['name','按名称','fileText'],
   ['date','按拍摄时间','history'],
   ...(opt.ai?[['high','按分值（高→低）','gauge'],['low','按分值（低→高）','gauge']]:[]),
   ['stars','按星级','star'],
   ['size','按文件体积','hardDrive']
  ];
  showMenu(ctxHead('排序方式',sortDir>0?'默认方向':'反向')+
   opts.map(([k,l,icon])=>ctxRow('setSort-'+k,l,{icon,active:order===k})).join('')+
   ctxSep+
   ctxRow('sortDir',sortDir>0?'切换为反向排序':'切换为默认顺序',{icon:'swap'}),r.left,r.bottom+4,false,el);
  return;
 }
 case 'scopeMenu':{
  const el=e.target.closest('button')||$('btnScopeMenu');
  const scope=$('scope');if(!el||!scope?.scopes)return;
  const r=el.getBoundingClientRect(),cur=+scope.value;
  showMenu(ctxHead('选择导出范围')+
   scope.scopes.map(([label,items],i)=>ctxRow('setScope-'+i,label,{icon:'layers',count:items.length+' 组',active:cur===i})).join(''),
   r.left,r.bottom+4,false,el);
  return;
 }
 case 'quickCat':{
  const el=e.target.closest('button');
  const r=el.getBoundingClientRect();
  const cc=new Map();for(const p of shots)if(!isRejected(p)&&p.cat)cc.set(p.cat,(cc.get(p.cat)||0)+1);
  showMenu(ctxHead('按分类筛选',cats.length?cats.length+' 类':'')+
   ctxRow('tagClear','全部分类',{icon:'tag',count:shots.length,active:!tag})+
   (cats.length?ctxSep+cats.map((n,i)=>ctxRow('tag-'+i,n,{dotCol:colorForCat(i),count:cc.get(n)||0,active:tag===n})).join(''):''),
   r.left,r.bottom+4,false,el);
  return;
 }
 case 'quickStar':{
  const el=e.target.closest('button');
  const r=el.getBoundingClientRect();
  const zeroN=shots.filter(p=>!Number(rating(p,'all')||0)).length;
  showMenu(ctxHead('按星级筛选')+
   ctxRow('min-0','星级不限',{icon:'star',count:shots.length,active:minStars===0&&exact<0})+
   ctxSep+
   [5,4,3,2,1].map(n=>ctxRow('min-'+n,n+' 星及以上',{icon:'star',count:shots.filter(p=>Number(rating(p,'all')||0)>=n).length,active:minStars===n&&exact<0})).join('')+
   ctxSep+
   ctxRow('exact-0','仅看未标星',{icon:'x',count:zeroN,active:exact===0}),
   r.left,r.bottom+4,false,el);
  return;
 }
 case 'quickBand':{
  const el=e.target.closest('button');
  const r=el.getBoundingClientRect();
  showMenu(ctxHead('按技术分筛选')+
   ctxRow('bandClear','评分不限',{icon:'gauge',count:shots.length,active:!band})+
   ctxSep+
   Object.entries(bands).map(([k,l])=>ctxRow('band-'+k,l,{icon:'gauge',count:shots.filter(p=>level(p)===k).length,active:band===k})).join(''),
   r.left,r.bottom+4,false,el);
  return;
 }
 case 'pick':return batch({mark:[...selected].every(p=>p.mark==='pick')?'':'pick'},opt.advance||e.shiftKey);
 case 'reject':return batch({mark:[...selected].every(p=>p.mark==='reject')?'':'reject'},opt.advance||e.shiftKey);
 case 'unmark':return batch({mark:''});
 case 'gallery':case 'loupe':case 'compare':case 'survey':return view(cmd);
 case 'prev':case 'next':return navigate(cmd==='prev'?-1:1);
 case 'promote':if(mode==='compare'){pin=current;navigate(1);pulseAction('arrowUp','候选已设为选定');requestAnimationFrame(()=>document.querySelector('.pane[data-slot="pin"]')?.classList.add('flash-pane'))}return;
 case 'rail':return categoryPopup();
 case 'toggleCatRail':opt.catRail=!opt.catRail;save();return viewer();
 case 'clear':return batch({cat:''});
 case 'addCat':return editCategory();
 case 'batchCats':return batchCategories();
 case 'saveBatchCats':return commitBatchCategories();
 case 'saveCat':return commitCategory();
 case 'askRemove':return dialog('移除此分类？','本类照片将取消分类，原片和颜色标记保留。','removeCat','移除');
 case 'removeCat':return commitCategory(true);
 case 'noColor':return batch({color:null});
 case 'colors':return editColors();
 case 'defaultColors':return all('.palette input').forEach((el,i)=>el.value=initialColors[i]);
 case 'saveColors':
  colors=all('.palette input').map(el=>el.value);write('palette',colors);action('close');break;
 case 'groupToggle':
  if(!analysis)return startJob(folderFilter?'analyzeFolder':'analyze',!!e.shiftKey);
  burst=!burst;group='';groupSortOverride=false;break;
 case 'analyze':case 'analyzeFolder':case 'analyzeSelected':case 'eyes':case 'eyeFolder':case 'eyeAll':
 case 'score':case 'scoreFolder':case 'scoreGroup':case 'scoreFiltered':case 'scoreAll':
  return startJob(cmd,!!e.shiftKey);
 case 'selectAll':selected=new Set(visiblePool());break;
 case 'topThree':
  if(!topThree&&!groupItems().some(p=>p.q))return notify('请先给本组照片评分');
  topThree=!topThree;break;
 case 'topPair':{
  const pair=visible.filter(p=>p.q).sort((a,b)=>compareScore(a,b,false)).slice(0,2);
  if(pair.length<2)return notify('需要至少两张已评分的照片');
  order='high';sortDir=1;groupSortOverride=true;filterShots();selected=new Set(pair);return view('compare',{pair});
 }
 case 'clearGroups':clearGroups();break;
 case 'clearScores':clearScores();break;
 case 'clearEyes':clearEyes();break;
 case 'stopAI':stopJob();break;
 case 'pauseAI':if(job){job.paused=!job.paused;send('pauseAI',{paused:job.paused});taskProgress()}return;
 case 'shortcuts':section=sections.length-1;$('setSearch').value='';return settings();
 case 'eyeOnly':eyeOnly=!eyeOnly;if(eyeOnly){band='';exact=-1;group='';tag='';origin='all';minStars=0;tint=null;markFilter='all'}break;
 case 'updates':section=sections.findIndex(([t])=>t==='软件更新');$('setSearch').value='';return settings();
 case 'swap':{const next=pin;pin=current;focusShot(next);pulseAction('swap','已交换左右对比');requestAnimationFrame(()=>all('.pane').forEach(p=>p.classList.add('flash-pane')));break}
 case 'toggleSync':opt.sync=!opt.sync;if(opt.sync){pinZoom=zoom;pinCx=cx;pinCy=cy}cancelUpgrades();$('stageMain').replaceChildren();pulseAction(opt.sync?'link':'unlink',opt.sync?'对比同步缩放：开':'对比同步缩放：关');break;
 case 'allAI':group='';groupSortOverride=false;break;
 case 'undo':{
  const last=undo.pop();if(!last)return;
  const validCats=new Set([...cats,...archive]);
  for(const [p,values] of last){
   const safe={...values};
   if(safe.cat&&!validCats.has(safe.cat))safe.cat='';
   change(p,safe);
  }
  selected=new Set(last.map(([p])=>p));current=last[0][0];pulseAction('history','已撤销上一步');break;
 }
 case 'filter':attr=!attr;break;
 case 'resetFilters':return resetFilters();
 case 'film':case 'hud':opt[cmd]=!opt[cmd];pulseAction(cmd==='film'?'film':'info',cmd==='film'?(opt.film?'已显示胶片条':'已隐藏胶片条'):(opt.hud?'已显示参数浮层':'已隐藏参数浮层'));break;
 case 'theme':opt.theme=opt.theme==='dark'?'light':'dark';pulseAction('palette',opt.theme==='dark'?'深色暗房模式':'日间浅色模式');break;
 case 'full':{
  $('app').classList.add('snap-layout');
  const alreadyViewing=mode==='loupe'||mode==='compare';
  if(!full&&mode==='gallery'&&current)view('loupe',{noAnim:true});
  full=!full;cls('app','immersive',full);send('full');
  if(alreadyViewing){filmstrip(false);transform()}
  setTimeout(()=>{transform();$('app').classList.remove('snap-layout')},160);
  return;
 }
 case 'left':case 'right':
  $(cmd+'Panel').classList.toggle('collapsed');
  status();renderInlineFilters();layout();return;
 case 'panels':{
  const hide=!$('leftPanel').classList.contains('collapsed');
  cls('leftPanel','collapsed',hide);cls('rightPanel','collapsed',hide);
  status();renderInlineFilters();layout();return;
 }
 case 'chrome':return $('app').classList.toggle('chrome-hidden');
 case 'light':darkness=(darkness+1)%3;cls('app','lights-dim',darkness===1);cls('app','lights-out',darkness===2);pulseAction('eye',['灯光：正常','关灯：柔暗模式','关灯：纯黑聚焦'][darkness]);return;
 case 'fit':return magnify(1);
 case 'retryDetail':return upgrade(e.target.closest('.pane'),false,true);
 case 'actual':{
  const curZ=mode==='compare'&&!opt.sync&&activeSlot==='pin'?pinZoom:zoom;
  if(curZ!==1&&!e.target?.closest?.('[data-cmd=actual]'))return magnify(1);
  const panes=all('.pane');
  panes.forEach(el=>upgrade(el,el===panes.at(-1)||(mode==='compare'&&!opt.sync&&el.dataset.slot===activeSlot),true));
  return;
 }
 case 'plus':case 'minus':{
  const curZ=mode==='compare'&&!opt.sync&&activeSlot==='pin'?pinZoom:zoom;
  return magnify(curZ+(cmd==='plus'?.25:-.25));
 }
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
 const pIc=panelIcons[key]?ic(panelIcons[key],'fold-ic'):'';
 span.outerHTML=`<button type="button" class="fold" data-cmd="fold-${key}">${ic('chevDown','fold-chev')}${pIc}<span>${span.textContent}</span></button>`;
 fold(key,opt.folded.includes(key));
});
$('sortBy').onchange=e=>{
 order=e.target.value;
 sortDir=1;
 groupSortOverride=true;
 if(!group)burst=false;
 e.target.blur();render(true);settleStage();
 const label=$('sortBy').selectedOptions?.[0]?.textContent||'已更新排序';
 pulseAction('sliders',label);
};
for(const [id,cmd] of Object.entries({BrandHome:'gallery',Source:'open',ToggleLeft:'left',Undo:'undo',Theme:'theme',ToggleRight:'right',
 Settings:'settings',Export:'export',AddCat:'addCat',AllGroups:'resetFilters',
 PreviewOpen:'loupe',Immersive:'full',ExitImm:'full',ResetSettings:'reset',CloseSettings:'close'}))$('btn'+id).dataset.cmd=cmd;
document.onclick=e=>{
 const fexp=e.target.closest('[data-fexp]');
 if(fexp){
  e.stopPropagation();
  const path=fexp.dataset.fexp;
  if(expandedFolders.has(path))expandedFolders.delete(path);else expandedFolders.add(path);
  return renderFolderTree();
 }
 const secfold=e.target.closest('[data-secfold]');
 if(secfold){
  const dir=secfold.dataset.secfold;
  if(collapsedSections.has(dir))collapsedSections.delete(dir);else collapsedSections.add(dir);
  return layout();
 }
 const qm=e.target.closest('[data-qmark]');
 if(qm){
  e.stopPropagation();
  const p=byId.get(qm.dataset.qpid);
  if(p)batch({mark:p.mark===qm.dataset.qmark?'':qm.dataset.qmark},false,[p]);
  return;
 }
 const svrm=e.target.closest('[data-svrm]');
 if(svrm){
  e.stopPropagation();
  const p=byId.get(svrm.dataset.svrm);
  if(p)selected.delete(p);
  if(selected.size<=1){
   current=[...selected][0]||current;
   notify('已锁定最终胜出照片');
   return view('loupe');
  }
  return render(true);
 }
 const clickedTrigger=e.target.closest('button');
 const sameTrigger=active('ctxMenu')&&activeMenuBtn&&clickedTrigger===activeMenuBtn;
 closeMenu();
 const cmd=e.target.closest('[data-cmd]')?.dataset.cmd;
 if(sameTrigger&&cmd)return;
 if(cmd)return action(cmd,e);
 if(['modalBg','settingsBg'].includes(e.target.id))return action('close');
 const el=e.target.closest('[data-id]');
 if(!el||el.closest('.pane,#previewFrame'))return;
 const p=byId.get(el.dataset.id);
 if(mode==='compare'&&p===pin)return;
 select(p,e);
};
document.ondblclick=e=>{
 if(e.target.closest('.group-link,.preview-state,.q-tools,.folder-sec-head,.sv-remove'))return;
 const srcEl=e.target.closest('.g-cell,.f-item,.sv-card,#previewFrame');
 if(srcEl)view('loupe',{fromEl:srcEl});
 else if(e.target.closest('.pane'))action('actual');
};
document.oncontextmenu=e=>{
 e.preventDefault();
 const el=e.target.closest('[data-id]');
 if(!el||!current)return;
 const p=byId.get(el.dataset.id);
 if(!p)return;
 if(!selected.has(p)){if(p===pin&&mode==='compare')pin=current;focusShot(p);render()}
 const keys=catKeys();
 showMenu(ctxHead(p.name,p.q?p.q.score+' 分':fileSize(p))+
  ctxRow('loupe','打开大图',{icon:'image',key:keyFor('loupe')})+
  ctxRow('compare','并排对比',{icon:'swap',key:keyFor('compare')})+
  ctxRow('survey','多图筛选',{icon:'layers',key:keyFor('survey')})+
  ctxSep+
  ctxRow('pick',p.mark==='pick'?'取消保留':'标记保留',{icon:'flag',key:keyFor('pick'),active:p.mark==='pick'})+
  ctxRow('reject',p.mark==='reject'?'取消淘汰':'标记淘汰',{icon:'reject',key:keyFor('reject'),active:p.mark==='reject'})+
  (opt.ai?ctxSep+ctxRow('score','精细评分',{icon:'gauge',count:selected.size+' 张'})+
   (groupItems().length?ctxRow('scoreGroup','整组评分',{icon:'layers',count:groupItems().length+' 张'}):'')+
   ctxRow('eyes','检查所选闭眼',{icon:'eye',count:selected.size+' 张'}):'')+
  (opt.marks?'<div class="tools">'+colorButtons()+'</div>':'')+
  ctxSep+
  (cats.length?ctxGrp('归入分类')+cats.map((_,i)=>catBtn(p,i,i<10?keys[i]:'')).join(''):'')+
  ctxRow('clear','取消分类',{icon:'x',key:keyFor('clear')})+
  ctxRow('addCat','新建分类…',{icon:'plus'}),e.clientX,e.clientY);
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
  if(active('ctxMenu'))return closeMenu();
  if(active('modalBg')||active('settingsBg'))return action('close');
  if(full)return action('full');
  const curZ=mode==='compare'&&!opt.sync&&activeSlot==='pin'?pinZoom:zoom;
  if(curZ!==1)return magnify(1);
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
 if((mode==='loupe'||mode==='compare')&&!e.ctrlKey&&!e.altKey){
  if(e.key==='+'||e.key==='='){e.preventDefault();return action('plus')}
  if(e.key==='-'||e.key==='_'){e.preventDefault();return action('minus')}
 }
 // Saved operations always take precedence, including bindings from 0.2.
 const direct=find(key);
 if(direct){e.preventDefault();if(!e.repeat||['prev','next'].includes(direct))action(direct,e);return}
 const index=catIndex(key);
 if(index>=0&&find(base+k)){e.preventDefault();return}
 if(index>=0&&cats[index]){e.preventDefault();if(!e.repeat)action('cat-'+index,e);return}
 const alt=find(base+k);
 const cmd=(e.shiftKey&&(alt==='clear'||alt==='pick'||alt==='reject'||alt?.startsWith('rate'))?alt:null);
 if(cmd){e.preventDefault();if(!e.repeat||['prev','next'].includes(cmd))action(cmd,e)}
};
if(hasConflict(opt.scheme))notify('分类键与已保存操作冲突，优先执行原操作。可在设置中更换分类键。');
send('memory',{mb:opt.memory});
checkUpdates('info');
if(opt.auto&&Date.now()-(read('lastUpdate')||0)>86400000){
 write('lastUpdate',Date.now());checkUpdates('auto');
}
render();
