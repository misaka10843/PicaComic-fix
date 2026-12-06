# Android 源修复记录（2026-12-05）

## 上游 PR 检查

基线：`f656aa86`，与检查时的 `upstream/master` 一致。审查了当前全部 4 个开放 PR。

| PR | 处理 | 原因 |
| --- | --- | --- |
| [#92](https://github.com/ccbkv/PicaComic/pull/92) | 按当前代码适配吸收部分修复 | 修复 EH 反序列化将所有标签写入字面量 `key`；收藏去重加入兼容的源类型；删除封面增加异常处理，并只删除本地缓存，避免为了删除而下载。整包存在把 `createState()` 改成 getter 的编译错误；数据库实现也已与当前快照/后台数据库架构不同。 |
| [#115](https://github.com/ccbkv/PicaComic/pull/115) | 吸收仍适用的下载页工具栏条件 | 标签/分类搜索时也隐藏普通排序与下载管理按钮。另一个旧位置已与当前代码不同；本地添加页的按钮删除不属于本次必要修复。 |
| [#118](https://github.com/ccbkv/PicaComic/pull/118) | 暂不合入 | PR 使用设置编号 105 保存列数，本分支已用于 Codeberg 开关；需要迁移和导航验收，不能直接合并。 |
| [#125](https://github.com/ccbkv/PicaComic/pull/125) | 暂不合入 | 同步涉及数据安全。预合并失败后继续普通上传，再清理远端备份，可能覆盖尚未成功合并的数据；数据库合并会吞掉异常并返回部分变化计数，且整体无事务。需要独立修复和多设备故障测试。 |

没有执行整包 merge/cherry-pick、提交或推送。

## 日志中的 500

提供的日志在 13:45:05 记录了 `www.cdnutc.cc` 的 `/promote`、`/daily` 返回 HTTP 500，响应为 HTML，并经过 Cloudflare。只能据此确认服务器链路返回错误；日志没有响应正文或源站堆栈，无法确认源站内部原因，也不能证明 Android 客户端本身制造了 500。

同期另有两类独立问题：GitHub Raw 更新索引连接被重置；图片 CDN 连接被重置。`Invalid Data` 没有记录足够的 URL/正文信息，不能直接与 500 归为同一根因。

实际启用的是外置 `jm.js`，旧内置 Dart JM 源已被禁用。外置脚本异步初始化可能晚于列表请求；域名刷新失败还会丢弃原配置并使用内置域名。本次修复等待初始化、持久化成功域名、发布地址回退，并在刷新失败时保留上次配置。启用自动选择后，GET 遇到连接故障、5xx 或无效数据会尝试其他 API；401 不会盲目跨域重试，POST 不会自动重放。

另外，启动路径此前仍无条件初始化旧内置 JM 客户端，并可能使用与脚本共享的账户数据登录。现在只在内置 JM 源实际启用时初始化它，避免外置源同时触发旧实现。

## 生效与使用

应用为官方 `ccbkv/pica_configs` 的 `jm.js` **2.0.0** 加载随包维护的修复版 `assets/comic_sources/jm.js`。保留原脚本文件、账户和设置；不会新增一个源，也不会修改远端仓库。其他版本和其他来源的脚本保持原逻辑。以后官方版本变化时需要重新核对兼容补丁。

在「设置 → 漫画源 → 禁漫天堂」：

- 「启动时更新 API 域名」沿用原设置，默认开启。
- 开启「自动选择最快分流（API 和图片）」后，启动时分别测速并选择；默认关闭，以保留原手动选择偏好。打开开关会立即测速。
- 「测速并选择最快分流」可手动执行，结果页显示每个域名的耗时/不可用状态与当前使用域名。
- 「查看分流延迟与当前域名」显示最近结果及时间。API 测量有效加密响应耗时，图片测量固定测试封面下载耗时，代表当前网络下的请求表现，不是 ICMP ping，也不保证所有图片的吞吐排名相同。所有分流失败会结束并保留原配置。
- 「补全列表标签」默认开启。列表原有标签直接保留；缺失时查询详情，单次列表最多 4 个并发，内存缓存一小时、最多 2000 项，因此第一次加载较慢。可关闭以减少请求。
- 列表、搜索、分类、收藏和相关推荐均提供具体标签。长按漫画后选择实际标签进行屏蔽，例如 `tag:AI繪圖`。现有屏蔽规则精确匹配标签，注意简繁体和大小写。详情请求失败时保留漫画并记录日志，此时无法保证缺失的标签参与屏蔽。

## 验证

- `node --check assets/comic_sources/jm.js` 通过。
- `node --test test/jm_source_test.cjs`：14 项通过，覆盖标签解析/补全/缓存/失败、启动竞态、域名回退、500 切换、401、POST 不重放、图片响应验证、全分流失败、超时、手动覆盖和图片配置失败时继续加载列表。
- 对涉及的 Dart 文件执行 `dart analyze`：没有 error，存在 38 条 warning/info；非零退出码来自 warning。
- 补充检查 `lib/init.dart`：没有 error/warning，1 条已有导入依赖声明 info。
- `git diff --check` 通过。
- 额外执行已有的 `flutter test --no-pub test/nhentai_tag_search_equivalence_test.dart`：两项外网集成测试均在连接 nhentai 时超时失败，未得到在线接口等价性的验证。
- 本机 Flutter 3.50.2 / Dart 3.14.2；Android SDK 未配置，不能完成 APK 构建或真机验收。`flutter pub get` 已完成依赖解析/下载，但插件符号链接步骤被 Windows 权限阻止；生成的锁文件和分析配置变更已撤回，避免夹带依赖升级。

真机仍需验收：冷启动域名更新、自动测速、手动切换、实际图片阅读、登录态跨域恢复、标签屏蔽与断网失败反馈。

## Android 构建环境补充

后续本地构建已接入 `D:\PL\android-sdk`，补齐并校验 NDK 28.0.13004108、API 36 和 CMake 3.22.1。当前 Flutter 3.50.2 的校验要求 Gradle 9.3.1、AGP 9.1.1、Kotlin 2.4.10，因此构建配置已同步升级，旧 BuildConfig 全局选项改为模块配置。

WebView 依赖的固定版本需要 AGP 9 ProGuard 配置适配，补充脚本保存在 `android/plugin_overrides/`，通过额外构建文件加载，保留依赖原始构建文件和源码。其他插件统一构建工具版本、NDK 28.0 和 compileSdk 36。

本地已经进入 Java/Kotlin 编译，但未得到 APK。失败证据包括：C/D 盘跨盘导致 Kotlin 增量缓存无法使用相对路径，以及本机 WebView Pub 缓存缺少若干 Git 版本中存在的 Java 文件。禁用 Kotlin 增量编译以规避跨盘问题；Linux CI 将重新获取固定版本依赖。没有完成真机验收，也不能将本地编译尝试记为构建成功。

## Release 启动闪退修复（2026-12-06）

在 MuMu（Android 15 / API 35，x86_64）安装原本地 release APK，复现进程在 Flutter 界面出现前退出。`AndroidRuntime` 报错链为 `InitializationProvider → WorkManagerInitializer → Failed to create an instance of class androidx.work.impl.WorkDatabase.canonicalName`。

原构建的 R8 `usage.txt` 明确列出 `androidx.work.impl.WorkDatabase_Impl` 的 `public void <init>()` 被删除。Room 通过反射实例化生成的数据库类，构造函数被裁剪导致启动失败。在 `android/app/proguard-rules.pro` 精确保留该类及其公开无参构造函数，并在 release 构建中加载规则。

验证结果：

- 重新执行 `flutter build apk --release --no-pub` 成功，保留 release 裁剪。
- 新 mapping 中存在 `WorkDatabase_Impl.<init>()`。
- 安装修复 APK 后正常完成首次引导、进入主页。
- 处理首次通知授权弹窗后，连续三次强制停止再启动，PID 分别为 3630、3756、3883；各观察 5 秒，进程存活且对应 crash buffer 为空，最终前台为 `MainActivity`。
- 原始复现日志、冷启动记录及截图保存在忽略的 `build/diagnostics/` 下；此结果属于 MuMu 验证，不代表 ARM 真机完整功能验收。

当次启动修复构建的 SHA-256：`A41025E31FEF53ACA14164A45B7A9508DF009097DE553842100C20D9E9F5AC19`。后续构建会更新同一 APK 输出路径。

## API 域名更新立即失败修复（2026-12-06）

MuMu 复现“更新 API 域名”约一秒内弹出失败。应用日志显示两个发布地址都进入 `Network.get`，但 Dio 的 Cookie 拦截器在发出请求前初始化 SQLite 失败：`libsqlite3.so` 无法加载。旧 APK 的 ARM64、ARMv7 和 x86_64 三个架构均没有此原生库。

原因是 `sqlite3_flutter_libs: any` 解析到了 `0.6.0+eol`，该版本已移除原生库打包功能，而项目仍使用 `sqlite3 2.1.0`。固定到 `sqlite3_flutter_libs 0.5.42`，并同步锁文件。参见[包的发布说明](https://pub.dev/packages/sqlite3_flutter_libs/changelog)。

域名更新弹窗增加获取来源、耗时和失败阶段；失败会展示每个发布地址的 HTTP、连接或解密/解析原因。域名应用成功后，图片 `/setting` 请求失败单独提示“API 域名已更新，图片分流刷新失败”，保留已更新的域名。

验证：

- 本地 release 构建成功，三个架构都包含 `libsqlite3.so`。
- MuMu 启动自动获取成功，返回四个域名，日志耗时 1232 ms。
- 手动更新弹窗显示“更新成功”，返回四个域名，耗时 357 ms；截图及日志位于 `build/diagnostics/mumu-domain-success.png`、`mumu-domain-fixed-app-log.txt`。
- 新增请求失败和无效域名列表的诊断测试、图片接口失败不撤销域名更新的测试；17 项脚本测试通过。
- Action 增加脚本测试与 APK 原生库检查：对每个包含 `libflutter.so` 的架构确认同时包含 `libsqlite3.so`。尚未在远端执行新增步骤。

实际观察到 `www.cdnutc.club/setting` 仍可能返回 HTTP 500；这属于获取域名之后的分流接口错误，未据此宣称所有 API 分流均健康。

最终 APK 再次安装验证：自动获取耗时 870 ms、手动获取耗时 179 ms，均返回四个域名；最终截图为 `build/diagnostics/mumu-domain-final-success.png`。最终 APK 的 SHA-256：`55973DBE1F60C433E2A94AD928F9037D058BC89EC45C4560648BE8064611A4DD`。
# JM 网页列表标签（2026-12-06）

分类、排行榜和搜索改为读取 JM 网页列表，直接解析每张卡片的 `.tags a`，不再为标签逐本请求 `/album`。网页域名从 `https://jmcomicgo.org` 发布页获取，缓存 24 小时，优先使用上次成功的分流；失败时尝试其他分流并刷新一次发布页。源设置中可填写网页域名覆盖自动选择。

所有 API 列表（包括首页推荐、收藏、每周必看和相关推荐）也已取消详情补查，旧的 `completeListTags` 配置不再生效。这些列表仅使用接口自身返回的标签或一小时内的已有缓存；接口缺少标签时不能保证标签屏蔽完整。详情、账号和阅读仍使用原 API。网页验证页或结构变化会显示错误，不回退到逐本补查。

验证：20 项 Node 测试通过，覆盖 80 张卡片单次请求、标签与 HTML 实体、排序与关键词编码、分页、发布页缓存、镜像切换，以及旧配置不会请求详情。已保存的真实分类和搜索 HTML 均解析出 80 张带标签的卡片（其中 AI 标签分别为 21、68 张）。

MuMu Android 15 实测：release APK 可正常冷启动，搜索 AI 返回 80 张卡片，JS 日志确认网页列表解析成功，UI 层可读到 AI绘图、AI繪圖 标签。当前 API 图片分流偶发 Connection reset，封面仍可能失败，未将其混淆为列表标签加载失败。Cosplay、3D、禁漫漢化組入口使用网页关键词搜索；首页推荐的数字分类标识继续使用 API，避免将其误当成网页分类路径。
