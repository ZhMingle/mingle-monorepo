# Windows PowerShell, STA. Run after the browser asset build. Never show the
# window, connect to a browser, access the clipboard or read a learner's deck.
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
    Write-Output 'Standalone floating cards passed.'
} finally {
    $window.Close()
}
