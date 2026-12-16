# Lin 问题记录

环境为 Windows x64 和 [Lin 0.10.0 官方工具链](https://github.com/mogud/lin/releases/tag/0.10.0)，可用 `just setup` 还原。Windows 编译器 SHA-256 为 `cbf0427986ff23673efef59751ae28a10e6d7cd2ac79b4c83af221489d7c3412`。以下复现只依赖发行版，无需修改 Lin 工程或 SDK。

## 1. match 分支中的数组字面量丢失目标类型

**0.10.0 可复现，影响预置音色参数表。** 在项目根目录运行 `./.lin/bin/lin check tests/repro/array_context.lin`。

```lin
let values: Array[I32, 2] = match id {
    0 => [1, 2]
    _ => [3, 4]
}
```

[0.10.0 规范](https://github.com/mogud/lin/blob/0.10.0/docs/spec.md) 的序列字面量段落列出了 `let` 注解和 `match` 分支的期望类型下推。实际编译[最小复现](../tests/repro/array_context.lin)报 `SEM010`，期望 `Array[I32,2]`，实际 `List[I64]`。检查通过且运行返回 0 才算修复。

[预置音色](../src/model/presets.lin)先以 `Array.Zero()` 声明固定数组，每个分支单独赋值。数组仍在栈上。此负例有意独立于正常构建。

## 2. std.http.Response.Format 重复追加 Content-Length

**0.10.0 可复现，影响本地预览服务。** 这也是 [Pixel 记录过的标准库问题](https://github.com/mogud/pixel/blob/main/docs/lin-issues.md)。在本项目重新运行 `./.lin/bin/lin run tests/repro/http_length.lin` 验证了两个场景。

- [最小复现](../tests/repro/http_length.lin)用空正文模拟 HEAD，已显式设置长度 3，序列化后又追加了长度 0。
- 204 No Content 自动带有 `Content-Length: 0`。[RFC 9110 §8.6](https://www.rfc-editor.org/rfc/rfc9110.html#section-8.6) 规定 204 应省略该字段，HEAD 若包含长度则应与对应 GET 一致。

[本地服务器](../tools/serve.lin)先构造完整 GET，长度只由标准库计算一次。遇到 HEAD 只发送响应头。没有使用 204。线上静态站点及音频引擎不依赖此服务。

## 3. 被 @file:When 排除的入口仍引入其依赖模块

**0.10.0 行为已复现，预期语义待确认。** 在添加 Windows 入口后，Web 构建开始检查只在该入口导入的 Win32 文件，并报告 `SEM065`。在 [独立小工程](../tests/repro/condition) 中可稳定触发。

```powershell
./.lin/bin/lin build tests/repro/condition --target x86_64-windows -o .lin/tmp/cond.exe
./.lin/bin/lin build tests/repro/condition --target wasm32-none --no-cache -o .lin/tmp/cond.wasm
```

- Windows 入口整个文件标注 `@file:When(BuildTarget.OS == .Windows)`。只有这个文件导入 `src.win`。
- WASM 入口不导入任何模块，只返回 0。Windows 构建成功，WASM 构建仍在 `src/win/target.lin` 中报告 `Read` 不可用。
- 对照实验中，将 Windows 入口改成直接返回 0 并删掉该入口的导入，保留同一个 `src/win/target.lin`，WASM 可编译。将被排除入口的导入改为不存在的模块，还会报 `PKG001`。

如果文件级条件也应裁剪导入关系，预期 WASM 不访问 `src.win`。如果依赖收集有意早于条件剪枝，这一项属于需要说明的限制。[0.10.0 规范](https://github.com/mogud/lin/blob/0.10.0/docs/spec.md) 说明了语义分析前的条件剪枝，未单独规定导入的解析时机。Synth 在 [src/windows](../src/windows) 的每个文件上显式添加平台条件，两个目标均能独立编译。

## 回归路径

`just verify` 正向检查 Windows 与 Web 构建、工程编解码、实时分块和音频一致性。`just browser` 还会检查本地服务 HEAD 与 GET 的长度和正文。上面的独立复现故意保留 0.10.0 的失败写法，不作为正常构建的输入。
