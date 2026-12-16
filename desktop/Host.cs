using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("HomeArk Command")]
[assembly: AssemblyProduct("HomeArk Command")]
[assembly: AssemblyVersion("1.4.0.0")]
[assembly: AssemblyFileVersion("1.4.0.0")]

internal static class Host
{
    internal const string Product = "HomeArk Command";
    internal const string Version = "1.4.0";
    internal static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    internal static readonly string UserData = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HomeArkCommandAIStudio");
    internal static readonly string SmokeOutput = Environment.GetEnvironmentVariable("HOMEARK_DESKTOP_SMOKE_FILE");

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        AnchorApplication();
    }

    private static void AnchorApplication()
    {
        string suffix = String.IsNullOrEmpty(SmokeOutput) ? "" : ".SmokeTest";
        using (var activation = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\HomeArkAIStudio.Activate" + suffix))
        using (var mutex = new Mutex(false, @"Local\HomeArkAIStudio.Host" + suffix))
        {
            bool acquired;
            try { acquired = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { acquired = true; }
            if (!acquired)
            {
                activation.Set();
                return;
            }

            using (var window = new HomeArkWindow())
            {
                var watcher = ThreadPool.RegisterWaitForSingleObject(activation, delegate
                {
                    if (window.IsHandleCreated && !window.IsDisposed)
                    {
                        try { window.BeginInvoke(new Action(window.RestoreWindow)); }
                        catch (InvalidOperationException) { }
                    }
                }, null, Timeout.Infinite, false);

                try { Application.Run(window); }
                finally
                {
                    watcher.Unregister(null);
                    mutex.ReleaseMutex();
                }
            }
        }
    }
}

internal sealed class HomeArkWindow : Form
{
    private static readonly string Port = String.IsNullOrEmpty(Host.SmokeOutput) ? "46321" : "47593";
    private static readonly string Origin = "http://127.0.0.1:" + Port;
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunEntry = "HomeArkCommandAIStudio";
    private readonly WebView2 web = new WebView2();
    private readonly HowlPane howlPane;
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly NotifyIcon tray;
    private readonly Icon appIcon;
    private readonly string launcher;
    private readonly string token;
    private Process server;
    private bool quitting;
    private bool shuttingDown;
    private Rectangle normalBounds;

    internal HomeArkWindow()
    {
        string envLauncher = Environment.GetEnvironmentVariable("HOMEARK_DESKTOP_LAUNCHER");
        launcher = String.IsNullOrEmpty(envLauncher) ? Application.ExecutablePath : envLauncher;

        Text = Host.Product;
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1440, area.Width), Math.Min(920, area.Height));
        MinimumSize = new Size(380, 470);
        BackColor = Color.FromArgb(7, 9, 14);
        appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        if (appIcon != null) Icon = appIcon;

        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);

        // Unified embedded Howl pane bound directly to this primary window and origin.
        howlPane = new HowlPane(this, web, Origin);

        byte[] bytes = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
        token = Convert.ToBase64String(bytes);

        tray = new NotifyIcon { Icon = appIcon, Text = Host.Product + " v" + Host.Version };
        var menu = new ContextMenuStrip();
        var versionItem = new ToolStripMenuItem(Host.Product + " v" + Host.Version) { Enabled = false };
        menu.Items.Add(versionItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Show HomeArk Command", null, delegate { RestoreWindow(); });
        menu.Items.Add("Desktop overlay", null, delegate { RestoreWindow(); ApplyMode("overlay"); });
        menu.Items.Add("Quit", null, delegate { quitting = true; Close(); });
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { RestoreWindow(); };

        Shown += StartAsync;
        Deactivate += delegate
        {
            if (web.CoreWebView2 != null)
                web.CoreWebView2.PostWebMessageAsJson("{\"event\":\"deactivate\"}");
        };
    }

    private static void PositionOnPrimaryScreen(Form form)
    {
        if (form.WindowState != FormWindowState.Normal || Screen.FromControl(form).Primary) return;
        Rectangle desktop = Screen.PrimaryScreen.WorkingArea;
        int width = Math.Min(form.Width, desktop.Width);
        int height = Math.Min(form.Height, desktop.Height);
        form.SetBounds(desktop.X + (desktop.Width - width) / 2, desktop.Y + (desktop.Height - height) / 2,
            width, height);
    }

    private async void StartAsync(object sender, EventArgs e)
    {
        try
        {
            PositionOnPrimaryScreen(this);
            StartServer();
            await WaitForServer();
            if (IsDisposed) return;
            string profile = String.IsNullOrEmpty(Host.SmokeOutput)
                ? Path.Combine(Host.UserData, "WebView")
                : Path.Combine(Path.GetDirectoryName(Host.SmokeOutput), "smoke-webview");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            if (IsDisposed) return;
            await web.EnsureCoreWebView2Async(environment);
            ConfigureWebView();
            await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                File.ReadAllText(Path.Combine(Host.Root, "bridge.js")).Replace("46321", Port));
            if (!String.IsNullOrEmpty(Host.SmokeOutput)) web.NavigationCompleted += SmokeTest;
            web.CoreWebView2.Navigate(Origin + "/");
            tray.Visible = String.IsNullOrEmpty(Host.SmokeOutput);
        }
        catch (Exception error)
        {
            if (IsDisposed) return;
            if (!String.IsNullOrEmpty(Host.SmokeOutput)) File.WriteAllText(Host.SmokeOutput, error.ToString());
            else MessageBox.Show(this, "HomeArk Command could not start.\n\n" + error.Message, Text,
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            quitting = true;
            Close();
        }
    }

    private void StartServer()
    {
        var info = new ProcessStartInfo
        {
            FileName = Path.Combine(Host.Root, "node.exe"),
            Arguments = "desktop.cjs",
            WorkingDirectory = Host.Root,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardError = true,
            RedirectStandardOutput = true,
        };
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        info.EnvironmentVariables.Remove("NODE_PATH");
        info.EnvironmentVariables["NODE_ENV"] = "production";
        info.EnvironmentVariables["HOMEARK_DESKTOP_ASSETS"] = Path.Combine(Host.Root, "dist");
        info.EnvironmentVariables["HOMEARK_DESKTOP_PORT"] = Port;
        info.EnvironmentVariables["HOMEARK_DESKTOP_TOKEN"] = token;
        info.EnvironmentVariables["HOMEARK_DESKTOP_PARENT"] = Process.GetCurrentProcess().Id.ToString();
        info.EnvironmentVariables["HOMEARK_VOICE_ROOT"] = LocateVoiceRuntime();
        info.EnvironmentVariables["HOMEARK_ALLOW_LOCALHOST"] = "true";
        server = Process.Start(info);
        server.ErrorDataReceived += delegate(object source, DataReceivedEventArgs args)
        {
            if (!String.IsNullOrEmpty(args.Data)) Trace.WriteLine(args.Data);
        };
        server.BeginErrorReadLine();
        server.BeginOutputReadLine();
    }

    private static string LocateVoiceRuntime()
    {
        const string relative = @"Codex\2026-12-12\new-chat\HomeArk071";
        var documents = new[] {
            Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
            Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE") ?? "", "Documents"),
        };
        foreach (var folder in documents)
        {
            if (String.IsNullOrEmpty(folder)) continue;
            var candidate = Path.Combine(folder, relative);
            if (File.Exists(Path.Combine(candidate, @"runtime\python.exe")) &&
                File.Exists(Path.Combine(candidate, "speech.py"))) return candidate;
        }
        return "";
    }

    private async Task WaitForServer()
    {
        using (var handler = new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })
        using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromMilliseconds(600) })
        {
            client.DefaultRequestHeaders.Add("X-HomeArk-Desktop", token);
            for (int attempt = 0; attempt < 45; attempt++)
            {
                if (server.HasExited) break;
                try
                {
                    using (var reply = await client.GetAsync(Origin + "/api/system/status"))
                    {
                        if (reply.IsSuccessStatusCode) return;
                    }
                }
                catch (HttpRequestException) { }
                catch (TaskCanceledException) { }
                await Task.Delay(120);
            }
        }
        throw new InvalidOperationException("The local HomeArk service did not start. Check whether another program is using port " + Port + ".");
    }

    private void ConfigureWebView()
    {
        var core = web.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.AddWebResourceRequestedFilter(Origin + "/api/*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += delegate(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            if (IsLocal(e.Request.Uri) && IsLocal(core.Source))
                e.Request.Headers.SetHeader("X-HomeArk-Desktop", token);
        };
        core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (IsLocal(e.Uri)) return;
            e.Cancel = true;
            if (e.IsUserInitiated) LaunchUrl(e.Uri);
        };
        core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            if (e.IsUserInitiated && !IsLocal(e.Uri)) LaunchUrl(e.Uri);
        };
        core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e)
        {
            if (!IsLocal(e.Uri) || e.PermissionKind != CoreWebView2PermissionKind.Microphone)
                e.State = CoreWebView2PermissionState.Deny;
        };
        core.WebMessageReceived += HandleMessage;
    }

    private static bool IsLocal(string raw)
    {
        Uri uri;
        return Uri.TryCreate(raw, UriKind.Absolute, out uri) &&
            String.Equals(uri.GetLeftPart(UriPartial.Authority), Origin, StringComparison.Ordinal);
    }

    private static void LaunchUrl(string raw)
    {
        Uri uri;
        if (!Uri.TryCreate(raw, UriKind.Absolute, out uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception error)
        {
            MessageBox.Show(error.Message, Host.Product, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }

    private sealed class BridgeRequest
    {
        public int id { get; set; }
        public string action { get; set; }
        public object value { get; set; }
    }

    private void HandleMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsLocal(e.Source) || e.WebMessageAsJson.Length > 512) return;
        BridgeRequest request;
        try { request = json.Deserialize<BridgeRequest>(e.WebMessageAsJson); }
        catch (ArgumentException) { return; }
        catch (InvalidOperationException) { return; }
        if (request == null || String.IsNullOrEmpty(request.action)) return;

        object result;
        try
        {
            switch (request.action)
            {
                case "windowControl":
                    result = new { ok = ApplyMode(request.value as string) };
                    break;
                case "openDriveH":
                    string error = null;
                    if (Directory.Exists(@"H:\")) Process.Start("explorer.exe", @"H:\");
                    else error = "Windows cannot find the mapped H: drive.";
                    result = new { ok = error == null, error };
                    break;
                case "openVoiceComparison":
                    string voiceFolder = LocateVoiceRuntime();
                    string comparison = Path.Combine(voiceFolder, "HomeArkCommand.exe");
                    if (String.IsNullOrEmpty(voiceFolder) || !File.Exists(comparison))
                        result = new { ok = false, error = "The existing 0.7.1 voice trial is not installed on this PC." };
                    else
                    {
                        Process.Start(new ProcessStartInfo(comparison) {
                            WorkingDirectory = voiceFolder, UseShellExecute = false
                        });
                        result = new { ok = true };
                    }
                    break;
                case "getDisplays":
                    result = Screen.AllScreens.Select((screen, index) => new
                    {
                        id = index, label = "Display " + (index + 1), width = screen.Bounds.Width,
                        height = screen.Bounds.Height, scaleFactor = GetDisplayScale(screen), primary = screen.Primary
                    }).ToArray();
                    break;
                case "getAutoStart":
                    result = new { openAtLogin = StartupEnabled() };
                    break;
                case "setAutoStart":
                    if (request.value is bool && !String.IsNullOrEmpty(launcher))
                    {
                        using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
                        {
                            if ((bool)request.value) key.SetValue(RunEntry, "\"" + launcher + "\"");
                            else key.DeleteValue(RunEntry, false);
                        }
                    }
                    result = new { openAtLogin = StartupEnabled() };
                    break;
                default:
                    result = new { ok = false, error = "That Windows action is unavailable." };
                    break;
            }
        }
        catch (Exception error) { result = new { ok = false, error = error.Message }; }

        if (!IsDisposed) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { id = request.id, result }));
    }

    private static double GetDisplayScale(Screen screen)
    {
        var monitor = MonitorFromPoint(new Point(screen.Bounds.Left + 1, screen.Bounds.Top + 1), 2);
        uint horizontal, vertical;
        return GetDpiForMonitor(monitor, 0, out horizontal, out vertical) == 0 ? horizontal / 96.0 : 1;
    }

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern IntPtr MonitorFromPoint(Point point, uint flags);

    [System.Runtime.InteropServices.DllImport("shcore.dll")]
    private static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);

    private static bool StartupEnabled()
    {
        using (var key = Registry.CurrentUser.OpenSubKey(RunKey))
            return key != null && key.GetValue(RunEntry) is string;
    }

    internal void RestoreWindow()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    private bool ApplyMode(string action)
    {
        if (action == "minimize") { WindowState = FormWindowState.Minimized; return true; }
        if (action == "close") { quitting = true; Close(); return true; }
        if (action == "maximize")
        {
            if (FormBorderStyle == FormBorderStyle.None || TopMost) ApplyMode("windowed");
            WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
            return true;
        }
        if (action != "fullscreen" && action != "ambient" && action != "overlay" && action != "windowed")
            return false;

        var display = Screen.FromControl(this);
        if (FormBorderStyle != FormBorderStyle.None && !TopMost)
            normalBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        WindowState = FormWindowState.Normal;
        TopMost = action == "overlay";
        FormBorderStyle = action == "fullscreen" || action == "ambient"
            ? FormBorderStyle.None : FormBorderStyle.Sizable;
        if (FormBorderStyle == FormBorderStyle.None) Bounds = display.Bounds;
        else if (TopMost)
        {
            var work = display.WorkingArea;
            Bounds = new Rectangle(work.Right - 436, work.Top + 16, 420, Math.Min(620, work.Height - 32));
        }
        else if (!normalBounds.IsEmpty) Bounds = normalBounds;
        return true;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!quitting && e.CloseReason == CloseReason.UserClosing && tray.Visible)
        {
            e.Cancel = true;
            Hide();
        }
        else shuttingDown = true;
        base.OnFormClosing(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            tray.Visible = false;
            tray.ContextMenuStrip.Dispose();
            tray.Dispose();
            if (server != null)
            {
                try { if (!server.HasExited) server.Kill(); }
                catch (InvalidOperationException) { }
                server.Dispose();
                server = null;
            }
        }
        base.Dispose(disposing);
        if (disposing && appIcon != null) appIcon.Dispose();
    }

    private async void SmokeTest(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        web.NavigationCompleted -= SmokeTest;
        try
        {
            if (!args.IsSuccess) throw new InvalidOperationException("Navigation failed: " + args.WebErrorStatus);
            string report = "";
            for (int attempt = 0; attempt < 40; attempt++)
            {
                report = await web.ExecuteScriptAsync("JSON.stringify({title:document.title, ready:document.body.innerText.includes('Command Centre'), native:!!window.homearkWin32, status:document.body.innerText.includes('Cloud Isolation')})");
                if (report.Contains("ready\\\":true")) break;
                await Task.Delay(200);
            }
            if (!report.Contains("ready\\\":true") || !report.Contains("native\\\":true"))
                throw new InvalidOperationException("The packaged interface did not initialise. " + report);
            await web.ExecuteScriptAsync("window.homearkPackagedTest = {}; Promise.all([fetch('/api/system/status').then(r=>r.json()), window.homearkWin32.getDisplays(), fetch('/api/nova/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.status)]).then(([status,displays,nova])=>window.homearkPackagedTest={api:status.runtime.platform,displays:displays.length,nova});");
            string checks = "";
            for (int attempt = 0; attempt < 35; attempt++)
            {
                checks = await web.ExecuteScriptAsync("window.homearkPackagedTest");
                if (checks.Contains("\"win32\"") && checks.Contains("\"nova\":403")) break;
                await Task.Delay(150);
            }
            if (!checks.Contains("\"win32\"") || checks.Contains("\"displays\":0") || !checks.Contains("\"nova\":403"))
                throw new InvalidOperationException("Desktop bridge or app API check failed. " + checks);
            await web.ExecuteScriptAsync("Promise.all([fetch('/api/voice/status').then(r=>r.json()), fetch('/api/voice/record',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.status)]).then(([voice,invalid])=>window.homearkVoiceTest={available:voice.available,invalid});");
            string voiceChecks = "";
            for (int attempt = 0; attempt < 20; attempt++)
            {
                voiceChecks = await web.ExecuteScriptAsync("window.homearkVoiceTest");
                if (voiceChecks.Contains("\"invalid\":400")) break;
                await Task.Delay(125);
            }
            bool voiceInstalled = !String.IsNullOrEmpty(LocateVoiceRuntime());
            if (!voiceChecks.Contains("\"invalid\":400") || (voiceInstalled && !voiceChecks.Contains("\"available\":true")))
                throw new InvalidOperationException("Local voice worker discovery or input validation failed. " + voiceChecks);
            var pages = new[] {
                new[] {"Scout", "scout"},
                new[] {"Services", "ntfy Notifications"},
                new[] {"Howl", "Check Howl sign-in endpoint"},
                new[] {"Intelligence", "Wikipedia"},
                new[] {"Settings", "British voice trial"},
            };
            foreach (var page in pages)
            {
                string script = "Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === " + json.Serialize(page[0]) + ")?.click()";
                await web.ExecuteScriptAsync(script);
                string matched = "";
                for (int attempt = 0; attempt < 20; attempt++)
                {
                    matched = await web.ExecuteScriptAsync(page[0] == "Scout"
                        ? "document.documentElement.dataset.theme === 'scout'"
                        : "document.body.innerText.includes(" + json.Serialize(page[1]) + ")");
                    if (matched == "true") break;
                    await Task.Delay(100);
                }
                if (matched != "true") throw new InvalidOperationException("Failed interface check: " + page[0]);
            }
            File.WriteAllText(Host.SmokeOutput, "PASS\n" + report + "\n" + checks + "\n" + voiceChecks + "\nScout, Services, Howl, Intelligence and Settings opened.");
        }
        catch (Exception error) { File.WriteAllText(Host.SmokeOutput, error.ToString()); }
        finally
        {
            if (!shuttingDown) { quitting = true; Close(); }
        }
    }
}

internal sealed class HowlPane
{
    private const string HowlOrigin = "https://homeark.taile81a1e.ts.net:8453";
    private readonly string homeArkOrigin;
    private readonly Form form;
    private readonly WebView2 primary;
    private readonly WebView2 howl = new WebView2();
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private bool requested;
    private bool starting;
    private bool ready;
    // Ask the private Howl document for one flag only. No media is opened here.
    private readonly System.Windows.Forms.Timer micCheck = new System.Windows.Forms.Timer { Interval = 350 };
    private bool checkingMic;
    private bool? reserved;
    private bool disposed;
    private Rectangle bounds;
    private string status = "connecting";
    private ulong activeNavigation;
    private readonly System.Windows.Forms.Timer connectTimeout = new System.Windows.Forms.Timer { Interval = 18000 };

    internal HowlPane(Form form, WebView2 primary, string homeArkOrigin)
    {
        this.form = form;
        this.primary = primary;
        this.homeArkOrigin = homeArkOrigin;
        howl.Visible = false;
        form.Controls.Add(howl);
        form.VisibleChanged += OnVisibilityChanged;
        form.SizeChanged += OnVisibilityChanged;
        form.FormClosed += OnFormClosed;
        connectTimeout.Tick += OnConnectTimeout;
        if (primary.CoreWebView2 == null)
            primary.CoreWebView2InitializationCompleted += OnPrimaryInitialised;
        else Attach();
    }

    private async void CheckMic(object sender, EventArgs e)
    {
        if (disposed || checkingMic || !ready || howl.CoreWebView2 == null) return;
        checkingMic = true;
        try
        {
            string answer = await howl.CoreWebView2.ExecuteScriptAsync("Boolean(window.__homeArkMicBusy)");
            if (!disposed && ready && (answer == "true" || answer == "false")) Reserve(answer == "true");
        }
        catch (Exception) { }
        finally { checkingMic = false; }
    }

    private void Reserve(bool value)
    {
        if (reserved == value || disposed || primary.IsDisposed || primary.CoreWebView2 == null ||
            !IsOrigin(primary.CoreWebView2.Source, homeArkOrigin)) return;
        primary.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { howlCapture = value }));
        reserved = value;
    }

    private void OnPrimaryInitialised(object sender, CoreWebView2InitializationCompletedEventArgs e)
    {
        if (e.IsSuccess) Attach();
    }

    private async void Attach()
    {
        primary.CoreWebView2.WebMessageReceived += OnLayoutMessage;
        primary.CoreWebView2.NavigationStarting += delegate { requested = false; reserved = null; ShowOrHide(); };
        try { await primary.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('homeark-howl-host-ready'))"); }
        catch (Exception) { }
    }

    private static bool IsOrigin(string raw, string expected)
    {
        Uri candidate;
        return Uri.TryCreate(raw, UriKind.Absolute, out candidate) &&
            String.IsNullOrEmpty(candidate.UserInfo) &&
            String.Equals(candidate.GetLeftPart(UriPartial.Authority), expected, StringComparison.OrdinalIgnoreCase);
    }

    private void OnLayoutMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (disposed || !IsOrigin(e.Source, homeArkOrigin)) return;
        string data = e.WebMessageAsJson;
        if (data.Length > 1400 || data.IndexOf("\"howlPanel\"", StringComparison.Ordinal) < 0) return;
        Dictionary<string, object> message;
        try { message = json.Deserialize<Dictionary<string, object>>(data); }
        catch (ArgumentException) { return; }
        object command;
        if (message == null || !message.TryGetValue("howlPanel", out command)) return;
        if (!Object.Equals(command, "layout") && !Object.Equals(command, "reconnect")) return;

        bool wasRequested = requested;
        object visible;
        requested = message.TryGetValue("visible", out visible) && Object.Equals(visible, true);
        if (requested)
        {
            try { bounds = ToWindowBounds(message); }
            catch (Exception ex)
            {
                if (!(ex is ArgumentException || ex is ArithmeticException || ex is KeyNotFoundException || ex is InvalidCastException)) throw;
                requested = false;
            }
        }
        if (requested && Object.Equals(command, "reconnect") && howl.CoreWebView2 != null) Navigate();
        else if (requested && howl.CoreWebView2 == null && !starting && status != "unavailable") Start();
        if (requested && !wasRequested) Publish(status);
        ShowOrHide();
    }

    private Rectangle ToWindowBounds(Dictionary<string, object> message)
    {
        double width = Convert.ToDouble(message["viewportWidth"]);
        double height = Convert.ToDouble(message["viewportHeight"]);
        if (!(width >= 48 && height >= 48)) throw new ArgumentException();
        Point origin = form.PointToClient(primary.PointToScreen(Point.Empty));
        int left = Scale(message, "left", width, primary.ClientSize.Width);
        int top = Scale(message, "top", height, primary.ClientSize.Height);
        int right = Scale(message, "right", width, primary.ClientSize.Width);
        int bottom = Scale(message, "bottom", height, primary.ClientSize.Height);
        return Rectangle.Intersect(form.ClientRectangle,
            Rectangle.FromLTRB(origin.X + left, origin.Y + top, origin.X + right, origin.Y + bottom));
    }

    private static int Scale(Dictionary<string, object> message, string name, double css, int pixels)
    {
        double value = Convert.ToDouble(message[name]);
        if (!(value >= 0 && value <= css)) throw new ArgumentException();
        return (int)Math.Round(value / css * pixels);
    }

    private async void Start()
    {
        starting = true;
        Publish("connecting");
        try
        {
            if (howl.Handle == IntPtr.Zero) throw new InvalidOperationException();
            string dataFolder = Path.Combine(Host.UserData, "HowlWebView");
            var environment = await CoreWebView2Environment.CreateAsync(null, dataFolder);
            if (disposed) return;
            await howl.EnsureCoreWebView2Async(environment);
            if (disposed) return;
            var core = howl.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e)
            {
                if (!IsOrigin(e.Uri, HowlOrigin)) e.Cancel = true;
                else activeNavigation = e.NavigationId;
            };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e)
            {
                e.Handled = true;
                if (e.IsUserInitiated && IsOrigin(e.Uri, HowlOrigin)) core.Navigate(e.Uri);
            };
            core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e)
            {
                e.State = IsOrigin(e.Uri, HowlOrigin) &&
                    (e.PermissionKind == CoreWebView2PermissionKind.Microphone ||
                     e.PermissionKind == CoreWebView2PermissionKind.Camera)
                    ? CoreWebView2PermissionState.Default : CoreWebView2PermissionState.Deny;
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"
                (() => {
                  if (self !== top || location.origin !== 'https://homeark.taile81a1e.ts.net:8453') return;
                  const media = navigator.mediaDevices;
                  if (!media || !media.getUserMedia) return;
                  const get = media.getUserMedia.bind(media), tracks = new Set();
                  let pending = 0;
                  Object.defineProperty(window, '__homeArkMicBusy', {get() {
                    for (const track of tracks) if (track.readyState === 'ended') tracks.delete(track);
                    return !!(pending || tracks.size);
                  }});
                  media.getUserMedia = async function(options) {
                    const audio = !!options?.audio;
                    if (audio) pending++;
                    try {
                      const stream = await get(options);
                      for (const track of stream.getAudioTracks()) tracks.add(track);
                      return stream;
                    } finally { if (audio) pending--; }
                  };
                })();");
            if (disposed) return;
            micCheck.Tick += CheckMic;
            micCheck.Start();
            core.NavigationCompleted += OnHowlNavigationCompleted;
            Navigate();
        }
        catch (Exception) { if (!disposed) Publish("unavailable"); }
        finally { starting = false; }
    }

    private void Navigate()
    {
        ready = false;
        Publish("connecting");
        ShowOrHide();
        connectTimeout.Stop();
        connectTimeout.Start();
        howl.CoreWebView2.Navigate(HowlOrigin + "/");
    }

    private void OnHowlNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (e.NavigationId != activeNavigation || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
        connectTimeout.Stop();
        Reserve(false);
        ready = e.IsSuccess && e.HttpStatusCode >= 200 && e.HttpStatusCode < 400 && IsOrigin(howl.CoreWebView2.Source, HowlOrigin);
        Publish(ready ? "connected" : "offline");
        ShowOrHide();
    }

    private void OnConnectTimeout(object sender, EventArgs e)
    {
        connectTimeout.Stop();
        if (ready || disposed) return;
        howl.CoreWebView2.Stop();
        Publish("offline");
    }

    private void Publish(string newStatus)
    {
        status = newStatus;
        if (!disposed && !primary.IsDisposed && primary.CoreWebView2 != null && IsOrigin(primary.CoreWebView2.Source, homeArkOrigin))
            primary.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { homearkHowlState = newStatus }));
    }

    private void OnVisibilityChanged(object sender, EventArgs e) { ShowOrHide(); }

    private void ShowOrHide()
    {
        if (disposed) return;
        bool show = requested && ready && form.Visible && form.WindowState != FormWindowState.Minimized &&
            bounds.Width >= 48 && bounds.Height >= 48;
        if (show && howl.Bounds != bounds) howl.Bounds = bounds;
        if (howl.Visible != show) howl.Visible = show;
        if (show) howl.BringToFront();
    }

    private void OnFormClosed(object sender, FormClosedEventArgs e)
    {
        disposed = true;
        connectTimeout.Dispose();
        micCheck.Dispose();
        howl.Dispose();
    }
}
