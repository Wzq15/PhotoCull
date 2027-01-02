using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace PhotoCull;

internal record SimilarGroup(string[] ids);
internal record Feature(float[] Vector,byte[] Pixels,double Aspect);
internal static class Analysis
{
    internal static int CpuThreads => Math.Clamp(Environment.ProcessorCount / 2, 2, 6);
    const int Side=224, Area=Side*Side;
    static readonly float[] Mean=[.485f,.456f,.406f], Std=[.229f,.224f,.225f];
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

    internal static Feature Extract(Embedding session,byte[] data)
    {
        var (pixels,w,h)=Rgb(data,480);
        byte[] sample=new byte[32*32*3];
        var input=new DenseTensor<float>(new[] {1,3,Side,Side});
        for(int y=0;y<Side;y++)
        for(int x=0;x<Side;x++) {
            int p=3*(y*h/Side*w+x*w/Side),i=y*Side+x;
            for(int c=0;c<3;c++){
                if(y%7==0&&x%7==0)sample[(y/7*32+x/7)*3+c]=pixels[p+c];
                input.Buffer.Span[c*Area+i]=(pixels[p+c]/255f-Mean[c])/Std[c];
            }
        }
        var v=session.Predict(input);
        float mean=v.Average();
        float norm=MathF.Sqrt(v.Sum(f=>(f-mean)*(f-mean)));
        for(int i=0;i<v.Length;i++)v[i]=(v[i]-mean)/Math.Max(norm,1e-8f);
        return new(v,sample,(double)w/h);
    }

    static bool Match(Feature a,Feature b)
    {
        if(Math.Abs(Math.Log(a.Aspect/b.Aspect))>.12)return false;
        float sim=0;
        for(int i=0;i<a.Vector.Length;i++)sim+=a.Vector[i]*b.Vector[i];
        // Similar backgrounds can mask a different subject (see tests/ai-cases.md).
        if(sim<.90f)return false;
        int delta=0;
        for(int i=0;i<a.Pixels.Length;i++)delta+=Math.Abs(a.Pixels[i]-b.Pixels[i]);
        return delta*1.0/a.Pixels.Length<30;
    }


    internal static SimilarGroup[] Group(List<(string Id,string Folder,Feature Frame)> frames)
    {
        // A burst must stay similar to its first frame and never cross subfolder boundaries.
        var groups=new List<List<string>>();
        var active=new List<(string Folder,Feature Anchor,int Last,List<string> Members)>();
        for(int i=0;i<frames.Count;i++){
            var (id,folder,f)=frames[i];
            active.RemoveAll(g=>i-g.Last>12||!string.Equals(g.Folder,folder,StringComparison.OrdinalIgnoreCase));
            int j=active.FindLastIndex(g=>Match(g.Anchor,f));
            if(j<0){
                var members=new List<string>{id};
                groups.Add(members);
                active.Add((folder,f,i,members));
            } else {
                var g=active[j];
                g.Members.Add(id);
                active[j]=(g.Folder,g.Anchor,i,g.Members);
            }
        }
        return groups.Where(g=>g.Count>1).Select(g=>new SimilarGroup(g.ToArray())).ToArray();
    }
}
