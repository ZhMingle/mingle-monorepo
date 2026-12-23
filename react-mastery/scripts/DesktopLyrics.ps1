param([string]$Link)

$ErrorActionPreference = 'Stop'
if ($args.Count -or $Link -cnotmatch '\Aclarity-lyrics://open/([0-9a-f]{16})([0-9a-f]{16})\z') { exit 1 }
$channel = $Matches[1]
$proof = $Matches[2]
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Web.Extensions, System.Speech
$references = @('System.dll', 'System.Core.dll', 'System.Xml.dll', 'System.Xaml.dll', 'System.Web.Extensions.dll',
    [Windows.Window].Assembly.Location, [Windows.Media.Brush].Assembly.Location, [Windows.Threading.Dispatcher].Assembly.Location,
    [System.Speech.Synthesis.SpeechSynthesizer].Assembly.Location)
Add-Type -TypeDefinition (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'DesktopLyrics.cs') -Raw -Encoding UTF8) -ReferencedAssemblies $references
[DesktopLyrics]::Run((Join-Path $PSScriptRoot 'DesktopLyrics.xaml'), $channel, $proof)
