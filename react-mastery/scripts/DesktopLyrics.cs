using System;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Threading;

// Compiled by Windows PowerShell on demand. No card library, audio or account access.
public sealed class DesktopLyrics
{
    public sealed class Frame
    {
        public string english, chinese, caption, action;
        public bool zh, previous, next, passthrough;
        public int transparency;
    }

    readonly Window window;
    readonly WebSocket socket;
    readonly Slider slider;
    readonly SemaphoreSlim sending = new SemaphoreSlim(1);
    bool rendering, locked;

    T Find<T>(string name) where T : class { return (T)window.FindName(name); }

    public DesktopLyrics(string path, WebSocket connection)
    {
        using (var file = File.OpenRead(path)) window = (Window)XamlReader.Load(file);
        socket = connection;
        var area = SystemParameters.WorkArea;
        window.Width = Math.Min(window.Width, area.Width - 16);
        window.Left = area.Left + (area.Width - window.Width) / 2;
        window.SizeChanged += (s, e) => {
            // Keep the bottom edge stationary as examples wrap onto more lines.
            if (e.PreviousSize.Height == 0) window.Top = area.Bottom - e.NewSize.Height - 40;
            else window.Top += e.PreviousSize.Height - e.NewSize.Height;
            if (window.Top < area.Top && window.Top + e.NewSize.Height > area.Top) window.Top = area.Top;
        };
        window.Closed += (s, e) => {
            if (socket.State == WebSocketState.Open) socket.Abort();
        };
        Find<Border>("Plate").MouseLeftButtonDown += (s, e) => window.DragMove();
        window.MouseEnter += (s, e) => Tools(true);
        window.MouseLeave += (s, e) => Tools(false);
        Tools(false);
        Find<Button>("Previous").Click += (s, e) => Send("previous");
        Find<Button>("Play").Click += (s, e) => Send("toggle");
        Find<Button>("Next").Click += (s, e) => Send("next");
        Find<Button>("Translate").Click += (s, e) => Send("translate");
        Find<Button>("Dismiss").Click += (s, e) => window.Close();
        slider = Find<Slider>("Transparency");
        slider.ValueChanged += (s, e) => {
            Paint((int)slider.Value);
            if (!rendering) Send("transparency:" + (int)slider.Value);
        };
    }

    void Tools(bool visible)
    {
        Find<Border>("Toolbar").Opacity = visible && !locked ? 1 : 0;
    }

    void Paint(int transparency)
    {
        // Keep the plate draggable even at maximum transparency.
        byte alpha = (byte)Math.Max(1, Math.Round(255 * (100 - transparency) / 100.0));
        Find<Border>("Plate").Background = new SolidColorBrush(Color.FromArgb(alpha, 19, 39, 32));
        Find<TextBlock>("Percent").Text = transparency + "%";
    }

    const int ExtendedStyle = -20, Transparent = 0x20;
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int field);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd, int field, int value);

    public void Render(Frame frame)
    {
        Find<TextBlock>("Caption").Text = frame.caption;
        var english = Find<TextBlock>("English");
        english.Text = frame.english;
        english.FontSize = frame.english.Length > 160 ? 21 : frame.english.Length > 80 ? 24 : 29;
        var chinese = Find<TextBlock>("Chinese");
        chinese.Text = frame.chinese;
        chinese.Visibility = String.IsNullOrWhiteSpace(frame.chinese) ? Visibility.Collapsed : Visibility.Visible;
        Find<Button>("Previous").Content = frame.zh ? "上一张" : "Previous";
        Find<Button>("Previous").IsEnabled = frame.previous;
        Find<Button>("Play").Content = frame.action;
        Find<Button>("Next").Content = frame.zh ? "下一张" : "Next";
        Find<Button>("Next").IsEnabled = frame.next;
        Find<Button>("Translate").Content = frame.zh ? "中译" : "中文";
        Find<Button>("Dismiss").ToolTip = frame.zh ? "关闭桌面歌词" : "Close lyrics";
        Find<TextBlock>("TransparencyLabel").Text = frame.zh ? "背景透明度" : "Transparency";
        if (!slider.IsMouseCaptureWithin) {
            rendering = true;
            slider.Value = frame.transparency;
            Paint((int)slider.Value);
            rendering = false;
        }
        if (locked != frame.passthrough) {
            var handle = new WindowInteropHelper(window).EnsureHandle();
            int style = GetWindowLong(handle, ExtendedStyle);
            locked = frame.passthrough;
            SetWindowLong(handle, ExtendedStyle, locked ? style | Transparent : style & ~Transparent);
            Tools(window.IsMouseOver);
        }
    }

    static Task Write(WebSocket peer, string message)
    {
        return peer.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(message)),
            WebSocketMessageType.Text, true, CancellationToken.None);
    }

    async void Send(string message)
    {
        await sending.WaitAsync();
        try {
            if (socket.State == WebSocketState.Open) await Write(socket, message);
        } catch (WebSocketException) { socket.Abort(); }
        catch (OperationCanceledException) { }
        finally { sending.Release(); }
    }

    async Task Listen()
    {
        var buffer = new byte[16384];
        var serializer = new JavaScriptSerializer();
        while (socket.State == WebSocketState.Open) {
            int size = 0;
            WebSocketReceiveResult result;
            do {
                if (size == buffer.Length) return;
                result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer, size, buffer.Length - size), CancellationToken.None);
                if (result.MessageType != WebSocketMessageType.Text) return;
                size += result.Count;
            } while (!result.EndOfMessage);
            var frame = serializer.Deserialize<Frame>(Encoding.UTF8.GetString(buffer, 0, size));
            if (frame == null || String.IsNullOrWhiteSpace(frame.english)) return;
            Render(frame);
            if (!window.IsVisible) window.Show();
        }
    }

    public static bool AllowedOrigin(string origin)
    {
        return origin == "https://clarity-learning-lab-mingle.minglezhang7.chatgpt.site"
            || origin == "http://127.0.0.1:4317" || origin == "http://localhost:4317";
    }

    static async Task Connect(string path, string channel, string proof)
    {
        using (var listener = new HttpListener()) {
            var endpoint = "/clarity-review/" + channel + "/";
            listener.Prefixes.Add("http://127.0.0.1:43179" + endpoint);
            listener.Start();
            var timeout = Task.Delay(25000);
            while (true) {
                var incoming = listener.GetContextAsync();
                if (await Task.WhenAny(incoming, timeout) == timeout) return;
                var context = await incoming;
                var request = context.Request;
                if (!request.IsWebSocketRequest || !request.IsLocal || request.RawUrl != endpoint
                    || !AllowedOrigin(request.Headers["Origin"])) {
                    context.Response.StatusCode = 403;
                    context.Response.Close();
                    continue;
                }
                using (var peer = (await context.AcceptWebSocketAsync(null)).WebSocket) {
                    var view = new DesktopLyrics(path, peer);
                    await Write(peer, proof);
                    try { await view.Listen(); }
                    finally { if (view.window.IsVisible) view.window.Close(); }
                }
                return;
            }
        }
    }

    public static void Run(string path, string channel, string proof)
    {
        var dispatcher = Dispatcher.CurrentDispatcher;
        dispatcher.BeginInvoke(new Action(async () => {
            try { await Connect(path, channel, proof); }
            catch (WebSocketException) { /* Closing the review also closes the overlay. */ }
            catch (HttpListenerException) { /* The browser reports an unavailable helper. */ }
            catch (OperationCanceledException) { }
            finally { dispatcher.InvokeShutdown(); }
        }));
        Dispatcher.Run();
    }
}
