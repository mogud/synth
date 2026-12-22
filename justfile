set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

version := "0.20.0"
sha256 := "0cc6078ffaf398b6332ec9bd5ebe5679afb0b1f73700c0f52fb8b345a62c1646"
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
        $url = "https://github.com/linlang-dev/lin/releases/download/{{version}}/$pkg.zip"; \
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

# WASM 音频模块和离线回归用的原生渲染器
engine:
    {{lin}} build src/worklet --target wasm32-none -o web/build/engine.wasm
    {{lin}} build tools/render -o .lin/bin/render{{ext}}

# 生成浏览器所需的两个 WASM 文件
web:
    {{lin}} build --target wasm32-none -o web/build/studio.wasm
    {{lin}} build src/worklet --target wasm32-none -o web/build/engine.wasm

# Lin 直接生成 Windows x64 可执行文件
build:
    {{lin}} build --target x86_64-windows -o .lin/bin/LinSynth.exe

[windows]
run: build
    ./.lin/bin/LinSynth.exe

# 本地预览只绑定到回环地址
serve port="4176": web
    {{lin}} run tools/serve.lin -- {{port}}

fmt:
    {{lin}} fmt -w src tools tests/repro

check:
    {{lin}} fmt --check src tools tests/repro
    {{lin}} check src/studio --deny-warnings
    {{lin}} check src/worklet --deny-warnings
    {{lin}} check tools/serve.lin --deny-warnings
    {{lin}} check tools/render --deny-warnings

# 音频、文件格式、原生与 WASM 逐字节回归
test-audio: engine
    {{lin}} test src/model --no-cache
    {{lin}} test src/audio --no-cache
    {{lin}} test src/model --target wasm32-wasi --no-cache
    {{lin}} test src/audio --target wasm32-wasi --no-cache
    node --test tests/parity.test.mjs

test: test-audio
    {{lin}} run tests/repro/http_length.lin
    {{lin}} run tests/repro/array_context.lin
    {{lin}} build tests/repro/condition --target x86_64-windows -o .lin/tmp/condition.exe
    {{lin}} build tests/repro/condition --target wasm32-none -o .lin/tmp/condition.wasm
    {{lin}} test src/studio --no-cache
    {{lin}} test src/studio --target wasm32-wasi --no-cache

[windows]
check-native: build
    {{lin}} check --deny-warnings
    {{lin}} check tools/soundcheck --deny-warnings
    {{lin}} check tools/pack.lin --deny-warnings
    ./.lin/bin/LinSynth.exe --smoke

[unix]
check-native: build

verify: check test web check-native

# 开启静默声卡检测，要求本机有输出设备
[windows]
soundcheck:
    {{lin}} run tools/soundcheck

# 在播放与导出期间反复切换视图、修改音色参数、回收资源
[windows]
soak frames="2400": build
    ./.lin/bin/LinSynth.exe --exercise .lin/tmp/exercise.wav {{frames}}

[windows]
preview tab="0": build
    ./.lin/bin/LinSynth.exe --preview .lin/tmp/studio.png {{tab}}

[windows]
package: verify
    powershell.exe -NoProfile -File scripts/package.ps1 -Lin "{{lin}}"

# 启动站点后执行。测试专用依赖安装在 .lin/qa
browser url="http://127.0.0.1:4176/":
    node tests/browser.mjs "{{url}}"
