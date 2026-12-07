$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path -LiteralPath 'data/cloud-bridge.json')) { throw 'The cloud bridge has not been configured.' }
$bundledNode = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
$nodePath = if (Test-Path -LiteralPath $bundledNode) { $bundledNode } else { (Get-Command node.exe -ErrorAction Stop).Source }
$pidFile = Join-Path $PSScriptRoot 'data/cloud-bridge.pid'

function Confirm-BridgeHeartbeat([System.Diagnostics.Process]$Bridge) {
    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    while ([DateTime]::UtcNow -lt $deadline) {
        if ($Bridge.HasExited) { throw 'The bridge stopped during startup. Check data/cloud-bridge-error.log.' }
        $state = $null
        try { $state = Get-Content -LiteralPath 'data/cloud-bridge-status.json' -Raw | ConvertFrom-Json } catch { }
        $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        if ($state -and $state.pid -eq $Bridge.Id -and $state.at -ge ([DateTimeOffset]$Bridge.StartTime).ToUnixTimeMilliseconds() -and $now - $state.at -lt 30000) {
            if ($state.status -eq 'connected') {
                Write-Host 'Cloud confirmed the Codex bridge notification stream.'
                return
            }
            throw "The bridge could not reach Clarity ($($state.status)). Check the connection and try again."
        }
        Start-Sleep -Milliseconds 250
    }
    throw 'The cloud has not confirmed the connection yet. The bridge is retrying. Check the connection again.'
}

# The native link, download and Start.bat may all be used at the same time.
$lock = New-Object System.Threading.Mutex($false, 'Local\ClarityCloudBridgeStartup')
$ownsLock = $false
try {
    try { $ownsLock = $lock.WaitOne(15000) } catch [System.Threading.AbandonedMutexException] { $ownsLock = $true }
    if (!$ownsLock) { throw 'Another Clarity connection is starting. Check the connection again.' }
    if (Test-Path -LiteralPath $pidFile) {
        $bridgePidValue = 0
        if ([int]::TryParse([string](Get-Content -LiteralPath $pidFile -Raw), [ref]$bridgePidValue) -and $bridgePidValue -gt 0) {
            $existingBridge = Get-CimInstance Win32_Process -Filter "ProcessId=$bridgePidValue"
            if ($existingBridge) {
                # Windows can recycle a PID after the bridge exits. Discard only the old pointer.
                $created = $existingBridge.CreationDate.ToUniversalTime()
                if ($created -gt (Get-Item -LiteralPath $pidFile).LastWriteTimeUtc) {
                    Remove-Item -LiteralPath $pidFile
                } else {
                    if ($existingBridge.ExecutablePath -ne $nodePath -or $existingBridge.CommandLine -notmatch 'scripts[/\\]cloud-bridge\.ts"?\s*$') { throw 'The bridge PID belongs to an unrecognized process.' }
                    $inputs = @('scripts/cloud-bridge.ts','scripts/bridge-subscription.ts','server/coach.ts','server/local-codex.ts','server/ai-image.ts','shared/ocr.ts','shared/english-audio.ts','local-speech/speech.mjs')
                    $newest = Get-ChildItem -LiteralPath $inputs -File | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
                    $process = Get-Process -Id $bridgePidValue
                    if ($newest.LastWriteTimeUtc -le $created) {
                        Confirm-BridgeHeartbeat $process
                        return
                    }
                    if (Get-CimInstance Win32_Process -Filter "ParentProcessId=$bridgePidValue" | Where-Object Name -eq 'codex.exe') {
                        throw 'Codex is finishing a request. Run the connector again after it finishes.'
                    }
                    & $nodePath 'scripts/cloud-bridge.ts' '--check-notifications'
                    if ($LASTEXITCODE -ne 0) { throw 'Cloud notifications could not be verified. The existing bridge is still running.' }
                    Stop-Process -InputObject $process -ErrorAction Stop
                    $process.WaitForExit()
                }
            }
        }
    }
    $process = Start-Process -FilePath $nodePath -ArgumentList @('scripts/cloud-bridge.ts') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput 'data/cloud-bridge.log' -RedirectStandardError 'data/cloud-bridge-error.log' -PassThru
    Confirm-BridgeHeartbeat $process
} finally {
    if ($ownsLock) { $lock.ReleaseMutex() }
    $lock.Dispose()
}
