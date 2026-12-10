# 独立构建与验证

本文是持续构建契约，不是某个提交的通过记录。正式输入由
[host-contract.properties](../host-contract.properties) 固定；部署组合由根仓选择。

## 编译插件 jar

前置：Docker CLI/daemon、JDK 25、Node.js 24（含 npm）、Python 3，以及读取正式
GHCR 宿主镜像的权限。先配置具备 `read:packages` 访问权的登录身份，再在本仓目录执行：

```bash
./scripts/prepare-host.sh
./gradlew clean check --console=plain
```

`prepare-host.sh` 拉取固定 digest 镜像，创建但不启动容器，提取 `/app/kestra`，
核对公开协议与类型并保存被忽略的编译输入和 provenance。可以重复运行；不克隆宿主、
不读取相邻源码、不应用 patch，也不构建 overlay 镜像。

宿主 jar 只用作编译与测试依赖，不打入插件 jar。单元测试仅在临时宿主副本移除 bean
索引，以隔离检查插件发现；真实装载由部署仓验证。CI 使用相同提取与构建命令。
宿主包的 Manage Actions access 必须授予本仓 Read；CI 使用自身 GITHUB_TOKEN 和
`packages: read`，该声明本身不自动授予另一个私有包的访问权。

构建同时执行独立前端的 `npm ci --ignore-scripts`、翻译完整性检查、ESM 与 CSS 构建及
管理资源清单生成。Java jar 包含插件自有前端资源，不包含宿主源码或框架 Java 类。
前端框架来自固定 npm 依赖；UI SDK 从同一个已发布宿主镜像的 executable 提取，写入
被忽略的 `.integration/ui-sdk`。SDK 缺失时构建失败，不从相邻仓补文件。

原生Element Plus文案通过公开locale模块消费正式context.locale，使用SDK相同的
13语言、pt-BR/zh-CN别名与en回退。根ElConfigProvider随宿主locale更新，使Select
空态、无匹配与加载文案和业务vue-i18n同语言；分页复用相同解析函数。没有复制
宿主私有翻译。真实组件可见文案、主题和 Esc 栈行为由本仓独立 Chromium 矩阵验证；
root 验证生产装载、登录、持久化、授权与跨仓流程。

抽屉消费同一公开组件包的 `KsDrawer` 默认标题栏、最大化/关闭 SVG、body
内边距和 footer slot；字段使用 `KsForm/KsFormItem` 的 `ks-horizontal` 布局。保存时隐藏
原生关闭按钮，关闭入口仍执行保存/草稿检查，并禁止编辑、取消与重复提交。原生最大化
仅切换呈现，保存期间仍可切换，不改变字段、不提交也不导航；不替换全局按钮、不派生
或转接抽屉 setup。关闭时保留本轮原生组件与公开 SDK 注册，直到原生 `closed` 事件后
才卸载并恢复焦点，避免迟到的原生 focus-trap 释放把焦点送回 document BODY。
重新打开使用独立组件周期复位最大化；旧周期的 closed 回调不能关闭新周期。
卡片计数在插件自有 wrapper 使用 `--ks-spacing-1` 显式分隔数量与
名称，不覆盖全局按钮样式。Happy DOM 组件测试不证明主题、窄屏或贴底几何通过，相关呈现由本仓独立 Chromium 门验证。
保存按钮通过公开 `icon` 属性取得原生图标 wrapper 与文案间距；卡片标题、显示名和
内置标记在插件自有纵向 wrapper 排列，不改原生按钮的全局 slot 样式。
上述实现必须随所选提交通过独立 Chromium CI，旧报告不能替代当前源码检查。

## 插件独立真实浏览器门

本仓独立承接管理页面视觉和交互矩阵：真实 Chromium 装载本仓生产 UI bundle，
消费固定发布镜像的公开 SDK 与 lock 固定原生组件。四主题 × en/zh_CN ×
1280/768/390 × 41 具名行为共 984 项；其他 11 语言继续执行公开翻译完整性检查。
运行 `cd ui && npm run test:browser`，随后执行 `node browser/check-report.mjs`。
先执行上方独立构建并安装固定 Chromium；完整命令及报告 schema 见
[浏览器门契约](../ui/browser/README.md)。

正式 `kestra-rbac-authorizer` artifact 纳入 `.evidence/ui-browser/report.json`、
`manifest.json`、输入 provenance、jar/bundle 一致报告、HTML、失败 trace 和截图。
未执行项明确为 notRun，不计通过。此门的内存管理 transport 仅用于页面呈现和交互；
真实生产 CRUD、权限、拒绝副作用与认证流程仍由部署仓验证，不运行主题与几何矩阵。
本地报告不表示 CI 或发布通过，Java 与 PostgreSQL 发布门保持独立执行。


## PostgreSQL 发布门

账号生命周期另设必需PostgreSQL发布门；H2默认test不执行该suite，也不将其计为跳过。
CI必须在公开测试数据库执行以下独立入口，并保留失败报告：

```bash
RBAC_STORE_TEST_JDBC=jdbc:postgresql://localhost:5432/postgres \
  ./gradlew lifecyclePostgresTest --console=plain
python3 scripts/check-lifecycle-tests.py build/test-results/lifecyclePostgresTest
```

suite为`io.kestra.extensions.rbac.applicationgroup.AccountLifecyclePostgresTest`，6个具名用例。
真实插件目录、统一权限投影、身份复查、最后管理员检查与清理都在同一PG连接执行；
标准账号、可信身份与参与者调度来自固定正式镜像，生产插件适配器/参与者实际接线。
同任务另执行PublishedManagementPostgresTest的15项真实管理集成，包含身份目录的
缺组404、零授权403和真实创建/更新/删除事务回归。
自动首装另有 `InitialApplicationGroupPostgresTest` 的6项具名用例：借用连接回滚后
全部表消失并可重试、当前五张表与内置组保护、重复初始化零变更、部分旧存储拒绝、
并发仅一次成功、仅首账号获得可编辑 typed scope。它与原生命周期门一起运行，使用
同一正式宿主 provenance，不能用H2或纯默认计划测试替代。
普通授权 PostgreSQL 组还验证安全写事务持锁期间的身份和策略读取、撤权提交后的新读取、
只读快照不能执行目录写入，以及授权依赖故障的状态和副作用。该组使用签名测试身份，
不替代根仓生产登录和组合验收。
Controller互删/互停用检查一个成功及一个明确安全拒绝/冲突，不接受任意RuntimeException。
SQL和投影依赖故障保持503并验证无副作用。检查器核对两个suite的精确名称集合、PostgreSQL及hostImage/executable hash；摘要gatePassed仅
表示此门通过，不表示整仓可发布。正式HTTP/CSRF、插件浏览器及Compose仍须独立验收。
CI证据入口为`.evidence/lifecycle/results/TEST-io.kestra.extensions.rbac.applicationgroup.AccountLifecyclePostgresTest.xml`
及`.evidence/lifecycle/summary.json`；根仓T6必须核对具名用例、实际PostgreSQL和最终提交。


## 历史验证入口

历史提交与测试范围见 [验证记录](validation.md)。最终提交的独立 CI、发布和部署组合
必须分别核对，不能用本地测试或旧报告代替。
