param(
  [string]$AppDir = "E:\Prism_Browser\release\QSDEC Browser-win32-x64",
  [string]$OutFile = "E:\Prism_Browser\installer\QSDECBrowser-1.5.0-Setup.exe",
  [string]$Version = ""
)
$ErrorActionPreference = 'Stop'
if (-not $Version) {
  $pkg = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\package.json') -Raw | ConvertFrom-Json
  $Version = [string]$pkg.version
}
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw "csc.exe not found: $csc" }
if (-not (Test-Path -LiteralPath $AppDir)) { throw "App folder not found: $AppDir" }
$srcCs = Join-Path $PSScriptRoot '..\installer\QSDECInstaller.cs'
if (-not (Test-Path -LiteralPath $srcCs)) { throw "QSDECInstaller.cs not found: $srcCs" }
$legalDir = Join-Path $PSScriptRoot '..\legal'
foreach ($name in @('EULA.txt', 'LICENSE.txt', 'PRIVACY.txt', 'SOURCE-CODE-LICENSE.txt', 'THIRD-PARTY-NOTICES.txt')) {
  if (-not (Test-Path -LiteralPath (Join-Path $legalDir $name))) { throw "Legal file not found: $name" }
}
$work = Join-Path $env:TEMP ('qsdec-installer-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $work 'app'
New-Item -ItemType Directory -Force -Path $stage | Out-Null
try {
  Copy-Item -Path (Join-Path $AppDir '*') -Destination $stage -Recurse -Force
  $unPs = @'
$ErrorActionPreference = 'SilentlyContinue'
$dir = $PSScriptRoot
Get-Process -Name QSDECBrowser -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$sm = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\QSDEC Browser.lnk'
if (Test-Path -LiteralPath $sm) { Remove-Item -LiteralPath $sm -Force -ErrorAction SilentlyContinue }
$desk = [Environment]::GetFolderPath([Environment+SpecialFolder]::DesktopDirectory)
$dl = Join-Path $desk 'QSDEC Browser.lnk'
if (Test-Path -LiteralPath $dl) { Remove-Item -LiteralPath $dl -Force -ErrorAction SilentlyContinue }
Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\QSDECBrowser' -Recurse -Force -ErrorAction SilentlyContinue
Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', ('timeout /t 2 /nobreak >nul & rmdir /s /q "' + $dir + '"')) -WindowStyle Hidden
'@
  Set-Content -LiteralPath (Join-Path $stage 'uninstall.ps1') -Value $unPs -Encoding UTF8
  $unCmd = "@echo off`r`npowershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"%~dp0uninstall.ps1`"`r`n"
  Set-Content -LiteralPath (Join-Path $stage 'Uninstall QSDEC Browser.cmd') -Value $unCmd -Encoding ASCII
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = Join-Path $work 'payload.zip'
  [System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
  $tmpOut = Join-Path $work 'setup.exe'
  $cscArgs = @(
    '/nologo',
    '/codepage:65001',
    '/target:winexe',
    ('/out:' + $tmpOut),
    ('/resource:' + $zip + ',payload.zip'),
    ('/resource:' + (Join-Path $legalDir 'EULA.txt') + ',EULA.txt'),
    ('/resource:' + (Join-Path $legalDir 'LICENSE.txt') + ',LICENSE.txt'),
    ('/resource:' + (Join-Path $legalDir 'PRIVACY.txt') + ',PRIVACY.txt'),
    ('/resource:' + (Join-Path $legalDir 'SOURCE-CODE-LICENSE.txt') + ',SOURCE-CODE-LICENSE.txt'),
    ('/resource:' + (Join-Path $legalDir 'THIRD-PARTY-NOTICES.txt') + ',THIRD-PARTY-NOTICES.txt'),
    '/reference:System.Windows.Forms.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    '/reference:System.Core.dll',
    $srcCs
  )
  & $csc @cscArgs
  if ($LASTEXITCODE -ne 0) { throw "csc failed with exit code $LASTEXITCODE" }
  $outDir = Split-Path -Parent $OutFile
  if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
  Copy-Item -LiteralPath $tmpOut -Destination $OutFile -Force
  try { Copy-Item -LiteralPath $zip -Destination (Join-Path $outDir 'payload.zip') -Force } catch {}
  Get-Item -LiteralPath $OutFile | Select-Object FullName, Length, LastWriteTime | Format-List
} finally {
  if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}
