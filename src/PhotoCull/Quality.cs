using System.Globalization;
using System.Text.RegularExpressions;

namespace PhotoCull;

internal record Quality(int score,int natural,int detail,int exposure,int noise,bool subject,bool paired,bool embedded=false);

// OpenCV LIVE BRISQUE SVR. The model predicts distortion (lower is better).
// Evaluate natural scene statistics on the preview, never on the original file.
internal static class QualityModel
{
    static readonly double[] range,weights,vectors;
    static readonly double gamma,rho;
    static readonly double[] ratios=new double[9801];
    static readonly double[] kernel=new double[7];

    static QualityModel()
    {
        string Read(string file) => System.Text.Encoding.UTF8.GetString(Analysis.Model(file));
        double[] Values(string s) => Regex.Matches(s,@"-?\d+(?:\.\d*)?(?:e[-+]?\d+)?")
            .Select(m=>double.Parse(m.Value,CultureInfo.InvariantCulture)).ToArray();
        string model=Read("model.yml");
        range=Values(Read("range.yml").Split("data:")[1]);
        vectors=Values(model.Split("support_vectors:")[1].Split("decision_functions:")[0]);
        weights=Values(model.Split("alpha:")[1]);
        gamma=Values(model.Split("gamma:")[1].Split('\n')[0])[0];
        rho=Values(model.Split("rho:")[1].Split('\n')[0])[0];
        if(range.Length!=72||weights.Length!=774||vectors.Length!=36*weights.Length)throw new InvalidDataException();
        for(int i=0;i<ratios.Length;i++){
            double k=1/(.2+.001*i);
            ratios[i]=Math.Exp(2*LogGamma(2*k)-LogGamma(k)-LogGamma(3*k));
        }
        for(int i=-3;i<=3;i++)kernel[i+3]=Math.Exp(-i*i*18.0/49);
        double total=kernel.Sum();
        for(int i=0;i<7;i++)kernel[i]/=total;
    }

    static double LogGamma(double x)
    {
        double sum=0;
        while(x<12)sum-=Math.Log(x++);
        return sum+(x-.5)*Math.Log(x)-x+.918938533204673+1/(12*x)-1/(360*x*x*x)+1/(1260*Math.Pow(x,5));
    }

    static void Features(double[] gray,int w,int h,List<double> features)
    {
        int n=gray.Length;
        double[] mean=new double[n],square=new double[n],mscn=new double[n];
        for(int y=0;y<h;y++)
        for(int x=0;x<w;x++){
            int i=y*w+x;
            for(int j=-3;j<=3;j++){
                double p=gray[y*w+Math.Clamp(x+j,0,w-1)];
                mean[i]+=kernel[j+3]*p;
                square[i]+=kernel[j+3]*p*p;
            }
        }
        for(int y=0;y<h;y++)
        for(int x=0;x<w;x++){
            double a=0,b=0;
            for(int j=-3;j<=3;j++){
                int k=Math.Clamp(y+j,0,h-1)*w+x;
                a+=mean[k]*kernel[j+3];b+=square[k]*kernel[j+3];
            }
            int i=y*w+x;
            mscn[i]=(gray[i]-a)/(Math.Sqrt(Math.Abs(b-a*a))+1);
        }
        // Fit an asymmetric generalized Gaussian to MSCN and four pair products.
        foreach(var (dx,dy) in new[]{(0,0),(1,0),(0,1),(1,1),(-1,1)}){
            bool single=dx==0&&dy==0;
            double abs=0,left=0,right=0;
            int nl=0,nr=0;
            for(int y=0;y<h-dy;y++)
            for(int x=Math.Max(0,-dx);x<w-Math.Max(0,dx);x++){
                int i=y*w+x;
                double v=single?mscn[i]:mscn[i]*mscn[i+dy*w+dx];
                abs+=Math.Abs(v);
                if(v<0){left+=v*v;nl++;}
                if(v>0){right+=v*v;nr++;}
            }
            double l=Math.Sqrt(left/Math.Max(nl,1)),r=Math.Sqrt(right/Math.Max(nr,1));
            double t=abs*abs/Math.Max(1e-20,n*(left+right));
            t*=(l*l*l+r*r*r)*(l+r)/Math.Max(1e-24,(l*l+r*r)*(l*l+r*r));
            int index=Array.BinarySearch(ratios,t);
            if(index<0)index=Math.Min(~index,ratios.Length-1);
            if(index>0 && t-ratios[index-1]<ratios[index]-t)index--;
            features.Add(.2+index*.001);
            if(single)features.Add((l*l+r*r)/2);
            else {
                features.Add((r-l)*Math.Sqrt(ratios[index]));
                features.Add(l*l);features.Add(r*r);
            }
        }
    }

    internal static (int natural,int exposure) Evaluate(byte[] pixels,int w,int h)
    {
        var g=new double[w*h];
        int clipped=0;
        for(int i=0;i<g.Length;i++){
            g[i]=(77*pixels[3*i]+150*pixels[3*i+1]+29*pixels[3*i+2])/256d;
            int low=Math.Min(pixels[i*3],Math.Min(pixels[i*3+1],pixels[i*3+2]));
            int high=Math.Max(pixels[i*3],Math.Max(pixels[i*3+1],pixels[i*3+2]));
            if(high<=4||low>=250)clipped+=3;
            else if(high>=254)clipped++;
        }
        var f=new List<double>(36);
        Features(g,w,h,f);
        var half=new double[w/2*(h/2)];
        for(int y=0;y<h/2;y++)
        for(int x=0;x<w/2;x++){
            int i=2*y*w+2*x;
            half[y*(w/2)+x]=(g[i]+g[i+1]+g[i+w]+g[i+w+1])/4;
        }
        Features(half,w/2,h/2,f);
        for(int j=0;j<36;j++)f[j]=2*(f[j]-range[j])/(range[j+36]-range[j])-1;
        double distortion=-rho;
        for(int i=0;i<weights.Length;i++){
            double d=0;
            for(int j=0;j<36;j++){
                double v=f[j]-vectors[i*36+j];
                d+=v*v;
            }
            distortion+=weights[i]*Math.Exp(-gamma*d);
        }
        int Score(double x)=>(int)Math.Round(Math.Clamp(x,0,100));
        return (Score(100-distortion),Score(100-200d*clipped/(3*g.Length)));
    }
}
