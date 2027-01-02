using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace PhotoCull;

// One full decode per selected shot, followed by bounded native-resolution crops.
// YOLOX only locates a candidate region. Its confidence never contributes to quality.
internal sealed class FineScoring : IDisposable
{
    readonly byte[]? modelBytes;
    InferenceSession? detector;
    public string Device { get; private set; }="CPU";

    public FineScoring(bool locate=true,string target="cpu")
    {
        if(!locate){Device="CPU · 多区域";return;}
        modelBytes=Analysis.Model("yolox.onnx");
        if(target is "gpu" or "auto"){
            try { detector=Open(true);Device="DirectML";return; }
            catch(Exception ex) when(ex is not OutOfMemoryException){}
        }
        detector=Open(false);
        Device="CPU";
    }

    InferenceSession Open(bool gpu)
    {
        using var opts=new SessionOptions {IntraOpNumThreads=Analysis.CpuThreads,InterOpNumThreads=1};
        if(gpu){
            opts.EnableMemoryPattern=false;
            opts.ExecutionMode=ExecutionMode.ORT_SEQUENTIAL;
            opts.AppendExecutionProvider_DML(0);
        }
        return new InferenceSession(modelBytes!,opts);
    }

    public void Dispose()=>detector?.Dispose();

    static byte[] Copy(BitmapSource source,Int32Rect rect)
    {
        var rgb=source.Format==PixelFormats.Rgb24?source:new FormatConvertedBitmap(source,PixelFormats.Rgb24,null,0);
        var bytes=new byte[checked(rect.Width*rect.Height*3)];
        rgb.CopyPixels(rect,bytes,rect.Width*3,0);
        return bytes;
    }

    (double x,double y,double size)? Locate(byte[] rgb,int w,int h)
    {
        if(detector==null)return null;
        const int side=640;
        var input=new DenseTensor<float>(new[]{1,3,side,side});
        var data=input.Buffer.Span;
        data.Fill(114);
        double scale=Math.Max(w,h)/(double)side;
        for(int y=0;y<side&&y*scale<h;y++)
        for(int x=0;x<side&&x*scale<w;x++){
            int p=3*((int)(y*scale)*w+(int)(x*scale));
            for(int c=0;c<3;c++)data[c*side*side+y*side+x]=rgb[p+2-c];
        }
        float[] boxes;
        try {
            using var result=detector.Run([NamedOnnxValue.CreateFromTensor("images",input)]);
            boxes=result.First().AsTensor<float>().ToArray();
        } catch(Exception ex) when(Device!="CPU"&&ex is not OutOfMemoryException){
            detector.Dispose();Device="CPU";detector=Open(false);
            using var result=detector.Run([NamedOnnxValue.CreateFromTensor("images",input)]);
            boxes=result.First().AsTensor<float>().ToArray();
        }
        int start=0;
        double best=0;
        (double,double,double)? roi=null;
        foreach(int stride in new[]{8,16,32}){
            int cols=side/stride;
            for(int i=0;i<cols*cols;i++,start+=85){
                if(boxes[start+4]<.4f)continue;
                float category=0;
                for(int k=5;k<85;k++)category=Math.Max(category,boxes[start+k]);
                double confidence=boxes[start+4]*category;
                if(confidence<.4)continue;
                double unit=scale*stride;
                double x=(boxes[start]+i%cols)*unit/w,y=(boxes[start+1]+i/cols)*unit/h;
                double bw=Math.Exp(boxes[start+2])*unit/w,bh=Math.Exp(boxes[start+3])*unit/h;
                if(x is <0 or >1||y is <0 or >1||bw is <.02 or >1.5||bh is <.02 or >1.5)continue;
                double priority=confidence*Math.Pow(bw*bh,.18)/(1+Math.Pow(x-.5,2)+Math.Pow(y-.5,2));
                if(priority>best){best=priority;roi=(x,y,Math.Min(bw*w,bh*h)/Math.Min(w,h));}
            }
        }
        return roi;
    }

    public Quality Score(Shot shot)
    {
        if(!Catalog.IsRaw(shot.Primary))return Evaluate(Pictures.Read(shot.Primary.OpenRead(),0),"original");
        // Try the whole evaluation, since WIC can defer failures until CopyPixels.
        try {return Evaluate(Raw.Read(shot.Primary.FullName,0),"original");}
        catch(Exception ex) when(Pictures.ImageFailure(ex)||ex is ArgumentException or OverflowException){
            if(shot.Partner!=null){
                try{return Evaluate(Pictures.ReadPartner(shot.Partner),"paired");}
                catch(Exception e) when(Pictures.ImageFailure(e)||e is ArgumentException or OverflowException){}
            }
            var embedded=Raw.Read(shot.Primary.FullName,-1);
            if(Math.Max(embedded.PixelWidth,embedded.PixelHeight)<480)
                throw new InvalidDataException("内嵌预览太小");
            return Evaluate(embedded,"embedded");
        }
    }

    Quality Evaluate(BitmapSource source,string origin)
    {
        int width=source.PixelWidth,height=source.PixelHeight;
        if(Math.Min(width,height)<16)throw new InvalidDataException();
        double scale=Math.Min(1,640d/Math.Max(width,height));
        BitmapSource preview=scale<1?new TransformedBitmap(source,new ScaleTransform(scale,scale)):source;
        int w=preview.PixelWidth,h=preview.PixelHeight;
        if(Math.Min(w,h)<4)throw new InvalidDataException();
        byte[] rgb=Copy(preview,new(0,0,w,h));
        var roi=Locate(rgb,w,h);
        var (natural,exposure)=QualityModel.Evaluate(rgb,w,h);
        var (cx,cy,span)=roi??(.5,.5,.65);
        int size=Math.Min(Math.Min(width,height),Math.Clamp((int)(Math.Min(width,height)*span*.72),64,384));
        var samples=new List<(int detail,int noise)>();
        foreach(var (dx,dy) in new[]{(0,0),(-1,0),(1,0),(0,-1),(0,1)}){
            double offset=span*Math.Min(width,height)*.32;
            int x=Math.Clamp((int)(cx*width+dx*offset)-size/2,0,width-size);
            int y=Math.Clamp((int)(cy*height+dy*offset)-size/2,0,height-size);
            samples.Add(LocalMetrics.Measure(Copy(source,new(x,y,size,size)),size,size));
        }
        // Two sharpest patches reduce penalties for intentional background blur.
        int detail=(int)Math.Round(samples.OrderByDescending(p=>p.detail).Take(2).Average(p=>p.detail));
        int noise=samples.OrderBy(p=>p.noise).ElementAt(2).noise;
        int score=(int)Math.Round(.45*detail+.30*natural+.15*exposure+.10*noise);
        if(detail<12)score=Math.Min(score,39);
        return new(score,natural,detail,exposure,noise,roi!=null,origin=="paired",origin=="embedded");
    }
}
