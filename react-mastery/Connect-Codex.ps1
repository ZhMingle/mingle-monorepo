$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$lock = New-Object System.Threading.Mutex($false, 'Local\ClarityCodexConnect')
$ownsLock = $false
try {
    $ownsLock = $lock.WaitOne(0)
    if (!$ownsLock) { exit }
    New-Item -ItemType Directory -Path 'data' -Force | Out-Null
    Add-Content -LiteralPath 'data/codex-connect.log' -Value "$([DateTimeOffset]::UtcNow.ToString('o')) started" -Encoding UTF8
    $codexPath = $env:CODEX_BIN
    if (!$codexPath -or !(Test-Path -LiteralPath $codexPath -PathType Leaf)) {
        $installed = Get-Command codex.exe -ErrorAction SilentlyContinue
        $codexPath = if ($installed) { $installed.Source } else { $null }
    }
    if (!$codexPath) {
        $binRoot = Join-Path $env:LOCALAPPDATA 'OpenAI\Codex\bin'
        if (Test-Path -LiteralPath $binRoot) {
            $binary = Get-ChildItem -LiteralPath $binRoot -Directory | Sort-Object LastWriteTimeUtc -Descending | ForEach-Object { Get-Item -LiteralPath (Join-Path $_.FullName 'codex.exe') -ErrorAction SilentlyContinue } | Select-Object -First 1
            if ($binary) { $codexPath = $binary.FullName }
        }
    }
    if (!$codexPath) { throw 'Codex CLI was not found. Install Codex on this computer, then run Start.bat again.' }
    # Exit code is the documented sign-in check; never print or copy credentials.
    $check = Start-Process -FilePath $codexPath -ArgumentList @('login', 'status') -WindowStyle Hidden -Wait -PassThru
    if ($check.ExitCode -ne 0) {
        # This visible window is interactive: Codex opens its official sign-in page.
        $login = Start-Process -FilePath $codexPath -ArgumentList @('login') -Wait -PassThru
        if ($login.ExitCode -ne 0) { throw 'Codex sign-in did not finish. Click Connect Codex to try again.' }
    }
    Add-Content -LiteralPath 'data/codex-connect.log' -Value "$([DateTimeOffset]::UtcNow.ToString('o')) signed-in" -Encoding UTF8
    if (Test-Path -LiteralPath 'data/cloud-bridge.json') {
        & (Join-Path $PSScriptRoot 'Start-Cloud-Bridge.ps1')
    }
    Add-Content -LiteralPath 'data/codex-connect.log' -Value "$([DateTimeOffset]::UtcNow.ToString('o')) completed" -Encoding UTF8
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Clarity - Codex connection') | Out-Null
    exit 1
} finally {
    if ($ownsLock) { $lock.ReleaseMutex() }
    $lock.Dispose()
}
