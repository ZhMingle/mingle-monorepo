param(
    [switch]$Disable
)

$ErrorActionPreference = 'Stop'
$startupFolder = [Environment]::GetFolderPath('Startup')
if ([string]::IsNullOrWhiteSpace($startupFolder)) {
    throw 'The current user does not have a Windows Startup folder.'
}
$shortcutPath = Join-Path $startupFolder 'Rise Activity Reminder.lnk'

if ($Disable) {
    if (Test-Path -LiteralPath $shortcutPath) {
        Remove-Item -LiteralPath $shortcutPath
    }
    Write-Output 'Rise automatic startup is disabled. A running instance is not stopped.'
    return
}

$executable = Join-Path $PSScriptRoot 'ActivityReminder.exe'
if (!(Test-Path -LiteralPath $executable -PathType Leaf)) {
    throw 'ActivityReminder.exe was not found. Run build.ps1 first.'
}
if (!(Test-Path -LiteralPath $startupFolder -PathType Container)) {
    New-Item -ItemType Directory -Path $startupFolder -Force | Out-Null
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $executable
$shortcut.Arguments = ''
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Description = 'Rise - stand up and move reminders'
$shortcut.IconLocation = "$executable,0"
$shortcut.WindowStyle = 1
$shortcut.Save()
Write-Output "Rise will start when this Windows user signs in: $shortcutPath"
