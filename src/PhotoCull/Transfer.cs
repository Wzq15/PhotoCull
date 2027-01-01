using System.Runtime.InteropServices;
using System.Xml.Linq;
using System.Text.RegularExpressions;

namespace PhotoCull;

internal record Selection(Shot Shot,string Category,int? Stars);

internal static class Transfer
{
    [DllImport("kernel32",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool MoveFileEx(string source,string dest,uint flags);

    internal static bool SameRoot(string from,string to) =>
        string.Equals(Path.GetPathRoot(from),Path.GetPathRoot(to),StringComparison.OrdinalIgnoreCase);

    static void Move(string from,string to)
    {
        // No MOVEFILE_COPY_ALLOWED: never fall back to copy/delete across volumes.
        if(!SameRoot(from,to) || !MoveFileEx(from,to,0))
            throw new IOException("移动失败，请检查同盘、权限和文件占用");
    }

    public static bool Valid(string name) => name.Length is >0 and <=120 && name==name.Trim()
        && !name.EndsWith('.') && name.IndexOfAny(Path.GetInvalidFileNameChars())<0
        && !Regex.IsMatch(name,@"^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³]) *(?:\.|$)",RegexOptions.IgnoreCase);

    static XDocument Rated(string? path,int stars)
    {
        XNamespace rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#";
        XNamespace x="adobe:ns:meta/";
        var doc=path==null ? new XDocument(new XElement(x+"xmpmeta",new XAttribute(XNamespace.Xmlns+"x",x),
            new XElement(rdf+"RDF",new XAttribute(XNamespace.Xmlns+"rdf",rdf),
            new XElement(rdf+"Description",new XAttribute(rdf+"about",""))))) : Catalog.LoadSidecar(path);
        var containers=doc.Descendants(rdf+"RDF").Take(2).ToArray();
        if(containers.Length!=1 || (containers[0]!=doc.Root &&
            (containers[0].Parent!=doc.Root || doc.Root?.Name!=x+"xmpmeta")))
            throw new InvalidDataException("XMP 结构不明");
        // A nested description or a different subject can describe another asset.
        var descriptions=containers[0].Elements(rdf+"Description")
            .Where(d=>string.IsNullOrEmpty((string?)d.Attribute(rdf+"about"))
                && d.Attribute(rdf+"nodeID")==null && d.Attribute(rdf+"ID")==null).ToArray();
        var desc=descriptions.FirstOrDefault() ?? throw new InvalidDataException("XMP 归属不明");
        var fields=Catalog.Ratings(doc).ToArray();
        if(fields.Length>1) throw new InvalidDataException("XMP 评分冲突");
        if(fields.Length==0) {
            if(desc.GetNamespaceOfPrefix("xmp")==null)
                desc.SetAttributeValue(XNamespace.Xmlns+"xmp",Catalog.Xmp);
            desc.SetAttributeValue(XName.Get("Rating",Catalog.Xmp),stars);
        } else {
            var field=fields[0];
            if(!descriptions.Contains(field.Parent)) throw new InvalidDataException("XMP 评分归属不明");
            if(field is XAttribute a && Catalog.Rating(a.Value)!=null) a.SetValue(stars);
            else if(field is XElement e && !e.HasElements && Catalog.Rating(e.Value)!=null
                && !e.Attributes().Any(attr=>!attr.IsNamespaceDeclaration))
                e.SetValue(stars);
            else throw new InvalidDataException("XMP 评分结构不明");
        }
        return doc;
    }

    public static void One(Selection item,string target,bool move)
    {
        var s=item.Shot;
        if(item.Category!="" && !Valid(item.Category)) throw new InvalidDataException("目录名无效");
        var folder=Directory.CreateDirectory(Path.Combine(target,item.Category));
        if(folder.Attributes.HasFlag(FileAttributes.ReparsePoint)) throw new IOException("跳过链接目录");
        var files=s.Members.ToList();
        foreach(var f in files)
            if(Catalog.Identity(f)!=Catalog.Identity(new FileInfo(f.FullName)) || f.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("原片已改变");
        if(s.Ambiguous && (move || s.Sidecar!=null || item.Stars!=null)) throw new IOException("同名文件归属不明");
        var sidePath=Path.ChangeExtension(s.Primary.FullName,".xmp");
        if(File.Exists(sidePath)!=(s.Sidecar!=null)) throw new IOException("旁车文件有变化");
        string Dest(string name)=>Path.Combine(folder.FullName,name);
        var xmp=Dest(Path.GetFileName(sidePath));
        if(files.Any(f=>File.Exists(Dest(f.Name))) || File.Exists(xmp)) throw new IOException("目标已有同名文件");
        XDocument? doc=!move && item.Stars is >=0 and <=5 ? Rated(s.Sidecar,item.Stars.Value) : null;
        if(s.Sidecar!=null && doc==null) files.Add(new FileInfo(s.Sidecar));
        var done=new Stack<(string from,string to)>();
        try {
            foreach(var f in files) {
                var dest=Dest(f.Name);
                if(move) Move(f.FullName,dest);
                else {
                    using var input=f.OpenRead();
                    using var output=new FileStream(dest,FileMode.CreateNew);
                    done.Push((f.FullName,dest));
                    input.CopyTo(output);
                    output.Flush(true);
                    if(input.Length!=output.Length) throw new IOException("文件长度不符");
                    continue;
                }
                done.Push((f.FullName,dest));
            }
            if(doc!=null) {
                using var stream=new FileStream(xmp,FileMode.CreateNew);
                done.Push(("",xmp));
                doc.Save(stream,SaveOptions.DisableFormatting);
            }
        } catch {
            bool failed=false;
            foreach(var pair in done) {
                try {
                    if(move) Move(pair.to,pair.from);
                    else File.Delete(pair.to);
                } catch { failed=true; }
            }
            if(failed) throw new IOException("回滚未完成，请检查源与目标目录");
            throw;
        }
    }
}
