param(
    [Parameter(Mandatory)]
    [string]$Executable,

    [string]$Hotkey = 'CTRL+SHIFT+F9'
)

$ErrorActionPreference = 'Stop'
$app = Get-Item -LiteralPath $Executable
if ($app.PSIsContainer -or $app.Name -ne 'T3Gather.exe') {
    throw 'Select the published T3Gather.exe.'
}

$programs = [Environment]::GetFolderPath('Programs')
$linkPath = Join-Path $programs 'T3 Gather.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($linkPath)
$shortcut.TargetPath = $app.FullName
$shortcut.WorkingDirectory = $app.DirectoryName
$shortcut.Description = 'Open T3 Gather in its own window'
$shortcut.Hotkey = $Hotkey
$shortcut.Save()

$saved = $shell.CreateShortcut($linkPath)
if ($saved.TargetPath -ne $app.FullName -or $saved.Hotkey -ne $Hotkey) {
    throw 'Windows did not save the expected T3 Gather shortcut.'
}

Write-Output $linkPath
