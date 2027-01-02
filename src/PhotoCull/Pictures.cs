using System.Runtime.InteropServices;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace PhotoCull;

internal static class Pictures
{
    public static string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PhotoCull");
    static string Cache => Path.Combine(Home, "Thumbs");
    static readonly SemaphoreSlim Small = new(3), Large = new(2);
    static readonly Dictionary<string, byte[]> Recent = [];
    static readonly Queue<string> Age = [];
    static long used;
    static int limitMb = 96;
    public static int Limit
    {
        get => limitMb;
        set
        {
            limitMb = value;
            lock (Recent) TrimRecentLocked();
        }
    }

    public static void ClearRecent()
    {
        lock (Recent)
        {
            Recent.Clear();
            Age.Clear();
            used = 0;
        }
    }

    static void TrimRecentLocked()
    {
        long cap = Math.Max(0L, limitMb) * 1024L * 1024L;
        while (used > cap && Age.Count > 0)
        {
            var old = Age.Dequeue();
            if (Recent.Remove(old, out var data)) used -= data.Length;
        }
    }

    public static void Trim(long limit)
    {
        try
        {
            long total = 0;
            Directory.CreateDirectory(Cache);
            foreach (var f in new DirectoryInfo(Cache).EnumerateFiles("*.jpg").OrderByDescending(f => f.LastWriteTimeUtc))
                if ((total += f.Length) > limit) f.Delete();
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    public static async Task<byte[]> Get(Shot s, string kind, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        bool thumb = kind == "thumb";
        var gate = thumb ? Small : Large;
        string key = s.Id + kind;
        lock (Recent) if (Recent.TryGetValue(key, out var hit)) return hit;
        await gate.WaitAsync(token);
        try
        {
            return await Task.Run(() =>
            {
                token.ThrowIfCancellationRequested();
                string path = Path.Combine(Cache, s.Id + ".jpg");
                if (thumb && File.Exists(path))
                {
                    try
                    {
                        var cached = File.ReadAllBytes(path);
                        token.ThrowIfCancellationRequested();
                        return cached;
                    }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                }
                // Never return a preview or paired JPEG as a successful full RAW decode.
                byte[] bytes = kind switch {
                    "full" when Catalog.IsRaw(s.Primary) => FullRaw(s.Primary, token),
                    "paired" when s.Partner != null => ReadPairedJpegBytes(s.Partner, token),
                    "embedded" => RenderFile(s.Primary, -1, token),
                    _ => Render(s, thumb ? 480 : kind == "view" ? 2048 : 0, token)
                };
                token.ThrowIfCancellationRequested();
                if (thumb)
                {
                    try
                    {
                        Directory.CreateDirectory(Cache);
                        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
                        try
                        {
                            File.WriteAllBytes(temp, bytes);
                            File.Move(temp, path);
                        }
                        finally { if (File.Exists(temp)) File.Delete(temp); }
                    }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                }
                else lock (Recent)
                {
                    long cap = Math.Max(0L, limitMb) * 1024L * 1024L;
                    if (bytes.Length <= cap && Recent.TryAdd(key, bytes))
                    {
                        Age.Enqueue(key);
                        used += bytes.Length;
                        TrimRecentLocked();
                    }
                }
                return bytes;
            }, token);
        }
        finally { gate.Release(); }
    }

    static byte[] ReadPairedJpegBytes(FileInfo jpeg, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        using var input = jpeg.OpenRead();
        if (!CompleteJpeg(input, token)) throw new InvalidDataException("配对 JPEG 不完整");
        token.ThrowIfCancellationRequested();
        // Return original JPEG bytes directly to preserve ICC color profile and avoid generation loss.
        return File.ReadAllBytes(jpeg.FullName);
    }

    public static byte[] Render(Shot s, int limit) => Render(s, limit, default);

    static byte[] Render(Shot s, int limit, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (s.Primary.Extension.Equals(".webp", StringComparison.OrdinalIgnoreCase) ||
            (limit == 0 && s.Primary.Extension.ToLowerInvariant() is ".jpg" or ".jpeg" or ".png"))
            return File.ReadAllBytes(s.Primary.FullName);
        if (s.Partner is not { } jpeg) return RenderFile(s.Primary, limit, token);

        // Try each member at most once, including failures deferred until JPEG encoding.
        var first = limit > 0 ? jpeg : s.Primary;
        var second = limit > 0 ? s.Primary : jpeg;
        try { return RenderFile(first, limit, token, paired: true); }
        catch (Exception e) when (ImageFailure(e))
        {
            token.ThrowIfCancellationRequested();
            try { return RenderFile(second, limit, token, paired: true); }
            catch (Exception other) when (ImageFailure(other))
            {
                token.ThrowIfCancellationRequested();
                throw new InvalidDataException("RAW 和配对 JPEG 均无法读取", other);
            }
        }
    }

    internal static bool ImageFailure(Exception e) =>
        e is IOException or UnauthorizedAccessException or InvalidDataException
          or FileFormatException or NotSupportedException and not PlatformNotSupportedException or COMException;

    static bool CompleteJpeg(Stream input, CancellationToken token)
    {
        // WIC can fill missing scan lines without an error. Most files end with EOI.
        if (input.Length < 4 || input.ReadByte() != 0xff || input.ReadByte() != 0xd8) return false;
        input.Seek(-2, SeekOrigin.End);
        if (input.ReadByte() == 0xff && input.ReadByte() == 0xd9) return true;

        // Cameras can append data after EOI. Skip header segments first so a
        // thumbnail in EXIF cannot make a truncated main scan appear complete.
        input.Position = 2;
        while (input.ReadByte() == 0xff)
        {
            token.ThrowIfCancellationRequested();
            int marker;
            do
            {
                token.ThrowIfCancellationRequested();
                marker = input.ReadByte();
            } while (marker == 0xff);
            int hi = input.ReadByte(), lo = input.ReadByte();
            int length = hi * 256 + lo;
            if (hi < 0 || lo < 0 || length < 2) return false;
            input.Seek(length - 2, SeekOrigin.Current);
            if (marker != 0xda) continue;

            Span<byte> buffer = stackalloc byte[8192];
            int previous = -1, count;
            while ((count = input.Read(buffer)) > 0)
            {
                token.ThrowIfCancellationRequested();
                if ((previous == 0xff && buffer[0] == 0xd9) ||
                    buffer[..count].IndexOf((ReadOnlySpan<byte>)[0xff, 0xd9]) >= 0) return true;
                previous = buffer[count - 1];
            }
            break;
        }
        return false;
    }

    static byte[] FullRaw(FileInfo file, CancellationToken token)
    {
        try { return RenderFile(file, 0, token); }
        catch (Exception ex) when (ImageFailure(ex) || ex is ArgumentException or OverflowException)
        {
            // Keep the native status, never exception text that might include a path.
            string reason = ex is InvalidDataException && ex.Message.StartsWith("LibRaw ", StringComparison.Ordinal)
                ? ex.Message : ex.GetType().Name;
            AnalysisQueue.Diagnostic("full", file.Extension.ToLowerInvariant(), reason);
            throw;
        }
    }

    internal static BitmapSource ReadPartner(FileInfo file)
    {
        using var input = file.OpenRead();
        if (!CompleteJpeg(input, default)) throw new InvalidDataException("配对 JPEG 不完整");
        input.Position = 0;
        return Read(input, 0);
    }

    static byte[] RenderFile(FileInfo file, int limit, CancellationToken token, bool paired = false)
    {
        token.ThrowIfCancellationRequested();
        BitmapSource bmp;
        if (Catalog.IsRaw(file)) bmp = Raw.Read(file.FullName, limit, token);
        else
        {
            using var input = file.OpenRead();
            if (paired)
            {
                if (!CompleteJpeg(input, token)) throw new InvalidDataException("配对 JPEG 不完整");
                input.Position = 0;
                token.ThrowIfCancellationRequested();
            }
            bmp = Read(input, limit);
        }
        token.ThrowIfCancellationRequested();
        double scale = limit <= 0 ? 1 : (double)limit / Math.Max(bmp.PixelWidth, bmp.PixelHeight);
        if (scale < 1)
        {
            var scaled = new TransformedBitmap(bmp, new ScaleTransform(scale, scale));
            if (scaled.CanFreeze) scaled.Freeze();
            bmp = scaled;
        }
        var encoder = new JpegBitmapEncoder { QualityLevel = limit == 480 ? 82 : 96 };
        encoder.Frames.Add(BitmapFrame.Create(bmp, null, null, null));
        using var output = new MemoryStream();
        encoder.Save(output);
        return output.ToArray();
    }

    static BitmapSource ConvertToSrgb(BitmapSource source, ColorContext? sourceProfile)
    {
        if (sourceProfile == null) return source;
        try
        {
            var target = new ColorContext(PixelFormats.Bgra32);
            var converted = new ColorConvertedBitmap(source, sourceProfile, target, PixelFormats.Bgr24);
            if (converted.CanFreeze) converted.Freeze();
            return converted;
        }
        catch (Exception) { return source; }
    }

    public static BitmapSource Read(Stream input, int limit, bool applyOrientation = true)
    {
        using (input)
        {
            var frame = BitmapFrame.Create(input, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None);
            int angle = 1;
            ColorContext? profile = null;
            try
            {
                if (frame.ColorContexts is { Count: > 0 } ctxs) profile = ctxs[0];
                if (applyOrientation && frame.Metadata is BitmapMetadata m)
                    angle = Convert.ToInt32(m.GetQuery("/app1/ifd/{ushort=274}") ?? m.GetQuery("/ifd/{ushort=274}") ?? 1);
            }
            catch (Exception e) when (ImageFailure(e) || e is FormatException or OverflowException or InvalidCastException) { }
            int w = frame.PixelWidth, h = frame.PixelHeight;
            input.Position = 0;
            var bmp = new BitmapImage();
            bmp.BeginInit();
            bmp.CacheOption = BitmapCacheOption.OnLoad;
            bmp.StreamSource = input;
            if (limit > 0 && Math.Max(w, h) > limit)
            {
                if (w > h) bmp.DecodePixelWidth = limit;
                else bmp.DecodePixelHeight = limit;
            }
            bmp.EndInit();
            if (bmp.CanFreeze) bmp.Freeze();

            BitmapSource result = ConvertToSrgb(bmp, profile);
            if (angle != 1)
            {
                var t = new TransformGroup();
                if (angle is 2 or 4 or 5 or 7) t.Children.Add(new ScaleTransform(-1, 1));
                t.Children.Add(new RotateTransform(angle switch { 3 or 4 => 180, 6 or 7 => 90, 5 or 8 => 270, _ => 0 }));
                var rotated = new TransformedBitmap(result, t);
                if (rotated.CanFreeze) rotated.Freeze();
                result = rotated;
            }
            return result;
        }
    }
}

internal static class Raw
{
    internal readonly record struct PreviewLuma(double P50, double P75);

    const string Dll = "libraw.dll";
    [DllImport(Dll)] static extern nint libraw_init(uint flags);
    [DllImport(Dll, CharSet = CharSet.Unicode, ExactSpelling = true)] static extern int libraw_open_wfile(nint c, string name);
    [DllImport(Dll)] static extern int libraw_get_iwidth(nint c);
    [DllImport(Dll)] static extern int libraw_get_iheight(nint c);
    [DllImport(Dll)] static extern nint libraw_unpack_function_name(nint c);
    [DllImport(Dll)] static extern int libraw_unpack_thumb(nint c);
    [DllImport(Dll)] static extern int libraw_unpack(nint c);
    [DllImport(Dll)] static extern float libraw_get_cam_mul(nint c, int index);
    [DllImport(Dll)] static extern void libraw_set_user_mul(nint c, int index, float val);
    [DllImport(Dll)] static extern void libraw_set_no_auto_bright(nint c, int value);
    [DllImport(Dll)] static extern void libraw_set_output_color(nint c, int value);
    [DllImport(Dll)] static extern void libraw_set_output_bps(nint c, int value);
    [DllImport(Dll)] static extern void libraw_set_gamma(nint c, int index, float value);
    [DllImport(Dll)] static extern void libraw_set_highlight(nint c, int value);
    [DllImport(Dll)] static extern int libraw_dcraw_process(nint c);
    [DllImport(Dll)] static extern nint libraw_dcraw_make_mem_thumb(nint c, out int error);
    [DllImport(Dll)] static extern nint libraw_dcraw_make_mem_image(nint c, out int error);
    [DllImport(Dll)] static extern void libraw_dcraw_clear_mem(nint p);
    [DllImport(Dll)] static extern void libraw_close(nint c);

    // The stable decoder recognises Nikon HE but its unpack function returns -2.
    // Keep handles and pixel buffers paired with the library which allocated them.
    static class NikonHe
    {
        const string Library = "libraw_he.dll";
        [DllImport(Library)] internal static extern nint libraw_init(uint flags);
        [DllImport(Library, CharSet = CharSet.Unicode, ExactSpelling = true)] internal static extern int libraw_open_wfile(nint c, string name);
        [DllImport(Library)] internal static extern int libraw_unpack_thumb(nint c);
        [DllImport(Library)] internal static extern int libraw_unpack(nint c);
        [DllImport(Library)] internal static extern float libraw_get_cam_mul(nint c, int index);
        [DllImport(Library)] internal static extern void libraw_set_user_mul(nint c, int index, float val);
        [DllImport(Library)] internal static extern void libraw_set_no_auto_bright(nint c, int value);
        [DllImport(Library)] internal static extern void libraw_set_output_color(nint c, int value);
        [DllImport(Library)] internal static extern void libraw_set_output_bps(nint c, int value);
        [DllImport(Library)] internal static extern void libraw_set_gamma(nint c, int index, float value);
        [DllImport(Library)] internal static extern void libraw_set_highlight(nint c, int value);
        [DllImport(Library)] internal static extern int libraw_dcraw_process(nint c);
        [DllImport(Library)] internal static extern nint libraw_dcraw_make_mem_thumb(nint c, out int error);
        [DllImport(Library)] internal static extern nint libraw_dcraw_make_mem_image(nint c, out int error);
        [DllImport(Library)] internal static extern void libraw_dcraw_clear_mem(nint p);
        [DllImport(Library)] internal static extern void libraw_close(nint c);
    }

    static double SrgbToLinear(double x) =>
        x <= 0.04045 ? x / 12.92 : Math.Pow((x + 0.055) / 1.055, 2.4);

    static double LinearToSrgb(double x)
    {
        x = Math.Clamp(x, 0.0, 1.0);
        return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.Pow(x, 1.0 / 2.4) - 0.055;
    }

    static PreviewLuma? TryMeasurePreview(nint c, bool he)
    {
        try
        {
            int rc = he ? NikonHe.libraw_unpack_thumb(c) : libraw_unpack_thumb(c);
            if (rc != 0) return null;
            nint p = he ? NikonHe.libraw_dcraw_make_mem_thumb(c, out int err) : libraw_dcraw_make_mem_thumb(c, out err);
            if (p == 0) return null;
            try
            {
                var preview = Decode(p, 200, err, he, target: null, ownsMemory: false);
                return MeasureBitmapLuma(preview);
            }
            finally
            {
                if (he) NikonHe.libraw_dcraw_clear_mem(p);
                else libraw_dcraw_clear_mem(p);
            }
        }
        catch (Exception e) when (Pictures.ImageFailure(e))
        {
            return null;
        }
    }

    internal static PreviewLuma MeasureBitmapLuma(BitmapSource bmp)
    {
        BitmapSource src = bmp.Format == PixelFormats.Bgr24 || bmp.Format == PixelFormats.Rgb24
            ? bmp : new FormatConvertedBitmap(bmp, PixelFormats.Rgb24, null, 0);
        bool isBgr = src.Format == PixelFormats.Bgr24;
        int w = src.PixelWidth, h = src.PixelHeight;
        int stride = w * 3;
        var pixels = new byte[stride * h];
        src.CopyPixels(pixels, stride, 0);
        int stepY = Math.Max(1, h / 96), stepX = Math.Max(1, w / 96);
        var vals = new List<double>((h / stepY + 1) * (w / stepX + 1));
        for (int y = 0; y < h; y += stepY)
        {
            int rowOff = y * stride;
            for (int x = 0; x < w; x += stepX)
            {
                int i = rowOff + x * 3;
                double r = (isBgr ? pixels[i + 2] : pixels[i]) / 255.0;
                double g = pixels[i + 1] / 255.0;
                double b = (isBgr ? pixels[i] : pixels[i + 2]) / 255.0;
                vals.Add(0.2126 * r + 0.7152 * g + 0.0722 * b);
            }
        }
        vals.Sort();
        if (vals.Count == 0) return new PreviewLuma(0.5, 0.75);
        double p50 = vals[vals.Count / 2];
        double p75 = vals[(int)(vals.Count * 0.75)];
        return new PreviewLuma(SrgbToLinear(p50), SrgbToLinear(p75));
    }

    // Apply camera as-shot WB, highlight=0 (prevents LibRaw's 1/max(wb) exposure crush),
    // and 16-bit linear output so post-process tone calibration runs at full sensor precision.
    static void ConfigureColor(nint c, bool he)
    {
        float m0 = he ? NikonHe.libraw_get_cam_mul(c, 0) : libraw_get_cam_mul(c, 0);
        float m1 = he ? NikonHe.libraw_get_cam_mul(c, 1) : libraw_get_cam_mul(c, 1);
        float m2 = he ? NikonHe.libraw_get_cam_mul(c, 2) : libraw_get_cam_mul(c, 2);
        float m3 = he ? NikonHe.libraw_get_cam_mul(c, 3) : libraw_get_cam_mul(c, 3);
        if (m0 > 0f && m1 > 0f && m2 > 0f)
        {
            if (m3 <= 0f) m3 = m1;
            if (he)
            {
                NikonHe.libraw_set_user_mul(c, 0, m0);
                NikonHe.libraw_set_user_mul(c, 1, m1);
                NikonHe.libraw_set_user_mul(c, 2, m2);
                NikonHe.libraw_set_user_mul(c, 3, m3);
            }
            else
            {
                libraw_set_user_mul(c, 0, m0);
                libraw_set_user_mul(c, 1, m1);
                libraw_set_user_mul(c, 2, m2);
                libraw_set_user_mul(c, 3, m3);
            }
        }
        if (he)
        {
            NikonHe.libraw_set_no_auto_bright(c, 1);
            NikonHe.libraw_set_output_color(c, 1);
            NikonHe.libraw_set_output_bps(c, 16);
            NikonHe.libraw_set_gamma(c, 0, 1f);
            NikonHe.libraw_set_gamma(c, 1, 1f);
            NikonHe.libraw_set_highlight(c, 0);
        }
        else
        {
            libraw_set_no_auto_bright(c, 1);
            libraw_set_output_color(c, 1);
            libraw_set_output_bps(c, 16);
            libraw_set_gamma(c, 0, 1f);
            libraw_set_gamma(c, 1, 1f);
            libraw_set_highlight(c, 0);
        }
    }

    internal static BitmapSource ReadHe(string file, CancellationToken token, PreviewLuma? target = null)
    {
        token.ThrowIfCancellationRequested();
        var c = NikonHe.libraw_init(0);
        if (c == 0) throw new OutOfMemoryException();
        try
        {
            int result = Check(NikonHe.libraw_open_wfile(c, file));
            if (result != 0) throw new InvalidDataException($"LibRaw HE open {result}");
            token.ThrowIfCancellationRequested();
            target ??= TryMeasurePreview(c, he: true);
            result = Check(NikonHe.libraw_unpack(c));
            if (result != 0) throw new InvalidDataException($"LibRaw HE unpack {result}");
            token.ThrowIfCancellationRequested();
            ConfigureColor(c, he: true);
            result = Check(NikonHe.libraw_dcraw_process(c));
            if (result != 0) throw new InvalidDataException($"LibRaw HE process {result}");
            token.ThrowIfCancellationRequested();
            var memory = NikonHe.libraw_dcraw_make_mem_image(c, out int status);
            return Decode(memory, 0, status, he: true, target: target);
        }
        finally { NikonHe.libraw_close(c); }
    }

    // libraw_const.h: resource exhaustion and cancellation must reach the caller.
    static int Check(int status)
    {
        if (status is -100007 or -100013) throw new OutOfMemoryException();
        if (status == -100010) throw new OperationCanceledException();
        return status;
    }

    public static BitmapSource Read(string file, int limit, CancellationToken token = default)
    {
        token.ThrowIfCancellationRequested();
        var c = libraw_init(0);
        if (c == 0) throw new OutOfMemoryException();
        int width = 0, height = 0;
        try
        {
            int statusOpen = Check(libraw_open_wfile(c, file));
            if (statusOpen != 0) throw new InvalidDataException($"LibRaw open {statusOpen}");
            if (limit == 0)
            {
                width = libraw_get_iwidth(c);
                height = libraw_get_iheight(c);
            }
            token.ThrowIfCancellationRequested();
            PreviewLuma? target = null;
            if (limit != 0 && Check(libraw_unpack_thumb(c)) == 0)
            {
                try
                {
                    token.ThrowIfCancellationRequested();
                    var preview = Decode(libraw_dcraw_make_mem_thumb(c, out int error), limit, error);
                    if (Math.Max(preview.PixelHeight, preview.PixelWidth) >= Math.Min(1024, limit / 2)) return preview;
                    target = MeasureBitmapLuma(preview);
                }
                catch (Exception e) when (Pictures.ImageFailure(e)) { }
            }
            token.ThrowIfCancellationRequested();
            if (limit < 0) throw new InvalidDataException("无内嵌预览");
            if (limit == 0) target = TryMeasurePreview(c, he: false);
            if (Path.GetExtension(file).Equals(".nef", StringComparison.OrdinalIgnoreCase) &&
               Marshal.PtrToStringAnsi(libraw_unpack_function_name(c)) == "nikon_he_load_raw()")
                return ReadHe(file, token, target);
            int unpack = Check(libraw_unpack(c));
            if (unpack != 0) throw new InvalidDataException($"LibRaw unpack {unpack}");
            token.ThrowIfCancellationRequested();
            ConfigureColor(c, he: false);
            int process = Check(libraw_dcraw_process(c));
            if (process != 0) throw new InvalidDataException($"LibRaw process {process}");
            token.ThrowIfCancellationRequested();
            return Decode(libraw_dcraw_make_mem_image(c, out int status), limit, status, he: false, target: target);
        }
        catch (Exception ex) when (limit == 0 && width > 0 && height > 0 && Pictures.ImageFailure(ex))
        {
            token.ThrowIfCancellationRequested();
            // A registered Windows RAW codec may handle a compression LibRaw cannot.
            // Reject generic TIFF readers and codecs that only return a reduced preview.
            try
            {
                using var stream = File.OpenRead(file);
                var decoder = BitmapDecoder.Create(stream, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None);
                if (decoder.CodecInfo.FileExtensions.Split(',').Any(ext =>
                    ext.Trim().Equals(Path.GetExtension(file), StringComparison.OrdinalIgnoreCase)))
                {
                    var frame = decoder.Frames[0];
                    if (Math.Max(frame.PixelWidth, frame.PixelHeight) >= Math.Max(width, height) &&
                       Math.Min(frame.PixelWidth, frame.PixelHeight) >= Math.Min(width, height))
                    {
                        token.ThrowIfCancellationRequested();
                        // Avoid double-rotating when the WIC RAW codec already oriented the frame.
                        bool alreadyOriented = (frame.PixelHeight > frame.PixelWidth) == (height > width);
                        return Pictures.Read(File.OpenRead(file), 0, applyOrientation: !alreadyOriented);
                    }
                }
            }
            catch (Exception e) when (Pictures.ImageFailure(e) || e is ArgumentException) { }
            throw;
        }
        finally { libraw_close(c); }
    }

    static byte[] BuildCalibratedLut(double gain)
    {
        var lut = new byte[65536];
        const double knee = 0.72;
        const double span = 1.0 - knee;
        bool shoulder = gain > 1.05;
        for (int i = 0; i < 65536; i++)
        {
            double lin = (i / 65535.0) * gain;
            if (shoulder && lin > knee)
            {
                double over = lin - knee;
                lin = knee + span * (over / (over + span));
            }
            lut[i] = (byte)Math.Clamp((int)Math.Round(LinearToSrgb(lin) * 255.0), 0, 255);
        }
        return lut;
    }

    static BitmapSource Decode16Calibrated(nint dataPtr, int w, int h, PreviewLuma? target)
    {
        int rowSamples = w * 3;
        long rowBytes = rowSamples * 2L;
        var rowBuf = new short[rowSamples];

        // Sample ~96x96 grid in linear light (<0.5 ms) to match embedded camera preview exposure.
        int stepY = Math.Max(1, h / 96), stepX = Math.Max(1, w / 96);
        var vals = new List<double>((h / stepY + 1) * (w / stepX + 1));
        for (int y = 0; y < h; y += stepY)
        {
            Marshal.Copy(dataPtr + (nint)(y * rowBytes), rowBuf, 0, rowSamples);
            for (int x = 0; x < w; x += stepX)
            {
                int i = x * 3;
                double r = (ushort)rowBuf[i] / 65535.0;
                double g = (ushort)rowBuf[i + 1] / 65535.0;
                double b = (ushort)rowBuf[i + 2] / 65535.0;
                vals.Add(0.2126 * r + 0.7152 * g + 0.0722 * b);
            }
        }
        vals.Sort();
        double gain = 1.0;
        if (vals.Count > 0)
        {
            if (target is { } t)
            {
                double r50 = Math.Max(vals[vals.Count / 2], 0.004);
                double r75 = Math.Max(vals[(int)(vals.Count * 0.75)], 0.008);
                double t50 = Math.Max(t.P50, 0.004);
                double t75 = Math.Max(t.P75, 0.008);
                gain = Math.Exp(0.55 * Math.Log(t50 / r50) + 0.45 * Math.Log(t75 / r75));
                gain = Math.Clamp(gain, 0.65, 8.0);
            }
            else
            {
                double p98 = vals[Math.Min(vals.Count - 1, (int)(vals.Count * 0.985))];
                if (p98 >= 0.015) gain = Math.Clamp(0.85 / p98, 0.80, 5.0);
            }
        }

        var lut = BuildCalibratedLut(gain);
        var rgb8 = new byte[checked(w * h * 3)];
        int dst = 0;
        for (int y = 0; y < h; y++)
        {
            Marshal.Copy(dataPtr + (nint)(y * rowBytes), rowBuf, 0, rowSamples);
            for (int x = 0; x < rowSamples; x++)
                rgb8[dst++] = lut[(ushort)rowBuf[x]];
        }
        var bmp = BitmapSource.Create(w, h, 96, 96, PixelFormats.Rgb24, null, rgb8, rowSamples);
        if (bmp.CanFreeze) bmp.Freeze();
        return bmp;
    }

    static BitmapSource Decode(nint p, int limit, int status, bool he = false, PreviewLuma? target = null, bool ownsMemory = true)
    {
        if (p == 0) { Check(status); throw new InvalidDataException(); }
        try
        {
            int h = (ushort)Marshal.ReadInt16(p, 4), w = (ushort)Marshal.ReadInt16(p, 6), size = Marshal.ReadInt32(p, 12);
            if (size <= 0 || size > 600_000_000) throw new InvalidDataException();
            if (Marshal.ReadInt32(p) == 1)
            {
                var jpg = new byte[size];
                Marshal.Copy(p + 16, jpg, 0, size);
                return Pictures.Read(new MemoryStream(jpg), limit);
            }
            short colors = Marshal.ReadInt16(p, 8), bits = Marshal.ReadInt16(p, 10);
            if (colors != 3 || w <= 0 || h <= 0) throw new InvalidDataException();
            if (bits == 16 && size == w * (long)h * 6)
                return Decode16Calibrated(p + 16, w, h, target);
            if (bits != 8 || size != w * (long)h * 3)
                throw new InvalidDataException();
            var bmp = BitmapSource.Create(w, h, 96, 96, PixelFormats.Rgb24, null, p + 16, size, w * 3);
            if (bmp.CanFreeze) bmp.Freeze();
            return bmp;
        }
        finally
        {
            if (ownsMemory)
            {
                if (he) NikonHe.libraw_dcraw_clear_mem(p);
                else libraw_dcraw_clear_mem(p);
            }
        }
    }
}
