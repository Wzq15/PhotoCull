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
        foreach(string invalid in new[]{"rdf:about='other' xmp:Rating='4'","xmp:Rating='9'","rdf:nodeID='other' xmp:Rating='1'"}) {
            string xml=$"<rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description xmlns:xmp='{Catalog.Xmp}' {invalid}/></rdf:RDF>";
            File.WriteAllText(side,xml);
            var meta=Catalog.ReadInfo(photo);
            Check(meta.ContainsKey("error")&&!meta.ContainsKey("side"),"invalid sidecar read");
            bool blocked=false;
            try { Transfer.One(new(photo,"",3),output,false); } catch(InvalidDataException) { blocked=true; }
            Check(blocked&&(!Directory.Exists(output)||!Directory.EnumerateFiles(output).Any())&&File.ReadAllText(side)==xml,"unsafe merge blocked");
        }
        // Issue #24 regression: non-xmpmeta wrapper, duplicate rdf:RDF, and xmp:Rating element with extra attributes.
        string[] issue24Cases=[
            $"<other><rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description xmlns:xmp='{Catalog.Xmp}' xmp:Rating='5'/></rdf:RDF></other>",
            $"<x:xmpmeta xmlns:x='adobe:ns:meta/'><rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description xmlns:xmp='{Catalog.Xmp}' xmp:Rating='5'/></rdf:RDF><rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description/></rdf:RDF></x:xmpmeta>",
            $"<rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description xmlns:xmp='{Catalog.Xmp}'><xmp:Rating rdf:resource='http://example.invalid/r'>5</xmp:Rating></rdf:Description></rdf:RDF>"
        ];
        for(int idx=0;idx<issue24Cases.Length;idx++){
            File.WriteAllText(side,issue24Cases[idx]);
            var meta=Catalog.ReadInfo(photo);
            Check(meta.ContainsKey("error")&&!meta.ContainsKey("side"),"issue24 invalid sidecar read #"+(idx+1));
            bool blocked=false;
            try { Transfer.One(new(photo,"",2),output,false); } catch(InvalidDataException) { blocked=true; }
            Check(blocked&&(!Directory.Exists(output)||!Directory.EnumerateFiles(output).Any())&&File.ReadAllText(side)==issue24Cases[idx],"issue24 invalid sidecar export blocked #"+(idx+1));
        }
        // Valid xmpmeta + simple element rating + unrated sidecar must work identically on read & export.
        File.WriteAllText(side,$"<x:xmpmeta xmlns:x='adobe:ns:meta/'><rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description xmlns:xmp='{Catalog.Xmp}'><xmp:Rating>4</xmp:Rating></rdf:Description></rdf:RDF></x:xmpmeta>");
        Check(Catalog.ReadInfo(photo)["side"]=="4","valid xmpmeta element rating");
        File.WriteAllText(side,"<x:xmpmeta xmlns:x='adobe:ns:meta/'><rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description/></rdf:RDF></x:xmpmeta>");
        var unratedMeta=Catalog.ReadInfo(photo);
        Check(!unratedMeta.ContainsKey("error")&&!unratedMeta.ContainsKey("side"),"valid unrated xmpmeta");
        File.WriteAllText(side,File.ReadAllText(original.Sidecar!).Replace("Rating=\"3\"","Rating=\"0\""));
        Check(Catalog.ReadInfo(photo)["side"]=="0","explicit zero rating");

        // Recursive subfolder scanning & cross-folder same-stem non-pairing test.
        string nested=Path.Combine(dir,"nested-tree");
        Directory.CreateDirectory(Path.Combine(nested,"A","a"));
        Directory.CreateDirectory(Path.Combine(nested,"B","b"));
        File.Copy(original.Primary.FullName,Path.Combine(nested,"A","a","same.dng"));
        File.Copy(original.Partner!.FullName,Path.Combine(nested,"B","b","same.jpg"));
        Check(!Catalog.Scan(nested,default,false).Any(),"non-recursive empty root");
        var recShots=Catalog.Scan(nested,default,true).ToArray();
        Check(recShots.Length==2&&recShots.All(x=>x.Partner==null)&&recShots[0].RelDir=="A/a"&&recShots[1].RelDir=="B/b","recursive subfolder scan isolates same-stem across folders");
        // Cross-folder identical image isolation + folder-scoped similarity grouping test.
        string crossDir=Path.Combine(dir,"cross-folder-ai");
        Directory.CreateDirectory(Path.Combine(crossDir,"A"));
        Directory.CreateDirectory(Path.Combine(crossDir,"B"));
        File.Copy(original.Partner!.FullName,Path.Combine(crossDir,"A","dup1.jpg"));
        File.Copy(original.Partner!.FullName,Path.Combine(crossDir,"A","dup2.jpg"));
        File.Copy(original.Partner!.FullName,Path.Combine(crossDir,"B","dup3.jpg"));
        var crossShots=Catalog.Scan(crossDir,default,true).ToArray();
        var crossGroup=AnalyzeShots(crossShots,"analyze","cpu",true).job;
        Check(crossGroup.groups.Length==1&&crossGroup.groups[0].ids.Length==2,"similarity grouping isolates subfolder boundaries");
        // Lowering Pictures.Limit immediately trims cache safely.
        Pictures.Limit=48;
        Pictures.ClearRecent();
        Pictures.Limit=96;
        Check(Pictures.Limit==96,"cache limit immediate trim");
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
            var fullRawBmp=Raw.Read(s.Primary.FullName,0);
            var fullRawLuma=Raw.MeasureBitmapLuma(fullRawBmp);
            Check(fullRawBmp.PixelWidth==960&&fullRawLuma.P50>=0.05,"calibrated RAW decode not exposure-crushed");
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

            // BUG 03 regression: same-stem RAW and JPEG from different source folders must never pair or share XMP on export.
            var b03Root=Path.Combine(dir,"bug03");
            var b03A=Directory.CreateDirectory(Path.Combine(b03Root,"subA")).FullName;
            var b03B=Directory.CreateDirectory(Path.Combine(b03Root,"subB")).FullName;
            File.Copy(s.Primary.FullName,Path.Combine(b03A,"same01.dng"),true);
            File.Copy(s.Partner!.FullName,Path.Combine(b03B,"same01.jpg"),true);
            var b03Shots=Catalog.Scan(b03Root,default,true).ToArray();
            var b03Raw=b03Shots.Single(x=>Catalog.IsRaw(x.Primary));
            var b03Jpg=b03Shots.Single(x=>Catalog.IsJpeg(x.Primary));
            Check(b03Shots.Length==2&&b03Raw.Partner==null&&b03Jpg.Partner==null,"bug03 distinct source folders stay unpaired");
            var b03Out=Path.Combine(dir,"bug03-out");
            Transfer.One(new(b03Raw,"合并",5),b03Out,false);
            refused=false;
            try { Transfer.One(new(b03Jpg,"合并",null),b03Out,false); } catch(IOException) { refused=true; }
            Check(refused&&!File.Exists(Path.Combine(b03Out,"合并","same01.jpg")),"bug03 block cross-folder JPEG colliding with exported RAW");
            Transfer.One(new(b03Jpg,"无旁车",null),b03Out,false);
            refused=false;
            try { Transfer.One(new(b03Raw,"无旁车",4),b03Out,false); } catch(IOException) { refused=true; }
            Check(refused&&!File.Exists(Path.Combine(b03Out,"无旁车","same01.dng"))&&!File.Exists(Path.Combine(b03Out,"无旁车","same01.xmp")),"bug03 block cross-folder RAW+XMP colliding with exported JPEG");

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
            var autoScore=AnalyzeShots([shots[0]],"score","auto",refresh:true);
            Check(autoScore.job.skipped==0&&autoScore.scores.ContainsKey(shots[0].Id),"auto GPU/CPU fallback score ("+autoScore.job.device+")");
            var autoEye=AnalyzeShots([shots[0]],"eyes","auto",refresh:true);
            Check(autoEye.job.skipped==0&&autoEye.results.ContainsKey(shots[0].Id),"auto GPU/CPU fallback eyes ("+autoEye.job.device+")");
            Check(EyeCheck.Closed(.11,.13)==true&&EyeCheck.Closed(.30,.32)==false&&EyeCheck.Closed(.12,.24)==null,"blink versus wink");
            var noFace=AnalyzeShots([shots[0]],"eyes");
            Check(noFace.results[shots[0].Id].checkedFaces==0,"no face not interpreted as eyes open");

            // BUG 06 regression: forced eye re-check failure must invalidate stale disk cache so subsequent non-refresh check does not reuse expired results.
            var b06Dir=Directory.CreateDirectory(Path.Combine(dir,"bug06")).FullName;
            var b06File=Path.Combine(b06Dir,"eye_target.jpg");
            File.Copy(shots[1].Primary.FullName,b06File,true);
            var b06Shot=Catalog.Scan(b06Dir,default).Single();
            var b06Ok=AnalyzeShots([b06Shot],"eyes","cpu",refresh:true);
            Check(b06Ok.job.skipped==0&&b06Ok.results.ContainsKey(b06Shot.Id),"bug06 initial eye check cached");
            Check(AnalyzeShots([b06Shot],"eyes","cpu",refresh:false).job.reused==1,"bug06 eye disk cache hit before failure");
            File.WriteAllBytes(b06File,System.Text.Encoding.ASCII.GetBytes("corrupted-image-payload"));
            var b06Fail=AnalyzeShots([b06Shot],"eyes","cpu",refresh:true);
            Check(b06Fail.job.skipped==1&&b06Fail.job.failures.ContainsKey(b06Shot.Id),"bug06 forced eye re-check reports failure");
            var b06After=AnalyzeShots([b06Shot],"eyes","cpu",refresh:false);
            Check(b06After.job.reused==0&&b06After.job.skipped==1&&!b06After.results.ContainsKey(b06Shot.Id),"bug06 stale eye disk cache invalidated after forced re-check failure");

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
            if(Environment.GetEnvironmentVariable("PHOTOCULL_TEST_RAW_DIR") is {} rawDir && Directory.Exists(rawDir)){
                var raws=Catalog.Scan(rawDir,default,true).Where(x=>Catalog.IsRaw(x.Primary)).ToArray();
                Check(raws.Length>=5,"multi-brand RAW corpus discovered ("+raws.Length+")");
                foreach(var r in raws){
                    var meta=Catalog.ReadInfo(r);
                    Check(meta.ContainsKey("camera")||meta.ContainsKey("width"),"RAW metadata "+r.Primary.Name);
                    var fullBmp=Raw.Read(r.Primary.FullName,0);
                    Check(Math.Max(fullBmp.PixelWidth,fullBmp.PixelHeight)>=3000,"RAW full sensor "+r.Primary.Name+" "+fullBmp.PixelWidth+"x"+fullBmp.PixelHeight);
                    try {
                        var embBmp=Raw.Read(r.Primary.FullName,-1);
                        var embL=Raw.MeasureBitmapLuma(embBmp);
                        var fullL=Raw.MeasureBitmapLuma(fullBmp);
                        double ev=Math.Log2(Math.Max(fullL.P50,1e-4)/Math.Max(embL.P50,1e-4));
                        Check(Math.Abs(ev)<=0.65,$"RAW exposure match {r.Primary.Name} ({ev:+0.00;-0.00} EV)");
                    } catch(InvalidDataException) {
                        var fullL=Raw.MeasureBitmapLuma(fullBmp);
                        Check(fullL.P50>=0.02,$"RAW fallback exposure {r.Primary.Name} (linP50={fullL.P50:0.000})");
                    }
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
        await Run("$('nameInput').value='鸟类 / 飞行';action('saveCat');for(let i=2;i<=11;i++){action('addCat');$('nameInput').value='分类 '+i;action('saveCat')}");
        await Wait("cats.length===11 && catColors[0]===autoColors[3] && !active('modalBg') && exportFolders().get(cats[0])==='鸟类 _ 飞行' && exportFolders().get(cats[10])==='分类 11'");
        // Remove the 11th category to keep subsequent 10-category checks clean while verifying unlimited categories work.
        await Run("action('edit-10');action('removeCat')");
        await Wait("cats.length===10");
        // Verify two-stage Pick/Reject culling + waterfall layout toggle.
        await Run("select(shots[0],{});action('pick');action('markFilter-pick')");
        await Wait("visible.length===1 && current.mark==='pick'");
        await Run("action('markFilter-all');action('reject');action('markFilter-reject')");
        await Wait("visible.length===1 && current.mark==='reject'");
        await Run("action('unmark');action('markFilter-all');action('layout-waterfall')");
        await Wait("$('wall').classList.contains('waterfall')");
        await Run("action('layout-grid')");
        await Wait("!$('wall').classList.contains('waterfall')");
        // Verify Fusion Survey (N) multi-photo elimination mode & Scheme C inline filter pills.
        await Run("select(shots[0],{});select(shots[2],{shiftKey:true});action('survey')");
        await Wait("mode==='survey' && all('.sv-card').length===3");
        await Run("document.querySelector('.sv-remove').click()");
        await Wait("mode==='survey' && all('.sv-card').length===2");
        // Verify upgraded sort direction toggle, file-size sort, and RAW/pair format filter.
        await Run("view('gallery');action('format-pair')");
        await Wait("visible.length===1 && !!visible[0].pair && activeFilterCount()===1");
        await Run("action('format-raw')");
        await Wait("visible.length===1 && visible[0].raw");
        await Run("action('resetFilters');$('sortBy').value='size';$('sortBy').onchange({target:$('sortBy')})");
        await Wait("visible[0].bytes>=visible.at(-1).bytes");
        await Run("action('sortDir')");
        await Wait("visible[0].bytes<=visible.at(-1).bytes");
        await Run("$('sortBy').value='name';$('sortBy').onchange({target:$('sortBy')});select(shots[0],{})");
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
        await Wait("active('ctxMenu') && !!document.querySelector('#ctxMenu [data-cmd=score]') && document.querySelector('[data-cmd=menu-4]').classList.contains('menu-open')");
        await Run("$('btnSortMenu').click()");
        await Wait("active('ctxMenu') && $('btnSortMenu').classList.contains('menu-open') && !!document.querySelector('#ctxMenu [data-cmd=setSort-stars]')");
        await Run("document.querySelector('#ctxMenu [data-cmd=setSort-stars]').click()");
        await Wait("!active('ctxMenu') && order==='stars' && $('sortLabel').textContent==='按星级' && $('sortBy').value==='stars'");
        await Run("$('btnSortMenu').click();document.querySelector('#ctxMenu [data-cmd=setSort-name]').click()");
        await Wait("order==='name' && $('sortLabel').textContent==='按名称'");
        await Run("action('export')");
        await Wait("active('modalBg') && !!$('btnScopeMenu')");
        await Run("$('btnScopeMenu').click()");
        await Wait("active('ctxMenu') && !!document.querySelector('#ctxMenu [data-cmd=setScope-0]')");
        await Run("document.querySelector('#ctxMenu [data-cmd=setScope-0]').click()");
        await Wait("!active('ctxMenu') && active('modalBg')");
        await Run("action('close')");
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
        await Run("action('promote');view('gallery');document.querySelector('.g-cell').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));window.heroMid={fly:!!document.querySelector('.hero-fly'),hidden:document.querySelector('.pane[data-slot=\"cand\"]')?.classList.contains('hero-hidden')&&getComputedStyle(document.querySelector('.pane[data-slot=\"cand\"] img')).visibility==='hidden'};");
        await Wait("window.heroMid.fly && window.heroMid.hidden");
        await Wait("mode==='loupe' && !document.querySelector('.hero-fly') && !document.querySelector('.pane[data-slot=\"cand\"]').classList.contains('hero-hidden') && getComputedStyle(document.querySelector('.pane[data-slot=\"cand\"] img')).visibility==='visible' && !!document.querySelector('.pane img')?.naturalWidth");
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
        // Issue #25 regression: explicit sort inside similar group overrides default technical-score order,
        // while topThree & topPair still pick by technical score.
        await Run("""
            window.s25=shots.slice(0,3);
            window.s25Orig=window.s25.map(p=>({q:p.q,stars:p.stars,date:p.info.date}));
            window.s25[0].q={score:78,natural:80,detail:76,exposure:80,noise:80,subject:false,paired:false};
            window.s25[1].q={score:97,natural:95,detail:98,exposure:96,noise:95,subject:false,paired:false};
            window.s25[2].q={score:87,natural:85,detail:88,exposure:86,noise:88,subject:false,paired:false};
            window.s25[0].stars=5;window.s25[1].stars=1;window.s25[2].stars=2;
            window.s25[0].info.date='2026:01:02 10:00:00';window.s25[1].info.date='2026:01:03 10:00:00';window.s25[2].info.date='2026:01:01 10:00:00';
            analysis={groups:[{ids:window.s25.map(p=>p.id)}],device:'CPU',skipped:0};
            rankGroups();action('ai-0');
            """);
        await Wait("visible.map(p=>p.id).join(',')===[window.s25[1],window.s25[2],window.s25[0]].map(p=>p.id).join(',')");
        await Run("$('sortBy').value='name';$('sortBy').onchange({target:$('sortBy')})");
        await Wait("visible.map(p=>p.id).join(',')===[window.s25[0],window.s25[1],window.s25[2]].map(p=>p.id).join(',')");
        await Run("$('sortBy').value='stars';$('sortBy').onchange({target:$('sortBy')})");
        await Wait("visible.map(p=>p.id).join(',')===[window.s25[0],window.s25[2],window.s25[1]].map(p=>p.id).join(',')");
        await Run("$('sortBy').value='date';$('sortBy').onchange({target:$('sortBy')})");
        await Wait("visible.map(p=>p.id).join(',')===[window.s25[2],window.s25[0],window.s25[1]].map(p=>p.id).join(',')");
        await Run("action('topPair')");
        await Wait("mode==='compare' && pin.id===window.s25[1].id && current.id===window.s25[2].id");
        // BUG 05 regression: entering similar group with gallery sortDir=-1 still defaults high->low, manual flip works,
        // and topPair always puts highest-scoring photo on the left (pin).
        // BUG 11: a group starts with its own order in the toolbar AND the menu.
        await Run("view('gallery');action('allAI');action('setSort-name');action('sortDir');action('ai-0');$('btnSortMenu').click()");
        await Wait("$('sortBy').value==='high' && !$('btnSortDir').classList.contains('flipped') && !!document.querySelector('#ctxMenu .active[data-cmd=setSort-high]') && $('ctxMenu').querySelector('.ctx-title').textContent.includes('默认方向')");
        await Run("closeMenu()");
        await Wait("visible.map(p=>p.id).join(',')===[window.s25[1],window.s25[2],window.s25[0]].map(p=>p.id).join(',')");
        await Run("action('sortDir')");
        await Wait("visible.map(p=>p.id).join(',')===[window.s25[0],window.s25[2],window.s25[1]].map(p=>p.id).join(',')");
        await Run("action('topPair')");
        await Wait("mode==='compare' && pin.id===window.s25[1].id && current.id===window.s25[2].id");
        await Run("view('gallery');action('allAI');$('sortBy').value='name';$('sortBy').onchange({target:$('sortBy')});window.s25.forEach((p,i)=>{p.q=window.s25Orig[i].q;p.stars=window.s25Orig[i].stars;p.info.date=window.s25Orig[i].date});action('clearGroups')");

        // BUG 01 regression: rejected status overrides category in keep/unmarked stats and default export.
        await Run("""
            action('resetFilters');
            shots.forEach(p=>change(p,{cat:'',mark:''}));
            cats=['保留类','待删类'];catColors=autoColors.slice(0,10);save();render();
            select(shots[0],{});action('cat-0');action('reject');
            """);
        await Wait("!isKept(shots[0]) && !classified(shots[0]) && isRejected(shots[0]) && (shots.length-shots.filter(isKept).length-shots.filter(isRejected).length)===shots.length-1");
        await Run("select(shots[1],{});action('pick');action('export')");
        await Wait("active('modalBg') && $('scope').scopes[0][0]==='已保留 / 已分类' && !$('scope').scopes[0][1].includes(shots[0]) && $('scope').scopes[0][1].includes(shots[1])");
        await Run("action('close');select(shots[0],{});action('unmark')");
        await Wait("isKept(shots[0]) && shots[0].cat==='保留类'");

        // BUG 07 regression: batch deleting a category scrubs undo stack so Ctrl+Z never resurrects deleted categories.
        await Run("""
            select(shots[0],{});action('cat-1');action('cat-0');
            action('batchCats');
            $('bulkCatsInput').value='保留类';
            action('saveBatchCats');
            """);
        await Wait("cats.length===1 && cats[0]==='保留类' && shots[0].cat==='保留类'");
        await Run("action('undo')");
        await Wait("shots[0].cat==='' && !cats.includes('待删类')");

        // BUG 02 regression: category, stars and color stay consistent across parent folder and direct child folder entry.
        var b02Parent=Path.Combine(dir,"bug02");
        var b02Child=Directory.CreateDirectory(Path.Combine(b02Parent,"sub")).FullName;
        File.Copy(Path.Combine(subset,"frame01.jpg"),Path.Combine(b02Child,"b02_1.jpg"),true);
        File.Copy(Path.Combine(subset,"frame02.jpg"),Path.Combine(b02Child,"b02_2.jpg"),true);
        await LoadFolder(b02Parent);
        await Wait("shots.length===2 && !loading && indexed");
        await Run("cats=['跨目录类'];catColors=['#50bfca',...autoColors.slice(1)];save();select(shots[0],{});action('cat-0');action('color-2')");
        await Wait("shots[0].cat==='跨目录类' && shots[0].color===2");
        await LoadFolder(b02Child);
        await Wait("shots.length===2 && !loading && indexed && shots[0].cat==='跨目录类' && cats.includes('跨目录类') && shots[0].color===2");
        await Run("select(shots[0],{});action('rate5')");
        await Wait("shots[0].stars===5 && shots[0].cat==='跨目录类'");
        // BUG 10: the parent folder already has a saved palette. Its stale copy must not win.
        await Wait("painted(shots[0])==='#50bfca'");
        await Run("action('edit-0');document.querySelectorAll('input[name=catColor]')[3].click();action('saveCat')");
        await Wait("painted(shots[0])===autoColors[3]");
        await LoadFolder(b02Parent);
        await Wait("shots.length===2 && !loading && indexed && shots[0].cat==='跨目录类' && shots[0].stars===5 && shots[0].color===2");

        await Wait("painted(shots[0])===autoColors[3] && read('v2:catColors')['跨目录类']===autoColors[3]");
        await Run("action('edit-0');document.querySelectorAll('input[name=catColor]')[1].click();action('saveCat')");
        await LoadFolder(b02Child);
        await Wait("!loading && indexed && painted(shots[0])===autoColors[1] && shots[0].color===2 && shots[0].stars===5");

        // BUG 04 regression: cross-folder Shift range selection and arrow navigation strictly follow on-screen gallery section order.
        var b04Root=Path.Combine(dir,"bug04");
        var b04A=Directory.CreateDirectory(Path.Combine(b04Root,"A")).FullName;
        var b04B=Directory.CreateDirectory(Path.Combine(b04Root,"B")).FullName;
        File.Copy(Path.Combine(subset,"frame01.jpg"),Path.Combine(b04A,"a1.jpg"),true);
        File.Copy(Path.Combine(subset,"frame02.jpg"),Path.Combine(b04A,"a2.jpg"),true);
        File.Copy(Path.Combine(subset,"frame03.jpg"),Path.Combine(b04B,"b1.jpg"),true);
        File.Copy(Path.Combine(subset,"frame04.jpg"),Path.Combine(b04B,"b2.jpg"),true);
        await LoadFolder(b04Root);
        await Wait("shots.length===4 && !loading && indexed");
        await Run("""
            window.b4={
              a1:shots.find(p=>p.name==='a1.jpg'),
              a2:shots.find(p=>p.name==='a2.jpg'),
              b1:shots.find(p=>p.name==='b1.jpg'),
              b2:shots.find(p=>p.name==='b2.jpg')
            };
            window.b4.a1.q={score:96,natural:96,detail:96,exposure:96,noise:96,subject:false,paired:false};
            window.b4.b1.q={score:90,natural:90,detail:90,exposure:90,noise:90,subject:false,paired:false};
            window.b4.a2.q={score:82,natural:82,detail:82,exposure:82,noise:82,subject:false,paired:false};
            window.b4.b2.q={score:74,natural:74,detail:74,exposure:74,noise:74,subject:false,paired:false};
            action('setSort-high');
            """);
        await Wait("visible.map(p=>p.name).join(',')==='a1.jpg,a2.jpg,b1.jpg,b2.jpg'");
        await Run("select(window.b4.a1,{});select(window.b4.a2,{shiftKey:true})");
        await Wait("selected.size===2 && selected.has(window.b4.a1) && selected.has(window.b4.a2) && !selected.has(window.b4.b1)");
        await Run("select(window.b4.a1,{});action('next')");
        await Wait("current===window.b4.a2");

        // BUG 08: advancing across a folded section must never mark a hidden card.
        var b08C=Directory.CreateDirectory(Path.Combine(b04Root,"C")).FullName;
        File.Copy(Path.Combine(subset,"frame05.jpg"),Path.Combine(b08C,"c1.jpg"),true);
        await LoadFolder(b04Root);
        await Wait("!loading && indexed && shots.length===5 && all('[data-secfold]').length===3");
        await Run("""
            window.foldDir=d=>document.querySelector('[data-secfold="'+d+'"]').click();
            shots.forEach(p=>change(p,{stars:p.folder==='B'?3:1,cat:'',mark:''}));
            action('setSort-name');select(shots[1],{});window.foldDir('B');action('reject',{shiftKey:true});
            """);
        await Wait("current.name==='c1.jpg' && selected.size===1 && selected.has(current) && positions.length===3");
        await Run("action('pick');action('export')");
        await Wait("shots.filter(p=>p.folder==='B').every(p=>!p.mark) && $('scope').scopes[0][1].map(p=>p.name).join()==='c1.jpg'");
        await Run("action('close');action('prev')");
        await Wait("current.name==='a2.jpg'");

        // BUG 09: the single-section layout has no headers. Its displayed cards are selectable.
        await Run("action('exact-3');action('selectAll')");
        await Wait("positions.length===2 && selected.size===2 && positions.every(x=>selected.has(x.p)&&x.p.folder==='B')");
        await Run("action('exact-3');window.foldDir('A');window.foldDir('C');action('next');action('selectAll');action('pick')");
        await Wait("!current && !selected.size && !positions.length && all('[data-secfold]').length===3 && shots.filter(isKept).length===1");
        await Run("window.foldDir('B');action('selectAll')");
        await Wait("current.folder==='B' && selected.size===2 && positions.length===2");

        // Reload subset before Issue #26 regression so shots[0..1] match original expectations.
        await LoadFolder(subset);
        await Wait("shots.length===18 && !loading");

        // Issue #26 regression: failed eye re-check clears stale suspect result on target only and shows error.
        await Run("""
            shots[0].eye={checkedFaces:1,uncertain:0,suspects:[[.5,.5]]};
            shots[1].eye={checkedFaces:1,uncertain:0,suspects:[[.4,.4]]};
            select(shots[0],{});
            job={kind:'eyes',count:0,total:1,ids:[shots[0].id],targets:new Set([shots[0].id]),doneIds:new Set(),refresh:true,run:++runId,paused:false};
            const failEv=new MessageEvent('message',{data:{type:'analysis',run:job.run,kind:'eyes',groups:[],skipped:1,device:'CPU',reused:0,recoveries:0,uncached:0,failures:{[shots[0].id]:'图片无法解码或尺寸过小'}}});
            chrome.webview.dispatchEvent(failEv);
            """);
        await Wait("!shots[0].eye && shots[0].eyeError==='图片无法解码或尺寸过小' && !!shots[1].eye && $('eyeInfo').textContent.includes('图片无法解码或尺寸过小') && $('eyeInfo').textContent.includes('重新检查')");
        await Run("action('eyeOnly')");
        await Wait("visible.length===1 && visible[0].id===shots[1].id");
        await Run("action('clearEyes');action('resetFilters')");

        // Recursive auto-subfolder folder tree UI + folder-scoped similarity check.
        await LoadFolder(Path.Combine(dir,"nested-tree"));
        await Wait("shots.length===2 && subfoldersOn && all('.folder-sec-head').length===2 && all('#folderList .ftree-btn').length>=3");
        await Run("action('folder-A')");
        await Wait("visible.length===1 && visible[0].folder==='A/a'");
        await Run("action('folder-')");
        await Wait("visible.length===2");
        await LoadFolder(Path.Combine(dir,"cross-folder-ai"));
        await Wait("shots.length===3 && subfoldersOn && all('.folder-sec-head').length===2");
        await Run("action('folder-A');action('analyzeFolder')");
        await Wait("!job && analysis?.scope==='A' && analysis.groups.length===1 && analysis.groups[0].ids.length===2");
        await Run("action('folder-')");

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
