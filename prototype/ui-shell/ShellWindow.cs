using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace PhotoCull.UiShell;

internal sealed class ShellWindow : Window
{
    readonly WebView2 web = new();
    bool full;
    WindowState previous = WindowState.Maximized;
    const string Origin = "https://photocull-shell.invalid/";
    CoreWebView2 Core => web.CoreWebView2;

    static string ProfileDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "PhotoCull-UiShell",
        "Browser");

    [STAThread]
    public static int Main()
    {
        return new Application().Run(new ShellWindow());
    }

    public ShellWindow()
    {
        Title = "PhotoCull UI 空壳原型（仅界面与按键交互）";
        Width = 1400;
        Height = 900;
        MinWidth = 860;
        MinHeight = 580;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        WindowState = WindowState.Maximized;
        Background = new SolidColorBrush(Color.FromRgb(18, 18, 18));
        Content = web;

        Loaded += async (_, _) =>
        {
            try
            {
                Directory.CreateDirectory(ProfileDir);
                var env = await CoreWebView2Environment.CreateAsync(null, ProfileDir);
                await web.EnsureCoreWebView2Async(env);

                Core.Settings.AreDevToolsEnabled = false;
                Core.Settings.AreDefaultContextMenusEnabled = false;
                Core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                Core.Settings.IsZoomControlEnabled = false;
                Core.Settings.IsPinchZoomEnabled = false;
                Core.Settings.IsStatusBarEnabled = false;

                Core.NavigationStarting += (_, e) => e.Cancel = e.Uri != Origin + "index.html";
                Core.NewWindowRequested += (_, e) => e.Handled = true;
                Core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
                Core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                Core.WebResourceRequested += HandleResource;
                Core.WebMessageReceived += HandleMessage;
                Core.Navigate(Origin + "index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "启动 UI 空壳需要 Microsoft Edge WebView2 运行时。\n" + ex.Message,
                    "PhotoCull UI 空壳原型",
                    MessageBoxButton.OK,
                    MessageBoxImage.Warning);
                Close();
            }
        };

        Closed += (_, _) => web.Dispose();
    }

    void HandleResource(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        try
        {
            string uri = e.Request.Uri;
            string key = uri.StartsWith(Origin, StringComparison.Ordinal) ? uri[Origin.Length..] : "";
            Stream? stream = null;
            string mime = "text/plain; charset=utf-8";

            if (key is "index.html" or "shell.css" or "shell.js")
            {
                stream = typeof(ShellWindow).Assembly.GetManifestResourceStream("PhotoCull.UiShell.UI." + key);
                mime = key.EndsWith(".html", StringComparison.Ordinal)
                    ? "text/html; charset=utf-8"
                    : key.EndsWith(".css", StringComparison.Ordinal)
                        ? "text/css; charset=utf-8"
                        : "text/javascript; charset=utf-8";
            }

            if (stream is null)
            {
                e.Response = Core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
                return;
            }

            e.Response = Core.Environment.CreateWebResourceResponse(
                stream,
                200,
                "OK",
                "Content-Type: " + mime + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
        }
        catch
        {
            if (IsLoaded)
            {
                e.Response = Core.Environment.CreateWebResourceResponse(null, 500, "Error", "");
            }
        }
    }

    void HandleMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Origin + "index.html") return;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            string? type = root.TryGetProperty("type", out var t) ? t.GetString() : null;
            switch (type)
            {
                case "full":
                    bool want = root.TryGetProperty("on", out var onEl) ? onEl.GetBoolean() : !full;
                    SetFullscreen(want);
                    break;
                case "theme":
                    string? theme = root.TryGetProperty("value", out var v) ? v.GetString() : "dark";
                    Background = theme == "light"
                        ? new SolidColorBrush(Color.FromRgb(229, 229, 229))
                        : new SolidColorBrush(Color.FromRgb(18, 18, 18));
                    break;
            }
        }
        catch
        {
            // UI shell ignores malformed bridge messages gracefully.
        }
    }

    void SetFullscreen(bool enable)
    {
        if (enable == full) return;
        if (enable)
        {
            previous = WindowState;
            WindowState = WindowState.Normal;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowState = WindowState.Maximized;
        }
        else
        {
            WindowState = WindowState.Normal;
            WindowStyle = WindowStyle.SingleBorderWindow;
            ResizeMode = ResizeMode.CanResize;
            WindowState = previous;
        }
        full = enable;
    }
}
