using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace PhotoCull;

internal record SimilarGroup(string[] ids,string best);
internal record AnalysisResult(SimilarGroup[] groups,int skipped,Dictionary<string,Quality> scores,string device)
{
    public string type => "analysis";
}

internal static class Analysis
{
    const int Side=224, Area=Side*Side;
    static readonly float[] Mean=[.485f,.456f,.406f], Std=[.229f,.224f,.225f];
    record Feature(string Id,float[] Vector,byte[] Pixels,double Aspect,int Detail);
    internal static byte[] Model(string name)
    {
        using var source=typeof(Analysis).Assembly.GetManifestResourceStream("PhotoCull."+name)
            ?? throw new InvalidDataException("缺少内置模型 "+name);
        var bytes=new byte[checked((int)source.Length)];
        source.ReadExactly(bytes);
        return bytes;
    }

    internal static (byte[],int,int) Rgb(byte[] data,int side)
    {
        var bitmap=Pictures.Read(new MemoryStream(data),side);
        var rgb=new FormatConvertedBitmap(bitmap,PixelFormats.Rgb24,null,0);
        int w=rgb.PixelWidth,h=rgb.PixelHeight;
        byte[] pixels=new byte[w*h*3];
        rgb.CopyPixels(pixels,w*3,0);
        return (pixels,w,h);
    }

    static Feature Extract(Embedding session,string id,byte[] data,Dictionary<string,Quality> scores)
    {
        var (pixels,w,h)=Rgb(data,480);
        var quality=QualityModel.Evaluate(pixels,w,h);
        byte[] sample=new byte[Area*3];
        var input=new DenseTensor<float>(new[] {1,3,Side,Side});
        for(int y=0;y<Side;y++)
        for(int x=0;x<Side;x++) {
            int p=3*(y*h/Side*w+x*w/Side),i=y*Side+x;
            for(int c=0;c<3;c++){
                sample[i*3+c]=pixels[p+c];
                input.Buffer.Span[c*Area+i]=(pixels[p+c]/255f-Mean[c])/Std[c];
            }
        }
        var v=session.Predict(input);
        scores[id]=quality;
        float mean=v.Average();
        float norm=MathF.Sqrt(v.Sum(f=>(f-mean)*(f-mean)));
        for(int i=0;i<v.Length;i++)v[i]=(v[i]-mean)/Math.Max(norm,1e-8f);
        return new(id,v,sample,(double)w/h,quality.score);
    }

    static bool Match(Feature a,Feature b)
    {
        if(Math.Abs(Math.Log(a.Aspect/b.Aspect))>.12)return false;
        float sim=0;
        for(int i=0;i<a.Vector.Length;i++)sim+=a.Vector[i]*b.Vector[i];
        // Similar backgrounds can mask a different subject (see tests/ai-cases.md).
        if(sim<.90f)return false;
        int delta=0;
        for(int i=0;i<a.Pixels.Length;i+=7)delta+=Math.Abs(a.Pixels[i]-b.Pixels[i]);
        return delta*7.0/a.Pixels.Length<30;
    }

    // Only compare nearby frames. A burst must stay similar to its first frame.
    public static async Task<AnalysisResult> Run(Shot[] shots,Action<int> progress,CancellationToken token,
        bool deep=false,string device="cpu")
    {
        token.ThrowIfCancellationRequested();
        using var model=new Embedding(deep,device);
        var scores=new Dictionary<string,Quality>();
        var active=new List<(Feature Anchor,int Last,List<(string Id,double Detail)> Members)>();
        var groups=new List<SimilarGroup>();
        void Finish(List<(string Id,double Detail)> members) {
            if(members.Count>1)groups.Add(new(members.Select(m=>m.Id).ToArray(),members.MaxBy(m=>m.Detail).Id));
        }
        int skipped=0;
        for(int i=0;i<shots.Length;i++){
            token.ThrowIfCancellationRequested();
            for(int j=active.Count-1;j>=0;j--)if(i-active[j].Last>12){
                Finish(active[j].Members);active.RemoveAt(j);
            }
            try {
                byte[] data=await Pictures.Get(shots[i],"thumb",token);
                token.ThrowIfCancellationRequested();
                var f=Extract(model,shots[i].Id,data,scores);
                token.ThrowIfCancellationRequested();
                int j=active.FindLastIndex(g=>Match(g.Anchor,f));
                if(j<0)active.Add((f,i,[(f.Id,f.Detail)]));
                else{
                    var g=active[j];
                    g.Members.Add((f.Id,f.Detail));
                    active[j]=(g.Anchor,i,g.Members);
                }
            } catch(Exception e) when(e is not (OperationCanceledException or OnnxRuntimeException or OutOfMemoryException)) {
                skipped++;
            }
            token.ThrowIfCancellationRequested();
            if(i%16==0)progress(i+1);
        }
        foreach(var g in active)Finish(g.Members);
        token.ThrowIfCancellationRequested();
        return new(groups.ToArray(),skipped,scores,model.Device);
    }
}

internal sealed partial class Studio
{
    CancellationTokenSource? analysisJob;

    async Task Analyze(JsonElement request,bool eyes)
    {
        analysisJob?.Cancel();
        using var job=CancellationTokenSource.CreateLinkedTokenSource(scope.Token);
        analysisJob=job;
        var token=job.Token;
        var ids=eyes && request.TryGetProperty("ids",out var list)
            ? list.EnumerateArray().Select(v=>v.GetString()).ToHashSet() : null;
        bool deep=request.TryGetProperty("deep",out var detailed)&&detailed.GetBoolean();
        string device=request.TryGetProperty("device",out var target)?target.GetString()??"cpu":"cpu";
        var sorted=shots.Values.Where(s=>ids==null||ids.Contains(s.Id)).OrderBy(s=>s.Primary.Name,StringComparer.OrdinalIgnoreCase).ToArray();
        var progress=new Progress<int>(count=>{
            if(analysisJob==job&&!token.IsCancellationRequested)
                Send(new {type="analyzing",eyes,count,total=sorted.Length});
        });
        try {
            Action<int> report=((IProgress<int>)progress).Report;
            object result=eyes ? await Task.Run(()=>EyeCheck.Run(sorted,report,token),token)
                : await Task.Run(()=>Analysis.Run(sorted,report,token,deep,device),token);
            if(!token.IsCancellationRequested)Send(result);
        } catch(OperationCanceledException) {}
        catch(Exception) {
            if(!token.IsCancellationRequested)Send(new {type="analysisError",eyes,text="本地分析无法完成，请检查模型、ONNX 运行库和可用内存"});
        } finally { if(analysisJob==job)analysisJob=null; }
    }
}
