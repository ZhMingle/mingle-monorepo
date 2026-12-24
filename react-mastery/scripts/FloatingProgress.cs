using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;

// Only the portable player needs its own deck after the browser exits.
public sealed partial class DesktopLyrics
{
    string storagePath, deckKey;
    readonly List<Position> recent = new List<Position>();
    const string DeckFile = "last.dat", PositionFile = "positions.dat";

    public sealed class Position
    {
        public string key;
        public int index, line, transparency;
        public bool translation;
    }

    // Key on display content, independent of the import cursor and settings.
    static string DeckKey(Line[][] groups)
    {
        using (var hash = SHA256.Create())
        using (var stream = new CryptoStream(Stream.Null, hash, CryptoStreamMode.Write))
        using (var writer = new BinaryWriter(stream, Encoding.UTF8)) {
            foreach (var group in groups) {
                writer.Write(group.Length);
                foreach (var item in group) writer.Write(item.english);
            }
            writer.Flush();
            stream.FlushFinalBlock();
            return Convert.ToBase64String(hash.Hash);
        }
    }

    string ReadLocal(string name)
    {
        try {
            var path = Path.Combine(storagePath, name);
            if (!File.Exists(path) || new FileInfo(path).Length > MaxBytes + 65536) return null;
            var data = ProtectedData.Unprotect(File.ReadAllBytes(path), null, DataProtectionScope.CurrentUser);
            return Encoding.UTF8.GetString(data);
        } catch (Exception) { return null; } // An unreadable cache must not prevent opening a new deck.
    }

    void StoreLocal(string name, string text)
    {
        try {
            var bytes = ProtectedData.Protect(Encoding.UTF8.GetBytes(text), null, DataProtectionScope.CurrentUser);
            Directory.CreateDirectory(storagePath);
            var path = Path.Combine(storagePath, name);
            var temp = path + ".tmp";
            File.WriteAllBytes(temp, bytes);
            if (File.Exists(path)) File.Replace(temp, path, null);
            else File.Move(temp, path);
        } catch (Exception) {
            Notice(Chinese ? "无法保存本机进度，仍可继续朗读。" : "Unable to save progress. You can keep listening.");
        }
    }

    void RestoreSession()
    {
        if (storagePath == null || current != null) return;
        var history = ReadLocal(PositionFile);
        if (history != null) {
            try {
                var saved = new JavaScriptSerializer().Deserialize<Position[]>(history);
                if (saved != null) foreach (var entry in saved) if (entry != null && recent.Count < 32) recent.Add(entry);
            } catch (Exception) { recent.Clear(); }
        }
        var last = ReadLocal(DeckFile);
        if (last != null) ImportDeck(last, true);
    }

    void RestorePosition(Deck deck, string text, bool reopening)
    {
        if (storagePath == null) return;
        deckKey = DeckKey(deck.cards);
        var saved = recent.Find(entry => entry.key == deckKey);
        if (saved != null && saved.index >= 0 && saved.index < deck.cards.Length) {
            deck.index = saved.index;
            var lines = deck.cards[deck.index];
            deck.line = saved.line >= 0 && saved.line < lines.Length && !String.IsNullOrWhiteSpace(lines[saved.line].english) ? saved.line : 0;
            if (reopening) {
                deck.transparency = saved.transparency;
                deck.translation = saved.translation;
            }
        }
        if (!reopening) StoreLocal(DeckFile, text);
    }

    void SavePosition()
    {
        if (storagePath == null || deckKey == null || current == null) return;
        var last = recent.Count > 0 ? recent[0] : null;
        if (last != null && last.key == deckKey && last.index == current.index && last.line == current.line
            && last.transparency == current.transparency && last.translation == current.translation) return;
        recent.RemoveAll(entry => entry.key == deckKey);
        recent.Insert(0, new Position { key = deckKey, index = current.index, line = current.line,
            transparency = current.transparency, translation = current.translation });
        if (recent.Count > 32) recent.RemoveAt(32);
        StoreLocal(PositionFile, new JavaScriptSerializer().Serialize(recent));
    }

    void MoreActions()
    {
        var more = Find<Button>("More");
        more.Visibility = Visibility.Visible;
        more.ToolTip = Chinese ? "记忆与快捷键" : "Progress and shortcuts";
        var menu = new ContextMenu();
        var start = new MenuItem { Header = Chinese ? "从第一张开始" : "Start from first card" };
        start.Click += (s, e) => Command("first");
        menu.Items.Add(start);
        menu.Items.Add(new MenuItem { Header = Chinese ? "← → 翻页    Enter 暂停或继续" : "← → Change cards    Enter Pause or resume", IsEnabled = false });
        menu.Items.Add(new Separator());
        var forget = new MenuItem { Header = Chinese ? "清除本机记忆并关闭" : "Clear local memory and close" };
        forget.Click += (s, e) => {
            if (storagePath == null) return;
            try {
                foreach (var name in new[] {DeckFile, PositionFile, DeckFile + ".tmp", PositionFile + ".tmp"})
                    File.Delete(Path.Combine(storagePath, name));
            } catch (Exception) {
                Notice(Chinese ? "未能清除本机记忆。" : "Could not clear local memory.");
                return;
            }
            storagePath = null;
            window.Close();
        };
        menu.Items.Add(forget);
        more.ContextMenu = menu;
    }
}
