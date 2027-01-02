using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace PhotoCull;

internal static class Checks
{
    static string log="";
    public static void Check(bool ok,string name)
    {
        if(!ok) throw new InvalidOperationException(name);
        File.AppendAllText(log,"PASS "+name+"\n");
    }
    static void CheckReleaseCases(Shot original,string dir)
    {
        string source=Directory.CreateDirectory(Path.Combine(dir,"pairs")).FullName;
        var raw=original.Primary.CopyTo(Path.Combine(source,"p.dng"));
        string jpeg=Path.Combine(source,"p.jpg");
        File.WriteAllBytes(jpeg,File.ReadAllBytes(original.Partner!.FullName)[..300]);
        var pair=Catalog.Scan(source,default).Single();
        var single=pair with {Partner=null};
        Check(Pictures.Render(pair,480).SequenceEqual(Pictures.Render(single,480)),"truncated partner fallback");
        File.Move(jpeg,jpeg+".missing");
        Check(Pictures.Render(pair,2048).SequenceEqual(Pictures.Render(single,2048)),"missing partner fallback");
        using var stop=new CancellationTokenSource();
        stop.Cancel();
        bool cancelled=false;
        try { Pictures.Get(pair,"view",stop.Token).GetAwaiter().GetResult(); }
        catch(OperationCanceledException) { cancelled=true; }
        Check(cancelled,"cancelled preview");
        using var stopAI=new CancellationTokenSource();
        cancelled=false;
        try { Analysis.Run([original],_=>stopAI.Cancel(),stopAI.Token).GetAwaiter().GetResult(); }
        catch(OperationCanceledException) { cancelled=true; }
        Check(cancelled,"analysis cancelled at final progress");
        string side=Path.ChangeExtension(raw.FullName,".xmp");
        var photo=single with {Sidecar=side};
        string output=Path.Combine(dir,"unsafe-side");
        string Rdf(string content) =>
            $"<rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#' xmlns:xmp='{Catalog.Xmp}'>{content}</rdf:RDF>";
        string Wrapped(string content) => $"<x:xmpmeta xmlns:x='adobe:ns:meta/'>{content}</x:xmpmeta>";
        var simple=Rdf("<rdf:Description><xmp:Rating>5</xmp:Rating></rdf:Description>");
        foreach(string xml in new[]{
            Rdf("<rdf:Description rdf:about='other' xmp:Rating='4'/>"),
            Rdf("<rdf:Description xmp:Rating='9'/>"),
            Rdf("<rdf:Description rdf:nodeID='other' xmp:Rating='1'/>"),
            Rdf("<rdf:Description><xmp:Rating rdf:resource='other'>5</xmp:Rating></rdf:Description>"),
            Rdf("<rdf:Description xmp:Rating='2'><xmp:Rating>5</xmp:Rating></rdf:Description>"),
            $"<other>{simple}</other>", Wrapped(simple+Rdf(""))
        }) {
            File.WriteAllText(side,xml);
            var meta=Catalog.ReadInfo(photo);
            Check(meta.ContainsKey("error")&&!meta.ContainsKey("side"),"invalid sidecar read");
            bool blocked=false;
            try { Transfer.One(new(photo,"",3),output,false); } catch(InvalidDataException) { blocked=true; }
            Check(blocked&&!Directory.EnumerateFiles(output).Any()&&File.ReadAllText(side)==xml,"unsafe merge blocked");
        }
        File.WriteAllText(side,Rdf("<rdf:Description/>"));
        var unrated=Catalog.ReadInfo(photo);
        Check(!unrated.ContainsKey("side")&&!unrated.ContainsKey("error"),"unrated sidecar");
        File.WriteAllText(side,Wrapped(simple));
        Check(Catalog.ReadInfo(photo)["side"]=="5","wrapped rating element");
        Transfer.One(new(photo,"",2),output,false);
        var copy=Catalog.Scan(output,default).Single();
        Check(Catalog.ReadInfo(copy)["side"]=="2"&&File.ReadAllText(side)==Wrapped(simple),"only exported rating changed");
        File.WriteAllText(side,File.ReadAllText(original.Sidecar!).Replace("Rating=\"3\"","Rating=\"0\""));
        Check(Catalog.ReadInfo(photo)["side"]=="0","explicit zero rating");
    }
    public static int Run(string[] args)
    {
        string dir=Path.GetFullPath(args[0]);
        string root=Path.Combine(dir,"samples");
        Pictures.Home=Path.Combine(dir,"profile");
        log=Path.Combine(dir,"checks.log");
        try {
            var shots=Catalog.Scan(root,default).ToArray();
            Check(shots.Length==1021,"1021 shots");
            var s=shots.Single(s=>s.Partner!=null);
            var i=Catalog.ReadInfo(s);
            Check(i["partner"]=="4" && i["side"]=="3","EXIF and XMP");
            Check(Pictures.Render(s,480).Length>100,"thumbnail");
            Check(Pictures.Render(s,0).Length>100,"LibRaw synthetic DNG");
            CheckReleaseCases(s,dir);
            foreach(var p in shots.Where(p=>p.Primary.Name.StartsWith("plate")))
                Check(Pictures.Render(p,480).Length>100,p.Primary.Extension);
            var folder=Path.Combine(dir,"out");
            var item=new Selection(s,"开场",5);
            var before=File.ReadAllText(s.Sidecar!);
            Transfer.One(item,folder,false);
            var path=Path.Combine(folder,"开场","frame00.xmp");
            var after=File.ReadAllText(path);
            Check(after.Contains("+0.55") && after.Contains("Rating=\"5\"") && before==File.ReadAllText(s.Sidecar!),"non-destructive XMP");
            Check(s.Members.All(f=>File.ReadAllBytes(f.FullName).SequenceEqual(File.ReadAllBytes(Path.Combine(folder,"开场",f.Name)))),"pair copy");
            bool refused=false;
            try { Transfer.One(item,folder,false); } catch(IOException) { refused=true; }
            Check(refused && File.ReadAllText(path)==after,"collision");
            Check(!Transfer.Valid("..")&&!Transfer.Valid("CON.jpg")&&!Transfer.Valid("a/b"),"unsafe names");
            var copy=Catalog.Scan(Path.GetDirectoryName(path)!,default).Single();
            Check(!Transfer.SameRoot(@"X:\example",@"Y:\example"),"reject different drives");
            Directory.CreateDirectory(Path.Combine(folder,"blocked",copy.Partner!.Name));
            refused=false;
            try { Transfer.One(new(copy,"blocked",null),folder,true); } catch(IOException) { refused=true; }
            Check(refused && copy.Members.All(f=>File.Exists(f.FullName))&&File.Exists(path),"roll back blocked pair");
            Transfer.One(new(copy,"移动",null),folder,true);
            Check(!File.Exists(path)&&File.Exists(Path.Combine(folder,"移动","frame00.xmp")),"same-volume move");
            var moved=Catalog.Scan(Path.Combine(folder,"移动"),default).Single();
            File.WriteAllText(moved.Sidecar!,"<broken>");
            refused=false;
            try { Transfer.One(new(moved,"bad",2),folder,false); } catch(System.Xml.XmlException) { refused=true; }
            Check(refused&&!File.Exists(Path.Combine(folder,"bad","frame00.dng")),"unsafe XMP");
            var ai=Analysis.Run(shots.Take(4).ToArray(),_=>{},default).GetAwaiter().GetResult();
            Check(ai.skipped==0 && ai.groups.Any(g=>g.ids.Contains(shots[2].Id)&&g.ids.Contains(shots[3].Id)),"ONNX duplicate recognition");
            Check(!ai.groups.Any(g=>g.ids.Contains(shots[0].Id)&&g.ids.Contains(shots[2].Id)),"distinct frames");
            Check(!ai.groups.Any(g=>g.ids.Contains(shots[0].Id)&&g.ids.Contains(shots[1].Id)),"portrait and landscape separated");
            if(args.Length==1)return 0;
            var app=new Application();
            var window=new Studio();
            window.Loaded+=async (sender,e)=>{
                try {
                    await window.Smoke(root,dir);
                    app.Shutdown(0);
                } catch(Exception ex) { File.AppendAllText(log,ex.ToString());app.Shutdown(1); }
            };
            return app.Run(window);
        } catch(Exception ex) { File.AppendAllText(log,ex.ToString());return 1; }
    }
}

internal sealed partial class Studio
{
    public async Task Smoke(string root,string dir)
    {
        async Task Wait(string expression)
        {
            for(int i=0;i<140;i++){
                await Task.Delay(100);
                if(web.CoreWebView2!=null && await Core.ExecuteScriptAsync(expression)=="true") {
                    Checks.Check(true,expression);return;
                }
            }
            throw new TimeoutException(expression+" "+await Core.ExecuteScriptAsync("document.body.innerText.slice(0,400)"));
        }
        async Task Snap(string name){
            await Task.Delay(650);
            using var s=File.Create(Path.Combine(dir,name+".png"));
            await Core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,s);
        }
        async Task Run(string js){
            var result=await Core.ExecuteScriptAsync("(()=>{try{"+js+";return true}catch(e){return e.stack}})()");
            if(result!="true")throw new Exception(result);
        }
        await Wait("!!document.querySelector('.welcome')");
        await Snap("start");
        Send(new {type="notice",text="缩略图缓存已整理"});
        await Wait("$('toast').textContent==='缩略图缓存已整理' && !active('modalBg')");
        var timer=System.Diagnostics.Stopwatch.StartNew();
        var loading=LoadFolder(root);
        await Wait("shots.length===1021 && !!document.querySelector('.g-cell img')?.naturalWidth");
        var firstMs=timer.ElapsedMilliseconds;
        await loading;
        await Wait("!!current.hist && !loading");
        timer.Restart();
        loading=LoadFolder(root);
        await Wait("shots.length===1021 && !!document.querySelector('.g-cell img')?.naturalWidth");
        var warmMs=timer.ElapsedMilliseconds;
        await loading;
        await Wait("!!current.hist && !loading");
        await Run("""
            view('loupe');
            window.timings=[];
            (async()=>{
              for(let i=0;i<15;i++) {
                const t=performance.now();
                navigate(1);
                await document.querySelector('.pane img').decode();
                await new Promise(resolve=>requestAnimationFrame(resolve));
                window.timings.push(Math.round(performance.now()-t));
              }
            })();
            """);
        await Wait("window.timings.length===15");
        string samples=await Core.ExecuteScriptAsync("window.timings");
        long peak=System.Diagnostics.Process.GetCurrentProcess().PeakWorkingSet64;
        File.WriteAllText(Path.Combine(dir,"benchmark.txt"),$"first={firstMs} warm={warmMs} pages={samples} hostPeak={peak}");
        await Run("view('gallery');select(shots[0],{})");
        await Wait("all('.star-btn.on').length===3 && conflict(current)");
        await Run("action('memory-48');action('close')");
        await Task.Delay(200);
        Checks.Check(Pictures.Limit==48,"WebView2 host bridge");
        await Run("action('origin-camera');action('min-5')");
        await Wait("visible.length===0 && !$('previewSize').textContent");
        await Run("document.querySelector('#starList [data-cmd=exact-3]').click()");
        await Wait("origin==='all' && minStars===0 && visible.includes(shots[0]) && visible.every(p=>Number(rating(p,'all'))===3)");
        await Wait("$('previewSize').textContent.includes(dimensions(current)) && $('previewSize').textContent.includes(fileSize(current))");
        await Run("action('min-3')");
        await Wait("exact===null && visible.includes(shots[0]) && visible.includes(shots[1])");
        await Run("action('exact-0')");
        await Wait("exact===0 && !visible.includes(shots[0]) && starLevel({info:{side:'0',primary:'5'}})===0 && starLevel({info:{side:'-1'}})===-1");
        await Run("action('exact-0')");
        await Wait("exact===null && visible.length===shots.length");
        await Run("action('resetFilters');select(shots[0],{});$('scroll').scrollTop=60000;paint()");
        await Wait("all('.g-cell').length<100 && all('.g-cell').some(el=>el.firstChild.naturalWidth>0)");
        await Run("$('scroll').scrollTop=0;paint()");
        await Wait("$('topCenter').textContent==='画廊' && !document.body.innerText.includes('节目单')");
        await Run("action('addCat')");
        await Wait("getComputedStyle($('nameInput')).outlineStyle==='none'");
        await Snap("new");
        await Run("$('nameInput').value='鸟类 / 飞行';action('saveCat');for(let i=2;i<=10;i++){action('addCat');$('nameInput').value='分类 '+i;action('saveCat')}action('addCat')");
        await Wait("cats.length===10 && !active('modalBg') && exportFolders().get(cats[0])==='鸟类 _ 飞行'");
        await Run("select(shots[3],{shiftKey:true});action('cat-0');action('color-2');action('rate5')");
        await Wait("shots.slice(0,4).every(p=>p.stars===5 && p.cat===cats[0] && p.color===2)");
        await Run("action('exact-5');action('export')");
        await Wait("visible.length===4 && $('scope').scopes.find(([label])=>label==='当前筛选结果')[1].length===4 && !$('move').checked");
        await Run("action('close');action('resetFilters')");
        await Run("action('undo');action('cat-1')");
        await Wait("shots.slice(0,4).every(p=>p.stars==null && p.cat===cats[1] && p.color===2)");
        await Run("action('undo');action('colors');document.querySelector('.palette input').value='#bb3344';action('saveColors');action('tint-2')");
        await Wait("visible.length===4 && colors[0]==='#bb3344'");
        await Run("action('resetFilters');select(shots[0],{});");
        await Snap("wall");
        await Run("document.querySelector('.g-cell').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));document.querySelector('#ctxMenu [data-cmd=compare]').click();action('actual')");
        await Wait("all('.pane').length===2 && all('.pane').every(el=>el.dataset.detail==='full'&&el.firstChild.naturalWidth>0)");
        await Run("magnify(2)");
        await Run("window.leftShot=pin;window.rightShot=current;window.undoSize=undo.length;document.querySelector('[data-cmd=swap]').click()");
        await Wait("pin===rightShot && current===leftShot && selected.size===1 && selected.has(current) && zoom===2 && undo.length===undoSize");
        await Wait("all('.pane')[0].dataset.id===pin.id && all('.pane')[1].dataset.id===current.id && all('.pane').every(el=>el.dataset.detail==='full')");
        await Run("action('swap')");
        await Wait("pin===leftShot && current===rightShot && all('.pane').every(el=>el.dataset.detail==='full')");
        await Snap("compare");
        await Run("action('promote');view('gallery');document.querySelector('.g-cell').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));");
        await Wait("mode==='loupe' && !!document.querySelector('.pane img')?.naturalWidth");
        await Run("window.x0=document.querySelector('.next').getBoundingClientRect().x;action('rail')");
        await Wait("active('ctxMenu') && document.querySelector('.next').getBoundingClientRect().x===window.x0");
        await Snap("menu");
        await Run("document.querySelector('#ctxMenu [data-cmd=cat-0]').click();magnify(2)");
        await Wait("!!document.querySelector('.minimap.visible') && document.querySelector('.pane').dataset.detail==='full'");
        await Snap("loupe");
        await Run("view('gallery');select(shots[8],{});view('loupe')");
        await Wait("!!document.querySelector('.pane img')?.naturalWidth");
        await Run("window.originalDecode=Image.prototype.decode;Image.prototype.decode=async()=>{throw Error('decode')};magnify(3)");
        await Wait("document.querySelector('.pane').dataset.detail==='preview' && document.querySelector('.pane img').naturalWidth>0 && zoom===3");
        await Wait("!!document.querySelector('.pane .preview-state')");
        await Run("Image.prototype.decode=window.originalDecode;action('fit');action('actual')");
        await Wait("document.querySelector('.pane').dataset.detail==='full' && !document.querySelector('.preview-state')");
        await Run("Image.prototype.decode=window.originalDecode;action('next');action('next');magnify(4)");
        await Wait("document.querySelector('.pane').dataset.detail==='full' && document.querySelector('.pane img').src.includes(shots[10].id)");
        await Wait("document.querySelector('.pane img').naturalWidth===6064 && !nearlyBlank(document.querySelector('.pane img'))");
        await Run("window.originalImage=document.querySelector('.pane img');action('color-3');action('cat-4')");
        await Wait("window.originalImage===document.querySelector('.pane img') && zoom===4");
        await Run("view('gallery');select(shots[8],{});action('rate3');action('settings')");
        await Snap("settings");
        await Run("action('close');action('theme');action('settings');action('record-rate4');document.dispatchEvent(new KeyboardEvent('keydown',{key:'A'}));action('close');document.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}))");
        await Wait("current.stars===4 && document.documentElement.dataset.theme==='light'");
        await Run("action('undo');action('full')");
        await Task.Delay(350);
        Checks.Check(full,"fullscreen");
        await Run("action('full')");
        await LoadFolder(root);
        await Wait("current===shots[8] && current.stars===3 && colors[0]==='#bb3344' && cats.length===10 && shots[0].color===2");
        await Run("action('analyze');action('stopAI')");
        await Wait("analysis===null && group===''");
        var subset=Directory.CreateDirectory(Path.Combine(dir,"subset")).FullName;
        foreach(var f in Directory.GetFiles(root,"frame*.jpg"))File.Copy(f,Path.Combine(subset,Path.GetFileName(f)));
        var key=Catalog.Key(subset);
        var first=Catalog.Scan(subset,default).First().Id;
        await Run($"write('f{key}',{{cats:Array.from({{length:11}},(_,i)=>'old'+i)}});write('s{first}',{{cat:'old10',mark:'pick',stars:2}})");
        await LoadFolder(subset);
        await Wait("shots.length===18 && !loading");
        await Wait("archive.length===1 && current.cat==='old10' && legacy.length===1 && current.stars===2");
        await Run("write('v2:'+folderKey,{...read('v2:'+folderKey),cats,archive,catColors:['#112233','#445566']})");
        await LoadFolder(subset);
        await Wait("indexed && !loading && folderState.catColors?.[0]==='#112233'");
        await Run("select(shots[0],{});action('edit-0');action('removeCat')");
        await Wait("read('v2:'+folderKey).catColors[0]==='#445566' && current.cat==='old10'");
        await Run("action('color-1');action('rate5');action('analyze')");
        await Wait("analysis?.type==='analysis' && analysis.groups.length>0 && shots[0].color===1 && shots[0].stars===5");
        await Wait("analysis.groups.some(g=>g.ids.includes(shots[2].id)&&g.ids.includes(shots[3].id)) && current.cat==='old10'");
        await Run("action('ai-0')");
        await Wait("visible.length>=2 && visible.some(p=>p.ai)");
        await Snap("ai");
        await Run("""
            group='';
            analysis={...analysis,groups:Array.from({length:9},(_,i)=>({
                ids:[shots[i*2].id,shots[i*2+1].id],best:shots[i*2].id
            }))};
            render();
            window.groupListNode=document.querySelector('.aiGroups');
            groupListNode.scrollTop=groupListNode.scrollHeight;
            window.listOffset=groupListNode.scrollTop;
            groupListNode.children[7].click();
            """);
        await Wait("listOffset>0 && group==='7' && visible.length===2 && groupListNode.children[7].classList.contains('active')");
        await Run("action('next');action('allAI')");
        await Wait("visible.length===18 && document.querySelector('.aiGroups')===groupListNode && groupListNode.scrollTop===listOffset");
        await Run("analysis={...analysis,groups:analysis.groups.slice(0,8)};render()");
        await Wait("document.querySelector('.aiGroups').scrollTop===0");
        await Run("action('option-ai');action('close')");
        await Wait("!opt.ai && !analysis && visible.length===18");
    }
}
