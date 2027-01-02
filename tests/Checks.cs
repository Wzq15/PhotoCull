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
    static (JobResult job,Dictionary<string,Quality> scores,Dictionary<string,EyeResult> results) AnalyzeShots(
        Shot[] shots,string kind,string device="cpu",bool refresh=true,bool simulateExit=false)
    {
        using var queue=new AnalysisQueue(default){SimulateExit=simulateExit};
        Dictionary<string,Quality> scores=[];
        Dictionary<string,EyeResult> eyes=[];
        var job=queue.Run(shots,kind,device,refresh,(_,q,e)=>{
            foreach(var entry in q)scores.Add(entry.Key,entry.Value);
            foreach(var entry in e)eyes.Add(entry.Key,entry.Value);
        }).GetAwaiter().GetResult();
        return (job,scores,eyes);
    }

    static void MetricChecks()
    {
        var sharp=new byte[192*192*3];
        var blurred=new byte[sharp.Length];
        var noisy=new byte[sharp.Length];
        var random=new Random(71);
        for(int i=0;i<sharp.Length;i+=3){
            int x=i/3%192,y=i/3/192;
            Array.Fill(sharp,(byte)(((x/12+y/12)%2)*210+20),i,3);
            Array.Fill(blurred,(byte)(125+46*Math.Sin(x*Math.PI/12)*Math.Sin(y*Math.PI/12)),i,3);
            Array.Fill(noisy,(byte)random.Next(84,168),i,3);
        }
        var a=LocalMetrics.Measure(sharp,192,192);
        var b=LocalMetrics.Measure(blurred,192,192);
        var c=LocalMetrics.Measure(noisy,192,192);
        File.AppendAllText(log,$"sharp {a}, soft {b}, noise {c}\n");
        Check(a.detail>b.detail&&a.noise>c.noise,"sharp vs soft detail and noise");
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
        try { using var queue=new AnalysisQueue(stopAI.Token);queue.Run([original],"analyze","cpu",true,(_,_,_)=>stopAI.Cancel()).GetAwaiter().GetResult(); }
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
    static void UpdateChecks(string dir)
    {
        var bytes="test"u8.ToArray();
        string digest=Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes));
        var data=JsonSerializer.SerializeToElement(new[]{new{
            draft=false,prerelease=true,tag_name="v0.10.0",
            assets=new[]{"Setup.msi","Portable.zip"}.Select(s=>new{
                name="PhotoCull-0.10.0-Windows-x64-"+s,size=4,digest="sha256:"+digest})
        }});
        var current=new Version("0.3.0");
        Check(Release.Find(data,current,false,false)==null&&Release.Find(data,new("0.12.0"),true,true)==null,"stable channel and version comparison");
        var item=Release.Find(data,current,true,false)!;
        Check(item.Name.EndsWith(".zip")&&Release.Find(data,current,true,true)!.Name.EndsWith(".msi"),"portable vs MSI");
        item.Verify(new MemoryStream(bytes),Stream.Null,_=>{},default).GetAwaiter().GetResult();
        foreach(var input in new byte[][]{[0,1,2,3],[1],[1,2,3,4,5]}){
            bool caught=false;
            try{item.Verify(new MemoryStream(input),Stream.Null,_=>{},default).GetAwaiter().GetResult();}
            catch(InvalidDataException){caught=true;}
            Check(caught,"reject corrupt download "+input.Length);
        }
        foreach(var name in new[]{"PhotoCull/../evil.exe","PhotoCull/Licenses/../../evil.exe","PhotoCull\\PhotoCull.exe"}){
            using var zip=new MemoryStream();
            using(var z=new System.IO.Compression.ZipArchive(zip,System.IO.Compression.ZipArchiveMode.Create,true))
                z.CreateEntry(name);
            zip.Position=0;
            bool success=false;
            try{success=File.Exists(Release.Extract(zip,Path.Combine(dir,"package")));}
            catch(InvalidDataException){}
            Check(success==name.EndsWith("PhotoCull.exe"),"portable path "+name);
        }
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
            var heSmoke=Raw.ReadHe(s.Primary.FullName,default);
            Check(heSmoke.PixelWidth==960&&heSmoke.PixelHeight==640,"HE DLL loaded, native ABI and pixels");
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
            var fallback=Catalog.Scan(Path.Combine(root,"decode"),default).ToArray();
            var partial=AnalyzeShots(fallback,"score");
            Check(partial.scores.Count==3&&partial.job.skipped==1&&partial.job.failures.ContainsKey(fallback[2].Id),"partial failure with explicit reason");
            Check(partial.scores[fallback[0].Id].embedded&&partial.scores[fallback[1].Id].paired,"RAW preview and paired JPEG estimates");
            Check(!partial.scores[fallback[3].Id].embedded&&!partial.scores[fallback[3].Id].paired,"original RAW score");
            MetricChecks();
            var firstFour=shots.Take(4).ToArray();
            var grouping=AnalyzeShots(firstFour,"analyze",simulateExit:true);
            var ai=grouping.job;
            Check(ai.recoveries==1&&grouping.scores.Count==0&&grouping.results.Count==0,"worker crash recovery and no implicit scoring");
            Check(ai.skipped==0 && ai.groups.Any(g=>g.ids.Contains(shots[2].Id)&&g.ids.Contains(shots[3].Id)),"ONNX duplicate recognition");
            Check(!ai.groups.Any(g=>g.ids.Contains(shots[0].Id)&&g.ids.Contains(shots[2].Id)),"distinct frames");
            Check(!ai.groups.Any(g=>g.ids.Contains(shots[0].Id)&&g.ids.Contains(shots[1].Id)),"portrait and landscape separated");
            var scored=AnalyzeShots(firstFour,"score");
            Check(scored.scores.Count==4&&scored.scores.Values.All(v=>v.score is >=0 and <=100),"quality range");
            Check(AnalyzeShots(firstFour,"score",refresh:false).job.reused==4,"reuse completed scores");
            Check(EyeCheck.Closed(.11,.13)==true&&EyeCheck.Closed(.30,.32)==false&&EyeCheck.Closed(.12,.24)==null,"blink versus wink");
            var noFace=AnalyzeShots([shots[0]],"eyes");
            Check(noFace.results[shots[0].Id].checkedFaces==0,"no face not interpreted as eyes open");
            Check(AnalyzeShots(firstFour,"analyze",refresh:false).job.reused==4,"feature cache");
            using(var queue=new AnalysisQueue(default)){
                queue.Pause(true);
                var paused=queue.Run(firstFour,"analyze","cpu",false,(_,_,_)=>{});
                Check(!paused.IsCompleted,"pause");
                queue.Pause(false);
                Check(paused.GetAwaiter().GetResult().reused==4,"resume");
            }
            if(Environment.GetEnvironmentVariable("PHOTOCULL_STRESS")=="1"){
                var many=AnalyzeShots(shots,"analyze").job;
                Check(many.skipped==0&&many.recoveries==0,"1021 photo grouping");
                var manyScores=AnalyzeShots(shots,"score");
                Check(manyScores.job.skipped==0&&manyScores.scores.Count==shots.Length,"1021 photo manual scoring");
            }
            UpdateChecks(dir);
            if(Environment.GetEnvironmentVariable("PHOTOCULL_TEST_RELEASE") is {} package){
                using var zip=File.OpenRead(package);
                var launched=Release.Extract(zip,Path.Combine(dir,"real-package"));
                Check(File.Exists(launched)&&File.Exists(Path.Combine(dir,"real-package","Licenses","YuNet.txt")),"real portable ZIP extraction");
                Studio.CheckGitHub().GetAwaiter().GetResult();
            }
            if(Directory.Exists(Path.Combine(dir,"portrait"))){
                var photos=Catalog.Scan(Path.Combine(dir,"portrait"),default).ToArray();
                var faces=AnalyzeShots(photos,"eyes");
                File.AppendAllText(log,JsonSerializer.Serialize(faces.results.Values)+"\n");
                File.AppendAllText(log,JsonSerializer.Serialize(AnalyzeShots(photos,"score").scores.Values)+"\n");
                foreach(string dev in new[]{"npu","gpu"}){
                    var result=AnalyzeShots(photos,"analyze",dev).job;
                    Check(result.skipped==0,dev+" resolved to "+result.device);
                }
            }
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
    internal static async Task CheckGitHub()
    {
        using var stop=new CancellationTokenSource(TimeSpan.FromSeconds(60));
        using var response=await GetRelease($"https://api.github.com/repos/{Release.Repo}/releases?per_page=50",stop.Token);
        using var json=JsonDocument.Parse(await response.Content.ReadAsStringAsync(stop.Token));
        var asset=Release.Find(json.RootElement,new("0.1.0"),true,false)!;
        Checks.Check(asset.Name.EndsWith("Portable.zip"),"GitHub release selected "+asset.Tag);
        using var digest=await GetRelease($"https://github.com/{Release.Repo}/releases/download/{asset.Tag}/SHA256SUMS.txt",stop.Token);
        Checks.Check((await digest.Content.ReadAsStringAsync(stop.Token)).Contains(asset.Digest,StringComparison.OrdinalIgnoreCase),"GitHub redirect and checksum agreement");
    }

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
        await Wait("$('btnSettings').offsetWidth>0");
        await Run("$('btnSettings').click()");
        await Wait("active('settingsBg')");
        await Run("action('close')");
        await Snap("start");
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
        await Wait("visible.length===0");
        await Run("action('resetFilters');$('scroll').scrollTop=60000;paint()");
        await Wait("all('.g-cell').length<100 && all('.g-cell').some(el=>el.firstChild.naturalWidth>0)");
        await Run("$('scroll').scrollTop=0;paint()");
        await Wait("$('topCenter').textContent==='画廊' && !document.body.innerText.includes('节目单')");
        await Run("action('addCat')");
        await Wait("getComputedStyle($('nameInput')).outlineStyle==='none'");
        await Wait("all('#modalBox input[type=radio]').length===10 && !document.querySelector('#modalBox input[type=color]')");
        await Run("all('#modalBox input[type=radio]')[3].click()");
        await Snap("new");
        await Run("$('nameInput').value='鸟类 / 飞行';action('saveCat');for(let i=2;i<=10;i++){action('addCat');$('nameInput').value='分类 '+i;action('saveCat')}action('addCat')");
        await Wait("cats.length===10 && catColors[0]===autoColors[3] && !active('modalBg') && exportFolders().get(cats[0])==='鸟类 _ 飞行'");
        await Run("select(shots[3],{shiftKey:true});action('cat-0');action('color-2');action('rate5')");
        await Wait("shots.slice(0,4).every(p=>p.stars===5 && p.cat===cats[0] && p.color===2)");
        await Run("action('undo');action('cat-1')");
        await Wait("shots.slice(0,4).every(p=>p.stars==null && p.cat===cats[1] && p.color===2)");
        await Run("action('undo');action('colors');document.querySelector('.palette input').value='#bb3344';action('saveColors');action('tint-2')");
        await Wait("visible.length===4 && colors[0]==='#bb3344'");
        await Run("action('resetFilters');select(shots[0],{});");
        await Wait("all('.g-cell').every(el=>el.querySelector('.grid-caption').getBoundingClientRect().top>=el.firstChild.getBoundingClientRect().bottom-1)");
        await Snap("wall");
        await Run("""
            analysis={groups:Array.from({length:80},(_,i)=>({ids:shots.slice(i*2,i*2+2).map(p=>p.id)})),device:'CPU',skipped:0};
            rankGroups();render();$('scroll').scrollTop=1200;
            window.wallOffset=$('scroll').scrollTop;
            window.list=document.querySelector('.aiGroups');window.list.scrollTop=1280;
            window.listOffset=window.list.scrollTop;window.list.children[42].click();
            """);
        await Wait("group==='42' && visible.length===2 && window.listOffset>0 && document.querySelector('.aiGroups')===window.list && window.list.scrollTop===window.listOffset");
        await Run("action('next');action('allAI')");
        await Wait("window.list.scrollTop===window.listOffset && $('scroll').scrollTop===window.wallOffset");
        await Run("action('clearGroups');select(shots[0],{});$('scroll').scrollTop=0;paint()");
        await Run("action('fold-exposureInfo');action('panels')");
        await Wait("$('wall').classList.contains('dense') && $('exposureInfo').offsetHeight===0");
        await Run("action('panels');action('fold-exposureInfo');document.querySelector('[data-cmd=menu-4]').click()");
        await Wait("active('ctxMenu') && !!document.querySelector('#ctxMenu [data-cmd=score]')");
        await Run("""
            cls('ctxMenu','open',false);opt.keys.next='6';
            window.beforeKeys=shots.slice(0,2).map(p=>localStorage.getItem('v2:s'+p.id)).join();
            document.dispatchEvent(new KeyboardEvent('keydown',{key:'6'}));
            """);
        await Wait("current===shots[1] && shots[0].cat===cats[0] && window.beforeKeys===shots.slice(0,2).map(p=>localStorage.getItem('v2:s'+p.id)).join()");
        await Run("opt.scheme='fn';opt.keys.next='Shift+F1';select(shots[0],{});selected.add(shots[1]);document.dispatchEvent(new KeyboardEvent('keydown',{key:'F1',shiftKey:true}))");
        await Wait("current===shots[1] && shots[0].cat===cats[0] && window.beforeKeys===shots.slice(0,2).map(p=>localStorage.getItem('v2:s'+p.id)).join()");
        await Run("delete opt.keys.next;action('settings');action('record-next');document.dispatchEvent(new KeyboardEvent('keydown',{key:'F1',shiftKey:true}))");
        await Wait("record==='next' && !opt.keys.next");
        await Run("action('close');opt.scheme='num';select(shots[0],{});save()");
        await Run("""
            window.origImg=img;window.rawFlags=shots.slice(0,2).map(p=>p.raw);
            shots[0].raw=shots[1].raw=true;opt.embedded=true;
            window.fake={};
            for(const width of [320,2048,3000,4096]){
              const canvas=document.createElement('canvas');canvas.width=width;canvas.height=width/4;
              const ctx=canvas.getContext('2d');ctx.fillStyle='#356699';ctx.fillRect(0,0,width,width/4);
              window.fake[width]=canvas.toDataURL();
            }
            window.emb=320;window.failId='';window.fullCalls=0;window.pair=shots[0].pair;shots[0].pair=null;
            img=(p,k='thumb')=>{
              if(k==='full')window.fullCalls++;
              return k==='thumb'?window.origImg(p,k):k==='full'&&p.id===window.failId?'data:image/png;base64,AA==':
                window.fake[k==='view'?2048:k==='full'?4096:window.emb];
            };
            view('compare');magnify(1.2);magnify(1.8);magnify(2);
            """);
        await Wait("all('.pane').every(el=>el.dataset.detail==='full' && el.firstChild.naturalWidth===4096)");
        await Wait("window.fullCalls===2 && !document.querySelector('.preview-state')");
        await Run("action('fit');action('swap');action('actual')");
        await Wait("pin===shots[1] && all('.pane').every(el=>el.firstChild.naturalWidth===4096)");
        await Run("action('fit');window.failId=shots[0].id;action('swap');action('actual')");
        await Wait("all('.pane')[0].firstChild.naturalWidth===2048 && !!all('.pane')[0].querySelector('.preview-state') && all('.pane')[1].firstChild.naturalWidth===4096");
        await Run("view('loupe');magnify(2)");
        await Wait("all('.pane')[0].firstChild.naturalWidth===4096");
        await Run("view('gallery');select(shots[0],{});view('loupe');magnify(2)");
        await Wait("all('.pane')[0].dataset.detail==='preview' && all('.pane')[0].firstChild.naturalWidth===2048");
        await Run("window.emb=3000;view('gallery');view('loupe');magnify(2)");
        await Wait("all('.pane')[0].dataset.detail==='preview' && all('.pane')[0].firstChild.naturalWidth===3000");
        await Wait("document.querySelector('.preview-state').textContent.includes('内嵌预览')");
        await Run("window.failId='';document.querySelector('.preview-state button').click()");
        await Wait("all('.pane')[0].dataset.detail==='full' && all('.pane')[0].firstChild.naturalWidth===4096 && !document.querySelector('.preview-state')");
        await Run("shots[0].pair=window.pair;img=window.origImg;opt.embedded=false;window.rawFlags.forEach((v,i)=>shots[i].raw=v);view('gallery');select(shots[0],{})");
        await Run("document.querySelector('.g-cell').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));document.querySelector('#ctxMenu [data-cmd=compare]').click();action('actual')");
        await Wait("all('.pane').length===2 && all('.pane').every(el=>el.dataset.detail==='full'&&el.firstChild.naturalWidth>0)");
        await Run("magnify(2)");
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
        await Run("action('color-1');action('rate5');action('analyze')");
        await Wait("analysis?.type==='analysis' && analysis.groups.length>0 && shots[0].color===1 && shots[0].stars===5");
        await Wait("analysis.groups.some(g=>g.ids.includes(shots[2].id)&&g.ids.includes(shots[3].id)) && current.cat==='old10'");
        await Wait("shots.every(p=>!p.q && !p.eye) && !job");
        await Run("action('score')");
        await Wait("!job && shots.filter(p=>p.q).length===1 && !!current.q");
        await Run("window.beforeEye=JSON.stringify(analysis);action('eyes')");
        await Wait("!job && shots.filter(p=>p.eye).length===1 && current.eye.checkedFaces===0");
        await Wait("JSON.stringify(analysis)===window.beforeEye && current.cat==='old10' && current.stars===5");
        await Run("action('eyeAll')");
        await Wait("!job && shots.every(p=>p.eye && p.eye.suspects.length===0)");
        await Run("shots[1].eye={checkedFaces:1,uncertain:0,suspects:[[.6,.4]]};action('eyeOnly')");
        await Wait("visible.length===1 && current===shots[1]");
        await Run("action('face-0')");
        await Wait("mode==='loupe' && zoom===5 && cx===.6 && cy===.4");
        await Run("action('gallery');action('clearEyes');action('ai-0');window.expected=visible.length;action('scoreGroup')");
        await Wait("!job && visible.length===window.expected && visible.every(p=>p.q) && shots.filter(p=>p.q).length<=visible.length+1 && visible[0].ai!==''");
        await Run("action('allAI');$('sortBy').value='low';$('sortBy').onchange({target:$('sortBy')})");
        await Wait("!visible.at(-1).q && visible.every((p,i)=>!i||!p.q||visible[i-1].q.score<=p.q.score)");
        await Run("action('scoreAll')");
        await Wait("!job && shots.every(p=>p.q)");
        await Run("$('sortBy').value='high';$('sortBy').onchange({target:$('sortBy')})");
        await Wait("shots.every(p=>!p.eye)&&visible.every((p,i)=>!i||visible[i-1].q.score>=p.q.score)");
        await Run("action('updates')");
        await Wait("document.querySelector('.release')?.textContent.includes('选择下载目录')");
        await Run("checkUpdates('info')");
        await Wait("!!update.version && document.querySelector('.release').textContent.includes(update.version)");
        await Snap("update");
        await Run("action('close');action('ai-0')");
        await Wait("visible.length>=2 && visible.some(p=>p.ai)");
        await Snap("ai");
        await Run("action('topThree')");
        await Wait("visible.length<=3 && visible.every(p=>p.rank<=3)");
        await Run("action('topPair')");
        await Wait("mode==='compare' && pin.rank===1 && current.rank===2");
        await Run("view('gallery');action('allAI');action('clearScores');select(shots[2],{});action('score');action('pauseAI')");
        await Wait("job?.paused===true || !job");
        await Run("if(job)action('pauseAI')");
        await Wait("!job && shots.filter(p=>p.q).length===1 && current===shots[2]");
        await Run("action('analyzeSelected')");
        await Wait("!job && analysis.groups.length>0");
        await Run("select(shots[3],{ctrlKey:true});action('analyzeSelected')");
        await Wait("!job && analysis.groups.length===1 && analysis.groups[0].ids.length===2");
        await Run("action('analysisCache')");
        await Wait("$('toast').textContent.includes('已清理本机分析缓存')");
        await Run("action('option-ai');action('close')");
        await Wait("!opt.ai && !analysis && visible.length===18");
        await Run("action('option-ai');action('close')");
        await LoadFolder(Path.Combine(root,"decode"));
        await Wait("shots.length===4 && !loading && !!current");
        await Run("select(shots[0],{});action('score')");
        await Wait("!job && current.q?.embedded && $('qualityInfo').textContent.includes('内嵌预览估分')");
        await Run("view('loupe');magnify(2)");
        await Wait("all('.pane')[0].dataset.detail==='preview' && all('.pane')[0].firstChild.naturalWidth===576 && !!document.querySelector('.preview-state button')");
        await Run("view('gallery');select(shots[1],{});action('score')");
        await Wait("!job && current.q?.paired && $('qualityInfo').textContent.includes('配对 JPEG')");
        await Run("view('loupe');magnify(2)");
        await Wait("all('.pane')[0].dataset.detail==='preview' && document.querySelector('.preview-state').textContent.includes('配对 JPEG')");
        await Run("view('gallery');select(shots[2],{});action('score')");
        await Wait("!job && !current.q && !!current.scoreError && $('qualityInfo').textContent.includes('重新评分')");
        await Run("select(shots[3],{});view('loupe');magnify(2)");
        await Wait("document.querySelector('.pane').dataset.detail==='full' && !document.querySelector('.preview-state')");
        await Run("view('gallery');action('option-ai');action('close')");
        // Optional local camera test. Never take screenshots or write to the input folder.
        if(Environment.GetEnvironmentVariable("PHOTOCULL_TEST_NEF") is {} path){
            var file=new FileInfo(path);
            var sample=new Shot(Catalog.Key(Catalog.Identity(file)),file,null,null,false);
            var sibling=new Shot(Catalog.Key("second"+sample.Id),file,null,null,false);
            var decoded=Raw.ReadHe(path,default);
            var width=decoded.PixelWidth;
            var height=decoded.PixelHeight;
            Checks.Check(width>=4000&&height>=3000,"Full sensor pixels from HE decoder");
            await Run("action('option-ai');action('close')");
            shots.Clear();
            shots[sample.Id]=sample;shots[sibling.Id]=sibling;
            Send(new {type="reset",folder="HE",key="local-camera-check"});
            Send(new {type="add",items=new[]{sample.Summary,sibling.Summary}});
            Send(new {type="indexed"});Send(new {type="ready"});
            await Wait("shots.length===2 && !!current && !loading");
            await Run("view('loupe');magnify(2)");
            await Wait($"all('.pane').length===1 && all('.pane')[0].dataset.detail==='full' && all('.pane img')[0].naturalWidth==={width} && all('.pane img')[0].naturalHeight==={height} && !nearlyBlank(all('.pane img')[0]) && !document.querySelector('.preview-state')");
            await Run("view('compare');magnify(2)");
            await Wait($"all('.pane').length===2 && all('.pane').every(el=>el.dataset.detail==='full' && el.firstChild.naturalWidth==={width} && !nearlyBlank(el.firstChild)) && !document.querySelector('.preview-state')");
            await Run("view('gallery');action('score')");
            await Wait("!job && !!current.q && !current.q.paired && !current.q.embedded && !current.scoreError");
            await Run("action('option-ai');action('close')");
        }
        var showcase=Path.Combine(dir,"showcase");
        if(Directory.Exists(showcase)){
            await Run("action('option-ai');action('close');opt.theme='dark';attr=false;order='name'");
            await LoadFolder(showcase);
            await Wait("!loading && !!current");
            await Run("""
                cats=['飞行','栖息','环境','特写','待复看'];
                shots.forEach((p,i)=>change(p,{cat:cats[i%5],stars:3+i%3}));select(shots[1],{});action('scoreAll');
                """);
            await Wait("!job && shots.every(p=>p.q)");
            await Task.Delay(2600);
            await Snap("gallery");
            await Run("action('panels')");
            await Snap("compact");
        }
    }
}
