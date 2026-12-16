set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

version := "0.10.0"
sha256 := "79f2723f12597a127f096faf04a3d77c5c3831b9a1f0267eaeb50d7ee597ed71"
ext := if os() == "windows" { ".exe" } else { "" }
local_lin := "./.lin/bin/lin" + ext
lin := if path_exists(local_lin) == "true" { local_lin } else { "lin" }

default:
    @just --list

# 安装官方 Windows x64 工具链到本项目，不改系统 PATH
[windows]
setup:
    @$ErrorActionPreference = 'Stop'; \
    $pkg = 'lin-{{version}}-windows-x86_64'; \
    $zip = ".lin/tmp/$pkg.zip"; $stage = ".lin/tmp/sdk/$pkg"; \
    New-Item -ItemType Directory -Force -Path .lin/bin,.lin/tmp/sdk | Out-Null; \
    $sha = [System.Security.Cryptography.SHA256]::Create(); \
    $digest = { [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $zip).Path))).Replace('-', '') }; \
    if (!(Test-Path -LiteralPath $zip) -or (& $digest) -ne '{{sha256}}') { \
        $url = "https://github.com/mogud/lin/releases/download/{{version}}/$pkg.zip"; \
        curl.exe -fSL --retry 2 -o $zip $url; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } \
    }; \
    if ((& $digest) -ne '{{sha256}}') { throw 'Lin release SHA-256 mismatch' }; \
    $sha.Dispose(); tar.exe -xf $zip -C .lin/tmp/sdk; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; \
    foreach ($dir in @('core', 'std', 'runtime')) { Copy-Item -LiteralPath "$stage/$dir" -Destination .lin -Recurse -Force }; \
    Copy-Item -LiteralPath "$stage/bin/lin.exe" -Destination .lin/bin/lin.exe -Force; \
    & './.lin/bin/lin.exe' version


[unix]
setup:
    sh scripts/setup.sh

engine:
    {{lin}} build src/worklet --target wasm32-none -o web/build/engine.wasm
    {{lin}} build tools/render -o .lin/bin/render{{ext}}

test-audio: engine
    {{lin}} test src/model --no-cache
    {{lin}} test src/audio --no-cache
    {{lin}} test src/model --target wasm32-wasi --no-cache
    {{lin}} test src/audio --target wasm32-wasi --no-cache
    node --test tests/parity.test.mjs

[windows]
soundcheck:
    {{lin}} run tools/soundcheck

web:
    {{lin}} build --target wasm32-none -o web/build/studio.wasm
    {{lin}} build src/worklet --target wasm32-none -o web/build/engine.wasm

serve port="4176": web
    {{lin}} run tools/serve.lin -- {{port}}
