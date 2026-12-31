# Puts the app for Windows together from what cargo and web/bundle.mjs have left, and packs it: native\tools\app.ps1 <program> <out> <where to>. COMMIT: which one this is. SYMBOLS: a folder where the names of its code are kept, to read a crash with; they are needed for as long as somebody has this build.
param([string]$program, [string]$out, [string]$to)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path; $is = node "$repo\tools\version.mjs" windows new; if ($LASTEXITCODE) { throw 'which version' }; $version, $build = $is.Split(' ')
$app = "$to\Tarifas"; $keep = "$to\angle"
Remove-Item -Recurse -Force $app, "$to\Tarifas.zip" -ErrorAction SilentlyContinue; New-Item -ItemType Directory -Force "$app\game\src", $keep | Out-Null
Copy-Item $program "$app\Tarifas.exe"
if ($env:SYMBOLS) { New-Item -ItemType Directory -Force $env:SYMBOLS | Out-Null; Copy-Item "$(Split-Path $program)\tarifas_trial.pdb" "$env:SYMBOLS\windows-$build-$(if ($env:COMMIT) { $env:COMMIT } else { 'unknown' }).pdb" }
# Chrome and Edge have ANGLE inside their one big library since this year; the last Electron that brings it as files of its own
$from = 'electron-v43.10.1-win32-x64.zip'; $sum = 'ff9986831bf094c492caa2cfc34c0a8a769841f0973866f23f24388b8041c15a'; $parts = 'libEGL.dll', 'libGLESv2.dll', 'd3dcompiler_47.dll'
if (!(Test-Path "$keep\libEGL.dll")) {
  curl.exe -sSLf -o "$keep\e.zip" "https://github.com/electron/electron/releases/download/v43.10.1/$from"
  if ((Get-FileHash "$keep\e.zip").Hash -ne $sum) { throw "$from is not the one we know" }
  tar.exe -xf "$keep\e.zip" -C $keep @parts; Remove-Item "$keep\e.zip"
}
foreach ($f in $parts) { Copy-Item "$keep\$f" $app }
# the runtime of Microsoft's compiler: a Windows that is new does not have it
$studio = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -products * -latest -property installationPath
$runtime = Get-ChildItem "$studio\VC\Redist\MSVC\*\x64\Microsoft.VC*.CRT" -Directory | Select-Object -Last 1
foreach ($f in 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll') { Copy-Item "$($runtime.FullName)\$f" $app }
robocopy $out "$app\out" /E /XF measure.js chrome.html /NJH /NJS /NDL /NFL | Out-Null
robocopy "$repo\public" "$app\game\public" /E /NJH /NJS /NDL /NFL | Out-Null
# of the code only what it asks for beside itself while it runs
robocopy "$repo\src" "$app\game\src" /E /XF *.js *.mjs *.md /NJH /NJS /NDL /NFL | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'copying' }
# what it has come with, for src/follow.rs. By the time of the web's code (WEB_COMMIT, or MADE in milliseconds where git is not): a site that was made before this package may still have a newer one
if (!$env:MADE) { $env:MADE = "$(git -C $repo show -s --format=%ct $(if ($env:WEB_COMMIT) { $env:WEB_COMMIT } else { 'HEAD' }))000" }
Push-Location $repo; node native\tools\list.mjs "$app\out" "$app\out\list"; $listed = $LASTEXITCODE; Pop-Location
if ($listed) { throw 'the list' }
if (!(Select-String -Quiet -Path "$repo\native\keys.txt" -Pattern '^[A-Za-z0-9+/]{43}=$')) { throw 'native\keys.txt has no key: the app would never follow the site' }
Push-Location $to; tar.exe -a -cf Tarifas.zip Tarifas; Pop-Location
if ($LASTEXITCODE) { throw 'packing' }
# the installer, where Inno Setup is
$inno = 'C:\inno\ISCC.exe', "${env:ProgramFiles}\Inno Setup 7\ISCC.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($inno) {
  $words = "$keep\Greek.isl"; $sum = 'BEA2F7732BC6D9D908B938DBD11FD26F659DEB02C7B6B30853DC2064408198BD'
  if (!(Test-Path $words)) { curl.exe -sSLf -o $words 'https://raw.githubusercontent.com/jrsoftware/issrc/is-7_1_1/Files/Languages/Unofficial/Greek.isl' }
  if ((Get-FileHash $words).Hash -ne $sum) { throw 'Greek.isl is not the one we know' }
  $icon = Get-ChildItem "$(Split-Path $program)\build\tarifas-trial-*\out\icon.ico" | Sort-Object LastWriteTime | Select-Object -Last 1
  & $inno /Qp "/DApp=$app" "/DTo=$to" "/DIcon=$($icon.FullName)" "/DGreek=$words" "/DVersion=$version" "/DBuild=$build" "$PSScriptRoot\app.iss"
  if ($LASTEXITCODE) { throw 'the installer' }
  node "$repo\tools\version.mjs" windows made | Out-Null # the file has changed now, and belongs into git
  "$to\Tarifas-setup.exe {0:n0} MB" -f ((Get-Item "$to\Tarifas-setup.exe").Length / 1MB)
}
$size = { param($p) '{0:n0} MB' -f ((Get-ChildItem -Recurse -File $p | Measure-Object Length -Sum).Sum / 1MB) }
"$to\Tarifas.zip $(& $size "$to\Tarifas.zip"), unpacked $(& $size $app), commit $(if ($env:COMMIT) { $env:COMMIT } else { 'unknown' })"
exit 0
