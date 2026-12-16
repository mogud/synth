# Lin 问题记录

环境为 Windows x64 和 [Lin 0.10.0 官方工具链](https://github.com/mogud/lin/releases/tag/0.10.0)，可用 `just setup` 还原。以下复现只依赖发行版，无需修改 Lin 工程或 SDK。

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
