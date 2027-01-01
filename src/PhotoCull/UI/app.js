'use strict';
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const set=(id,value)=>{$(id).innerHTML=value};
const cls=(id,k,value)=>$(id).classList.toggle(k,value);
const btn=(cmd,title,on=false)=>`<button class="btn ${on?'active':''}" data-cmd="${cmd}">${esc(title)}</button>`;
const send=(type,data={})=>chrome.webview.postMessage({type,...data});
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const img=(p,kind='thumb')=>`img/${p.id}/${kind}`;
const photo=(p,kind='thumb')=>`<img draggable="false" alt="暂时无法预览" src="${img(p,kind)}">`;
const active=id=>$(id).classList.contains('open');
const labels={clear:'未筛',pick:'保留',maybe:'待定',reject:'淘汰'};
const sources={primary:'主文件 EXIF',primaryXmp:'主文件 XMP',partner:'JPEG EXIF',partnerXmp:'JPEG XMP',side:'同名 XMP',stars:'本地改星'};
const fields={camera:'机身',lens:'镜头',date:'拍摄时间',focal:'焦距',equiv:'等效焦距',shutter:'快门',aperture:'光圈',iso:'ISO',ev:'曝光补偿',program:'曝光程序',meter:'测光模式',flash:'闪光灯',space:'色彩空间'};
const bindings={
 gallery:['瀑布流','G'],loupe:['大图','Enter'],compare:['对比','C'],survey:['平铺','N'],
 prev:['上一张','ArrowLeft'],next:['下一张','ArrowRight'],promote:['提升候选','ArrowUp'],
 pick:['保留 / 入选','P'],maybe:['待定','U'],reject:['淘汰','X'],clear:['清除标记','D'],
 ...Object.fromEntries(Array.from({length:6},(_,i)=>['rate'+i,[i?i+' 星':'清除评分',String(i)]])),
 undo:['撤销','Ctrl+Z'],film:['胶片条','B'],rail:['分类栏','K'],hud:['参数浮层','I'],
 full:['全屏','F'],panels:['侧栏','Tab'],chrome:['隐藏面板','Shift+Tab'],light:['关灯','L'],
 filter:['属性筛选','\\'],theme:['切换主题','T'],settings:['设置','Ctrl+,'],open:['打开目录','Ctrl+O'],
 actual:['原始尺寸 / 适应','Space']
};
const defaults={theme:'dark',width:225,advance:false,film:true,hud:true,rail:true,xmp:false,preload:true,memory:96,keys:{}};
const read=k=>JSON.parse(localStorage.getItem(k)||'null');
let opt={...defaults,...read('options')};
let shots=[],byId=new Map(),visible=[],selected=new Set(),undo=[],cats=[],mode='gallery',folderKey='',current,anchor,pin,tiles=[];
let white=false,filter='all',origin='all',minStars=0,tag='',attr=false,full=false,loading=false,indexed=false,done=0,restore='',exporting=false;
let zoom=1,cx=.5,cy=.5,toastTimer,refreshTimer,record='',section=0;
function notify(text){
 $('toast').textContent=text; cls('toast','show',true);
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>cls('toast','show',false),3000);
}
function write(key,value){
 try{localStorage.setItem(key,JSON.stringify(value))}
 catch{notify('本机记录空间不足，本次更改无法保存')}
}
function save(){
 write('options',opt);
 if(folderKey)write(folderKey,{white,cats,current:restore||current?.id});
}
function state(p){
 return white ? (p.mark==='pick'||p.cat?'pick':'clear') : p.mark;
}
function rating(p,from=origin){
 const i=p.info;
 if(from==='local')return p.stars;
 if(from==='side')return i.side;
 return (from==='all'?p.stars??i.side:null)??i.primaryXmp??i.primary??i.partnerXmp??i.partner;
}
function conflict(p){
 return new Set(['primary','primaryXmp','partner','partnerXmp','side'].map(k=>p.info[k]).filter(v=>v!=null)).size>1;
}
function change(p,values){
 Object.assign(p,values);
 write('s'+p.id,{mark:p.mark,cat:p.cat,stars:p.stars});
}
function batch(values,advance=false,items=[...selected]){
 if(!items.length)return;
 undo.push(items.map(p=>[p,{mark:p.mark,cat:p.cat,stars:p.stars}]));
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
 if(next==='compare'||next==='survey'){
  if(visible.length<2)return notify('请先打开至少两张照片');
  const group=selected.size>1?visible.filter(p=>selected.has(p)):[current,visible[(visible.indexOf(current)+1)%visible.length]];
  if(next==='compare'){pin=group[0];focusShot(group[1])}
  else{tiles=group;selected=new Set(group)}
 }else if(next==='loupe')focusShot(current);
 mode=next;resetZoom();render(true);
}
function filterShots(){
 const old=visible.indexOf(current);
 visible=shots.filter(p=>(filter==='all'||state(p)===filter)&&(!tag||p.cat===tag)
  &&(!minStars&&origin==='all'||Number(rating(p))>=minStars));
 selected=new Set([...selected].filter(p=>visible.includes(p)));
 if(!visible.includes(current)){
  current=visible[clamp(old,0,visible.length-1)];
  if(current)selected= new Set([current]);
  anchor=current;
 }
 if(!current||mode==='compare'&&(!visible.includes(pin)||current===pin))mode='gallery';
 if(mode==='survey'){
  tiles=tiles.filter(p=>visible.includes(p));
  if(!tiles.length)mode='gallery';
 }
}
chrome.webview.addEventListener('message',({data:m})=>{
 switch(m.type){
 case 'reset':{
  clearTimeout(refreshTimer);refreshTimer=null;folderKey='f'+m.key;
  const old=read(folderKey)||{};
  restore=old.current||'';white=!!old.white;cats=old.cats||[];
  shots=[];byId.clear();visible=[];selected.clear();undo=[];filter=origin='all';tag='';minStars=0;
  current=anchor=pin=null;mode='gallery';loading=true;indexed=false;done=0;
  $('sourceLabel').textContent=m.folder||'照片目录';render();break;
 }
 case 'add':
  for(const p of m.items){
   Object.assign(p,{info:{},mark:'clear',cat:'',ratio:1.5},read('s'+p.id));
   if(!cats.includes(p.cat))p.cat='';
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
 case 'notice':notify(m.text);
 case 'decoder':dialog('无法加载 RAW 解码器','请确认已完整解压便携包，PhotoCull.exe 旁有 libraw.dll，并已安装 Microsoft Visual C++ v14 x64 运行库。普通图片仍可浏览。');break;
 }
});
function metadataUpdate(){
 if(minStars||origin!=='all'||!shots.length)render();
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
 const count={all:shots.length,pick:0,clear:0,maybe:0,reject:0},cc=new Map();
 for(const p of shots){count[state(p)]++;cc.set(p.cat,(cc.get(p.cat)||0)+1)}
 $('btnToggleCullMode').textContent=white?'仅选入选 ⇄':'四态筛选 ⇄';
 const names=white?{all:'全部照片',pick:'入选',clear:'未入选'}:{all:'全部照片',...labels};
 set('filterList',Object.keys(names).map(k=>row('filter-'+k,names[k],count[k],filter===k,k)).join(''));
 for(const k of ['Pick','Maybe','Reject'])$('p'+k).style.width=100*count[k.toLowerCase()]/(shots.length||1)+'%';
 set('catList',cats.map((c,i)=>row('tag-'+i,c,cc.get(c)||0,tag===c)).join('')||'<div class="hint">可按节目单批量新建目录</div>');
 set('groupList',[['all','全部来源'],['camera','机内已标星'],['side','XMP 旁车'],['local','本地改星']].map(([k,n])=>
  row('origin-'+k,n,shots.filter(p=>k==='all'||Number(rating(p,k))>0).length,origin===k)).join(''));
}
function status(){
 $('statusStats').textContent=(loading?'读取中 '+done+' / '+shots.length+'　':'')+(current?visible.indexOf(current)+1:0)+' / '+visible.length+' 张　已选 '+selected.size+'　入选 '+shots.filter(p=>state(p)==='pick').length;
 $('btnUndo').disabled=!undo.length;
 $('btnExport').disabled=!indexed||exporting||!shots.length;
 if(!exporting)$('btnExport').textContent='导出';
}
function toolbar(){
 set('topCenter',['gallery','loupe','compare','survey'].map(k=>btn(k,bindings[k][0],mode===k)).join(''));
 cls('attrBar','hidden',!attr);
 set('attrBar','评分　'+[0,1,2,3,4,5].map(i=>btn('min-'+i,i?i+' ★ 以上':'不限',minStars===i)).join('')+btn('resetFilters','清除筛选'));
 cls('cullBar','hidden',!current);
 set('cullBar',current?`<div class="tools">${(white?['pick','clear']:['pick','maybe','reject','clear']).map(k=>
  `<button data-cmd="${k}" class="flag-btn ${k} ${state(current)===k?'on':''}">${white?(k==='pick'?'入选':'取消入选'):labels[k]}</button>`).join('')}</div>
  <div class="tools">${[1,2,3,4,5].map(i=>`<button class="star-btn ${i<=Number(rating(current,'all'))?'on':''}" data-cmd="rate${i}">★</button>`).join('')}${btn('rate0','清星')}</div>
  <select id="category" class="cat-select"><option value="-1">不分类</option>${cats.map((c,i)=>`<option value="${i}" ${current.cat===c?'selected':''}>${esc(c)}</option>`).join('')}<option value="-2">＋ 新建目录</option></select>`:'');
 set('statusLeft',mode==='gallery'?`列宽 <input type="range" min="130" max="420" id="density" value="${opt.width}"> ${btn('filter','筛选',attr||!!minStars)}`:
  btn('gallery','返回画廊')+btn('film','胶片条',opt.film)+btn('hud','信息',opt.hud));
}
function render(reveal=false){
 document.documentElement.dataset.theme=opt.theme;
 filterShots();sidebar();toolbar();status();inspect();
 if(!current){
  set('stageMain',`<div class="welcome"><span class="brand-icon"></span><h2>${loading?'正在读取照片…':shots.length?'没有符合条件的照片':folderKey?'这里没有可识别的照片':'从一组照片开始'}</h2>
   <p>${shots.length?'试试清除当前筛选条件':'从存储卡或硬盘直接浏览，标记不会改动原片。'}</p>
   <button class="btn primary" data-cmd="${shots.length?'resetFilters':'open'}">${shots.length?'清除筛选':'打开照片文件夹'}</button>
   <small>RAW　 /　 JPEG　 /　 TIFF　 /　 PNG　 /　 WebP</small></div>`);
 }else if(mode==='gallery')gallery(reveal);
 else viewer();
 filmstrip(reveal);
}

let positions=[],layoutFrame;
function gallery(reveal){
 if(!$('scroll')){
  set('stageMain','<div id="scroll"><div id="wall"></div></div>');
  $('scroll').onscroll=paint;
 }
 layout();
 const rect=positions[visible.indexOf(current)],box=$('scroll');
 if(reveal&&rect&&(rect.y<box.scrollTop||rect.y+rect.h>box.scrollTop+box.clientHeight))
  box.scrollTop=rect.y-10;
 paint();
}
function layout(){
 if(!$('scroll'))return;
 const width=$('scroll').clientWidth-24,n=Math.max(1,Math.round((width+12)/(opt.width+12)));
 const w=Math.floor((width-12*(n-1))/n),bottom=Array(n).fill(12);
 positions=visible.map(p=>{
  const i=bottom.indexOf(Math.min(...bottom)),h=Math.round(w/clamp(p.ratio,.35,4))+29;
  const pos={p,y:bottom[i],x:12+i*(w+12),h,w};bottom[i]+=h+12;return pos;
 });
 $('wall').style.height=Math.max(...bottom)+'px';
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
   el.firstChild.onload=({target:t})=>{
    p.measured=true;
    const r=t.naturalWidth/t.naturalHeight;
    if(Math.abs(p.ratio-r)>.01){p.ratio=r;cancelAnimationFrame(layoutFrame);layoutFrame=requestAnimationFrame(layout)}
   };
   wall.append(el);
  }
  old.delete(p.id);
  el.className='g-cell '+(selected.has(p)?'selected ':'')+(state(p)==='reject'?'is-reject':'');
  el.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  const stars=Math.max(0,Number(rating(p,'all'))||0);
  const meta=`<i class="dot ${state(p)}"></i><span class="truncate">${esc(p.name)}${p.pair?' + JPEG':''}</span><b>${'★'.repeat(stars)}</b><span class="truncate">${esc(p.cat)}</span>`;
  if(el.lastChild.innerHTML!==meta)el.lastChild.innerHTML=meta;
 }
 old.forEach(el=>el.remove());
}
function filmstrip(reveal){
 const box=$('filmstrip'),show=mode!=='gallery'&&opt.film;
 cls('filmstrip','hidden',!show);
 if(!show){box.replaceChildren();return}
 const index=visible.indexOf(current);
 if(box.children.length!==visible.length||visible.some((p,i)=>box.children[i].dataset.id!==p.id))
  set('filmstrip',visible.map(p=>`<div class="f-item" data-id="${p.id}" title="${esc(p.name)}"><img loading="lazy" draggable="false" src="${img(p)}"></div>`).join(''));
 box.querySelectorAll('.active').forEach(el=>el.classList.remove('active'));
 box.children[index].classList.add('active');
 if(reveal)box.children[index].scrollIntoView({inline:'center',block:'nearest'});
}
$('filmstrip').onwheel=e=>{e.preventDefault();$('filmstrip').scrollLeft+=e.deltaY||e.deltaX};
function kv(name,value){
 return `<div class="kv"><span class="kv-k">${esc(name)}</span><span class="kv-v">${esc(value??'—')}</span></div>`;
}
function dimensions(p){
 const i=p.info;
 return i.width&&i.height?i.width+' × '+i.height:p.size||'—';
}
function inspect(){
 const p=current;
 $('btnPreviewOpen').disabled=!p;
 if(!p){
  for(const k of ['previewFrame','previewFoot','exifBar','expNote','histBox','fileInfo','starInfo','conflictNote'])set(k,'');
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
 set('previewFoot',esc(p.name)+'　'+p.format+(p.pair?' + JPEG':''));
 set('exifBar',[i.aperture,i.shutter,i.iso?'ISO '+i.iso:'',i.focal].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join(''));
 set('fileInfo',kv('文件',p.name)+(p.pair?kv('配对',p.pair):'')+kv('合计',(p.bytes/1048576).toFixed(2)+' MB')+kv('像素',dimensions(p))
   +Object.entries(fields).filter(([k])=>i[k]).map(([k,n])=>kv(n,i[k])).join(''));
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
  ${(p.bytes/1048576).toFixed(1)} MB　${esc(dimensions(p))}　${Math.round(zoom*100)}%<br>
  ${Object.keys(fields).filter(k=>i[k]).map(k=>esc(fields[k]+' '+i[k])).join('<br>')}
  <div class="hud-hist">${p.hist||''}</div>`);
}
function rail(){
 if(!$('rail'))return;
 if(!opt.rail)return set('rail','<button class="cat-float-tab" data-cmd="rail">‹ 分类</button>');
 set('rail',`<div class="cat-float"><div class="cat-float-head">分类目录 ${btn('rail','›')}</div>
 ${cats.length>8?'<input class="cat-float-search" id="findCat" placeholder="筛选目录…">':''}
 <div class="cat-float-list">${cats.map((c,i)=>`<button class="cat-pill-btn ${current.cat===c?'active':''}" data-cmd="cat-${i}">${esc(c)}</button>`).join('')}</div>
 <div class="cat-float-foot">${btn('addCat','＋ 新建')}${btn('cats','节目单')}</div></div>`);
}
function pane(p,title){
 return `<div class="pane" data-id="${p.id}">${photo(p,zoom>1?'full':'view')}${title?`<div class="caption">${title}　${esc(p.name)}</div>`:''}</div>`;
}
function viewer(){
 if(mode==='survey'){
  set('stageMain',`<div class="tiles" style="grid-template-columns:repeat(${Math.ceil(Math.sqrt(tiles.length))},1fr)">${tiles.map(p=>
   `<div data-id="${p.id}" class="tile ${current===p?'chosen':''}">${photo(p,tiles.length>8?'thumb':'view')}<button class="btn" data-cmd="drop" title="${white?'移出平铺':'标记淘汰并移出'}">✕</button><span>${esc(p.name)}</span></div>`).join('')}</div>`);
  return;
 }
 const compare=mode==='compare';
 set('stageMain',`<div class="panes">${compare?pane(pin,'选定'):''}${pane(current,compare?'候选':'')}</div>
  ${compare?'':'<div class="loupe-hud" id="hud"></div><div id="rail"></div>'}
  <button class="nav-btn prev" data-cmd="prev">‹</button><button class="nav-btn next" data-cmd="next">›</button>
  <div class="minimap" id="map">${photo(current)}<div id="box"></div></div>
  <div class="zoomtools">${compare?btn('promote','提升候选'):''}${btn('minus','−')}<input type="range" id="zoom" min="100" max="500" value="${zoom*100}">
  ${btn('plus','＋')}<span id="percent"></span>${btn('fit','适应')}${btn('actual','1:1')}</div>`);
 rail();hud();
 all('.pane img').forEach(el=>el.onload=transform);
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
  const scale=Math.min(w/pic.naturalWidth,h/pic.naturalHeight)*zoom;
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
 const vp=e?.target.closest('.pane'),z=clamp(n,1,5);
 if(vp){
  const r=vp.firstChild.getBoundingClientRect(),b=vp.getBoundingClientRect();
  if(r.width&&r.height){
   cx=clamp((e.clientX-r.left-(e.clientX-b.left-b.width/2)*zoom/z)/r.width,0,1);
   cy=clamp((e.clientY-r.top-(e.clientY-b.top-b.height/2)*zoom/z)/r.height,0,1);
  }
 }
 zoom=z;if(zoom===1)resetZoom();
 if(zoom>1)for(const el of all('.pane')){
  const src=img(byId.get(el.dataset.id),'full');
  if(el.firstChild.getAttribute('src')!==src)el.firstChild.src=src;
 }
 transform();
}
$('stageMain').onwheel=e=>{
 if(!e.target.closest('.pane'))return;
 e.preventDefault();magnify(zoom*Math.exp(-e.deltaY*.0015),e);
};
$('stageMain').onpointerdown=e=>{
 const el=e.target.closest('.pane,#map');
 if(!el||e.button!==0||zoom===1)return;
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
function editCats(single){
 if(!folderKey)return notify('先打开照片文件夹，再设置这个文件夹的节目单');
 dialog(single?'新建目录':'编辑节目单',`<p>每行一个目录。移除目录会同时清除对应照片的归类。</p>
 <textarea id="names" rows="${single?2:10}">${single?'':esc(cats.join('\n'))}</textarea>`,single?'append':'replace','保存');
 $('names').focus();
}
function commitCats(append){
 let next=$('names').value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
 if(append)next=cats.concat(next);
 if(next.some(c=>/[<>:"/\\|?*\x00-\x1f]|\.$/.test(c)||/^(con|nul|prn|aux|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)/i.test(c)||c.length>120)
    ||new Set(next.map(c=>c.toUpperCase())).size!==next.length)return notify('请使用不重复的 Windows 目录名，每项最多 120 字');
 if(!indexed)return notify('请等待目录扫描完成');
 cats=next;
 if(!cats.includes(tag))tag='';
 shots.filter(p=>p.cat&&!cats.includes(p.cat)).forEach(p=>change(p,{cat:''}));
 undo=[];save();cls('modalBg','open',false);render();
}
function exportDialog(){
 const picked=shots.filter(p=>state(p)==='pick');
 if(!picked.length)return notify(white?'先点入选，或将照片归入目录':'请先将需要导出的照片标记为保留');
 dialog('导出 '+picked.length+' 组原片',`<p>RAW 与配对 JPEG 一起导出。按分类建立子文件夹，未分类的照片放在目标目录。重名时跳过整组。</p>
  <label><input id="move" type="checkbox"> 同盘移动原片和已有 XMP（会移出源目录）</label>
  <label><input id="xmp" type="checkbox" ${opt.xmp?'checked':''}> 复制时将本地改星写入目标 XMP</label>
  <p>已有 XMP 随片带走。遇到无法安全合并的评分，跳过整组并报告。</p>`,'transfer','选择目标文件夹…');
 $('move').onchange=()=>$('xmp').disabled=$('move').checked;
}
function transfer(){
 const move=$('move').checked;
 const items=shots.filter(p=>state(p)==='pick').map(p=>({id:p.id,cat:p.cat,stars:!move&&$('xmp').checked?p.stars??null:null}));
 cls('modalBg','open',false);exporting=true;status();send('export',{move,items});
}
const sections=[
 ['通用与外观',[['theme','日间模式'],['hud','大图参数与 RGB 直方图']]],
 ['浏览与选片',[['advance','标记后自动前进'],['film','显示胶片条'],['rail','显示悬浮分类栏'],['toggle','仅选入选（当前文件夹）']]],
 ['本地辅助分析',[['later','本版提供手动筛选，AI 分组和设备选择留待后续版本。']]],
 ['导出与原片保护',[['xmp','默认将本地改星写入导出副本的 XMP'],['later','默认复制原片，移动需要再次确认。']]],
 ['性能与缓存',[['preload','预读下一张照片'],['memory','压缩预览内存缓存上限'],['cache','清理本机缩略图缓存']]],
 ['快捷键',Object.entries(bindings).map(([k,[name]])=>['key-'+k,name])]
];
function keyFor(k){return opt.keys[k]||bindings[k][1]}
function settings(){
 cls('settingsBg','open',true);
 set('setTabs',sections.map(([n],i)=>`<button class="set-tab ${section===i?'active':''}" data-cmd="tab-${i}">${n}</button>`).join(''));
 const q=$('setSearch').value.trim().toLowerCase();
 $('setHeadTitle').textContent=q?'搜索结果':sections[section][0];
 set('setBody',sections.flatMap(([title,rows],i)=>rows.filter(([,n])=>q?(title+n).toLowerCase().includes(q):i===section)
 .map(([k,n])=>{
  let ctrl='';
  if(k.startsWith('key-'))ctrl=btn('record-'+k.slice(4),record===k.slice(4)?'按下组合键…':keyFor(k.slice(4)));
  else if(k==='cache')ctrl=btn('cache','清理');
  else if(k==='memory')ctrl=[48,96,192].map(v=>btn('memory-'+v,v+' MB',opt.memory===v)).join('');
  else if(k!=='later'){
   const on=k==='theme'?opt.theme==='light':k==='toggle'?white:opt[k];
   ctrl=btn('option-'+k,on?'已开启':'已关闭',on);
  }
  return `<div class="set-row"><div class="set-name">${esc(n)}</div><div class="set-ctrl">${ctrl}</div></div>`;
 })).join('')||'没有匹配项');
}
function resetFilters(){filter=origin='all';minStars=0;tag='';render(true)}
let darkness=0;
function action(cmd,e={}){
 if(!cmd)return;
 if(cmd.startsWith('tab-')){section=+cmd.slice(4);record='';$('setSearch').value='';return settings()}
 if(cmd.startsWith('record-')){record=cmd.slice(7);return settings()}
 if(cmd.startsWith('memory-')){
  opt.memory=Number(cmd.slice(7));send('memory',{mb:opt.memory});save();return settings();
 }
 if(cmd.startsWith('option-')){
  const k=cmd.slice(7);if(k==='theme'||k==='toggle')action(k);else opt[k]=!opt[k];
  save();settings();return render();
 }
 if(cmd.startsWith('filter-')){filter=cmd.slice(7);return render(true)}
 if(cmd.startsWith('tag-')){const name=cats[+cmd.slice(4)];tag=tag===name?'':name;return render(true)}
 if(cmd.startsWith('origin-')){origin=cmd.slice(7);minStars=origin==='all'?0:1;attr=true;return render(true)}
 if(cmd.startsWith('min-')){minStars=+cmd.slice(4);return render(true)}
 if(cmd.startsWith('cat-')){
  const cat=cats[+cmd.slice(4)]||'';
  return batch({cat:current?.cat===cat?'':cat},opt.advance||e.shiftKey);
 }
 if(cmd.startsWith('rate'))return batch({stars:+cmd.slice(4)},opt.advance||e.shiftKey);
 if(Object.hasOwn(labels,cmd)){
  if(white&&['maybe','reject'].includes(cmd))return notify('仅选入选模式下可直接取消入选');
  return batch(white&&cmd==='clear'?{mark:cmd,cat:''}:{mark:cmd},opt.advance||e.shiftKey);
 }
 switch(cmd){
 case 'open':return send('open');
 case 'gallery':case 'loupe':case 'compare':case 'survey':return view(cmd);
 case 'prev':case 'next':return navigate(cmd==='prev'?-1:1);
 case 'drop':{
  const p=byId.get(e.target.closest('[data-id]').dataset.id);
  tiles=tiles.filter(t=>t!==p);selected.delete(p);
  if(tiles.length)current=tiles[0];else mode='gallery';
  if(!white)return batch({mark:'reject'},false,[p]);break;
 }
 case 'promote':if(mode==='compare'){pin=current;navigate(1)}return;
 case 'toggle':white=!white;filter='all';notify(white?'仅选入选 · 点入选或归入目录即可':'四态筛选 · 只导出标为保留的照片');break;
 case 'addCat':return editCats(true);
 case 'cats':return editCats(false);
 case 'append':case 'replace':return commitCats(cmd==='append');
 case 'undo':{
  const last=undo.pop();if(!last)return;
  for(const [p,values] of last)change(p,values);
  selected=new Set(last.map(([p])=>p));current=last[0][0];break;
 }
 case 'filter':attr=!attr;break;
 case 'resetFilters':return resetFilters();
 case 'film':case 'hud':case 'rail':opt[cmd]=!opt[cmd];break;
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
 case 'actual':{
  const image=document.querySelector('.pane img');if(!image)return;
  if(zoom!==1)return magnify(1);
  const vp=image.parentNode;
  const apply=()=>{
   if(!image.isConnected)return;
   zoom=Math.max(image.naturalWidth/vp.clientWidth,image.naturalHeight/vp.clientHeight)/devicePixelRatio;
   transform();
  };
  if(image.src.endsWith('full'))apply();else{image.addEventListener('load',apply,{once:true});image.src=img(byId.get(vp.dataset.id),'full')}
  return;
 }
 case 'plus':case 'minus':return magnify(zoom+(cmd==='plus'?.25:-.25));
 case 'settings':return settings();
 case 'cache':return send('cache',{mb:0});
 case 'reset':opt={...defaults,keys:{}};send('memory',{mb:opt.memory});record='';settings();break;
 case 'export':return exportDialog();
 case 'transfer':return transfer();
 case 'close':record='';cls('modalBg','open',false);cls('settingsBg','open',false);return;
 default:return;
 }
 save();render(true);
}
for(const [id,cmd] of Object.entries({BrandHome:'gallery',Source:'open',ToggleLeft:'left',Undo:'undo',Theme:'theme',ToggleRight:'right',
 Settings:'settings',Export:'export',ToggleCullMode:'toggle',AddCat:'addCat',ManageCats:'cats',AllGroups:'resetFilters',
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
 if(e.target.closest('.g-cell,.f-item,.tile,#previewFrame'))view('loupe');
 else if(e.target.closest('.pane'))action('actual');
};
document.oncontextmenu=e=>{
 e.preventDefault();
 const el=e.target.closest('[data-id]');
 if(!el||!current)return;
 const p=byId.get(el.dataset.id);
 if(!p)return;
 if(!selected.has(p)){if(p===pin&&mode==='compare')pin=current;focusShot(p);render()}
 const menu=$('ctxMenu');
 set('ctxMenu',['loupe','compare','survey',...(white?['pick','clear']:['pick','maybe','reject','clear'])].map(k=>btn(k,white&&k==='clear'?'取消入选':bindings[k][0])).join('')+
  cats.map((c,i)=>btn('cat-'+i,(p.cat===c?'✓ ':'归入　')+c)).join('')+btn('cats','编辑节目单…'));
 cls('ctxMenu','open',true);
 menu.style.left=Math.max(0,Math.min(innerWidth-menu.offsetWidth-8,e.clientX))+'px';
 menu.style.top=Math.max(0,Math.min(innerHeight-menu.offsetHeight-8,e.clientY))+'px';
};
document.oninput=e=>{
 const t=e.target;
 if(t.id==='zoom')magnify(t.value/100);
 if(t.id==='density'){opt.width=+t.value;save();layout()}
 if(t.id==='setSearch')settings();
 if(t.id==='findCat')all('.cat-pill-btn').forEach(b=>b.style.display=b.textContent.toLowerCase().includes(t.value.toLowerCase())?'':'none');
};
document.onchange=e=>{
 if(e.target.id==='category'){
  const i=+e.target.value;
  if(i===-2){toolbar();editCats(true)}else batch({cat:cats[i]||''},opt.advance);
 }
};
document.onkeydown=e=>{
 if(e.key==='Escape'){
  if(record){record='';return settings()}
  if(active('ctxMenu'))return cls('ctxMenu','open',false);
  if(active('modalBg')||active('settingsBg'))return action('close');
  if(full)return action('full');
  if(zoom!==1)return magnify(1);
  return view('gallery');
 }
 if(e.isComposing||['Control','Shift','Alt','Meta'].includes(e.key))return;
 let k=e.code==='Space'?'Space':e.key.length===1?e.key.toUpperCase():e.key;
 const base=(e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'');
 const key=base+(e.shiftKey?'Shift+':'')+k;
 const find=v=>Object.keys(bindings).find(a=>keyFor(a)===v);
 if(record){
  e.preventDefault();
  if(find(key)&&find(key)!==record)return notify('该键已用于'+bindings[find(key)][0]);
  opt.keys[record]=key;record='';save();return settings();
 }
 if(active('modalBg')||active('settingsBg')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 const alt=find(base+k);
 const cmd=find(key)||(e.shiftKey&&(Object.hasOwn(labels,alt)||alt?.startsWith('rate'))?alt:null);
 if(cmd){e.preventDefault();if(!e.repeat||['prev','next'].includes(cmd))action(cmd,e)}
};
let revealTimer;
document.onmousemove=e=>{
 if(!full)return;
 cls('app','imm-reveal',true);
 clearTimeout(revealTimer);revealTimer=setTimeout(()=>cls('app','imm-reveal',false),1800);
};
send('memory',{mb:opt.memory});
render();
