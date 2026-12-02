$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path -LiteralPath 'data/cloud-bridge.json')) { throw 'The cloud bridge has not been configured.' }
$bundledNode = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
$nodePath = if (Test-Path -LiteralPath $bundledNode) { $bundledNode } else { (Get-Command node.exe -ErrorAction Stop).Source }
$pidFile = Join-Path $PSScriptRoot 'data/cloud-bridge.pid'
if (Test-Path -LiteralPath $pidFile) {
    $bridgePidValue = 0
    if ([int]::TryParse((Get-Content -LiteralPath $pidFile -Raw).Trim(), [ref]$bridgePidValue)) {
        $existingBridge = Get-CimInstance Win32_Process -Filter "ProcessId=$bridgePidValue"
        if ($existingBridge) {
            if ($existingBridge.ExecutablePath -ne $nodePath -or $existingBridge.CommandLine -notmatch 'scripts[/\\]cloud-bridge\.ts"?\s*$') { throw 'The bridge PID belongs to an unrecognized process.' }
            $inputs = @('scripts/cloud-bridge.ts','server/coach.ts','server/ai-image.ts','shared/ocr.ts','shared/english-audio.ts','local-speech/speech.mjs')
            $newestBridgeInput = Get-ChildItem -LiteralPath $inputs -File | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
            if ($newestBridgeInput.LastWriteTimeUtc -le $existingBridge.CreationDate.ToUniversalTime()) { return }
            Write-Host 'Updating the local Codex connection after current AI requests finish...'
            while (Get-CimInstance Win32_Process -Filter "ParentProcessId=$bridgePidValue" | Where-Object Name -eq 'codex.exe') { Start-Sleep -Seconds 1 }
            Stop-Process -Id $bridgePidValue -ErrorAction Stop
        }
    }
}
Start-Process -FilePath $nodePath -ArgumentList @('scripts/cloud-bridge.ts') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput 'data/cloud-bridge.log' -RedirectStandardError 'data/cloud-bridge-error.log' | Out-Null
