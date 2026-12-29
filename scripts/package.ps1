param([string]$Lin = (just --evaluate lin))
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
function Get-SynthDigest([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead((Resolve-Path -LiteralPath $Path).Path)
    try {
        return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
}
if ((Get-SynthDigest '.lin/tmp/package.wav') -ne (Get-SynthDigest '.lin/tmp/demo-0.wav')) {
    throw "Packaged WAV differs from native reference"
}

# Windows PowerShell may inherit a module path without Microsoft.PowerShell.Archive.
# Only the .NET runtime is needed for compression and verification.
$archive = "dist/LinSynth-$version-windows-x64.zip"
if (-not ('System.IO.Compression.ZipArchive' -as [type])) {
    [void][Reflection.Assembly]::Load('System.IO.Compression, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089')
}
$dest = [IO.File]::Create((Join-Path $PWD $archive))
try {
    $zip = [IO.Compression.ZipArchive]::new($dest, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in @($app.FullName, 'docs/Start.txt', 'dist/Radio.synth')) {
            $source = Get-Item -LiteralPath $file
            $entry = $zip.CreateEntry($source.Name, [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2026, 12, 16, 0, 0, 0, [TimeSpan]::Zero)
            $output = $entry.Open()
            try {
                $inputStream = $source.OpenRead()
                try { $inputStream.CopyTo($output) } finally { $inputStream.Dispose() }
            } finally { $output.Dispose() }
        }
    } finally { $zip.Dispose() }
} finally { $dest.Dispose() }
$hash = Get-SynthDigest $archive
[IO.File]::WriteAllText("$PWD/$archive.sha256", "$hash  $(Split-Path -Leaf $archive)`n", [Text.UTF8Encoding]::new($false))
Write-Output "$archive  SHA-256 $hash"
