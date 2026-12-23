using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Speech.Synthesis;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Threading;

// Both Windows editions use the same in-memory renderer and playback timer.
public sealed partial class DesktopLyrics
{
    public sealed class Line { public string english, chinese; }

    public sealed class Frame
    {
        public Line[][] cards;
        public string caption, action;
        public bool zh, translation, playing, passthrough;
        public int index, line, transparency;
    }

    readonly Window window;
    readonly Slider slider;
    readonly List<Line[]> cards = new List<Line[]>();
    readonly TaskCompletionSource<bool> closed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
    readonly DispatcherTimer timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
    readonly DispatcherTimer speechGap = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(850) };
    SpeechSynthesizer speaker;
    Prompt prompt;
    bool reading, speechPaused, speechUnavailable, lineFinished;
    Frame current;
    bool rendering, locked, independent;
    Action<string> send;

    T Find<T>(string name) where T : class { return (T)window.FindName(name); }

    DesktopLyrics(Stream markup)
    {
        window = (Window)XamlReader.Load(markup);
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
            timer.Stop();
            ReleaseVoice();
            closed.TrySetResult(true);
        };
        timer.Tick += (s, e) => Advance();
        speechGap.Tick += (s, e) => {
            speechGap.Stop();
            if (reading && !speechPaused && lineFinished) Advance();
        };
        Find<Border>("Plate").MouseLeftButtonDown += (s, e) => window.DragMove();
        window.MouseEnter += (s, e) => Tools(true);
        window.MouseLeave += (s, e) => Tools(false);
        Tools(false);
        Find<Button>("Previous").Click += (s, e) => Command("previous");
        Find<Button>("Play").Click += (s, e) => Command("toggle");
        Find<Button>("Audio").Click += (s, e) => Command("audio");
        Find<Button>("Next").Click += (s, e) => Command("next");
        Find<Button>("Translate").Click += (s, e) => Command("translate");
        Find<Button>("Standalone").Click += (s, e) => send("detach");
        Find<Button>("Dismiss").Click += (s, e) => window.Close();
        slider = Find<Slider>("Transparency");
        slider.ValueChanged += (s, e) => {
            Paint((int)slider.Value);
            if (!rendering && current != null) {
                current.transparency = (int)slider.Value;
                if (!independent) send("transparency:" + current.transparency);
            }
        };
    }

    void Tools(bool visible)
    {
        Find<Border>("Toolbar").Opacity = visible && !locked ? 1 : 0;
    }

    void Paint(int transparency)
    {
        // Apply opacity once at the window root, including text and toolbar.
        window.Opacity = 1 - transparency / 100.0;
        Find<TextBlock>("Percent").Text = transparency + "%";
    }

    void Detach()
    {
        // The web controls can no longer unlock the window.
        independent = true;
        current.passthrough = false;
        timer.IsEnabled = current.playing;
        DrawLocal();
    }

    // Local TTS reads plain English only. A completed utterance, never the
    // five-second visual timer, controls advancement during narration.
    void EnsureVoice()
    {
        if (speaker != null) return;
        speaker = new SpeechSynthesizer();
        string voice = null;
        foreach (var installed in speaker.GetInstalledVoices()) {
            if (installed.Enabled && installed.VoiceInfo.Culture.TwoLetterISOLanguageName == "en") {
                voice = installed.VoiceInfo.Name;
                break;
            }
        }
        if (voice == null) throw new InvalidOperationException("No English voice.");
        speaker.SelectVoice(voice);
        speaker.SpeakCompleted += SpeechCompleted;
    }

    void SpeechCompleted(object sender, SpeakCompletedEventArgs e)
    {
        window.Dispatcher.BeginInvoke(new Action(() => {
            // Cancelling a previous line can finish after a new one started.
            if (prompt == null || e.Prompt != prompt || !reading) return;
            prompt = null;
            if (e.Error != null || e.Cancelled) { VoiceFailed(); return; }
            lineFinished = true;
            if (!speechPaused) speechGap.Start();
        }));
    }

    void ReleaseVoice()
    {
        speechGap.Stop();
        prompt = null;
        lineFinished = speechPaused = reading = false;
        if (speaker == null) return;
        speaker.SpeakCompleted -= SpeechCompleted;
        try {
            if (speaker.State == SynthesizerState.Paused) speaker.Resume();
            speaker.SpeakAsyncCancelAll();
        } catch (InvalidOperationException) { }
        speaker.Dispose();
        speaker = null;
    }

    void VoiceFailed()
    {
        ReleaseVoice();
        speechUnavailable = true;
        timer.Stop();
        DrawLocal();
    }

    void SpeakLine()
    {
        lineFinished = false;
        if (!reading || speechPaused) return;
        try {
            EnsureVoice();
            prompt = speaker.SpeakAsync(cards[current.index][current.line].english);
        } catch (Exception) { VoiceFailed(); }
    }

    void ToggleSpeechPause()
    {
        try {
            speechPaused = !speechPaused;
            if (speechPaused) {
                speechGap.Stop();
                if (prompt != null) speaker.Pause();
            } else {
                if (speaker.State == SynthesizerState.Paused) speaker.Resume();
                if (lineFinished) speechGap.Start();
                else if (prompt == null) SpeakLine();
            }
        } catch (Exception) { VoiceFailed(); }
    }

    void Command(string command)
    {
        if (!independent) { send(command); return; }
        if (command == "audio") {
            speechUnavailable = false;
            if (reading) {
                bool playing = !speechPaused;
                ReleaseVoice();
                timer.IsEnabled = playing;
            } else {
                timer.Stop();
                reading = true;
                SpeakLine();
            }
        }
        if (command == "toggle") {
            if (reading) ToggleSpeechPause();
            else { speechUnavailable = false; timer.IsEnabled = !timer.IsEnabled; }
        }
        if (command == "translate") current.translation = !current.translation;
        if (command == "previous" || command == "next") {
            current.index = Math.Max(0, Math.Min(cards.Count - 1, current.index + (command == "next" ? 1 : -1)));
            current.line = 0;
            if (timer.IsEnabled) { timer.Stop(); timer.Start(); }
            if (reading) {
                speechGap.Stop();
                prompt = null;
                try {
                    if (speaker.State == SynthesizerState.Paused) speaker.Resume();
                    speaker.SpeakAsyncCancelAll();
                    SpeakLine();
                } catch (Exception) { VoiceFailed(); }
            }
        }
        DrawLocal();
    }

    void Advance()
    {
        var lines = cards[current.index];
        do { current.line++; }
        while (current.line < lines.Length && String.IsNullOrWhiteSpace(lines[current.line].english));
        if (current.line == lines.Length) {
            current.index = (current.index + 1) % cards.Count;
            current.line = 0;
        }
        if (reading) SpeakLine();
        DrawLocal();
    }

    void DrawLocal()
    {
        bool playing = reading ? !speechPaused : timer.IsEnabled;
        string status = speechUnavailable ? (current.zh ? "无法朗读，请检查英语语音和音频设备" : "Check English voices and audio output")
            : !playing ? (current.zh ? "已暂停" : "Paused")
            : reading ? (current.zh ? "正在朗读" : "Reading aloud") : (current.zh ? "静音轮播" : "Silent playback");
        current.caption = (current.index + 1) + " / " + cards.Count + "  ·  "
            + (current.line > 0 ? cards[current.index][0].english + "  ·  " : "")
            + status;
        current.action = playing ? (current.zh ? "暂停" : "Pause") : (current.zh ? "继续" : "Resume");
        var audio = Find<Button>("Audio");
        audio.Visibility = Visibility.Visible;
        audio.Content = reading ? (current.zh ? "静音" : "Mute") : (current.zh ? "朗读" : "Read aloud");
        audio.ToolTip = reading ? (current.zh ? "停止朗读，改为静音轮播" : "Switch to silent playback")
            : (current.zh ? "从当前句开始连续朗读英文" : "Read aloud from the current line");
        Render(current);
    }

    const int ExtendedStyle = -20, Transparent = 0x20;
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int field);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd, int field, int value);

    public void Render(Frame frame)
    {
        if (frame.cards != null) {
            if (current == null) cards.AddRange(frame.cards);
            return;
        }
        var line = cards[frame.index][frame.line];
        current = frame;
        window.Title = frame.zh ? "Clarity · 悬浮窗" : "Clarity · Floating window";
        Find<TextBlock>("Caption").Text = frame.caption;
        var english = Find<TextBlock>("English");
        english.Text = line.english;
        english.FontSize = line.english.Length > 160 ? 21 : line.english.Length > 80 ? 24 : 29;
        var chinese = Find<TextBlock>("Chinese");
        chinese.Text = line.chinese;
        chinese.Visibility = !frame.translation || String.IsNullOrWhiteSpace(line.chinese) ? Visibility.Collapsed : Visibility.Visible;
        Find<Button>("Previous").Content = frame.zh ? "上一张" : "Previous";
        Find<Button>("Previous").IsEnabled = frame.index > 0;
        Find<Button>("Play").Content = frame.action;
        Find<Button>("Next").Content = frame.zh ? "下一张" : "Next";
        Find<Button>("Next").IsEnabled = frame.index < cards.Count - 1;
        Find<Button>("Translate").Content = frame.zh ? "中译" : "中文";
        var standalone = Find<Button>("Standalone");
        standalone.Visibility = independent ? Visibility.Collapsed : Visibility.Visible;
        standalone.Content = frame.zh ? "独立模式" : "Standalone";
        standalone.ToolTip = frame.zh ? "断开网页，改用独立播放" : "Disconnect and play independently";
        Find<Button>("Dismiss").ToolTip = frame.zh ? "关闭悬浮窗" : "Close floating window";
        Find<TextBlock>("TransparencyLabel").Text = frame.zh ? "整体透明度" : "Transparency";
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

#if !PORTABLE
    // Only the locally registered launcher builds the web synchronization code.
    readonly WebSocket socket;
    readonly SemaphoreSlim sending = new SemaphoreSlim(1);

    public DesktopLyrics(string path, WebSocket connection) : this(new MemoryStream(File.ReadAllBytes(path)))
    {
        socket = connection;
        send = Send;
        window.Closed += (s, e) => {
            if (!independent && socket.State == WebSocketState.Open) socket.Abort();
        };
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
        var buffer = new byte[2 * 1024 * 1024];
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
            var message = Encoding.UTF8.GetString(buffer, 0, size);
            if (message == "dismiss") { window.Close(); return; }
            var frame = serializer.Deserialize<Frame>(message);
            if (frame == null) return;
            if (frame.cards == null && (frame.index < 0 || frame.index >= cards.Count ||
                frame.line < 0 || frame.line >= cards[frame.index].Length)) return;
            Render(frame);
            if (current != null && !window.IsVisible) window.Show();
        }
    }

    public static bool AllowedOrigin(string origin)
    {
        return origin == "https://clarity-learning-lab-mingle.minglezhang7.chatgpt.site"
            || origin == "http://127.0.0.1:4317" || origin == "http://localhost:4317";
    }

    static async Task Connect(string path, string channel, string proof)
    {
        DesktopLyrics view;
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
                    view = new DesktopLyrics(path, peer);
                    await Write(peer, "float2:" + proof);
                    try { await view.Listen(); }
                    catch (WebSocketException) { /* A tab may disappear without a close frame. */ }
                    catch (OperationCanceledException) { }
                }
                break;
            }
        }
        // Release both the loopback listener and socket before continuing offline.
        if (view.current != null && !view.closed.Task.IsCompleted) {
            view.Detach();
            await view.closed.Task;
        }
    }

    public static void Run(string path, string channel, string proof)
    {
        var dispatcher = Dispatcher.CurrentDispatcher;
        dispatcher.BeginInvoke(new Action(async () => {
            try { await Connect(path, channel, proof); }
            catch (WebSocketException) { /* Connection lost before the first card. */ }
            catch (HttpListenerException) { /* The browser reports an unavailable helper. */ }
            catch (OperationCanceledException) { }
            finally { dispatcher.InvokeShutdown(); }
        }));
        Dispatcher.Run();
    }
#endif
}
