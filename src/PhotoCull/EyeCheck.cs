using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace PhotoCull;

internal record EyeResult(int checkedFaces,int uncertain,double[][] suspects);
// Manual, independent pass. Never constructed by the quality/grouping pipeline.
internal sealed class EyeCheck : IDisposable
{
    record Face(double X,double Y,double W,double H,double Angle,double Score,bool Usable)
    {
        public bool Overlaps(Face b) {
            double w=Math.Max(0,Math.Min(Math.Min(W,b.W),(W+b.W)/2-Math.Abs(X-b.X)));
            double h=Math.Max(0,Math.Min(Math.Min(H,b.H),(H+b.H)/2-Math.Abs(Y-b.Y)));
            return w*h>.3*(W*H+b.W*b.H-w*h);
        }
    }

    static IEnumerable<Face> Locate(InferenceSession detector,byte[] pixels,int w,int h)
    {
        const int size=640;
        double scale=Math.Max(w,h)/(double)size;
        var input=new DenseTensor<float>(new[]{1,3,size,size});
        for(int y=0;y<size&&y*scale<h;y++)
        for(int x=0;x<size&&x*scale<w;x++){
            int p=((int)(y*scale)*w+(int)(x*scale))*3;
            for(int c=0;c<3;c++)input[0,c,y,x]=pixels[p+2-c];
        }
        using var output=detector.Run([NamedOnnxValue.CreateFromTensor("input",input)]);
        var results=output.ToDictionary(t=>t.Name,t=>t.AsTensor<float>().ToArray());
        var boxes=new List<Face>();
        foreach(int stride in new[]{8,16,32}){
            var cls=results["cls_"+stride];var obj=results["obj_"+stride];
            var box=results["bbox_"+stride];var key=results["kps_"+stride];
            int columns=size/stride;
            double unit=stride*scale;
            for(int i=0;i<cls.Length;i++){
                double score=Math.Sqrt(Math.Clamp(cls[i],0,1)*Math.Clamp(obj[i],0,1));
                if(score<.78)continue;
                int k=10*i;
                double dx=key[k+2]-key[k],dy=key[k+3]-key[k+1];
                double fw=unit*Math.Exp(box[i*4+2]),fh=unit*Math.Exp(box[i*4+3]);
                double nose=(key[k+4]-key[k])/Math.Max(.01,dx);
                boxes.Add(new((i%columns+box[4*i])*unit,(i/columns+box[4*i+1])*unit,fw,fh,
                    Math.Atan2(dy,dx),score,fw>=54&&dx*unit>=20&&nose is >.15 and <.85));
            }
        }
        var kept=new List<Face>();
        foreach(var b in boxes.OrderByDescending(b=>b.Score)){
            if(kept.Any(b.Overlaps))continue;
            kept.Add(b);
            if(kept.Count>=64)break;
        }
        return kept;
    }

    internal static bool? Closed(double left,double right)
    {
        if(!double.IsFinite(left+right)||left is <.015 or >.65||right is <.015 or >.65)return null;
        if(left<.19&&right<.19)return true;
        if(left>=.22&&right>=.22)return false;
        return null;
    }

    static bool? Classify(InferenceSession mesh,Face b,byte[] pixels,int w,int h)
    {
        if(!b.Usable)return null;
        double unit=Math.Max(b.W,b.H)*1.45/256,cos=Math.Cos(b.Angle)*unit,sin=Math.Sin(b.Angle)*unit;
        var input=new DenseTensor<float>(new[]{1,256,256,3});
        for(int y=-128;y<128;y++)
        for(int x=-128;x<128;x++){
            int u=(int)(b.X+x*cos-y*sin),v=(int)(b.Y+x*sin+y*cos);
            if(u<0||u>=w||v<0||v>=h)continue;
            for(int c=0;c<3;c++)input[0,y+128,x+128,c]=pixels[(v*w+u)*3+c]/255f;
        }
        using var result=mesh.Run([NamedOnnxValue.CreateFromTensor("input_12",input)]);
        if(result.First(t=>t.Name=="Identity_1").AsTensor<float>().First()<1.4)return null;
        var p=result.First(t=>t.Name=="Identity").AsTensor<float>().ToArray();
        double Distance(int i,int j)=>Math.Sqrt(Math.Pow(p[3*i]-p[3*j],2)+Math.Pow(p[3*i+1]-p[3*j+1],2));
        double Ratio(int a,int u,int v,int d,int e,int f)=>
            (Distance(u,f)+Distance(v,e))/(2*Math.Max(.01,Distance(a,d)));
        if(Math.Min(Distance(33,133),Distance(362,263))<12)return null;
        return Closed(Ratio(33,160,158,133,153,144),Ratio(362,385,387,263,373,380));
    }

    readonly byte[] detectorBytes,meshBytes;
    InferenceSession detector,mesh;
    public string Device { get; private set; }="CPU";

    public EyeCheck(string target="cpu")
    {
        detectorBytes=Analysis.Model("yunet.onnx");
        meshBytes=Analysis.Model("mesh.onnx");
        if(target is "gpu" or "auto"){
            try {
                detector=Open(detectorBytes,true);
                mesh=Open(meshBytes,true);
                Device="DirectML";
                return;
            } catch(Exception ex) when(ex is not OutOfMemoryException){
                detector?.Dispose();mesh?.Dispose();
            }
        }
        detector=Open(detectorBytes,false);
        mesh=Open(meshBytes,false);
        Device="CPU";
    }

    static InferenceSession Open(byte[] bytes,bool gpu)
    {
        using var options=new SessionOptions {IntraOpNumThreads=Analysis.CpuThreads,InterOpNumThreads=1};
        if(gpu){
            options.EnableMemoryPattern=false;
            options.ExecutionMode=ExecutionMode.ORT_SEQUENTIAL;
            options.AppendExecutionProvider_DML(0);
        }
        return new InferenceSession(bytes,options);
    }

    public void Dispose(){detector?.Dispose();mesh?.Dispose();}

    public EyeResult Inspect(byte[] data)
    {
        try { return RunInspect(data); }
        catch(Exception ex) when(Device!="CPU"&&ex is not OutOfMemoryException){
            detector.Dispose();mesh.Dispose();
            detector=Open(detectorBytes,false);
            mesh=Open(meshBytes,false);
            Device="CPU";
            return RunInspect(data);
        }
    }

    EyeResult RunInspect(byte[] data)
    {
        var (pixels,w,h)=Analysis.Rgb(data,1600);
        var suspects=new List<double[]>();
        int count=0,uncertain=0;
        foreach(var b in Locate(detector,pixels,w,h)){
            var closed=Classify(mesh,b,pixels,w,h);
            if(closed==null){uncertain++;continue;}
            count++;
            if(closed.Value)suspects.Add([Math.Clamp(b.X/w,0,1),Math.Clamp(b.Y/h,0,1)]);
        }
        return new(count,uncertain,suspects.ToArray());
    }
}
