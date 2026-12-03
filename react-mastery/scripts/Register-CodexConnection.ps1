$ErrorActionPreference = 'Stop'
# The protocol accepts no URL arguments: a web page can only open this fixed action.
$projectRoot = Split-Path -Parent $PSScriptRoot
$scriptPath = Join-Path $projectRoot 'Connect-Codex.ps1'
$powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$command = '"{0}" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}"' -f $powershellPath, $scriptPath
$protocol = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Classes\clarity-codex')
try {
    $protocol.SetValue('', 'URL:Clarity Codex connection')
    $protocol.SetValue('URL Protocol', '')
    $openCommand = $protocol.CreateSubKey('shell\open\command')
    try { $openCommand.SetValue('', $command) } finally { $openCommand.Dispose() }
} finally { $protocol.Dispose() }
