using System.Collections.Concurrent;
using System.Windows;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;

namespace PhotoCull;

internal sealed partial class Studio : Window
{
    readonly WebView2 web=new();
    readonly ConcurrentDictionary<string,Shot> shots=new();
    CancellationTokenSource scope=new();
    string root="";
    bool busy,full;
    bool rawWarning;
    WindowState previous;
    const string Origin="https://photocull.invalid/";
    CoreWebView2 Core=>web.CoreWebView2;
    long cacheLimit=1024L*1024*1024;

    [STAThread]
    public static int Main(string[] args)
    {
        if(args is ["--analysis-worker",var kind,var device])return InferenceWorker.Run(kind,device);
#if TEST
        return Checks.Run(args);
#else
        return new Application().Run(new Studio());
#endif
    }

    public Studio()
    {
        Title="PhotoCull "+typeof(Studio).Assembly.GetName().Version?.ToString(3);
        Width=1360; Height=880; MinWidth=850; MinHeight=560;
        WindowStartupLocation=WindowStartupLocation.CenterScreen;
        WindowState=WindowState.Maximized;
        Background=new SolidColorBrush(Color.FromRgb(24,24,24));
        Content=web;
        Loaded+=async (_,_)=>{
            try {
                Directory.CreateDirectory(Pictures.Home);
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Pictures.Home,"Browser"));
                await web.EnsureCoreWebView2Async(env);
                Core.Settings.AreDevToolsEnabled=false;
                Core.Settings.AreDefaultContextMenusEnabled=false;
                Core.Settings.AreBrowserAcceleratorKeysEnabled=false;
                Core.Settings.IsZoomControlEnabled=false;
                Core.Settings.IsPinchZoomEnabled=false;
                Core.Settings.IsStatusBarEnabled=false;
                Core.NavigationStarting+=(_,e)=>e.Cancel=e.Uri!=Origin+"index.html";
                Core.NewWindowRequested+=(_,e)=>e.Handled=true;
                Core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
                Core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                Core.WebResourceRequested+=Resource;
                Core.WebMessageReceived+=Receive;
                Core.Navigate(Origin+"index.html");
                _=Task.Run(()=>{
                    try{Pictures.Trim(cacheLimit);AnalysisQueue.Trim(512L*1024*1024);}
                    catch(Exception e) when(e is IOException or UnauthorizedAccessException){}
                });
            } catch(Exception e) {
                MessageBox.Show("请检查 Microsoft Edge WebView2 运行时和本地数据目录。\n"+e.Message,"PhotoCull");
                Close();
            }
        };
        Closing+=(_,e)=>{ if(busy) { e.Cancel=true; Send(new{type="notice",text="导出中，请稍候"}); } };
        Closed+=(_,_)=>{ scope.Cancel(); download?.Cancel(); web.Dispose(); };
    }

    async void Resource(object? sender,CoreWebView2WebResourceRequestedEventArgs e)
    {
        var def=e.GetDeferral();
        try {
            string uri=e.Request.Uri;
            string key=uri.StartsWith(Origin,StringComparison.Ordinal) ? uri[Origin.Length..] : "";
            Stream? data=null;
            string mime="image/jpeg";
            if(key is "index.html" or "theme.css" or "workspace.css" or "app.js") {
                data=typeof(Studio).Assembly.GetManifestResourceStream("PhotoCull.UI."+key);
                mime=key.EndsWith("html") ? "text/html" : key.EndsWith(".css") ? "text/css" : "text/javascript";
            } else if(key.Split('/') is ["img",var id,var kind] && kind is "thumb" or "view" or "full" or "embedded" or "paired"
                && shots.TryGetValue(id,out var s)) {
                var bytes=await Pictures.Get(s,kind,scope.Token);
                if(bytes.AsSpan().StartsWith("RIFF"u8)) mime="image/webp";
                if(bytes.Length>=4&&bytes[0]==137&&bytes.AsSpan(1,3).SequenceEqual("PNG"u8)) mime="image/png";
                data=new MemoryStream(bytes,false);
            }
            if(data==null) throw new FileNotFoundException();
            e.Response=Core.Environment.CreateWebResourceResponse(data,200,"OK",
                "Content-Type: "+mime+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
        } catch(Exception ex) when(ex is DllNotFoundException or BadImageFormatException or EntryPointNotFoundException) {
            if(IsLoaded) {
                e.Response=Core.Environment.CreateWebResourceResponse(null,503,"Decoder unavailable","");
                if(!rawWarning) {
                    rawWarning=true;
                    Send(new {type="decoder"});
                }
            }
        } catch(Exception) {
            if(IsLoaded) e.Response=Core.Environment.CreateWebResourceResponse(null,404,"Unavailable","");
        } finally { def.Complete(); }
    }

    void Send(object value)
    {
        if(IsLoaded) Core.PostWebMessageAsJson(JsonSerializer.Serialize(value));
    }

    internal async Task LoadFolder(string dir)
    {
        analysisJob?.Cancel();analysisJob=null;
        scope.Cancel();
        scope=new();
        var token=scope.Token;
        shots.Clear();
        root=dir;
        Send(new {type="reset",folder=Path.GetFileName(Path.TrimEndingDirectorySeparator(dir)),key=Catalog.Key(dir)});
        try {
            await Task.Run(async ()=>{
                foreach(var batch in Catalog.Scan(dir,token).Chunk(250)) {
                    token.ThrowIfCancellationRequested();
                    await Dispatcher.InvokeAsync(()=>{
                        if(token.IsCancellationRequested) return;
                        foreach(var shot in batch) shots[shot.Id]=shot;
                        Send(new {type="add",items=batch.Select(s=>s.Summary)});
                    });
                }
                await Dispatcher.InvokeAsync(()=>{ if(!token.IsCancellationRequested) Send(new {type="indexed"}); });
                foreach(var group in shots.Values.Chunk(32)) {
                    var items=group.Select(s=>{
                        token.ThrowIfCancellationRequested();
                        return new {id=s.Id,info=Catalog.ReadInfo(s)};
                    }).ToArray();
                    await Dispatcher.InvokeAsync(()=>{ if(!token.IsCancellationRequested) Send(new {type="meta",items}); });
                }
            },token);
            if(!token.IsCancellationRequested) Send(new {type="ready"});
        } catch(OperationCanceledException) {}
        catch(Exception) { if(!token.IsCancellationRequested) Send(new {type="failed",text="读取未完成，请检查目录权限和设备连接"}); }
    }

    async void Receive(object? sender,CoreWebView2WebMessageReceivedEventArgs e)
    {
        if(e.Source!=Origin+"index.html") return;
        try {
            var m=JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson);
            switch(m.GetProperty("type").GetString()) {
                case "open" when !busy:
                    var dialog=new OpenFolderDialog{Title="打开照片文件夹"};
                    if(dialog.ShowDialog(this)==true) await LoadFolder(dialog.FolderName);
                    break;
                case "export" when !busy:
                    busy=true;
                    try { await Export(m); }
                    finally { busy=false; Send(new{type="idle"}); }
                    break;
                case "analyze":case "eyes":case "score":
                    if(busy)Send(new {type="analysisError",run=m.GetProperty("run").GetInt32(),text="请先等待导出结束"});
                    else await Analyze(m,m.GetProperty("type").GetString()!);
                    break;
                case "update":
                    await Update(m.GetProperty("action").GetString(),m.TryGetProperty("preview",out var pr)&&pr.GetBoolean());
                    break;
                case "pauseAI":
                    analysisJob?.Pause(m.GetProperty("paused").GetBoolean());
                    break;
                case "stopAI":
                    analysisJob?.Cancel();analysisJob=null;
                    break;
                case "memory":
                    Pictures.Limit=Math.Clamp(m.GetProperty("mb").GetInt32(),48,192);
                    break;
                case "analysisCache":
                    if(analysisJob!=null){Send(new{type="notice",text="请先停止分析"});break;}
                    await Task.Run(()=>AnalysisQueue.Trim(0));
                    Send(new{type="notice",text="已清理本机分析缓存，本次浏览结果保留"});
                    break;
                case "cache":
                    cacheLimit=Math.Clamp(m.GetProperty("mb").GetInt32(),0,4096)*1024L*1024;
                    await Task.Run(()=>Pictures.Trim(cacheLimit));
                    Send(new{type="notice",text="缩略图缓存已整理"});
                    break;
                case "full":
                    if(!full) previous=WindowState;
                    WindowState=WindowState.Normal;
                    WindowStyle=full ? WindowStyle.SingleBorderWindow : WindowStyle.None;
                    ResizeMode=full ? ResizeMode.CanResize : ResizeMode.NoResize;
                    WindowState=full ? previous : WindowState.Maximized;
                    full=!full;
                    break;
            }
        } catch(Exception) { Send(new{type="notice",text="操作未完成，请检查文件和目录权限"}); }
    }

    async Task Export(JsonElement m)
    {
        bool move=m.GetProperty("move").GetBoolean();
        var list=m.GetProperty("items").EnumerateArray().Select(x=>new Selection(
            shots[x.GetProperty("id").GetString()!],x.GetProperty("cat").GetString()!,
            x.GetProperty("stars").TryGetInt32Safe())).ToArray();
        if(list.Length==0) return;
        var dialog=new OpenFolderDialog{Title="选择导出目录"};
        if(dialog.ShowDialog(this)!=true) return;
        string dest=dialog.FolderName;
        if(Path.TrimEndingDirectorySeparator(root).Equals(Path.TrimEndingDirectorySeparator(dest),StringComparison.OrdinalIgnoreCase)) {
            Send(new {type="notice",text="请选择与原片不同的导出目录"}); return;
        }
        string action=move ? "移动（原目录中的文件将移走，含已有 XMP）" : "复制";
        if(MessageBox.Show(this,$"{action} {list.Length} 组，共 {list.Sum(x=>x.Shot.Members.Count())} 个影像文件到\n{dest}\n\n重名或异常时整组跳过。","确认导出",
            MessageBoxButton.OKCancel,MessageBoxImage.Warning,MessageBoxResult.Cancel)!=MessageBoxResult.OK) return;
        var errors=new List<string>();
        int count=0;
        await Task.Run(()=>{
            foreach(var item in list) {
                try { Transfer.One(item,dest,move); }
                catch(Exception ex) {
                    string reason=ex is InvalidDataException or IOException && !ex.Message.Contains('\\') ? ex.Message : "文件不可用或权限不足";
                    errors.Add(item.Shot.Primary.Name+" · "+reason);
                }
                count++;
                if(count%8==0) Dispatcher.Invoke(()=>Send(new {type="progress",count,total=list.Length}));
            }
        });
        if(move) await LoadFolder(root);
        Send(new{type="result",ok=count-errors.Count,errors});
    }
}

internal static class JsonFields
{
    public static int? TryGetInt32Safe(this JsonElement x)=>x.ValueKind==JsonValueKind.Number ? x.GetInt32() : null;
}
