using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Threading;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Clarity Floating Cards")]
[assembly: System.Reflection.AssemblyProduct("Clarity")]
[assembly: System.Reflection.AssemblyVersion("1.2.0.0")]

// Portable build. Restore only the saved local session, never the clipboard.
public sealed partial class DesktopLyrics
{
    const int MaxBytes = 16 * 1024 * 1024;
    readonly DispatcherTimer noticeTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(6) };
    bool Chinese { get { return current != null ? current.zh : CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh"; } }

    public sealed class Deck
    {
        public string format;
        public Line[][] cards;
        public int index, line, transparency;
        public bool zh, translation;
    }

    [STAThread]
    public static void Main()
    {
        var app = new Application();
        using (var markup = typeof(DesktopLyrics).Assembly.GetManifestResourceStream("DesktopLyrics.xaml")) {
            var player = new DesktopLyrics(markup);
            player.storagePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Clarity", "FloatingCards");
            player.SetupPortable();
            player.window.Loaded += (s, e) => player.RestoreSession();
            app.Run(player.window);
        }
    }

    void SetupPortable()
    {
        independent = true;
        var welcome = Find<Border>("Welcome");
        welcome.Visibility = Visibility.Visible;
        welcome.MouseLeftButtonDown += (s, e) => window.DragMove();
        window.Title = Chinese ? "Clarity · 独立悬浮窗" : "Clarity · Floating cards";
        Find<TextBlock>("AppTitle").Text = window.Title;
        Find<TextBlock>("DropTitle").Text = Chinese ? "把卡片拖到这里" : "Drop cards here";
        Find<TextBlock>("DropHint").Text = Chinese
            ? "从「悬浮窗 ▾ → Windows 透明窗」拖入卡片后自动朗读。本机会记住上次的卡组和进度。"
            : "Drag cards from the Windows app tab to start reading. This device remembers the latest deck and position.";
        Find<Button>("CloseWelcome").Click += (s, e) => window.Close();
        Find<Button>("Paste").Content = Chinese ? "粘贴卡片   Ctrl + V" : "Paste cards   Ctrl + V";
        Find<Button>("Paste").Click += (s, e) => Paste();
        Find<Button>("OpenFile").Content = Chinese ? "打开卡片文件" : "Open card file";
        Find<Button>("OpenFile").Click += (s, e) => PickFile();
        Find<Border>("Toolbar").Visibility = Visibility.Collapsed;
        Find<Border>("Plate").Visibility = Visibility.Collapsed;
        var import = Find<Button>("Import");
        import.Visibility = Visibility.Visible;
        import.Click += (s, e) => PickFile();
        var more = Find<Button>("More");
        more.Click += (s, e) => { more.ContextMenu.PlacementTarget = more; more.ContextMenu.IsOpen = true; };
        window.PreviewKeyDown += (s, e) => {
            if (Keyboard.Modifiers == ModifierKeys.Control && e.Key == Key.V) { e.Handled = true; Paste(); }
        };
        window.AllowDrop = true;
        window.DragOver += (s, e) => {
            e.Effects = e.Data.GetDataPresent(DataFormats.UnicodeText, false) || e.Data.GetDataPresent(DataFormats.FileDrop, false)
                ? DragDropEffects.Copy : DragDropEffects.None;
            e.Handled = true;
        };
        window.Drop += (s, e) => {
            e.Handled = true;
            try {
                if (e.Data.GetDataPresent(DataFormats.FileDrop, false)) {
                    var files = e.Data.GetData(DataFormats.FileDrop, false) as string[];
                    if (files == null || files.Length != 1) { Invalid(); return; }
                    OpenFile(files[0]);
                } else LoadDeck(e.Data.GetData(DataFormats.UnicodeText, false) as string);
            } catch (ExternalException) { Invalid(); }
        };
        noticeTimer.Tick += (s, e) => HideNotice();
        window.Closing += (s, e) => SavePosition();
        window.Closed += (s, e) => noticeTimer.Stop();
    }

    void HideNotice()
    {
        noticeTimer.Stop();
        Find<Border>("Notice").Visibility = Visibility.Collapsed;
    }

    void Invalid()
    {
        Notice(Chinese
            ? "无法载入。请从「悬浮窗」重新拖入或复制卡片，或打开导出的卡片文件（最大 16 MB）。"
            : "Could not load cards. Drag or copy them from Clarity, or open an exported card file (up to 16 MB).");
    }

    void Notice(string message)
    {
        Find<TextBlock>("Problem").Text = message;
        Find<Border>("Notice").Visibility = Visibility.Visible;
        noticeTimer.Stop();
        noticeTimer.Start();
    }

    void Paste()
    {
        try { LoadDeck(Clipboard.GetText()); }
        catch (ExternalException) { Invalid(); }
    }

    void PickFile()
    {
        var dialog = new OpenFileDialog { Filter = "Clarity (*.json)|*.json", CheckFileExists = true };
        if (dialog.ShowDialog(window) == true) OpenFile(dialog.FileName);
    }

    void OpenFile(string path)
    {
        try {
            if (String.IsNullOrEmpty(path) || !path.EndsWith(".json", StringComparison.OrdinalIgnoreCase)
                || path.StartsWith(@"\\") || !Path.IsPathRooted(path)) { Invalid(); return; }
            using (var file = File.OpenRead(path)) {
                if (file.Length > MaxBytes) { Invalid(); return; }
                using (var reader = new StreamReader(file, Encoding.UTF8)) LoadDeck(reader.ReadToEnd());
            }
        } catch (IOException) { Invalid(); }
        catch (UnauthorizedAccessException) { Invalid(); }
        catch (ArgumentException) { Invalid(); }
        catch (NotSupportedException) { Invalid(); }
    }

    static Deck ReadDeck(string text)
    {
        if (String.IsNullOrWhiteSpace(text) || text.Length > MaxBytes || Encoding.UTF8.GetByteCount(text) > MaxBytes) return null;
        Deck deck;
        try {
            var json = new JavaScriptSerializer { MaxJsonLength = MaxBytes, RecursionLimit = 10 };
            deck = json.Deserialize<Deck>(text);
        } catch (Exception) { return null; } // Malformed or incompatible input from outside Clarity.
        if (deck == null || deck.format != "clarity-floating-cards-v1" || deck.cards == null
            || deck.index < 0 || deck.index >= deck.cards.Length) return null;
        foreach (var group in deck.cards) {
            if (group == null || group.Length == 0) return null;
            foreach (var line in group) if (line == null || line.english == null) return null;
            if (String.IsNullOrWhiteSpace(group[0].english)) return null;
        }
        var selected = deck.cards[deck.index];
        if (deck.line < 0 || deck.line >= selected.Length || String.IsNullOrWhiteSpace(selected[deck.line].english)) deck.line = 0;
        return deck;
    }

    void LoadDeck(string text) { ImportDeck(text, false); }

    void ImportDeck(string text, bool reopening)
    {
        var deck = ReadDeck(text);
        if (deck == null) { Invalid(); return; }
        HideNotice();
        SavePosition();
        ReleaseVoice();
        RestorePosition(deck, text, reopening);
        cards.Clear();
        cards.AddRange(deck.cards);
        current = new Frame {
            index = deck.index, line = deck.line, zh = deck.zh, translation = deck.translation,
            transparency = Math.Max((int)slider.Minimum, Math.Min((int)slider.Maximum, deck.transparency))
        };
        Find<Border>("Welcome").Visibility = Visibility.Collapsed;
        Find<Border>("Toolbar").Visibility = Visibility.Visible;
        Find<Border>("Plate").Visibility = Visibility.Visible;
        Find<Button>("Import").Content = Chinese ? "打开" : "Open";
        Find<Button>("Import").ToolTip = Chinese ? "打开卡片文件，也可拖入或粘贴新卡片" : "Open a file, drag or paste new cards";
        MoreActions();
        StartNarration(window.IsVisible);
    }
}
