param([string]$Lin = ".lin/bin/lin.exe")
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

# Keep console diagnostics in the development build. Only decorate a new copy.
New-Item -ItemType Directory -Force -Path dist,.lin/tmp | Out-Null
& $Lin build tools/pack.lin -o .lin/bin/resource.exe
if ($LASTEXITCODE -ne 0) { throw "Resource tool build failed: $LASTEXITCODE" }
Copy-Item -LiteralPath .lin/bin/LinSynth.exe -Destination dist/LinSynth.exe -Force
& ./.lin/bin/resource.exe
if ($LASTEXITCODE -ne 0) { throw "Resource update failed: $LASTEXITCODE" }
$app = Get-Item -LiteralPath dist/LinSynth.exe
$version = $app.VersionInfo.FileVersion
if (!$version -or $app.VersionInfo.ProductName -ne 'Lin Synth') { throw 'Invalid version resource' }
$log = Join-Path $PWD '.lin/tmp/packaged-smoke.log'
$probe = Start-Process -FilePath $app.FullName -ArgumentList '--smoke' -WindowStyle Hidden -RedirectStandardOutput $log -Wait -PassThru
Get-Content -LiteralPath $log
if ($probe.ExitCode -ne 0) { throw "Packaged application test failed: $($probe.ExitCode)" }

$sample = Start-Process -FilePath $app.FullName -ArgumentList '--example','dist/Radio.synth' -WindowStyle Hidden -Wait -PassThru
if ($sample.ExitCode -ne 0) { throw "Cannot create sample project" }
$roundtrip = Start-Process -FilePath $app.FullName -ArgumentList '--render','dist/Radio.synth','.lin/tmp/package.wav' -WindowStyle Hidden -Wait -PassThru
if ($roundtrip.ExitCode -ne 0) { throw "Cannot render packaged example" }
if ((Get-FileHash -LiteralPath .lin/tmp/package.wav).Hash -ne (Get-FileHash -LiteralPath .lin/tmp/demo-0.wav).Hash) {
    throw "Packaged WAV differs from native reference"
}
$archive = "dist/LinSynth-$version-windows-x64.zip"
Compress-Archive -LiteralPath $app.FullName,docs/Start.txt,dist/Radio.synth -DestinationPath $archive -Force
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $hash = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $archive).Path))).Replace('-', '').ToLowerInvariant()
} finally {
    $sha.Dispose()
}
[IO.File]::WriteAllText("$PWD/$archive.sha256", "$hash  $(Split-Path -Leaf $archive)`n", [Text.UTF8Encoding]::new($false))
Write-Output "$archive  SHA-256 $hash"
