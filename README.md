# dsh-archived-sessions

在 DSH 设置页管理「已归档」的会话：看一看、恢复回去，或者彻底删除。

## 能做什么

入口：**设置 → 归档会话**。

- **查看**：列表秒开，直接显示会话标题、原工作区和最后活跃时间（绝对时间戳）；消息数在后台统计并缓存，反复打开列表不会重复解析日志。
- **预览**：点「预览」看会话开头的 6 条对话（用户 / 助手消息，以及调用了哪些工具）。
- **恢复**：点「恢复到工作区」，归档记录被移除，会话回到原来的工作区位置，侧边栏立即刷新。
- **彻底删除**：日志文件、工作区归属、归档记录三处一起清理。删除前要输入会话标题或会话 ID 确认（防误删）；有子会话时先让你选「仅删父会话」还是「连同子会话一起删除」；删除后还会验证日志确实已经消失，避免会话「复活」。删除成功后**侧栏会话列表在同一拍刷新**，不会留下「未分组」的残留行。**日志存在但当前 DSH 版本读不了的会话不会被「只删记录」**：那种删除会拒绝，详见「已知限制」。
- **批量删除**：点「批量删除」进入批量模式，每张卡片左侧出现复选框，顶部工具条提供「全选 / 清空 / 已选 N 项 / 删除所选 / 退出批量」。确认弹窗会列出将被删除的会话（超过 20 个折叠）、显示每个会话的子会话构成，并要求**勾选「我知道这些会话不可恢复」+ 输入固定词「删除」**才会执行（这道闸在 Host 侧也校验，绕过界面直接调 Remote 同样会被拒）。
  - 子会话**分级处理**：`origin: 'subagent'` 的子代理子会话（界面上看不到、DSH 也没有别的删除入口）**默认一并删除**；你自己 **fork** 出来的子会话（有独立对话内容）**默认保留**，想连它们一起删就在弹窗里选「全部级联」。仍**在运行**的后代一律跳过并逐条报告。
  - 执行后给出**逐条结果**（✅ 已删除 / ⏳ 待删除 / ❌ 失败 / ⏭ 跳过 + 原因）与汇总（成功、待删除、失败、连带删除的子会话数）；一个失败不会中断整批。
- **孤儿会话扫描与清理**：找出「日志还在、但不属于任何工作区、也不在归档列表」的会话。这条判定很机械，会把**三类完全不同**的东西捞出来，扫描结果因此按类分组显示：
  - **可疑残留**：普通会话、cwd 属于已注册工作区却没有归属 —— 归属只会在三种情况下写入（在工作区内新建会话、fork、首次启动的一次性迁移），所以「cwd 有工作区却没归属」意味着归属被摘掉了，**这才是删除残留的形态**；标着「不可读」的更确定。清理它们是安全的。
  - **子代理子会话**（`origin: 'subagent'`）：**每委派一次子代理就产生一条**。DSH 从不给这类会话工作区归属（`dsh-subagent` 的 `childSessionMeta` 只写 cwd / parentSession / origin，没有任何 attach 调用），侧栏也直接不显示它们，所以它们天生满足「无归属」。它们是会话的**委派历史**而不是垃圾：行内会标出父会话以及「父会话仍在」，删掉会丢内容。
  - **未分组的普通会话**：cwd 没有注册工作区，本来就会显示在侧栏「未分组」；删掉会丢内容。
  扫描**只读**且逐条保留证据（**可读 / 不可读**、事件数、是否仍在内存、创建时间、原 cwd、父会话）。清理仍需「勾选 + 输入固定词『删除』」并在 Host 侧校验；仍在内存的走待删除队列，其余当场清除。
- **失效归档记录清理**：删除后若残留行又被重新归档（宿主的归档校验查的是开机时建立、之后只增不删的头部索引，日志已不在的 id 仍会被判定为「存在」而接受），本页会出现标注「日志已不存在（归档记录失效）」的条目。顶部**「清理失效记录（N）」**一键清掉这些死记录 —— 只清「归档集合里有、刚取到的列表里没有、并且 `stat()`/盘面探测确认日志真的不存在」的 id，跳过仍在内存中的会话，不触碰任何会话内容。**日志仍在、只是当前版本读不了的记录会被保留**（日志存在却摘掉归属，等于把它变成孤儿）；这类行会标注「不可读 · 需迁移/升级」，清理面板也会说明它们不在清理范围内。

日志目录的删除命令按平台自适应：Windows 用 PowerShell，macOS / Linux 用 `rm -rf`。

## 已知限制

- **仍在内存中的会话走「待删除队列」，绝不当场删日志**：归档只把会话从列表隐藏、**不会停止它**，所以刚归档的那个会话一定还在内存里。运行中的会话会继续写日志 —— 如果当场把日志删掉，而验证只是「删完立刻重新列举」，它的写入链会在验证之后把日志重建出来；那时工作区归属与归档记录**已经移除**，它就以「未分类 + 数据缺失」的孤儿形态回到左侧工作区。现在的做法是：先请 DSH 官方的归档接缝停止它的运行中工作（turn、子代理后代、它拥有的后台任务与计划），然后**加入待删除队列**，等它退出内存时自动完成（最迟下次重启 DSH —— 刚启动时没有会话在内存里）。队列状态显示在列表上方，界面标记是「仍在内存 · 将加入待删除」。
  - 停止请求为什么要「先解除归档再归档」：官方接缝 `archiveSession(id, { stopActivity: true })` 对**已经在归档集合里的 id** 会直接返回（不写、不问、不停止），而本插件删除的每个会话都是已归档的 —— 旧写法因此永远派发不出停止。v1.6.1 起 Host 先调 `unarchiveSession(id)`，再带 `stopActivity` 重新归档，`workspace/session-stop` 才会真正发出。两次 durable 写之间该 id 会短暂不在归档集合里（侧栏可能闪一行），随即写回；这也是官方公开方法组合的已知窗口。
- **日志读不了 ≠ 日志不存在**：DSH 的 `SessionPersistence.list()` 会静默省略它读不了的日志，只凭「列表里没有」清理归档记录，会把仍有内容的日志的工作区归属摘掉，让它变成孤儿。v1.6.1 起 Host 用三态判定：列表里有 = 存在；列表里没有 + `stat(id)` 返回 `undefined` 且盘面也没有该会话的日志文件 = 真缺失（可清理）；`stat` 拒绝（格式不受支持/损坏）或盘面仍有日志 = 不可读（**保留归属与归档记录**）。`formatStatus: 'migration-required'` 的历史格式日志是正常可读条目，列表里会标注「待迁移」，绝不按缺失清理。
- **待删除队列的落盘位置**：`$DSH_HOME/archived-sessions-pending-delete.json`（插件自有的一个小 JSON 文件，原子写入）。除队列外还记录 24 小时内**已清除的会话 id**，用于自愈：万一某个已清除的日志又被写回来，下一次清扫会把它重新入队、等它退出内存后再删，不会再留下孤儿。这是本插件唯一会写的数据文件。
- **删除要输入标题或会话 ID**：每张卡片上都会显示该会话的 ID，确认框里还会再给一次。标题、工作区目录名、会话 ID、以及界面上显示的那串标题（包括失效记录的固定文案），输入任意一个都算通过。
- **有子会话时会先问一次**：子会话的日志是独立的，删父会话不会损坏它们。确认框给两个选择——「仅删父会话」（子会话保留，只失去父会话关联）或「连同 N 个子会话一起删除」（整棵子会话树一起永久删除；仍在运行的子会话及其下级会被跳过）。批量删除用的是上面的分级默认值。

## 安装

要求：DSH **`>=0.2.0-rc.1 <0.4.0-0`**（`engines.dsh`；`peerDependencies` 同一范围，兼容只认 peer 的旧闸门）与 [pnpm](https://pnpm.io/zh/)。范围下限按逐个契约核对得出：`sessions.get`、`sessionPersistence.list`/`stat`/`resolveCurrentLog`、`sessionQuery.readSession`/`readSurface`/`readTitleSnapshot`/`listSessions`、`storageDomain`、`workspaceRegistry`（`archivedSessionIds`/`archiveSession`/`unarchiveSession`/`detachSession`）、`shell.resolve`/`execute`、`settings.section`、`remote.$mount` 在 `0.2.0-rc.1` 的发布包里全部存在；`0.2.2-rc.3 → 0.3.0-rc.1` 走廊内无接口变更。已在本机 0.3.0-rc.1（隔离 profile）实测加载。

```bash
# 发布态：钉死提交，最稳定
dsh plugin --profile web add github:Zalpha263/dsh-archived-sessions#<40位commit>

# 开发态：裸目录路径 = link:（源码即部署，改完不用重装）
dsh plugin --profile web add D:/path/to/dsh-archived-sessions

# 卸载
dsh plugin --profile web remove dsh-archived-sessions
```

装完**重启 DSH**。之后只有界面（Client）改动刷新页面（Ctrl+F5）即可，Host 改动需要重启。

**桌面版（DeepSeek Harness 桌面应用）**：`desktop` profile 由桌面应用独占，`dsh plugin --profile desktop ...` 会被 CLI 直接拒绝（`profile "desktop" is managed exclusively by the Electron application`）。请在桌面应用侧边栏的**插件**页里用**绝对路径**添加本插件目录（或 GitHub 仓库地址），装完重启应用生效。桌面应用自带 Node / pnpm 运行时并走应用内更新（不依赖 npm 全局安装），它的 DSH 版本可能与全局 CLI 不同（当前实测桌面 `0.2.1-rc.2`、web / 全局 CLI `0.2.0-rc.2`），本插件对两者都通过兼容检查。

## 常见问题

| 问题 | 原因与解决 |
| --- | --- |
| 设置里没有「归档会话」 | 装完没有重启 DSH；重启后再看 |
| 列表里出现「日志已不存在（归档记录失效）」 | 归档集合里还留着这个 id，但会话日志已经不在（正常是删除后又被侧栏的残留行重新归档进来的）。点顶部「清理失效记录（N）」一键清掉；只清记录，不删内容。日志仍在但读不了的记录**不会**出现在清理清单里 |
| 删除后侧栏还留着那一行（未分组） | 所有删除路径都会在同一拍刷新侧栏会话列表；没刷新就 Ctrl+F5 |
| 删除时提示「仍在运行」 | 这是旧版本的拒绝行为。现在运行中的会话会先请求停止并进入待删除队列，退出内存后自动删除（最迟下次重启 DSH） |
| 删除时提示「日志文件存在，但当前 DSH 版本无法读取」 | 这是 v1.6.1 的安全拒绝：日志确实存在（旧格式/未来格式/头部损坏），只删归档记录会把日志留成孤儿。请先迁移或升级 DSH，或点「恢复到工作区」把它移出归档列表 |
| 删除时提示「该会话有 N 个子会话」 | 这是二次确认不是拒绝：选「仅删父会话」或「连同 N 个子会话一起删除」。仍在运行的子会话会被跳过 |
| 预览提示「读取会话内容失败」 | 该日志当前版本读不了（旧格式 / 未来格式 / 头部损坏）。它不会被当作「日志不存在」清理，归档记录与工作区归属都会保留；需要迁移或升级 DSH 才能预览 |
| 恢复后侧边栏没变化 | 正常会自动刷新；没刷新就 Ctrl+F5 |

## 开发者

- `lib/index.js` —— Host 半区入口：注册 `archivedSessions` 远程服务（`list` / `preview` / `restore` / `deleteSession` / `planDelete` / `deleteSessions` / `scanOrphans` / `purgeOrphans` / `purgeStaleRecords`）、预览文本提取与 `apply` 编排；待删除队列、归档集合写入与消息数缓存已下沉到 `lib/host/`。
- `lib/host/` —— Host 侧按接缝拆出的模块：`pending-store.js`（待删除队列落盘与最近删除记忆）、`archive.js`（归档集合原地写/回滚、stopActivity 请求）、`count-cache.js`（消息数 LRU + 并发队列）、`deletion.js`（日志目录删除、purge、子树切分与级联挑选）、`drain.js`（删除账本与队列排水）。
- `lib/logs.js` —— Host 的只读日志/介质辅助（纯函数）：`resolveSessionDir`、`loadSnapshots`、`buildById`、`subtreeOf`、`probeLogState`、路径工具。
- `lib/client.js` —— Client 半区，web 模块加载器格式（loader 不支持相对 require，故为单文件，内部按 8 节组织），注册设置页的「归档会话」入口。
- `lib/plan.js` —— 纯策略函数（子会话分类 / 级联模式 / 确认词 / 结果汇总 / 孤儿三类分拣）。
- `icon.svg` —— 16×16 单色线性图标（`stroke="currentColor"`），由 manifest 的 `icon` 字段引用。
- `cordis.patch.yml` —— bundle 层注册行（id: `archived-sessions`）。
- 测试（本机直接跑，避免 `npm test` 在受限沙箱里 EPERM）：
  `node test/plan.test.mjs`（策略单测）、`node test/host.test.mjs`（真 cordis Context + 假服务的 Host 集成测试）、`node test/client.test.mjs`（客户端接线冒烟 + 迷你渲染器）；三者都须 exit 0。`node --check lib/*.js` 检查语法。

归档集合存在 workspace 存储域（version 2）的 `archivedSessionIds` 字段里；删除通过 Host 的 `shell` 服务执行平台命令。改完源码：Host 重启 DSH，Client 刷新页面，全程无需构建。

### 与 DSH 0.2.x 的接缝（为什么代码写成这样）

这些是源码注释里不再逐条记账的运行时事实（0.2.0-rc.2 与 0.2.1-rc.1 逐点核对过；当前桌面安装已升级到 0.2.1-rc.2）：

- **归档集合与存储域**：`storageDomain.get('workspace').global.get()` 返回存储域持有的同一个状态对象；registry 每次 `requireState()` 都重新读它。本插件因此原地修改 `archivedSessionIds` 并 `set`，写失败时回滚。官方写入用新对象（`{...state, archivedSessionIds:[...]}`），语义等价；插件不复刻它的 pin 处理，因为归档集合之外只动这一步。
- **停止活动**：`archiveSession(id, { stopActivity: true })` 先查归档集合，命中就 `return`；否则 `sessionKnown`，写入归档（顺带清 pin），最后 `stopSessionActivity` → `ctx.parallel('workspace/session-stop')`。`unarchiveSession(id)` 不做存在性检查，不在集合里也直接返回。两者在两个目标版本里一致，所以「先 unarchive、再 archive(stopActivity)」是公开方法组合，不需要私有接缝。
- **列表与三态**：`SessionPersistence` 公开面是 `create/open/flush/stat/list`（没有删除 API，`ctx.fs` 也不能删）。`list()` 的每条是 `{header, revision, formatStatus?, sizeBytes?}`，不认识的产物会被静默省略；`formatStatus` 由 `storedVersion === currentVersion ? 'current' : 'migration-required'` 决定。`stat(id)` 对「没有」返回 `undefined`，对不受支持的格式抛 `SessionFormatUnsupportedError`，对解析不了的 header 也返回 `undefined` —— 所以「真缺失」还要求盘面没有该会话的日志文件（`lib/logs.js` 的 `findLogArtifact`）。删除路径只认 `session[.vN].jsonl[.zstd]` 这类规范文件名，并在 shell 删除前核对目录名等于会话 id。
- **可读性与迁移**：`migration-required` 的日志仍可被 `readSurface` 在内存里迁移读出，因此可以预览、删除；本插件只把它标成「待迁移」，不当缺失清理。读不了的日志（旧到没有迁移路径、或来自更新版本的格式）会被保留归属。
- **Remote/宿主契约**：Remote 描述符仍是 `invocation.kind: 'direct'` + strict codec，`$mount` 后经 `ctx.get('remote.archivedSessions')` 调用（不能把本 entry 自己的 namespace 写进 `inject`）。`settings.section` 的 owner props 只有 `{close}`，所以会话/工作区 store 由 `ctx.get('sessions'/'workspaces')` 取得。
- **生命周期**：Host 的 boot 清扫定时器与计数缓存由 `ctx.effect` 持有，dispose 时清掉；Client 的 `load()` 有请求代际守卫，async `apply` 在 `await $mount` 之后注册 effect 前先检查 fiber 是否已 dispose（Cordis 4 对已 dispose 的 fiber 抛 `INACTIVE_EFFECT`），必要时立即释放已挂载的 namespace。

## 更新日志

### v1.7.1
- **放宽兼容范围**：`engines.dsh` / peer 由 `>=0.3.0-rc.1 <0.4.0-0` 放宽为 **`>=0.2.0-rc.1 <0.4.0-0`** —— 同一份源码覆盖 0.2.0-rc.1 到 0.3.x。依据是把本插件用到的每个宿主契约在 `0.2.0-rc.1` 的**发布包**里逐个核对（`sessions.get`、`sessionPersistence.list/stat/resolveCurrentLog`、`sessionQuery.*`、`storageDomain`、`workspaceRegistry` 的四个方法、`shell.resolve/execute`、`settings.section`、`remote.$mount`），全部存在；0.2.2-rc.3 → 0.3.0-rc.1 走廊内也没有接口变更。
- **注意**：仓库内 `node_modules` 的 `@deepseek-ai/dsh-typert-protocol@0.3.0-rc.1` 只服务单元测试与本机 `link:` 开发（0.3.x 宿主，它与 cordis 4.2.0 绑定）；从 GitHub/tarball 安装时 peer 由 profile 的运行时锚点解析成**宿主自带**的副本，所以 0.2.x 宿主不会跑到 0.3.0 的协议。

### v1.7.0
- **适配 DSH 0.3.0-rc.1**：`engines.dsh` 与 `peerDependencies` 统一为 **`>=0.3.0-rc.1 <0.4.0-0`**（不再声明 0.2.x 兼容）；`devDependencies` 对齐宿主同代（`@deepseek-ai/dsh-typert-protocol` `0.3.0-rc.1`、`@deepseek-ai/cordis` `~4.2.0`）并刷新仓库内 `node_modules` —— `link:` 安装时仓库自带的旧协议副本会**遮蔽宿主**（旧 typert 读 `ctx.root`，cordis 4.2.0 已移除该属性），表现为 Host 半区根本不激活。
- **走廊核对（0.2.2-rc.3 → 0.3.0-rc.1，逐文件源码 diff）**：`sessions.get`、`sessionPersistence.list`/`stat`/`resolveCurrentLog`、`sessionQuery.readSession`/`readSurface`/`readTitleSnapshot`/`listSessions`、`storageDomain.get('workspace')`、`workspaceRegistry`（`archivedSessionIds` / `archiveSession(id,{stopActivity})` / `unarchiveSession` / `detachSession`）、`shell.resolve`/`execute`、`settings.section` 槽位与 `{close}` owner props、`remote.$mount` + strict codec —— 全部未变；被移除的 `sessionQuery.inspectSession` 本插件不使用。`lib/` 零改动。
- **验证**：`npm test` 22/22（plan 7 / host 12 / client 3；host 用真实 cordis 4.2.0 + typert-protocol 0.3.0-rc.1）；`node --check` 全过；隔离的 0.3.0-rc.1 profile 真实挂载通过（bundle 激活、client.js 可从 `/plugins` 取到）。

### v1.6.1
- **修复（P1）：停止活动不再是空操作。** `archiveSession(id, { stopActivity: true })` 对已归档 id 直接返回（不写、不问、不停止），而本插件删除的会话全部已归档。现在 Host 先 `unarchiveSession(id)`、再带 `stopActivity` 重新归档，`workspace/session-stop` 才会真正派发；重新归档失败时用存储域补偿写回归档集合，并把失败原因带回 UI。新增 Host 测试用「记录调用 + 模拟早退」的 registry stub 钉住调用顺序。
- **修复（P1）：`missing` 不再等于「日志不存在」。** `list()` 透传 `formatStatus`（`current` / `migration-required`）；归档 id 不在列表里时用 `stat(id)` + 盘面探测分三态：存在 / 真缺失 / 不可读。`purgeStaleRecords()` 只清理「真缺失」，不可读的记录**保留工作区归属与归档记录**并计入 `skippedUnreadable`；`deleteSession` / `deleteSessions` / `purgeOrphans` 对不可读日志拒绝或跳过，避免只删记录、把日志留成孤儿；界面标「不可读 · 需迁移/升级」「待迁移」，清理文案不再承诺可删。新增 Host 测试覆盖三态判定（`stat` 抛 `SessionFormatUnsupportedError` 时不摘归属；`stat` 返回 `undefined` 且盘面无日志文件才允许清理；手动删除拒绝不可读日志；待删除队列清扫不清理不可读日志）。
- **修复（P2，稳定性）**：`countCache` 改为带上限（500）的 LRU；Host boot 清扫的 `setTimeout` 与计数缓存改由 `ctx.effect` 持有、dispose 时清理；Client 的 `load()` 加请求代际守卫，旧响应不再覆盖新状态；async `apply` 在 `await $mount` 之后注册 effect 前检查 fiber 活性，已被 dispose 时立即释放已挂载的 namespace（Cordis 4 对已 dispose 的 fiber 抛 `INACTIVE_EFFECT`）。
- **结构**：Host 的只读日志/介质纯函数抽到 `lib/logs.js`（`resolveSessionDir` / `loadSnapshots` / `buildById` / `subtreeOf` / `probeLogState` / 路径工具），`lib/index.js` 只留服务、队列与归档集合；路径处理改用 `node:path`。客户端删除与 Host 重复的 `STALE_ROW_LABEL`，改由 `list().staleLabel` 下发，确认闸接受 `displayedTitle` 与会话 ID。
- **manifest / 文档**：新增 `engines.dsh: ">=0.2.0-rc.1 <0.3.0-0"`（保留 `peerDependencies` 不动）；新增 16×16 单色 `icon.svg` 与 `icon` 字段，`files` 收录图标；版本 1.6.1。README 更新已核对宿主与本版本兼容范围、更正「有子会话会被拦下」「读不了也不影响删除」等失实描述，并把源码里的历史版本注释整理到本更新日志与「与 DSH 0.2.x 的接缝」。
- 验证：`node test/plan.test.mjs`（7 项）、`node test/host.test.mjs`（12 项）、`node test/client.test.mjs`（3 项）全部通过；`node --check lib/*.js` 通过。

### v1.6.0
- 适配 DSH `0.2.0-rc` 线：peer 范围改为 **`>=0.2.0-rc.1 <0.3.0`**，并镜像到 `devDependencies` —— 原范围 `>=0.1.7-rc.1 <0.3.0` 在严格 semver 下够不到 `0.2.0-rc.x`。
- 新增 `locale/en.json` + `locale/zh.json` 展示元数据（插件页标题 / 描述），随 `exports["./locale/*.json"]` 与 `files` 一并发布。
- 删除 ≤0.1.2 宿主兼容分支：`SessionPersistence.listSnapshots()`、`locate()`、`shell.run()` 兜底。
- 删除 `STALE_ROW_LABEL_LEGACY`：客户端与宿主同包，`displayedTitle` 已覆盖该场景。
- 保留 `sessionQuery` 回退（仍是可达路径）与 `persistence.config.root`；头注释按 `0.2.0-rc.2` 的 seam 与 session v4 盘面事实更新。
- 验证：`npm test` 15/15 通过。

### v1.5.3
- **修复（删除后侧栏残留 → 复活的归档记录）**：用「批量删除」删掉已归档会话后，它们会以**未分组**的形态重新出现在侧栏；再对着这个残留行点「归档会话」，本页就出现「数据缺失的会话」。根因不是删除本身（日志目录、工作区归属、归档记录三项都真的清了），而是**删除结果的传播**与**失效记录的善后**：
  - 宿主侧栏的会话列表权威是 `sessionQuery.listSessions()`（**日志介质 ∪ 内存会话**），而且是拉取式基线；而一行是否可见由归档集合实时决定。删除顺带摘掉归档记录 → 浏览器里那一行立刻**重新可见**，但会话列表基线没有重拉 → 它顶着「未分组」显示出来。此前只有单条删除会调 `sessions.refresh()`，**批量删除与孤儿清理都没有**。
  - 把它重新归档时，宿主 `workspaceRegistry.archiveSession` 的 `sessionKnown()` 查的是**开机建立、之后只增不删**的头部索引，所以日志已被删掉的 id 仍被判定为「存在」，归档被接受 → 归档集合里留下一个没有日志的死 id。
- 修正（孤儿扫描口径）：扫描的候选判定（日志在 ∧ 无工作区归属 ∧ 未归档）本身没错，但它把**子代理子会话**和**正常的未分组会话**一起当成「孤儿」报了 —— 实测本机 19 个候选 **19/19 都是 `origin: 'subagent'` 的委派子会话**（18 条来自同一项目），一个真正的删除残留都没有，而面板原来的文案（「可读＝多半是正常的未分组会话；不可读＝删除回归的产物」）并不覆盖这一类。新增 `classifyOrphan` 纯函数（`lib/plan.js`）：`subagent`（委派子会话）/ `suspect`（普通会话、cwd 属于已注册工作区却无归属＝残留形态）/ `unaccounted`（cwd 无工作区的正常未分组），`scanOrphans` 返回 `kind`、`parentSession`、`parentAccounted` 与 `counts`，面板按三类分节展示并各自说明「能不能删」。**保留全部候选**（不做静默剔除），避免把「没归属」这一事实藏起来。
- 修复：`deleteSessions` / `purgeOrphans` 成功后按汇总（`deleted + pending > 0`）调用 `sessions.refresh()`；`list()` 新增 `drainedIds`（待删除队列本轮真正完成的 id，由 `drainPending` 记入一个带上限的短账本，因为清扫是 fire-and-forget、列表不能等队列 I/O），客户端见非空即刷新基线 —— 「排空队列后留下幽灵行」这条路径也一并堵住。`purgeRecords` 改为**遍历所有 owner 工作区**逐个 `detachSession`（此前只摘第一个，第二个归属会把会话重新顶回未分组）。
- 修复：单条删除命中「仍在内存」时，宿主返回的是 `{ pending: true, reason, stopError }`，客户端此前不判断 `pending`、直接提示「已永久删除」；现在如实显示「尚未删除，已加入待删除队列」，并带出排队数量、原因与停止失败信息。
- 新功能（失效归档记录善后）：`list()` 的 `missing` 条目在界面上标注为「日志已不存在（归档记录失效）」并打红色标签，删除确认框说明「只会清掉这条失效记录，不会删除任何会话内容」；新增 `purgeStaleRecords()` 与顶部**「清理失效记录（N）」一键入口** —— Host 侧自己重新枚举（只清「归档集合里有、刚取到的列表里没有」的 id，绝不相信客户端传来的集合），跳过仍在内存中的会话，清理后照常记入 `recentlyDeleted`；列表读不出来时直接拒绝（`无法读取会话列表，已取消清理`），绝不把「介质故障」当成「日志都没了」。
- 验证：`npm test` 15/15 —— 新增 `test/host.test.mjs` 5 项（真 cordis `Context` + 假存储域/工作区注册表/会话存储：`missing` 标注、`purgeStaleRecords` 只清死 id 且两个归属都被摘、仍在内存的跳过、清单不可读时拒绝、`list().drainedIds` 只在队列真正完成后上报、`scanOrphans` 三类分拣与父会话状态）与 `test/client.test.mjs` 3 项（bundle 经 stub loader 加载、`inject` 仍为 `["slots","remote","sessions","workspaces"]`、9 个 Remote 描述符全部挂载、设置区块正常注册；外加一个**迷你渲染器**把扫描面板真渲染一遍，断言三类分节、计数行、父会话标注与确认词闸门 —— 渲染期抛错会让整个设置区块被 slot 错误边界卸载，语法检查抓不到），策略单测 7 项（含 `classifyOrphan` 的三类判定与 Windows/POSIX 路径比较）。客户端行为仍需在运行中的应用里 Ctrl+F5 后实测。

### v1.5.2
- **适配桌面版**：peer 由 `^0.1.7-rc.1` 放宽为 **`>=0.1.7-rc.1 <0.3.0`**。桌面应用运行 DSH `0.2.0-rc.1`，其兼容检查为 `semver.satisfies(运行时版本, 范围, { includePrerelease: true })`，旧范围上界 `<0.2.0-0` 不含 `0.2.0-rc.1`；而**应用自有 profile 对 peer 不兼容的 bundle 是静默跳过、不打印任何错误**（`dsh-app-boot` 的 `loadProfileDirectory` 把它们收进 `skippedBundles`），表现就是「装上了却不加载」。放宽后同时覆盖 web 宿主 `0.1.7-rc.2` 与桌面 `0.2.0-rc.1`。
- 走廊核对（`0.1.7-rc.1 → 0.1.7-rc.2 → 0.2.0-rc.1`，逐包 sha256 + 逐行差异）：本插件用到的 host 服务 `sessionQuery` / `sessionPersistence` / `storageDomain` / `workspaceRegistry`（含 `archiveSession(id,{stopActivity})` / `archivedSessionIds` / `detachSession`）/ `sessions` / `shell`（`execute(spec)` → `ShellExecution.result()`）/ `fs`，以及 `slots.inject` / `slots.register`、`settings.section` slot（owner 仍是 `{ close }`）、`ctx.remote.$mount` 的 CONTRIBUTION 校验（strict codec 仍走 `create().parse()`）**全部未变**，无需改代码。该走廊的真实破坏（`workspaceRegistry.initializeDefault` 签名、`workspaces.initializeDefault` 线协议、`client-ui-primitives` 移除 `OnboardingSurface`）本插件都不使用。
- 桌面版安装方式：`desktop` profile 由桌面应用独占，`dsh plugin --profile desktop ...` 会被 CLI 拒绝（`profile "desktop" is managed exclusively by the Electron application`）；请在桌面应用的**插件**页用**绝对路径**添加本插件目录。

### v1.5.1
- 界面：**「批量删除」与「扫描孤儿会话」并到同一行**（同一个操作条）。进入批量模式时该行变成选择工具条（全选 / 清空 / 已选 N / 删除所选 / 退出批量），「扫描孤儿会话」仍在同一行；孤儿说明改为按钮 tooltip + 面板首行，操作条保持紧凑。工具条现在只由 `bulkMode` 决定是否渲染 —— 之前它跟着「列表非空」走，若在批量模式下把列表删空，「退出批量」会消失、卡在批量模式。
- 修复（安全护栏）：批量删除现在**跳过已离开归档列表的会话**（例如期间被恢复、或在别处被删）。单删路径本来就有这条校验，批量路径此前缺失：勾选后若会话状态变化，会被照着旧选择删掉。

### v1.5.0
- 新功能（孤儿会话扫描与清理）：`scanOrphans()` 只读扫出「日志存在 + 不在任何工作区 + 不在归档集」的会话，逐条返回**是否可读、事件数、是否在内存、创建时间、cwd**，让你据此决定；`purgeOrphans(ids, word)` 执行清理，带固定词闸（Host 侧校验），仍在内存的走待删除队列、冷会话当场清除，并记入 `recentlyDeleted` 以便日志被写回时自愈。界面入口在「归档会话」区块顶部（「扫描孤儿会话」），面板列出候选、勾选 + 输入「删除」后清理，并给出逐条结果。
  - 判定口径刻意保守：**只列出「无归属 + 未归档」的会话**，并把可读性作为证据呈现 —— 正常的未分组会话日志是可读的，一眼可辨；不可读的才是本次回归的产物。
- 验证：孤儿扫描/清理 harness 15/15（已归档与已归属的会话**不被列入**、不可读被如实标注、固定词闸生效、冷孤儿当场删、内存中孤儿入队并在退出内存后完成、复扫只剩可读孤儿且其余文件原封不动）；孤儿面板客户端渲染 11/11（入口、计数、证据文案、闸门禁用/开启、逐条结果）。

### v1.4.1
- **修复（回归）**：批量删除运行中的会话后，左侧工作区出现「未分类 + 数据缺失」的对话。机理：v1.4.0 对内存中的会话采取了「先停活动 → 立即删日志 → 删后立即重新列举验证」，但运行中的会话会在**验证之后**把日志写回来，而工作区归属与归档记录此时已移除 → 它变成既不属于任何工作区、日志又不完整的孤儿。现在改为：**内存中的会话绝不删日志**，只请求官方 `stopActivity` 后**直接入待删除队列**，等它退出内存再删（最迟下次重启）。经此改动，「删了又被写回」这个窗口在插件侧被彻底关掉。
- **自愈**：队列文件额外记录 24 小时内已清除的会话 id；若某个已清除的日志又被写回（例如删除瞬间被重新打开），下一次清扫会把它重新入队并等它退出内存后再删，不再留下孤儿。
- 验证：功能级 harness 18/18 —— live 会话删除**不执行任何删除命令**、日志与归档记录原封不动；cold 会话照常就地删除且分级级联不变（子代理子会话删、fork 保留）；复活的日志被清扫重新入队并清除；live 会话退出内存后队列自动完成并清空。单元 6/6 不变。

### v1.4.0
- 新功能（批量删除）：批量模式 + 顶部工具条（全选 / 清空 / 已选 N / 删除所选 / 退出批量），确认弹窗列出待删会话、显示子会话构成，要求「勾选不可恢复 + 输入固定词『删除』」，Host 侧同样校验该词。执行后给出逐条结果与汇总，一个失败不中断整批。
- 子会话分级默认（已确认）：`origin: 'subagent'` 的子代理子会话默认一并删除（界面上看不到、别处也无删除入口），用户 fork 的子会话默认保留；弹窗可切换「仅删所选 / 分级（默认）/ 全部级联」三种模式。
- 修复（刚归档的会话删不掉）：原来的硬闸是 `sessions.get(id) !== undefined` 就拒绝，而归档**不会**把会话移出内存，所以刚归档的那个必然删不掉、只能重启。现在改为：请求官方 `archiveSession(id, { stopActivity: true })` 停止其运行中工作 → 立即尝试删除 → 若日志仍被占用则转入**待删除队列**（`$DSH_HOME/archived-sessions-pending-delete.json`），在它退出内存时自动完成，最迟下次重启（启动后 1.5 秒做一次清扫；每次列表也会顺带清扫）。列表上方显示队列状态。第三方插件**没有**驱逐内存会话的公开接口（store 移除归拥有该会话的 fiber），所以「立即且必定成功」做不到，队列是唯一不丢数据且不需要重启两次的可行解。
- 新增 `lib/plan.js`：把「子会话分类 / 级联模式策略 / 确认词 / 结果汇总」抽成纯函数并加单测（`npm test`，6/6）。
- 验证：功能级 harness（真实 `lib/index.js` + 假宿主模拟「内存中的会话」和「被占用的日志」）18 项断言全过 —— 含分级级联、fork 保留、stopActivity 调用、pending 落盘、退出内存后队列自动完成。

### v1.3.7
- 迁移：对齐 DSH `0.1.7-rc.1`（自 `0.1.7-alpha.2`）。逐包比对原始产物：`@deepseek-ai/dsh-typert-protocol`（`Remote` / `TypertRemoteService`，含本插件手工 decorator-context 写法）、`@deepseek-ai/dsh-client-modules`（`clientPath()`、`__ModuleLoader__.load({id,factory})`）、以及本插件探测的 6 个 host 服务（`sessionQuery` / `sessionPersistence` / `storageDomain` / `workspaceRegistry` / `sessions` / `shell`）在 `alpha.2 → rc.1` 之间**逐字节未变**，因此无需改接口代码。peer 对齐 `^0.1.7-rc.1`。
- 修正注释（非兼容性改动）：`shell.run(spec)` 在 `0.1.5-rc.2 → 0.1.7-rc.1` 之间**从未存在** —— 抽象 `ShellExecutor` 与 4 个执行器都只有 `execute(spec)`，`ShellExecSpec` 也没有 `foreground` 字段（“前台”指 await 返回的 `ShellExecution.result()`）。原注释声称「0.1.7 把 `run` 改名成 `execute`」与原始产物不符；`run` 分支保留为不可达的防御代码并如实标注，行为零变化。
- 验证：隔离 `DSH_HOME` 冷启动 rc.1 → 本插件在宿主 `__DSH_BOOT__` 中已注册、客户端产物 HTTP 200 且含 `__ModuleLoader__.load`；`node --check` 通过。

### v1.3.6
- 修复：DSH 0.1.7 起 Remote namespace 挂载失败（strict codec 必须带 `create()` 工厂），「归档会话」取不到数据；`strictCodec()` 改为提供 `create`。
- 修复：删除会话报 `shell.run is not a function`。宿主 shell 服务在 0.1.7 把 `run(spec)` 改成 `execute(spec)` → `ShellExecution`，前台结果改由 `result()` **方法**给出（不再是属性）。现优先走 `execute()`、回退 `run()`；并补上超时/中断判定（它们以 `exitCode: null` **resolve**，旧判断看不见，会把没跑成的删除当成成功）。peer 对齐 `^0.1.7-alpha.2`。

### v1.3.5
- 新增：会话有子会话时，删除确认框给出两个选项——「仅删父会话」与「连同 N 个子会话一起删除」。级联删除整棵子会话树（叶子优先，父会话最后），仍在运行的子会话及其下级会跳过并在结果里说明。
- 安全：级联与单删共用同一套路径校验（目录名必须等于会话 ID、必须含规范的世代文件名）；任一目录删除失败或删除后仍存在都会中止，不会留下半删的持久记录。

### v1.3.4
- 新增：卡片上显示「会话 ID」，删除确认框里再显示一次；标题、工作区目录名、会话 ID、界面显示的标题，输入任意一个都能通过确认。
- 变更：有子会话不再直接拒绝。第一次删除会返回子会话数量并要求二次确认；确认后只删除父会话，子会话的日志独立，会保留（仅失去父会话关联）——此前这条路径是死结，因为该页面只能看到归档会话，而子会话通常没有归档、也没有别的删除入口。

### v1.3.3
- 修复：删除确认不再因为「读不到持久化标题」而死锁。部分归档会话是旧格式（v0）日志，当前 DSH 拒绝迁移读取，宿主读标题时会直接抛 `SessionFormatUnsupportedError`，旧代码把它当成不可恢复的错误（重试永远不会成功）。现在读不到标题就退回到「工作区目录名 / 会话 ID / 界面显示的那串标题」，接受其中任意一个。
- 变更：界面把显示的标题一起发给宿主，所以「复制界面上的标题」一定能通过确认；确认失败时提示里会列出所有可输入的值。

### v1.3.2
- 适配 DSH 0.1.5-rc.2：`SessionPersistence.listSnapshots()` 已从接口中移除，改用 `list()` / `stat()`，消息数恢复按 revision 缓存；永久删除改用公开的 `resolveCurrentLog(id)`，并接受带格式版本号的文件名（`session.v3.jsonl.zstd`）——此前输入标题后必定删除失败。
- peer 依赖对齐 `@deepseek-ai/dsh-typert-protocol ^0.1.5-rc.2`。

### v1.3.1
- 修复：回退路径下消息数永不更新（每次列举都生成唯一 revision，缓存不再被钉死）。

### v1.3.0 及更早
- **v1.3.0**：适配 DSH 0.1.2-rc.1；修复删除确认面板报错、确认门死锁、fork 继承的消息被多算。
- **v1.2.1**：删除命令按平台分支（非 Windows 也能删）；恢复后侧边栏立即刷新；确认失败时回显期望标题。
- **v1.2.0**：删除时拦截运行中的会话与子会话；删除前做路径校验、删除后做持久化验证。
- **v1.1.0**：消息数改为后台统计并按日志 revision 缓存。
- **v1.0.0**：初版（列表 / 预览 / 恢复 / 删除）。

## License

[MITNC-1.0](LICENSE)
