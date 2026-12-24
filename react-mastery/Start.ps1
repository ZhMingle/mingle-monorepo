param([switch]$Background)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
& (Join-Path $PSScriptRoot 'scripts/Register-CodexConnection.ps1')
& (Join-Path $PSScriptRoot 'scripts/Register-DesktopLyrics.ps1')
. (Join-Path $PSScriptRoot 'scripts/Open-ClarityBrowser.ps1')
if (Test-Path -LiteralPath 'data/cloud-bridge.json') {
    $cloudConfig = Get-Content -LiteralPath 'data/cloud-bridge.json' -Raw | ConvertFrom-Json
    $cloudSiteUri = [Uri]$cloudConfig.siteOrigin
    if ($cloudSiteUri.Scheme -ne 'https' -or !$cloudSiteUri.Host.EndsWith('.chatgpt.site')) { throw 'Invalid private cloud Site address.' }
    & (Join-Path $PSScriptRoot 'Start-Cloud-Bridge.ps1')
    if ($Background) {
        Write-Host 'Online workspace connection checked in the background; browser left unchanged.'
        exit
    }
    $workspaceUri = [UriBuilder]$cloudSiteUri
    $workspaceUri.Query = 'workspace=1'
    if (Use-ClarityBrowserTab $cloudSiteUri) {
        Write-Host 'Reused the existing online workspace tab.'
    } else {
        Start-Process $workspaceUri.Uri.AbsoluteUri
        Write-Host 'Opened the private online workspace.'
    }
    exit
}
$bundledNode = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
$nodePath = if (Test-Path -LiteralPath $bundledNode) { $bundledNode } else { (Get-Command node.exe -ErrorAction Stop).Source }
$buildInputs = @('src', 'shared', 'scripts/build-sandbox.mjs', 'scripts/build-browser-assets.mjs', 'scripts/build-ocr.mjs', 'index.html', 'package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.ts',
    'scripts/build-floating-app.mjs', 'scripts/DesktopLyrics.cs', 'scripts/DesktopLyrics.xaml', 'scripts/FloatingApp.cs', 'scripts/FloatingProgress.cs')
$newestInput = Get-ChildItem -LiteralPath $buildInputs -Recurse -File | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
$entry = Get-Item -LiteralPath 'dist/index.html' -ErrorAction SilentlyContinue
if (!$entry -or $newestInput.LastWriteTimeUtc -gt $entry.LastWriteTimeUtc) {
    Write-Host 'Source changed; building the latest local app...'
    & $nodePath 'node_modules/typescript/bin/tsc' --noEmit
    if ($LASTEXITCODE -ne 0) { throw 'Type check failed. The app was not launched.' }
    & $nodePath 'scripts/build-browser-assets.mjs'
    if ($LASTEXITCODE -ne 0) { throw 'Browser asset build failed. The app was not launched.' }
    & $nodePath 'node_modules/vite/bin/vite.js' build
    if ($LASTEXITCODE -ne 0) { throw 'App build failed. The app was not launched.' }
}
$url = 'http://127.0.0.1:4317'
$running = $false
try { $response = Invoke-RestMethod "$url/api/bootstrap" -TimeoutSec 2; $running = $null -ne $response.lessons } catch { }
if ($running) {
    $expectedVersion = [regex]::Match((Get-Content -LiteralPath 'shared/runtime-version.ts' -Raw), "runtimeVersion = '([^']+)'").Groups[1].Value
    $expectedPathsVersion = [regex]::Match((Get-Content -LiteralPath 'shared/paths.ts' -Raw), "pathsVersion = '([^']+)'").Groups[1].Value
    if (!$expectedVersion -or !$expectedPathsVersion) { throw 'Cannot read the expected server or catalog version.' }
    $runtime = $null
    try { $runtime = Invoke-RestMethod "$url/api/runtime" -TimeoutSec 2 } catch { }
    if (!$runtime -or $runtime.version -ne $expectedVersion -or $runtime.pathsVersion -ne $expectedPathsVersion) {
        $listener = Get-NetTCPConnection -LocalPort 4317 -State Listen -ErrorAction Stop | Where-Object LocalAddress -eq '127.0.0.1' | Select-Object -First 1
        $service = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
        $knownRoot = $runtime -and $runtime.root -eq $PSScriptRoot -and $runtime.pid -eq $listener.OwningProcess
        # Older Clarity servers have no runtime endpoint. Require their exact launch command.
        $legacyClarity = !$runtime -and $service.CommandLine -match '"?server[/\\]index\.ts"?\s+--production\s*$' -and $service.ExecutablePath -eq $nodePath
        if (!$knownRoot -and !$legacyClarity) { throw 'Port 4317 is occupied by an unrecognized server. Close it before starting Clarity.' }
        Stop-Process -Id $listener.OwningProcess -ErrorAction Stop
        $running = $false
    }
}
if (!$running) {
    New-Item -ItemType Directory -Path 'data' -Force | Out-Null
    Start-Process -FilePath $nodePath -ArgumentList @('server/index.ts', '--production') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput 'data/server.log' -RedirectStandardError 'data/server-error.log' | Out-Null
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        Start-Sleep -Milliseconds 300
        try { $null = Invoke-RestMethod "$url/api/bootstrap" -TimeoutSec 1; $running = $true; break } catch { }
    }
}
if (!$running) { throw 'The local server did not start. Check data/server-error.log.' }
if ($Background) {
    Write-Host 'Local app is ready in the background; browser left unchanged.'
    exit
}
# Allow existing tabs to reconnect after a server restart, then refresh them in place.
Start-Sleep -Seconds 2
$browser = Invoke-RestMethod "$url/api/browser/refresh" -Method Post -ContentType 'application/json' -Body '{}' -Headers @{ Origin=$url; 'X-Clarity-Request'='1' } -TimeoutSec 5
if ($browser.reused) {
    $null = Use-ClarityBrowserTab ([Uri]$url) -ActivateOnly
    Write-Host 'Refreshed the existing application tab.'
} elseif (!(Use-ClarityBrowserTab ([Uri]$url))) {
    Start-Process "$url/?launch=$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
}
