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
        var loading=LoadFolder(root);
        await Wait("shots.length===1021 && !!document.querySelector('.g-cell img')?.naturalWidth");
        await loading;
        await Wait("!!current.hist && !loading");
        await Wait("all('.star-btn.on').length===3 && conflict(current)");
        await Run("action('memory-48');action('close')");
        await Task.Delay(200);
        Checks.Check(Pictures.Limit==48,"WebView2 host bridge");
        await Run("action('origin-camera');action('min-5')");
        await Wait("visible.length===0");
        await Run("action('resetFilters');$('scroll').scrollTop=60000;paint()");
        await Wait("all('.g-cell').length<100 && all('.g-cell').some(el=>el.firstChild.naturalWidth>0)");
        await Run("$('scroll').scrollTop=0;paint()");
        await Snap("wall");
        await Run("select(shots[3],{shiftKey:true});action('pick');action('rate5')");
        await Wait("shots.slice(0,4).every(p=>p.stars===5 && p.mark==='pick')");
        await Run("action('undo');action('undo');action('toggle');action('cats');$('names').value='开场\\n谢幕';action('replace');action('cat-0')");
        await Wait("white && current.mark==='clear' && state(current)==='pick' && current.stars==null");
        await Run("view('compare');magnify(2)");
        await Wait("all('.pane img').length===2 && all('.pane img').every(el=>el.naturalWidth>0)");
        await Snap("compare");
        await Run("action('promote');view('loupe');magnify(2)");
        await Wait("!!document.querySelector('.minimap.visible')");
        await Snap("loupe");
        await Run("view('gallery');select(shots[8],{});select(shots[11],{shiftKey:true});view('survey')");
        await Wait("all('.tile').length===4");
        await Run("view('gallery');select(shots[8],{});action('rate3');action('settings')");
        await Snap("settings");
        await Run("action('close')");
        await Run("action('theme');action('settings');action('record-pick');document.dispatchEvent(new KeyboardEvent('keydown',{key:'A'}));action('close');document.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}))");
        await Wait("current.mark==='pick' && document.documentElement.dataset.theme==='light'");
        await Run("action('undo');action('full')");
        await Task.Delay(350);
        Checks.Check(full,"fullscreen");
        await Run("action('full')");
        await LoadFolder(root);
        await Wait("current===shots[8] && current.stars===3 && white && cats.length===2");
    }
}
