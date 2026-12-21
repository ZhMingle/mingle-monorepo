$ErrorActionPreference = 'Stop'
$scriptPath = Join-Path $PSScriptRoot 'DesktopLyrics.ps1'
$powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
# -File passes the URI as a literal argument. Never evaluate it as PowerShell.
$command = '"{0}" -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}" "%1"' -f $powershellPath, $scriptPath
$protocol = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Classes\clarity-lyrics')
try {
    $protocol.SetValue('', 'URL:Clarity floating window')
    $protocol.SetValue('URL Protocol', '')
    $openCommand = $protocol.CreateSubKey('shell\open\command')
    try { $openCommand.SetValue('', $command) } finally { $openCommand.Dispose() }
} finally { $protocol.Dispose() }
