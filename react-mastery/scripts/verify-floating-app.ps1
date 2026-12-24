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
$testDir = Join-Path ([IO.Path]::GetTempPath()) ("clarity-floating-test-" + [Guid]::NewGuid().ToString('N'))
$storage = $type.GetField('storagePath', $flags)
$storage.SetValue($player, $testDir)
try {
    Invoke-PlayerAction 'SetupPortable'
    if (!$window.Topmost -or !$window.AllowsTransparency -or !$window.AllowDrop -or $window.IsVisible) {
        throw 'Unexpected window behavior.'
    }
    $deck = '{"format":"clarity-floating-cards-v1","cards":[[{"english":"One"},{"english":""},{"english":"Example"}],[{"english":"Two"}]],"index":0,"line":0,"zh":false,"translation":true,"transparency":100}'
    Invoke-PlayerAction 'LoadDeck' @($deck)
    if ($window.Opacity -ne 0.25) { throw 'Opacity was not clamped.' }
    Invoke-PlayerAction 'Advance'
    if ($window.FindName('English').Text -ne 'Example') { throw 'Empty example was not skipped.' }
    $another = $deck.Replace('One','Different')
    Invoke-PlayerAction 'LoadDeck' @($another)
    if ($window.FindName('English').Text -ne 'Different') { throw 'Deck positions mixed.' }
    Invoke-PlayerAction 'LoadDeck' @($deck)
    if ($window.FindName('English').Text -ne 'Example') { throw 'Reimport lost the example.' }
    $null = Invoke-PlayerAction 'Shortcut' @([Windows.Input.Key]::Right, $false)
    Invoke-PlayerAction 'LoadDeck' @('{"format":"clarity-floating-cards-v1","cards":[[null]]}')
    if ($window.FindName('English').Text -ne 'Two' -or $window.FindName('Play').Content -ne 'Resume') { throw 'Paused deck changed.' }
    $null = Invoke-PlayerAction 'Shortcut' @([Windows.Input.Key]::Left, $false)
    $window.FindName('Transparency').Value = 0
    if ($window.FindName('English').Text -ne 'One' -or $window.Opacity -ne 0.9) { throw 'Toolbar failed.' }
    Invoke-PlayerAction 'Advance'
    Invoke-PlayerAction 'Command' @('translate')
    Invoke-PlayerAction 'SavePosition'
    $window.Close()
    $markup = $assembly.GetManifestResourceStream('DesktopLyrics.xaml')
    try { $player = $type.GetConstructors($flags)[0].Invoke(@($markup)) }
    finally { $markup.Dispose() }
    $storage.SetValue($player, $testDir)
    $window = $type.GetField('window', $flags).GetValue($player)
    Invoke-PlayerAction 'SetupPortable'
    Invoke-PlayerAction 'RestoreSession'
    if ($window.FindName('English').Text -ne 'Example' -or $window.Opacity -ne 0.9 -or $window.FindName('Chinese').Visibility -ne 'Collapsed') {
        throw 'Reopening lost the saved position or display settings.'
    }
    Invoke-PlayerAction 'Command' @('first')
    if ($window.FindName('English').Text -ne 'One') { throw 'Restart failed.' }
    if ($WithSpeech) {
        # Exercise real English synthesis without touching the user's speakers.
        $stream = [IO.MemoryStream]::new()
        Invoke-PlayerAction 'EnsureVoice'
        $speaker = $type.GetField('speaker', $flags).GetValue($player)
        $speaker.SetOutputToWaveStream($stream)
        if ($speaker.Voice.Culture.TwoLetterISOLanguageName -ne 'en') { throw 'Unexpected voice.' }
        Invoke-PlayerAction 'StartNarration' @($true)
        Wait-ForPlayer { $window.FindName('English').Text -eq 'Example' }
        Wait-ForPlayer { $type.GetField('lineFinished', $flags).GetValue($player) }
        $null = Invoke-PlayerAction 'Shortcut' @([Windows.Input.Key]::Return, $false)
        $null = Invoke-PlayerAction 'Shortcut' @([Windows.Input.Key]::Return, $true)
        Invoke-PlayerAction 'Command' @('next')
        if ($window.FindName('Play').Content -ne 'Resume' -or $window.FindName('English').Text -ne 'Two') {
            throw 'Navigation lost the paused state.'
        }
        $size = $stream.Length
        $null = Invoke-PlayerAction 'Shortcut' @([Windows.Input.Key]::Return, $false)
        Wait-ForPlayer { $stream.Length -gt $size -and $type.GetField('lineFinished', $flags).GetValue($player) }
        Invoke-PlayerAction 'Command' @('previous')
        Invoke-PlayerAction 'Command' @('next')
        Wait-ForPlayer { $type.GetField('lineFinished', $flags).GetValue($player) }
        if ($window.FindName('English').Text -ne 'Two') { throw 'Obsolete voice changed card.' }
        Invoke-PlayerAction 'ReleaseVoice'
        $wave = $stream.ToArray()
        if ($wave.Length -lt 2048 -or [Text.Encoding]::ASCII.GetString($wave,0,4) -ne 'RIFF' -or
            !($wave[1024..($size-1)] -ne 0)) { throw 'Expected non-empty synthesized audio.' }
        Write-Output "English speech, completion, pause, navigation, resume and release passed ($($wave.Length) audio bytes)."
        $stream.Dispose()
    }
    Write-Output 'Standalone floating cards passed.'
} finally {
    $window.Close()
    foreach ($name in @('last.dat','positions.dat','last.dat.tmp','positions.dat.tmp')) {
        [IO.File]::Delete((Join-Path $testDir $name))
    }
    if ([IO.Directory]::Exists($testDir)) { [IO.Directory]::Delete($testDir) }
}
