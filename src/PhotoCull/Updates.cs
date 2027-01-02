using Microsoft.Win32;
using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace PhotoCull;

internal record Release(string Tag,string Name,long Size,string Digest)
{
    public const string Repo="Wzq15/PhotoCull";
    public string Url=>$"https://github.com/{Repo}/releases/download/{Tag}/{Name}";
    public static Release? Find(JsonElement releases,Version current,bool preview,bool installed)
    {
        Release? best=null;
        foreach(var item in releases.EnumerateArray()){
            if(item.GetProperty("draft").GetBoolean()||(!preview&&item.GetProperty("prerelease").GetBoolean()))continue;
            var tag=item.GetProperty("tag_name").GetString();
            if(tag==null||!Regex.IsMatch(tag,@"\Av\d+\.\d+\.\d+\z")||
                !Version.TryParse(tag[1..],out var ver)||ver<=current)continue;
            var name=$"PhotoCull-{ver}-Windows-x64-"+(installed?"Setup.msi":"Portable.zip");
            foreach(var file in item.GetProperty("assets").EnumerateArray()){
                if(file.GetProperty("name").GetString()!=name||!file.TryGetProperty("digest",out var hash))continue;
                var digest=hash.GetString();
                var size=file.GetProperty("size").GetInt64();
                if(size is <=0 or >536870912||digest==null||!Regex.IsMatch(digest,@"\Asha256:[a-fA-F0-9]{64}\z"))continue;
                best=new(tag,name,size,digest[7..]);
                current=ver;
            }
        }
        return best;
    }

    public async Task Verify(Stream source,Stream target,Action<int> progress,CancellationToken token)
    {
        byte[] buffer=new byte[131072];
        using var sha=IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        long count=0;int percent=-1;
        while(true){
            int n=await source.ReadAsync(buffer,token);
            if(n==0)break;
            count+=n;
            if(count>Size)throw new InvalidDataException();
            sha.AppendData(buffer,0,n);
            await target.WriteAsync(buffer.AsMemory(0,n),token);
            int value=(int)(100*count/Size);
            if(percent!=value)progress(percent=value);
        }
        token.ThrowIfCancellationRequested();
        if(count!=Size||!Digest.Equals(Convert.ToHexString(sha.GetHashAndReset()),StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException();
    }

    public static string Extract(Stream stream,string folder)
    {
        using var zip=new ZipArchive(stream,ZipArchiveMode.Read,true);
        long total=0;
        string? exe=null;
        foreach(var entry in zip.Entries){
            string path=entry.FullName.Replace('\\','/');
            if(path is "PhotoCull/" or "PhotoCull/Licenses/")continue;
            if(path!="PhotoCull/PhotoCull.exe"&&!Regex.IsMatch(path,@"\APhotoCull/Licenses/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\z"))
                throw new InvalidDataException();
            if(entry.Length>800_000_000-total)throw new InvalidDataException();
            total+=entry.Length;
            string output=Path.Combine(folder,path[10..]);
            Directory.CreateDirectory(Path.GetDirectoryName(output)!);
            entry.ExtractToFile(output,false);
            if(path=="PhotoCull/PhotoCull.exe")exe=output;
        }
        return exe??throw new InvalidDataException();
    }
}

internal sealed partial class Studio
{
    static readonly HttpClient client=new(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})
        {Timeout=TimeSpan.FromSeconds(30)};
    CancellationTokenSource? download;
    Release? available;
    static string DownloadSetting=>Path.Combine(Pictures.Home,"download.txt");
    string location="";
    static bool Installed {
        get {
            using var key=Registry.CurrentUser.OpenSubKey(@"Software\PhotoCull\Installer");
            var path=key?.GetValue("InstallDir") as string??Path.Combine(Environment.GetFolderPath(
                Environment.SpecialFolder.LocalApplicationData),"Programs","PhotoCull");
            return key!=null&&string.Equals(Path.Combine(path,"PhotoCull.exe"),Environment.ProcessPath,StringComparison.OrdinalIgnoreCase);
        }
    }

    static async Task<HttpResponseMessage> GetRelease(string url,CancellationToken token)
    {
        Uri uri=new(url);
        for(int hop=0;hop<5;hop++){
            if(uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo.Length!=0||
                uri.Host is not ("api.github.com" or "github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
                throw new InvalidDataException();
            using var request=new HttpRequestMessage(HttpMethod.Get,uri);
            request.Headers.UserAgent.ParseAdd("PhotoCull/"+(typeof(Studio).Assembly.GetName().Version?.ToString(3)??"0.4.3"));
            var response=await client.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,token);
            if(response.StatusCode==System.Net.HttpStatusCode.OK)return response;
            var redirect=response.Headers.Location;
            response.Dispose();
            if(redirect==null||(int)response.StatusCode is <300 or >=400)throw new HttpRequestException();
            uri=new Uri(uri,redirect);
        }
        throw new HttpRequestException();
    }

    async Task Update(string? action,bool preview)
    {
#if TEST
        if(action=="auto")return;
#endif
        if(action=="cancel"){download?.Cancel();return;}
        if(download!=null)return;
        var version=typeof(Studio).Assembly.GetName().Version!.ToString(3);
        bool installed=Installed;
        void State(string message,bool working=false,bool alert=false)=>Send(new{type="update",version,installed,
            location,tag=available?.Tag,message,working,alert});
        if(location==""&&File.Exists(DownloadSetting)){
            var saved=File.ReadAllText(DownloadSetting).Trim();
            if(Directory.Exists(saved))location=saved;
        }
        bool Pick(){
            var dialog=new OpenFolderDialog{Title="选择更新包下载文件夹"};
            if(dialog.ShowDialog(this)!=true)return false;
            location=dialog.FolderName;
            File.WriteAllText(DownloadSetting,location);
            return true;
        }
        if(action=="info"){State("");return;}
        if(action=="folder"){if(Pick())State("下载位置已保存");return;}
        if(action=="install"&&(available==null||busy||location==""&&!Pick()))return;
        using var job=new CancellationTokenSource(TimeSpan.FromMinutes(30));
        download=job;
        var token=job.Token;
        string? temp=null;
        try {
            if(action is "check" or "auto"){
                available=null;State("正在检查 GitHub Release…",true);
                job.CancelAfter(TimeSpan.FromSeconds(25));
                using var response=await GetRelease($"https://api.github.com/repos/{Release.Repo}/releases?per_page=50",token);
                await using var stream=await response.Content.ReadAsStreamAsync(token);
                using var data=await JsonDocument.ParseAsync(stream,cancellationToken:token);
                available=Release.Find(data.RootElement,new Version(version),preview,installed);
                State(available==null?"未发现可用更新":"发现新版本 "+available.Tag,false,action=="auto"&&available!=null);
                return;
            }
            if(action!="install"||available is not {} asset)return;
            State("正在下载 "+asset.Tag,true);
            var path=Path.Combine(location,asset.Name);
            if(File.Exists(path))path=Path.Combine(location,Path.GetFileNameWithoutExtension(asset.Name)+"-"+Guid.NewGuid().ToString("N")[..8]+Path.GetExtension(asset.Name));
            temp=path+"."+Guid.NewGuid().ToString("N")+".partial";
            using var file=await GetRelease(asset.Url,token);
            await using(var input=await file.Content.ReadAsStreamAsync(token))
            await using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None,131072,true)){
                await asset.Verify(input,output,n=>State("正在下载 "+n+"%",true),token);
            }
            token.ThrowIfCancellationRequested();
            File.Move(temp,path);temp=null;
            State("正在验证安装包…",true);
            await using var held=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,131072,true);
            if(!Convert.ToHexString(await SHA256.HashDataAsync(held,token)).Equals(asset.Digest,StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException();
            held.Position=0;
            ProcessStartInfo start;
            if(installed){
                start=new(Path.Combine(Environment.SystemDirectory,"msiexec.exe")){
                    ArgumentList={"/i",path,"/passive","/norestart","INSTALLFOLDER="+Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory)}};
            } else {
                string folder=Path.Combine(location,"PhotoCull-"+asset.Tag+"-"+Guid.NewGuid().ToString("N")[..8]);
                if(Directory.Exists(folder))throw new IOException();
                string exe=await Task.Run(()=>Release.Extract(held,folder),token);
                start=new(exe){WorkingDirectory=folder};
            }
            token.ThrowIfCancellationRequested();
            if(busy){State("更新包已保存，导出完成后可手动打开");return;}
            if(Process.Start(start)==null)throw new IOException();
            Close();
        } catch(OperationCanceledException){State("已取消或连接超时");}
        catch(InvalidDataException){State("更新校验失败，未启动安装");}
        catch(Exception){State("更新失败，请检查网络、下载目录和磁盘空间");}
        finally {
            download=null;
            try { if(temp!=null)File.Delete(temp); } catch(IOException){} catch(UnauthorizedAccessException){}
        }
    }
}
