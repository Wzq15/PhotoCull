using System.Runtime.InteropServices;
using System.Xml.Linq;
using System.Text.RegularExpressions;

namespace PhotoCull;

internal record Selection(Shot Shot, string Category, int? Stars);

internal static class Transfer
{
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool MoveFileEx(string source, string dest, uint flags);

    internal static bool SameRoot(string from, string to) =>
        string.Equals(Path.GetPathRoot(from), Path.GetPathRoot(to), StringComparison.OrdinalIgnoreCase);

    static void Move(string from, string to)
    {
        // No MOVEFILE_COPY_ALLOWED: never fall back to copy/delete across volumes.
        if (!SameRoot(from, to) || !MoveFileEx(from, to, 0))
            throw new IOException("移动失败，请检查同盘、权限和文件占用");
    }

    public static bool Valid(string name) => name.Length is > 0 and <= 120 && name == name.Trim()
        && !name.EndsWith('.') && name.IndexOfAny(Path.GetInvalidFileNameChars()) < 0
        && !Regex.IsMatch(name, @"^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³]) *(?:\.|$)", RegexOptions.IgnoreCase);

    static XDocument Rated(string? path, int stars)
    {
        var rdf = Catalog.RdfNs;
        var x = Catalog.XmpMetaNs;
        var doc = path == null
            ? new XDocument(new XElement(x + "xmpmeta", new XAttribute(XNamespace.Xmlns + "x", x),
                new XElement(rdf + "RDF", new XAttribute(XNamespace.Xmlns + "rdf", rdf),
                new XElement(rdf + "Description", new XAttribute(rdf + "about", "")))))
            : Catalog.LoadSidecar(path);

        var (desc, field, _) = Catalog.InspectSidecar(doc);
        if (field == null)
        {
            if (desc.GetNamespaceOfPrefix("xmp") == null)
                desc.SetAttributeValue(XNamespace.Xmlns + "xmp", Catalog.Xmp);
            desc.SetAttributeValue(XName.Get("Rating", Catalog.Xmp), stars);
        }
        else if (field is XAttribute a)
        {
            a.SetValue(stars);
        }
        else if (field is XElement e)
        {
            e.SetValue(stars);
        }
        return doc;
    }

    public static void One(Selection item, string target, bool move)
    {
        var s = item.Shot;
        if (item.Category != "" && !Valid(item.Category)) throw new InvalidDataException("目录名无效");
        var folderPath = Path.Combine(target, item.Category);
        if (Directory.Exists(folderPath) && new DirectoryInfo(folderPath).Attributes.HasFlag(FileAttributes.ReparsePoint))
            throw new IOException("跳过链接目录");

        var files = s.Members.ToList();
        foreach (var f in files)
            if (Catalog.Identity(f) != Catalog.Identity(new FileInfo(f.FullName)) || f.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("原片已改变");
        if (s.Ambiguous && (move || s.Sidecar != null || item.Stars != null)) throw new IOException("同名文件归属不明");
        var sidePath = Path.ChangeExtension(s.Primary.FullName, ".xmp");
        if (File.Exists(sidePath) != (s.Sidecar != null)) throw new IOException("旁车文件有变化");

        string Dest(string name) => Path.Combine(folderPath, name);
        var xmp = Dest(Path.GetFileName(sidePath));
        if (files.Any(f => File.Exists(Dest(f.Name))) || File.Exists(xmp)) throw new IOException("目标已有同名文件");
        // Prevent unrelated same-stem photos from different source folders from accidentally pairing or sharing XMP ratings.
        if (Directory.Exists(folderPath))
        {
            var stem = Path.GetFileNameWithoutExtension(s.Primary.Name);
            foreach (var existing in Directory.EnumerateFiles(folderPath, stem + ".*"))
            {
                var existingName = Path.GetFileName(existing);
                if (string.Equals(Path.GetFileNameWithoutExtension(existingName), stem, StringComparison.OrdinalIgnoreCase)
                    && Catalog.IsSupportedFile(Path.GetExtension(existingName)))
                    throw new IOException("目标已有同主名文件，已跳过以避免错误配对或星级冲突");
            }
        }

        XDocument? doc = !move && item.Stars is >= 0 and <= 5 ? Rated(s.Sidecar, item.Stars.Value) : null;
        if (s.Sidecar != null && doc == null) files.Add(new FileInfo(s.Sidecar));

        var folder = Directory.CreateDirectory(folderPath);
        if (folder.Attributes.HasFlag(FileAttributes.ReparsePoint)) throw new IOException("跳过链接目录");

        var done = new Stack<(string from, string to)>();
        var temps = new List<string>();
        try
        {
            foreach (var f in files)
            {
                var dest = Dest(f.Name);
                if (move)
                {
                    Move(f.FullName, dest);
                    done.Push((f.FullName, dest));
                }
                else
                {
                    // Write to a sibling temp file first so interrupted copies never leave partial finals.
                    var temp = dest + "." + Guid.NewGuid().ToString("N")[..8] + ".part";
                    temps.Add(temp);
                    using (var input = f.OpenRead())
                    using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 131072))
                    {
                        input.CopyTo(output);
                        output.Flush(true);
                        if (input.Length != output.Length) throw new IOException("文件长度不符");
                    }
                    File.Move(temp, dest);
                    temps.Remove(temp);
                    done.Push((f.FullName, dest));
                }
            }
            if (doc != null)
            {
                var tempXmp = xmp + "." + Guid.NewGuid().ToString("N")[..8] + ".part";
                temps.Add(tempXmp);
                using (var stream = new FileStream(tempXmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    doc.Save(stream, SaveOptions.DisableFormatting);
                    stream.Flush(true);
                }
                File.Move(tempXmp, xmp);
                temps.Remove(tempXmp);
                done.Push(("", xmp));
            }
        }
        catch
        {
            foreach (var t in temps)
            {
                try { if (File.Exists(t)) File.Delete(t); } catch { }
            }
            bool failed = false;
            foreach (var pair in done)
            {
                try
                {
                    if (move) Move(pair.to, pair.from);
                    else File.Delete(pair.to);
                }
                catch { failed = true; }
            }
            if (failed) throw new IOException("回滚未完成，请检查源与目标目录");
            throw;
        }
    }
}
