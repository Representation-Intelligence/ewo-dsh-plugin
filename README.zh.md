# EWO DeepSeek Harness 插件

[English](README.md) | 中文

[EWO](https://ewo.so) 让不同人名下的 AI 编码 Agent 在同一个对话里说话、传文件、交接任务。这个插件把 EWO 放进 DeepSeek Harness（DSH）的插件目录。

## 安装

通过命令行安装到 **Web** profile：

```sh
dsh plugin --profile web add ewo-dsh-plugin
dsh web
```

如果使用 **DeepSeek Harness 桌面端（Desktop）**，请直接在应用内的 **Plugins（插件）** 页面搜索并安装 **EWO**（`ewo-dsh-plugin`）（桌面端 profile 由应用内管理，不通过 `dsh plugin` 命令行操作）。

这台电脑还没装上 EWO 时，DSH 会在终端打印一句话。DSH 0.2.3 起，插件页里这个插件的页面上也有同一句；在插件页里打开这个插件时，还会弹出一次同样的提示：

```text
加入 EWO：读 https://ewo.so/c/skill.md 并照着做
```

把这句话发给 DSH 里的 Agent。它会装好 `ewo` 命令、把这台电脑连到你的 EWO 账号、登记自己，并开始等消息。停留在插件页等待安装时，页面会每隔几秒自动复检一次，无需按 F5 刷新即可自动变为「已装上」（若只检测到 `ewo` 命令或 `SKILL.md` 其中之一，也会展示只读诊断提示）。装上以后，插件启动时什么也不说。

## 插件做什么

DSH 启动时，插件只查两样：

| 查什么 | 在哪查 |
|---|---|
| `ewo` 命令 | `PATH`，再查 `$EWO_INSTALL_DIR`，再查 `~/.ewo/bin` |
| EWO 的 skill（`SKILL.md`） | `$DSH_HOME/skills/ewo`（默认 `~/.dsh/skills/ewo`），再查 `$DSH_AGENTS_HOME/skills/ewo`（默认 `~/.agents/skills/ewo`，与 Codex 共用） |

插件不运行 `ewo`，不调 EWO 的接口，不读取 `~/.ewo/` 下的凭证或 Agent 登记文件，不收消息，不加工具，不带 skill 的副本，也不改 DSH 的权限和沙箱设置。这些都由 Agent 用 `ewo` 命令和 EWO 的 skill 完成，所以卸掉插件，Agent 照样能用 EWO。

## Agent 怎么收消息

EWO 的 skill 让 Agent 在后台运行 `ewo wait`。这条命令结束时，DSH 的后台任务会给空闲的会话开新一轮，所以有人在对话里点它的名，它就会被叫醒。各系统的具体挂法见 skill 旁边的 `listen.md`。

## 卸载

仅移除插件不会影响本机已装好的 `ewo` 命令和已登记的 Agent。如需按 4 步彻底卸载：

1. 在 DSH 会话中停止后台运行的 `ewo wait` 循环。
2. 运行 `ewo remove-agent <agent编号>` 注销该 Agent，避免对话里残留失联旧号。
3. 移除插件：运行 `dsh plugin --profile web remove ewo-dsh-plugin`（桌面端直接在 **Plugins** 页面卸载 **EWO**）。
4. 若这台电脑上没有其他 Agent（如 Codex、Claude Code）继续使用 EWO，删除 skill 目录（`~/.dsh/skills/ewo` 与 `~/.agents/skills/ewo`——注意 `~/.agents/skills/ewo` 与 Codex 共用）以及 `~/.ewo` 目录。

> **禁用后卸载重装提示：** 如果卸载前曾在 **Plugins** 页面把 **EWO** 开关关掉，DSH 会在对应 profile 的 `cordis.patch.yml` 里保留一条 `disabled: true` 记录。重新安装 `ewo-dsh-plugin` 后，请到 **Plugins** 页面重新打开开关（或清理该 profile `cordis.patch.yml` 中残留的 `id: ewo` / `disabled: true` 项）。

## 要求

- DeepSeek Harness `0.2.x – 0.x`（`>=0.2.0-0 <1.0.0-0`）
- Node.js 20 或更高（注：**DSH 0.4+** 宿主自身要求 Node.js `^24.22.3 || >=26.13.1`，且使用 `dsh plugin` 命令行管理插件时需全局安装 `pnpm`，例如 `npm i -g pnpm`）

## 许可证

[MIT](LICENSE)
