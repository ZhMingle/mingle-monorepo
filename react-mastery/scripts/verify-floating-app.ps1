# Windows PowerShell, STA. Run after the browser asset build. Never show the
# window, connect to a browser, access the clipboard or read a learner's deck.
param([switch]$WithSpeech)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, PresentationFramework, System.Xaml, WindowsBase
$binary = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../public/Clarity-Float.exe')
$assembly = [Reflection.Assembly]::LoadFrom($binary.Path)
$type = $assembly.GetType('DesktopLyrics')
if ($type.GetMethod('Run') -or $type.GetMethod('Connect', [Reflection.BindingFlags]'NonPublic,Static')) {
    throw 'The portable version must not include a web listener.'
}
$flags = [Reflection.BindingFlags]'NonPublic,Instance'
$markup = $assembly.GetManifestResourceStream('DesktopLyrics.xaml')
try { $player = $type.GetConstructors($flags)[0].Invoke(@($markup)) }
finally { $markup.Dispose() }
function Invoke-PlayerAction([string]$method, [object[]]$arguments = @()) {
    $type.GetMethod($method, $flags).Invoke($player, $arguments)
}
function Wait-ForPlayer([scriptblock]$condition) {
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    while (!(& $condition)) {
        if ([DateTime]::UtcNow -ge $deadline) { throw 'Timed out waiting for the speech player.' }
        [Windows.Threading.Dispatcher]::CurrentDispatcher.Invoke([Action]{}, [Windows.Threading.DispatcherPriority]::ApplicationIdle)
        Start-Sleep -Milliseconds 30
    }
}
$window = $type.GetField('window', $flags).GetValue($player)
$timer = $type.GetField('timer', $flags).GetValue($player)
try {
    Invoke-PlayerAction 'SetupPortable'
    if (!$window.Topmost -or !$window.AllowsTransparency -or !$window.AllowDrop -or $window.IsVisible) {
        throw 'Unexpected window behavior.'
    }
    $deck = '{"format":"clarity-floating-cards-v1","cards":[[{"english":"One"},{"english":""},{"english":"Example"}],[{"english":"Two"}]],"index":0,"line":0,"zh":false,"translation":true,"transparency":100}'
    Invoke-PlayerAction 'LoadDeck' @($deck)
    if (!$timer.IsEnabled -or $timer.Interval.TotalSeconds -ne 5 -or $window.Opacity -ne 0.25) {
        throw 'Expected independent playback with clamped whole-window opacity.'
    }
    Invoke-PlayerAction 'Advance'
    if ($window.FindName('English').Text -ne 'Example') { throw 'Empty example was not skipped.' }
    Invoke-PlayerAction 'Command' @('toggle')
    Invoke-PlayerAction 'Command' @('next')
    Invoke-PlayerAction 'LoadDeck' @('{"format":"clarity-floating-cards-v1","cards":[[null]]}')
    if ($window.FindName('English').Text -ne 'Two' -or $timer.IsEnabled) { throw 'Paused deck changed.' }
    Invoke-PlayerAction 'Command' @('previous')
    $window.FindName('Transparency').Value = 0
    if ($window.FindName('English').Text -ne 'One' -or $window.Opacity -ne 0.9) { throw 'Toolbar failed.' }
    if ($WithSpeech) {
        # Exercise real English synthesis without touching the user's speakers.
        $stream = [IO.MemoryStream]::new()
        Invoke-PlayerAction 'EnsureVoice'
        $speaker = $type.GetField('speaker', $flags).GetValue($player)
        $speaker.SetOutputToWaveStream($stream)
        if ($speaker.Voice.Culture.TwoLetterISOLanguageName -ne 'en') { throw 'Unexpected voice.' }
        Invoke-PlayerAction 'Command' @('audio')
        if ($timer.IsEnabled) { throw 'Silent timer should stop for speech.' }
        Wait-ForPlayer { $window.FindName('English').Text -eq 'Example' }
        Wait-ForPlayer { $type.GetField('lineFinished', $flags).GetValue($player) }
        Invoke-PlayerAction 'Command' @('toggle')
        Invoke-PlayerAction 'Command' @('next')
        if ($window.FindName('Play').Content -ne 'Resume' -or $window.FindName('English').Text -ne 'Two') {
            throw 'Navigation lost the paused state.'
        }
        $size = $stream.Length
        Invoke-PlayerAction 'Command' @('toggle')
        Wait-ForPlayer { $stream.Length -gt $size -and $type.GetField('lineFinished', $flags).GetValue($player) }
        Invoke-PlayerAction 'Command' @('previous')
        Invoke-PlayerAction 'Command' @('next')
        Wait-ForPlayer { $type.GetField('lineFinished', $flags).GetValue($player) }
        if ($window.FindName('English').Text -ne 'Two') { throw 'Obsolete voice changed card.' }
        Invoke-PlayerAction 'Command' @('audio')
        $wave = $stream.ToArray()
        if (!$timer.IsEnabled -or $wave.Length -lt 2048 -or [Text.Encoding]::ASCII.GetString($wave,0,4) -ne 'RIFF' -or
            !($wave[1024..($size-1)] -ne 0)) { throw 'Expected non-empty synthesized audio and a return to silent playback.' }
        Write-Output "English speech, completion, pause, navigation, resume and mute passed ($($wave.Length) audio bytes)."
        $stream.Dispose()
    }
    Write-Output 'Standalone floating cards passed.'
} finally {
    $window.Close()
}
