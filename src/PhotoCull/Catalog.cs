global using System.IO;
global using System.Text.Json;
using System.Security.Cryptography;
using System.Text;
using System.Xml.Linq;
using MetadataExtractor;
using MetadataExtractor.Formats.Exif;
using MetadataExtractor.Formats.Xmp;
using Dir = System.IO.Directory;

namespace PhotoCull;

internal record Shot(string Id, FileInfo Primary, FileInfo? Partner, string? Sidecar, bool Ambiguous, string RelDir = "")
{
    public IEnumerable<FileInfo> Members => Partner is null ? [Primary] : [Primary, Partner];
    public object Summary => new {
        id = Id, name = Primary.Name, pair = Partner?.Name, ambiguous = Ambiguous,
        bytes = Members.Sum(f => f.Length), raw = Catalog.IsRaw(Primary),
        format = Primary.Extension.TrimStart('.').ToUpperInvariant(),
        folder = RelDir
    };
}

internal static class Catalog
{
    static readonly HashSet<string> Raws = new(
        ".3fr .arw .cr2 .cr3 .crw .dng .erf .fff .iiq .kdc .mos .mrw .nef .nrw .orf .pef .raf .raw .rw2 .rwl .sr2 .srf .srw .x3f".Split(' '),
        StringComparer.OrdinalIgnoreCase);

    public static bool IsRaw(FileInfo f) => Raws.Contains(f.Extension);
    public static bool IsJpeg(FileInfo f) => f.Extension.ToLowerInvariant() is ".jpg" or ".jpeg";
    public static bool IsSupportedFile(string ext) =>
        Raws.Contains(ext) || ext.ToLowerInvariant() is ".jpg" or ".jpeg" or ".png" or ".tif" or ".tiff" or ".webp" or ".bmp" or ".xmp";
    public static string Key(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)))[..32];
    public static string Identity(FileInfo f) => $"{f.FullName}|{f.Length}|{f.LastWriteTimeUtc.Ticks}";

    public static IEnumerable<Shot> Scan(string root, CancellationToken token, bool includeSubfolders = false)
    {
        var rootInfo = new DirectoryInfo(root);
        var fullRoot = Path.TrimEndingDirectorySeparator(rootInfo.FullName);
        var opts = new EnumerationOptions {
            RecurseSubdirectories = includeSubfolders,
            IgnoreInaccessible = true,
            AttributesToSkip = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint
        };
        var groups = new Dictionary<(string Dir, string Stem), List<FileInfo>>(FolderStemComparer.Instance);
        foreach (var f in rootInfo.EnumerateFiles("*", opts))
        {
            token.ThrowIfCancellationRequested();
            if (!IsSupportedFile(f.Extension)) continue;
            var parent = Path.TrimEndingDirectorySeparator(f.DirectoryName ?? fullRoot);
            var relDir = parent.Equals(fullRoot, StringComparison.OrdinalIgnoreCase)
                ? ""
                : Path.GetRelativePath(fullRoot, parent).Replace('\\', '/');
            var stem = Path.GetFileNameWithoutExtension(f.Name);
            var key = (relDir, stem);
            if (!groups.TryGetValue(key, out var files)) groups[key] = files = [];
            files.Add(f);
        }
        foreach (var entry in groups.OrderBy(g => g.Key.Dir, StringComparer.OrdinalIgnoreCase).ThenBy(g => g.Key.Stem, StringComparer.OrdinalIgnoreCase))
        {
            var relDir = entry.Key.Dir;
            var files = entry.Value;
            var side = files.FirstOrDefault(f => f.Extension.Equals(".xmp", StringComparison.OrdinalIgnoreCase));
            if (side != null) files.Remove(side);
            var raw = files.Where(IsRaw).ToList();
            var jpeg = files.Where(IsJpeg).ToList();
            var paired = raw.Count == 1 && jpeg.Count == 1;
            if (paired) files.Remove(jpeg[0]);
            foreach (var f in files)
            {
                var partner = paired && f == raw[0] ? jpeg[0] : null;
                var id = Key(Identity(f) + (partner == null ? "" : "|" + Identity(partner)));
                yield return new(id, f, partner, side?.FullName, files.Count > 1, relDir);
            }
        }
    }

    sealed class FolderStemComparer : IEqualityComparer<(string Dir, string Stem)>
    {
        public static readonly FolderStemComparer Instance = new();
        public bool Equals((string Dir, string Stem) a, (string Dir, string Stem) b) =>
            StringComparer.OrdinalIgnoreCase.Equals(a.Dir, b.Dir) && StringComparer.OrdinalIgnoreCase.Equals(a.Stem, b.Stem);
        public int GetHashCode((string Dir, string Stem) x) =>
            HashCode.Combine(StringComparer.OrdinalIgnoreCase.GetHashCode(x.Dir), StringComparer.OrdinalIgnoreCase.GetHashCode(x.Stem));
    }

    public const string Xmp = "http://ns.adobe.com/xap/1.0/";
    public static readonly XNamespace RdfNs = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    public static readonly XNamespace XmpMetaNs = "adobe:ns:meta/";

    public static int? Rating(string? value) =>
        int.TryParse(value, out int n) && n is >= -1 and <= 5 ? n : null;

    public static XDocument LoadSidecar(string path)
    {
        if (new FileInfo(path).Length > 8_000_000) throw new InvalidDataException("XMP 过大");
        using var input = System.Xml.XmlReader.Create(path, new() {
            DtdProcessing = System.Xml.DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = 8_000_000 });
        return XDocument.Load(input, LoadOptions.PreserveWhitespace);
    }

    public static IEnumerable<XObject> Ratings(XDocument doc)
    {
        var key = XName.Get("Rating", Xmp);
        return doc.Descendants().Attributes(key).Cast<XObject>().Concat(doc.Descendants(key));
    }

    // Unified structural and ownership validation shared by both browsing (ReadInfo) and export (Transfer.Rated).
    public static (XElement Description, XObject? Field, int? Stars) InspectSidecar(XDocument doc)
    {
        var containers = doc.Descendants(RdfNs + "RDF").Take(2).ToArray();
        if (containers.Length != 1 || (containers[0] != doc.Root &&
            (containers[0].Parent != doc.Root || doc.Root?.Name != XmpMetaNs + "xmpmeta")))
            throw new InvalidDataException("XMP 结构不明");

        var descriptions = containers[0].Elements(RdfNs + "Description")
            .Where(d => string.IsNullOrEmpty((string?)d.Attribute(RdfNs + "about"))
                && d.Attribute(RdfNs + "nodeID") == null && d.Attribute(RdfNs + "ID") == null).ToArray();
        var desc = descriptions.FirstOrDefault() ?? throw new InvalidDataException("XMP 归属不明");

        var fields = Ratings(doc).ToArray();
        if (fields.Length > 1) throw new InvalidDataException("XMP 评分冲突");
        if (fields.Length == 0) return (desc, null, null);

        var field = fields[0];
        if (!descriptions.Contains(field.Parent)) throw new InvalidDataException("XMP 评分归属不明");

        if (field is XAttribute a)
        {
            if (Rating(a.Value) is not int stars) throw new InvalidDataException("XMP 评分无效");
            return (desc, a, stars);
        }
        if (field is XElement e && !e.HasElements && !e.Attributes().Any(attr => !attr.IsNamespaceDeclaration))
        {
            if (Rating(e.Value) is not int stars) throw new InvalidDataException("XMP 评分无效");
            return (desc, e, stars);
        }
        throw new InvalidDataException("XMP 评分结构不明");
    }

    public static Dictionary<string, string> ReadInfo(Shot s)
    {
        var info = new Dictionary<string, string>();
        void Put(string k, string? v)
        {
            if (!string.IsNullOrWhiteSpace(v)) info.TryAdd(k, v.Trim()[..Math.Min(v.Trim().Length, 150)]);
        }
        if (!string.IsNullOrEmpty(s.RelDir)) Put("folder", s.RelDir);
        foreach (var file in s.Members)
        {
            string prefix = file == s.Primary ? "primary" : "partner";
            try
            {
                var dirs = ImageMetadataReader.ReadMetadata(file.FullName);
                var jpeg = dirs.OfType<MetadataExtractor.Formats.Jpeg.JpegDirectory>().FirstOrDefault();
                if (jpeg != null)
                {
                    Put("width", jpeg.GetString(MetadataExtractor.Formats.Jpeg.JpegDirectory.TagImageWidth));
                    Put("height", jpeg.GetString(MetadataExtractor.Formats.Jpeg.JpegDirectory.TagImageHeight));
                }
                foreach (var d in dirs.OfType<ExifDirectoryBase>().Where(d => d is ExifIfd0Directory or ExifSubIfdDirectory))
                {
                    Put("camera", d.GetString(0x110));
                    Put("orientation", d.GetString(0x112));
                    Put("date", d.GetString(0x9003));
                    Put("lens", d.GetString(0xa434));
                    Put("iso", d.GetString(0x8827));
                    Put("shutter", d.GetDescription(0x829a));
                    Put("aperture", d.GetDescription(0x829d));
                    Put("focal", d.GetDescription(0x920a));
                    Put("equiv", d.GetDescription(0xa405));
                    Put("ev", d.GetDescription(0x9204));
                    Put("program", d.GetDescription(0x8822));
                    Put("meter", d.GetDescription(0x9207));
                    Put("flash", d.GetDescription(0x9209));
                    Put("space", d.GetDescription(0xa001));
                    Put("width", d.GetString(0xa002) ?? d.GetString(256));
                    Put("height", d.GetString(0xa003) ?? d.GetString(257));
                    Put(prefix, Rating(d.GetString(0x4746))?.ToString());
                }
                foreach (var d in dirs.OfType<XmpDirectory>())
                    Put(prefix + "Xmp", Rating(d.XmpMeta?.GetPropertyString(Xmp, "Rating"))?.ToString());
            }
            catch (Exception) { Put(prefix + "Error", "元数据不完整"); }
            // CR3 and some other containers expose the embedded XMP outside the EXIF directory.
            if (IsRaw(file) && !info.ContainsKey(prefix + "Xmp"))
            {
                try
                {
                    using var stream = file.OpenRead();
                    byte[] buf = System.Buffers.ArrayPool<byte>.Shared.Rent(131072);
                    try
                    {
                        int n = stream.ReadAtLeast(buf.AsSpan(0, 131072), 131072, false);
                        if (buf.AsSpan(0, n).IndexOf("xmp:Rating"u8) >= 0)
                        {
                            var match = System.Text.RegularExpressions.Regex.Match(
                                Encoding.Latin1.GetString(buf, 0, n), @"xmp:Rating\s*(?:=\s*[""']|>)\s*(-?[0-5])\s*[""'<]");
                            if (match.Success)
                            {
                                if (Rating(match.Groups[1].Value) is int stars) Put(prefix + "Xmp", stars.ToString());
                                else Put(prefix + "Error", "内嵌 XMP 评分无效");
                            }
                        }
                    }
                    finally { System.Buffers.ArrayPool<byte>.Shared.Return(buf); }
                }
                catch (Exception) { Put(prefix + "Error", "读取失败"); }
            }
        }
        if (s.Sidecar != null)
        {
            try
            {
                var (_, _, stars) = InspectSidecar(LoadSidecar(s.Sidecar));
                if (stars is int value) Put("side", value.ToString());
            }
            catch (InvalidDataException ex) { Put("error", ex.Message); }
            catch (Exception) { Put("error", "XMP 不可读或结构无效"); }
        }
        return info;
    }
}
