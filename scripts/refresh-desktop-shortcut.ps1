$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$exePath = Join-Path $repoRoot 'release\win-unpacked\Trading Journal.exe'

if (-not (Test-Path $exePath)) {
  throw "Packaged executable not found: $exePath"
}

$desktopPath = [Environment]::GetFolderPath('CommonDesktopDirectory')
$shell = New-Object -ComObject WScript.Shell
$shortcutPath = Join-Path $desktopPath 'Trading Journal.lnk'
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $exePath
$shortcut.WorkingDirectory = Split-Path $exePath
$shortcut.IconLocation = "$exePath,0"
$shortcut.Description = 'Trading Journal'
$shortcut.Save()

Write-Host "Refreshed desktop shortcut: $shortcutPath"