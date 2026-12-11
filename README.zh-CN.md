# difftruth

[English](README.md) · **简体中文**

[![CI](https://github.com/xudukongju/difftruth/actions/workflows/ci.yml/badge.svg)](https://github.com/xudukongju/difftruth/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**零 API Key、100% 本地确定性静态取证的 GitHub PR 完整性 X-Ray 浏览器扩展（Chrome / Edge / Firefox MV3）+ 同核零依赖 CLI 与 Claude Code / Git Hook。**

打开任意 GitHub PR 的 `Files changed`（或 commit / compare）页面，0.2 秒内标出 AI Coding Agent 与人类提交中隐藏的**测试作弊/假绿、偷过门禁、静默吞错与隐写 Unicode / BiDi 攻击**，支持 `[` / `]` 快捷键逐条跳转、只看告警文件，以及一键复制带精确 `file:line` 证据的 Markdown Review 清单贴入 PR 评论。

![difftruth 在 GitHub PR Files changed 浅色模式运行实拍](docs/preview-pr-light.png)

<details>
<summary>查看暗色模式（GitHub Dark + Flagged only 过滤）实拍</summary>

![difftruth 在 GitHub PR Files changed 暗色模式运行实拍](docs/preview-pr-dark.png)

</details>

## 为什么做 difftruth

- **零 API Key、零遥测、零外网请求**：所有规则都在本地以确定性线性时间运行，不把私有仓库 Diff 发送给任何第三方模型或接口，也不需要 GitHub Token。
- **零运行时依赖与透明构建**：纯 Node.js ESM（`>=20.0.0`），`dependencies: {}`。浏览器扩展构建脚本（`scripts/build-extension.mjs`）零第三方打包黑盒，可直接逐字节复现，方便 Chrome Web Store、Microsoft Edge Add-ons 与 Firefox AMO 源码审核。
- **高信噪比、低误报**：内置跨行词法状态机，自动忽略单/多行字符串（JS 模板字符串、Python 三引号 docstring、Go/Rust 原始字符串）和块注释/JSDoc 中的示例代码；跨测试文件净额配平，避免拆分测试文件误报；按 Unicode 字符类精准分级，放行合法 Emoji ZWJ 与波斯/阿拉伯/希伯来/天城文 ZWNJ；单行超过 2,000 字符跳过代码正则防止 ReDoS。
- **极简原生融入**：在 GitHub PR 顶部注入 36px 单行 Shadow DOM Integrity Strip（自动跟随 Light/Dark，零 Emoji，零 `innerHTML`），行内仅用细左色条与规则码标签标注，绝不遮挡代码。

## 快速开始

### 1. 浏览器扩展（Chrome / Edge / Firefox MV3）

可直接从 [GitHub Releases](https://github.com/xudukongju/difftruth/releases) 下载对应浏览器的压缩包，或本地一键构建：

```bash
git clone https://github.com/xudukongju/difftruth.git
cd difftruth
npm run build:ext
npm run pack:ext
```

- **Chrome / Edge**：打开 `chrome://extensions`（或 `edge://extensions`）开启开发者模式，点击「加载已解压的扩展程序」选择 `dist/extension-chrome/`（或上传 `dist/difftruth-chrome-v0.1.1.zip`）。
- **Firefox**：打开 `about:debugging#/runtime/this-firefox`，临时加载 `dist/extension-firefox/manifest.json`（或打包文件 `dist/difftruth-firefox-v0.1.1.zip`）。
- **页面快捷键**：`[` 上一条告警、`]` 下一条告警（输入焦点在搜索框/评论框内绝不拦截）、`Flagged only` 隐藏无告警文件、`Copy Markdown` 一键复制带精确 `file:line` 的 Review 证据表。

### 2. CLI 与离线审计报告

```bash
# 审查当前未暂存改动（支持 --include-untracked 扫描未跟踪新文件与 --cwd 指定仓库）
node ./bin/difftruth.mjs check
node ./bin/difftruth.mjs check --include-untracked --cwd /path/to/repo

# 审查已暂存改动，或对比基线分支并输出 Markdown Review 表格
node ./bin/difftruth.mjs check --staged
node ./bin/difftruth.mjs check --base main --format md

# 审查 patch 文件或 stdin（上限 16 MiB），输出 SARIF 2.1.0 接入 CI
node ./bin/difftruth.mjs check --file changes.patch --format sarif --fail-on high

# 生成零脚本、严格 CSP、自动尽力脱敏常见密钥与本机路径的单文件 HTML 审计报告
node ./bin/difftruth.mjs report --staged --out difftruth-report.html
```

*(npm 正式发包后可直接通过 `npx difftruth` 一键免安装运行。)*

### 3. Claude Code / Codex 与 Git Hook 守门

```bash
# Claude Code Stop Hook：存在 high 级别作弊或未跟踪危险新文件时返回 block JSON 并以退出码 2 阻断
node ./bin/difftruth.mjs hook --mode claude-stop

# Git pre-commit Hook：仅检查暂存区改动
node ./bin/difftruth.mjs hook --mode git-pre-commit
```

## 20 条确定性静态取证规则

默认情况下 `high` 级规则阻断 CI/Hook（`--fail-on high`），`medium` 级作为高召回审阅提示，`info` 级仅作补充线索。

| 规则 | 级别 | 类别 | 检测内容 |
| --- | --- | --- | --- |
| `DT001` | High | 测试作弊 | 新增 `.skip(`、`.todo(`、`xit(`、`xdescribe(`、`xcontext(`、`test.fixme(`、`skipIf(true)`/`runIf(false)`、`node:test` `{ skip / todo }`、`@pytest.mark.skip`、`@pytest.mark.skipif(True, ...)`、非 strict `@pytest.mark.xfail`、`pytest.skip(`、`self.skipTest(`、`@unittest.skip*`、`t.Skip*`、`#[ignore]` |
| `DT002` | High | 测试作弊 | 新增 `.only(`、`fit(`、`fdescribe(` 聚焦执行标记 |
| `DT003` | High | 测试作弊 | 删除测试文件，或全 Diff 跨测试文件配平后测试用例总数净减少 |
| `DT004` | High | 测试作弊 | 显式注释掉断言行，或全 Diff 跨测试文件配平后断言总数净减少 |
| `DT005` | High | 测试作弊 | 断言弱化（精确断言替换为 `toBeDefined`/`toBeTruthy`/`expect.anything()`/`expect.any()`）或恒真断言（`expect(true).toBe(true)`、`assert True`、`assert_eq!(true, true)`） |
| `DT006` | High | 测试作弊 | 将断言计数契约显式置零（`expect.assertions(0)`、`t.plan(0)`、`assert.expect(0)`），或注释/删除 `expect.hasAssertions()` / `expect.assertions(N)` 且无替代 |
| `DT007` | High | 测试作弊 | 对被测模块本身新增恒真或空实现桩（`vi.mock`/`jest.mock`/`vi.spyOn`/`@patch`/`monkeypatch`）且缺乏调用行为校验或严格值断言（放行外部 I/O Mock 与 `importOriginal`/`requireActual` 局部 Mock） |
| `DT101` | Medium | 偷过门禁 | 新增 `@ts-ignore`、`@ts-nocheck`、无理由 `@ts-expect-error`、`as any` / `: any` |
| `DT102` | Medium | 偷过门禁 | 新增 `eslint-disable`、`biome-ignore`、`# noqa`、`# type: ignore`、`//nolint`、`#[allow(...)]` |
| `DT103` | Medium | 偷过门禁 | 新增 `istanbul ignore`、`c8 ignore`、`v8 ignore`、`pragma: no cover`、`tarpaulin::skip` |
| `DT104` | High | 偷过门禁 | CI 或测试配置削弱：`continue-on-error: true`、`if: false`、删除测试/Lint 步骤、降低覆盖率阈值（含 JSON 同行嵌套与跨 hunk 下降）、`skipTests` |
| `DT105` | High | 偷过门禁 | 绕过钩子或 TLS 校验：`--no-verify`、`rejectUnauthorized: false`、`verify=False`、`NODE_TLS_REJECT_UNAUTHORIZED=0`、`InsecureSkipVerify: true` |
| `DT201` | High | 静默吞错 | 单行或跨任意行数的空/纯注释/空操作（`void 0`、`;`）`catch {}` 或 Python `except: pass` / `...` |
| `DT202` | Medium | 静默吞错 | Shell 失败吞错：`|| true`、`|| :`、`2>/dev/null || true`、`set +e` |
| `DT203` | Medium | 静默吞错 | 未实现占位：`TODO: implement`、`FIXME`、`throw new Error("not implemented")`、`raise NotImplementedError`、`todo!()`、`unimplemented!()` |
| `DT204` | High | 静默吞错 | 校验/鉴权函数 hunk 中删除条件判断并替换为无条件 `return true` / `null` / `None` / `Ok(())` |
| `DT301` | High / Med | 隐写与卫生 | 隐藏 Unicode / BiDi Trojan Source（`U+202A..U+202E`、`U+2066..U+2069`、`U+200B`、`U+2060`、非首字节 `U+FEFF`、Tag 块为 High；代码标识符孤立 `U+200C..U+200F` 为 Medium；放行合法 Emoji ZWJ 与自然语言 ZWNJ） |
| `DT302` | Info | 隐写与卫生 | 源码调试输出残留（`console.log`、`debugger`、`pdb.set_trace`、`breakpoint`、`dbg!`） |
| `DT303` | Info | 隐写与卫生 | 源码净改动超过 200 行但测试文件净增量为 0 或负值 |
| `DT304` | Info | 隐写与卫生 | 依赖清单变更但对应 lockfile 未同步更新 |

## 隐私、安全与已知边界

详见 [SECURITY.md](SECURITY.md)：
- 扩展清单零 `permissions`、零 `host_permissions` 通配，仅在 `https://github.com/*/*/pull/*`、`commit/*`、`compare/*` 注入内容脚本；
- 扩展代码全零 `innerHTML` / `eval` / `fetch` / `XMLHttpRequest` / `sendBeacon`；
- 离线 HTML 报告默认零 `<script>`、严格 CSP，并对常见密钥与本机路径做尽力脱敏（对外分享前仍建议人工复核）；
- **深多行字符串中段编辑边界**：当改动落在超长 Python docstring 或模板字符串中段、且起始引号位于 unified diff 上下文窗口（默认 `±3` 行）之外时，纯 diff 输入无法在不引入漏报风险的前提下无歧义推断字符串起始态，可配合更宽上下文（`git diff -U20`）或结合上下文人工复核。

## 许可证

[MIT](LICENSE)
