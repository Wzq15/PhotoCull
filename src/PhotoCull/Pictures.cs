using System.Runtime.InteropServices;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace PhotoCull;

internal static class Pictures
{
    public static string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PhotoCull");
    static string Cache => Path.Combine(Home,"Thumbs");
    static readonly SemaphoreSlim Small = new(3), Large = new(2);
    static readonly Dictionary<string,byte[]> Recent = [];
    static readonly Queue<string> Age = [];
    static int used;
    public static int Limit {get;set;}=96;

    public static void Trim(long limit)
    {
        try {
            long total=0;
            Directory.CreateDirectory(Cache);
            foreach(var f in new DirectoryInfo(Cache).EnumerateFiles("*.jpg").OrderByDescending(f=>f.LastWriteTimeUtc))
                if ((total+=f.Length)>limit) f.Delete();
        } catch(IOException) {} catch(UnauthorizedAccessException) {}
    }

    public static async Task<byte[]> Get(Shot s,string kind,CancellationToken token)
    {
        bool thumb = kind=="thumb";
        var gate = thumb ? Small : Large;
        string key=s.Id+kind;
        lock(Recent) if(Recent.TryGetValue(key,out var hit)) return hit;
        await gate.WaitAsync(token);
        try {
            return await Task.Run(() => {
                string path=Path.Combine(Cache,s.Id+".jpg");
                if(thumb && File.Exists(path)) {
                    try { return File.ReadAllBytes(path); } catch(IOException) {}
                }
                var bytes=Render(s,thumb ? 480 : kind=="view" ? 2048 : 0);
                if(thumb) {
                    try {
                        Directory.CreateDirectory(Cache);
                        string temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
                        try {
                            File.WriteAllBytes(temp,bytes);
                            File.Move(temp,path);
                        } finally { if(File.Exists(temp))File.Delete(temp); }
                    } catch(IOException) {} catch(UnauthorizedAccessException) {}
                } else lock(Recent) {
                    if(Recent.TryAdd(key,bytes)) {
                        Age.Enqueue(key);
                        used+=bytes.Length;
                        while(used>Limit*1024*1024) {
                            var old=Age.Dequeue();
                            used-=Recent[old].Length;
                            Recent.Remove(old);
                        }
                    }
                }
                return bytes;
            },token);
        } finally { gate.Release(); }
    }

    public static byte[] Render(Shot s,int limit)
    {
        BitmapSource bmp;
        var file=limit>0 && s.Partner!=null ? s.Partner : s.Primary;
        if(file.Extension.Equals(".webp",StringComparison.OrdinalIgnoreCase))
            return File.ReadAllBytes(file.FullName);
        if(Catalog.IsRaw(file)) {
            try { bmp=Raw.Read(file.FullName,limit); }
            catch(InvalidDataException) when (s.Partner!=null) { bmp=Read(s.Partner.OpenRead(),limit); }
        } else bmp=Read(file.OpenRead(),limit);
        double scale=limit==0 ? 1 : (double)limit/Math.Max(bmp.PixelWidth,bmp.PixelHeight);
        if(scale<1) bmp=new TransformedBitmap(bmp,new ScaleTransform(scale,scale));
        var encoder=new JpegBitmapEncoder { QualityLevel=limit==480 ? 82 : 96 };
        encoder.Frames.Add(BitmapFrame.Create(bmp,null,null,null));
        using var output=new MemoryStream();
        encoder.Save(output);
        return output.ToArray();
    }

    public static BitmapSource Read(Stream input,int limit)
    {
        using(input) {
            var frame=BitmapFrame.Create(input,BitmapCreateOptions.DelayCreation,BitmapCacheOption.None);
            int angle=1;
            try {
                if(frame.Metadata is BitmapMetadata m)
                    angle=Convert.ToInt32(m.GetQuery("/app1/ifd/{ushort=274}")??m.GetQuery("/ifd/{ushort=274}")??1);
            } catch(Exception) {}
            int w=frame.PixelWidth,h=frame.PixelHeight;
            input.Position=0;
            var bmp=new BitmapImage();
            bmp.BeginInit();
            bmp.CacheOption=BitmapCacheOption.OnLoad;
            bmp.StreamSource=input;
            if(limit>0 && Math.Max(w,h)>limit) {
                if(w>h) bmp.DecodePixelWidth=limit;
                else bmp.DecodePixelHeight=limit;
            }
            bmp.EndInit();
            var t=new TransformGroup();
            if(angle is 2 or 4 or 5 or 7) t.Children.Add(new ScaleTransform(-1,1));
            t.Children.Add(new RotateTransform(angle switch {3 or 4=>180,6 or 7=>90,5 or 8=>270,_=>0}));
            return angle==1 ? bmp : new TransformedBitmap(bmp,t);
        }
    }
}

internal static class Raw
{
    const string Dll="libraw.dll";
    [DllImport(Dll)] static extern nint libraw_init(uint flags);
    [DllImport(Dll,CharSet=CharSet.Unicode,ExactSpelling=true)] static extern int libraw_open_wfile(nint c,string name);
    [DllImport(Dll)] static extern int libraw_unpack_thumb(nint c);
    [DllImport(Dll)] static extern int libraw_unpack(nint c);
    [DllImport(Dll)] static extern int libraw_dcraw_process(nint c);
    [DllImport(Dll)] static extern nint libraw_dcraw_make_mem_thumb(nint c,out int error);
    [DllImport(Dll)] static extern nint libraw_dcraw_make_mem_image(nint c,out int error);
    [DllImport(Dll)] static extern void libraw_dcraw_clear_mem(nint p);
    [DllImport(Dll)] static extern void libraw_close(nint c);

    public static BitmapSource Read(string file,int limit)
    {
        var c=libraw_init(0);
        if(c==0) throw new OutOfMemoryException();
        try {
            if(libraw_open_wfile(c,file)!=0) throw new InvalidDataException();
            if(limit>0 && libraw_unpack_thumb(c)==0) {
                try {
                    var preview=Decode(libraw_dcraw_make_mem_thumb(c,out _),limit);
                    if(Math.Max(preview.PixelHeight,preview.PixelWidth)>=Math.Min(1024,limit/2)) return preview;
                } catch(Exception) {}
            }
            if(libraw_unpack(c)!=0 || libraw_dcraw_process(c)!=0) throw new InvalidDataException();
            return Decode(libraw_dcraw_make_mem_image(c,out _),limit);
        } finally { libraw_close(c); }
    }

    static BitmapSource Decode(nint p,int limit)
    {
        if(p==0) throw new InvalidDataException();
        try {
            int h=(ushort)Marshal.ReadInt16(p,4), w=(ushort)Marshal.ReadInt16(p,6), size=Marshal.ReadInt32(p,12);
            if(size<=0 || size>600_000_000) throw new InvalidDataException();
            if(Marshal.ReadInt32(p)==1) {
                var jpg=new byte[size];
                Marshal.Copy(p+16,jpg,0,size);
                return Pictures.Read(new MemoryStream(jpg),limit);
            }
            if(Marshal.ReadInt16(p,8)!=3 || Marshal.ReadInt16(p,10)!=8 || size!=w*(long)h*3)
                throw new InvalidDataException();
            return BitmapSource.Create(w,h,96,96,PixelFormats.Rgb24,null,p+16,size,w*3);
        } finally { libraw_dcraw_clear_mem(p); }
    }
}
