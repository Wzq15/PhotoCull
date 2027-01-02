using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace PhotoCull;

internal record FrameRequest(string Id, string Primary, string? Partner);
internal record FrameResult(string device, Feature? feature = null, Quality? quality = null, EyeResult? eyes = null, string? error = null);
internal record JobResult(SimilarGroup[] groups, int skipped, string device, int reused, int recoveries, int uncached, Dictionary<string, string> failures);

// The WinExe also runs as a short-lived worker. Paths only pass through a private
// stdin pipe. Native model/decoder failure must never take down the WebView host.
internal static class InferenceWorker
{
    [DllImport("kernel32.dll")] static extern uint SetErrorMode(uint mode);
    public static int Run(string kind, string device)
    {
        SetErrorMode(0x8003);
        using var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        using var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        if (kind is not ("analyze" or "score" or "eyes")) return 2;
        try
        {
            using var embedding = kind == "analyze" ? new Embedding(device) : null;
            using var scorer = kind == "score" ? new FineScoring(device != "safe", device) : null;
            using var eyes = kind == "eyes" ? new EyeCheck(device) : null;
            while (input.ReadLine() is { } line)
            {
                var req = JsonSerializer.Deserialize<FrameRequest>(line)!;
                var shot = new Shot(req.Id, new FileInfo(req.Primary), req.Partner == null ? null : new FileInfo(req.Partner), null, false);
                FrameResult? result = null;
                try
                {
                    if (embedding != null)
                    {
                        var feature = Analysis.Extract(embedding, Pictures.Render(shot, 480));
                        result = new(embedding.Device, feature);
                    }
                    else if (scorer != null) result = new(scorer.Device, quality: scorer.Score(shot));
                    else result = new(eyes!.Device, eyes: eyes.Inspect(Pictures.Render(shot, 1600)));
                }
                catch (Exception ex) when (Pictures.ImageFailure(ex) || ex is ArgumentException or OverflowException)
                {
                    string error = ex switch {
                        FileNotFoundException or DirectoryNotFoundException => "文件不存在或存储设备已断开",
                        UnauthorizedAccessException => "没有文件读取权限",
                        IOException => "文件读取失败，请检查存储设备连接",
                        InvalidDataException when ex.Message == "内嵌预览太小" => ex.Message,
                        _ => Catalog.IsRaw(shot.Primary) ? "RAW 原图和备用预览均无法解码" : "图片无法解码或尺寸过小"
                    };
                    result = new(device, error: error);
                }
                output.WriteLine(JsonSerializer.Serialize(result));
            }
            return 0;
        }
        catch (Exception) { return 3; }
    }
}

internal sealed class AnalysisQueue : IDisposable
{
    Process? worker;
    string workerDevice = "";
#if TEST
    internal bool SimulateExit;
#endif
    readonly CancellationTokenSource stop;
    static string Cache => Path.Combine(Pictures.Home, "Analysis-v4");
    internal static void Trim(long limit)
    {
        if (limit == 0)
        {
            var npuCache = Path.Combine(Pictures.Home, "NpuCache");
            if (Directory.Exists(npuCache))
            {
                try { Directory.Delete(npuCache, true); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
            }
        }
        if (!Directory.Exists(Cache)) return;
        long total = 0;
        foreach (var f in new DirectoryInfo(Cache).EnumerateFiles("*.json").OrderByDescending(f => f.LastWriteTimeUtc))
        {
            total += f.Length;
            if (total > limit) f.Delete();
        }
    }
    volatile TaskCompletionSource? gate;
    public AnalysisQueue(CancellationToken token) => stop = CancellationTokenSource.CreateLinkedTokenSource(token);
    public void Cancel() => stop.Cancel();
    public void Pause(bool paused)
    {
        if (paused) gate ??= new(TaskCreationOptions.RunContinuationsAsynchronously);
        else Interlocked.Exchange(ref gate, null)?.TrySetResult();
    }
    public void Dispose() { CloseWorker(); stop.Dispose(); }

    void CloseWorker()
    {
        if (worker == null) return;
        using var process = worker;
        worker = null;
        workerDevice = "";
        try
        {
            process.StandardInput.Close();
            if (!process.WaitForExit(300)) process.Kill();
        }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or System.ComponentModel.Win32Exception) { }
    }

    internal static void Diagnostic(string kind, string device, string reason)
    {
        try
        {
            Directory.CreateDirectory(Pictures.Home);
            var path = Path.Combine(Pictures.Home, "analysis.log");
            if (File.Exists(path) && new FileInfo(path).Length > 128 * 1024) File.Move(path, path + ".1", true);
            File.AppendAllText(path, $"{DateTimeOffset.UtcNow:O} {kind} {device} {reason}\n");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    async Task<FrameResult?> Request(Shot shot, string kind, string device, CancellationToken token)
    {
        if (worker != null && workerDevice != device) CloseWorker();
        if (worker == null)
        {
            var info = new ProcessStartInfo(Environment.ProcessPath!) {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true,
                StandardInputEncoding = new UTF8Encoding(false), StandardOutputEncoding = Encoding.UTF8,
                WorkingDirectory = AppContext.BaseDirectory,
                ArgumentList = { "--analysis-worker", kind, device }
            };
            worker = Process.Start(info) ?? throw new IOException();
            workerDevice = device;
        }
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromMinutes(2));
        var line = JsonSerializer.Serialize(new FrameRequest(shot.Id, shot.Primary.FullName, shot.Partner?.FullName));
        await worker.StandardInput.WriteLineAsync(line.AsMemory(), timeout.Token);
#if TEST
        if (SimulateExit)
        {
            SimulateExit = false;
            worker.Kill(); worker.WaitForExit();
        }
#endif
        var result = await worker.StandardOutput.ReadLineAsync(timeout.Token) ?? throw new EndOfStreamException();
        return JsonSerializer.Deserialize<FrameResult>(result);
    }

    FrameResult? Cached(string path, string kind)
    {
        try
        {
            if (!File.Exists(path) || new FileInfo(path).Length > 65536) return null;
            var value = JsonSerializer.Deserialize<FrameResult>(File.ReadAllBytes(path));
            return kind switch {
                "analyze" when value?.feature is { Vector.Length: 1000, Pixels.Length: 3072, Aspect: > 0 } => value,
                "score" when value?.quality is { score: >= 0 and <= 100 } => value,
                "eyes" when value?.eyes?.suspects != null => value,
                _ => null
            };
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return null; }
    }

    static void DeleteCache(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    bool Save(string path, FrameResult value)
    {
        try
        {
            Directory.CreateDirectory(Cache);
            string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllBytes(temp, JsonSerializer.SerializeToUtf8Bytes(value));
                File.Move(temp, path, true);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return false; }
    }

    public async Task<JobResult> Run(Shot[] shots, string kind, string device, bool refresh,
        Action<int, Dictionary<string, Quality>, Dictionary<string, EyeResult>> progress)
    {
        var token = stop.Token;
        token.ThrowIfCancellationRequested();
        string preferredDevice = kind == "analyze"
            ? (device is "auto" or "npu" or "gpu" ? device : "cpu")
            : (device is "auto" or "gpu" ? device : "cpu");
        string fallbackDevice = kind == "score" ? "safe" : "cpu";
        string actual = "缓存";
        int count = 0, reused = 0, skipped = 0, recoveries = 0, uncached = 0, consecutiveFailedShots = 0, totalRecoveries = 0;
        var frames = new List<(string, string, Feature)>();
        var failures = new Dictionary<string, string>();
        try
        {
            foreach (var batch in shots.Chunk(32))
            {
                var scores = new Dictionary<string, Quality>();
                var eyes = new Dictionary<string, EyeResult>();
                foreach (var shot in batch)
                {
                    token.ThrowIfCancellationRequested();
                    if (gate is { } wait) await wait.Task.WaitAsync(token);
                    // Bump score cache key for RAW files after 0.4.3 color/WB fix so stale auto-bright scores refresh cleanly.
                    var key = kind == "score" && Catalog.IsRaw(shot.Primary) ? "score-raw3" : kind;
                    var path = Path.Combine(Cache, key + "-" + shot.Id + ".json");
                    var value = refresh ? null : Cached(path, kind);
                    if (value != null)
                    {
                        reused++;
                        consecutiveFailedShots = 0;
                    }
                    else
                    {
                        // Isolate fallback to the failing photo unless repeated crashes indicate a persistent backend failure.
                        string shotDevice = totalRecoveries >= 3 ? fallbackDevice : preferredDevice;
                        bool shotFailed = false;
                        string? crashReason = null;
                        for (int attempt = 0; attempt < 2; attempt++)
                        {
                            try
                            {
                                value = await Request(shot, kind, shotDevice, token);
                                shotFailed = false;
                                break;
                            }
                            catch (Exception e) when (e is IOException or JsonException or OperationCanceledException or InvalidOperationException)
                            {
                                token.ThrowIfCancellationRequested();
                                bool timedOut = e is OperationCanceledException && !token.IsCancellationRequested;
                                string code = timedOut ? "timeout" : worker?.HasExited == true ? $"exit={worker.ExitCode:X8}" : e.GetType().Name;
                                Diagnostic(kind, shotDevice, code);
                                CloseWorker();
                                recoveries++;
                                totalRecoveries++;
                                shotDevice = fallbackDevice;
                                shotFailed = true;
                                crashReason = timedOut ? "单张分析超时，已跳过" : "分析进程异常退出，已自动恢复";
                            }
                        }
                        if (shotFailed)
                        {
                            if (refresh && kind == "eyes") DeleteCache(path);
                            value = new(shotDevice, error: crashReason);
                            if (++consecutiveFailedShots >= 4) throw new IOException("推理进程连续失败，已安全中止");
                        }
                        else
                        {
                            consecutiveFailedShots = 0;
                            if (value != null && value.error == null)
                            {
                                actual = value.device;
                                if (shotDevice == "safe" || !Save(path, value)) uncached++;
                            }
                        }
                    }
                    if (value?.feature is { } feature) frames.Add((shot.Id, shot.RelDir, feature));
                    else if (value?.quality is { } score) scores[shot.Id] = score;
                    else if (value?.eyes is { } eye) eyes[shot.Id] = eye;
                    else
                    {
                        if (refresh && kind == "eyes") DeleteCache(path);
                        skipped++;
                        var reason = value?.error ?? "分析进程未返回有效结果";
                        failures[shot.Id] = reason;
                        if (skipped <= 3) Diagnostic(kind, preferredDevice, reason);
                    }
                    count++;
                    if (count == 1 || count % 8 == 0 || count == shots.Length)
                    {
                        progress(count, scores, eyes);
                        scores = []; eyes = [];
                    }
                }
            }
            token.ThrowIfCancellationRequested();
            return new(Analysis.Group(frames), skipped, actual, reused, recoveries, uncached, failures);
        }
        finally { CloseWorker(); }
    }
}

internal sealed partial class Studio
{
    AnalysisQueue? analysisJob;
    async Task Analyze(JsonElement m, string kind)
    {
        analysisJob?.Cancel();
        using var job = new AnalysisQueue(scope.Token);
        analysisJob = job;
        var ids = m.GetProperty("ids").EnumerateArray().Select(v => v.GetString()).ToHashSet();
        var sorted = shots.Values.Where(s => ids.Contains(s.Id)).OrderBy(s => s.RelDir, StringComparer.OrdinalIgnoreCase).ThenBy(s => s.Primary.Name, StringComparer.OrdinalIgnoreCase).ToArray();
        string device = m.GetProperty("device").GetString() ?? "cpu";
        bool refresh = m.TryGetProperty("refresh", out var value) && value.GetBoolean();
        int run = m.GetProperty("run").GetInt32();
        void Report(int count, Dictionary<string, Quality> scores, Dictionary<string, EyeResult> eyes)
        {
            Dispatcher.Invoke(() =>
            {
                if (job == analysisJob) Send(new { type = "analyzing", run, count, scores, eyes });
            });
        }
        try
        {
            var result = await Task.Run(() => job.Run(sorted, kind, device, refresh, Report));
            if (job == analysisJob) Send(new { type = "analysis", run, kind, result.groups, result.skipped, result.device, result.reused, result.recoveries, result.uncached, result.failures });
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            string msg = ex is IOException && ex.Message.Contains("连续失败")
                ? "推理进程连续异常，已安全中止（已完成项已缓存，可稍后重试）"
                : "分析进程无法继续，已保存的结果可在重新分析时复用";
            if (job == analysisJob) Send(new { type = "analysisError", run, text = msg });
        }
        finally { if (job == analysisJob) analysisJob = null; }
    }
}
