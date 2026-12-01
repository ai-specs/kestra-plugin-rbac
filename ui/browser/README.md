# 插件独立 Chromium 页面门

此门测试本仓实际生产构建 `entry.js` 的 `mount()`，由真实 `App.vue` 打开
`EditorDrawer.vue`，使用固定发布镜像提取的 SDK 和 npm lock 固定的原生组件。
测试参照只额外装载同一发布包的原生 `KsDrawer`。不替换组件、DOM 测量、事件、
样式或 clipboard；复制失败由 Chromium 原生权限拒绝触发。

测试页显式标识 in-memory management API / SDK context transport。它不实现生产
认证、授权或持久化。正常、空数据、加载、异常、拒绝和重新认证是页面呈现输入；
生产 CRUD、CSRF、权限、副作用和跨仓流程由部署仓验收。通用认证页面归宿主。
此门不启动宿主服务、PG 或 Compose，不读取相邻仓源码。

运行（需已通过 prepare-host 提取正式固定镜像，Node 24 / Python 3 / JDK 25）：

```sh
./gradlew check --console=plain
cd ui
npm ci --ignore-scripts
npx --no-install playwright install chromium
npm run test:browser
node browser/check-report.mjs
```

CI 安装 Chromium 时使用 `--with-deps`。Playwright 及浏览器 revision 由
`@playwright/test` 精确版本与 lock 固定。server 只监听 127.0.0.1:4179，归
Playwright webServer 管理并在执行结束关闭；不复用外部 server。

矩阵定义唯一入口为 `matrix.mjs`：4 主题（light/dark/dark-2/system）×
2 语言（en/zh_CN）× 3 宽度（1280/768/390）× 41 行为 = **984**。
每个 ID 为 `plugin-ui/{theme}/{locale}/{width}/{behavior}`，顺序为 theme、locale、
width、behavior 的嵌套展开。其他 11 语言沿用公开 SDK 的 key、非空与占位完整性门。
`system` 由 transport 按原生 matchMedia 解析为 SDK 接受的主题，不新增偏好存储。

四类抽屉覆盖实际计算样式、header SVG、body/footer 边距、保存按钮与图标、
表单关联、键盘焦点循环、Esc/关闭/重开、草稿拒绝导航、实际浏览器 history、
有暴露区域时的原生 backdrop、最大化、保存期间加载与重复提交锁。
窄屏抽屉占满屏幕时没有可点击 backdrop，使用其可见关闭按钮验证相同草稿保护。
其他行为覆盖卡片计数间隔与纵向标题、列表与权限摘要展开、原生筛选 popup 几何、
内部按钮/重开/滚动、正常/空/加载/错误重试/拒绝/重新认证、编辑保存、inline discard、
原生 clipboard 拒绝后重试，以及主题切换、系统偏好和刷新。

正式 artifact 名称仍为 `kestra-rbac-authorizer`，入口：

- `.evidence/ui-browser/report.json`：逐项状态、计数、输入、最终输入与 runner errors。
- `.evidence/ui-browser/manifest.json`：精确 984 行对象及 ID 顺序。
- `.evidence/ui-browser/inputs.json`：运行开始 provenance 及逐文件 hash。
- `.evidence/ui-browser/jar-bundle.json`：真实 jar 和受测生产 bundle 的逐文件一致检查。
- `.evidence/ui-browser/html/index.html`：人工审阅报告。
- `.evidence/ui-browser/results/`、`attachments/`：失败截图、trace、样式对照与呈现截图。

`report.json` schemaVersion=1、gate=`plugin-ui-chromium`。
`inputs` 和 `finalInputs` 的以下七字段均为字符串：
`image`（完整 GHCR digest 引用）、`sourceCommit`（40 位 git HEAD），以及
`hostExecutableSha256/sourceSha256/lockSha256/bundleSha256/sdkSha256`（64 位小写 hex）。
所有聚合使用相对路径升序，行内容为 `path + NUL + fileSha256`，用 LF 连接且无尾 LF，
再取 SHA-256；source 路径相对 `ui/src/`，SDK 相对 `.integration/ui-sdk/`，
bundle 相对 jar 中 `ui-extensions/rbac/`（排除 `manifest.json`）。
源码未提交时 HEAD 仍为原提交，必须同时消费 sourceSha256，不能把本地结果当已发布结果。

每行含 `id/theme/locale/width/behavior/status/durationMs/errors/attachments`。
status 仅 `passed/failed/notRun/skipped`，summary 含
`planned/executed/passed/failed/notRun/skipped`；executed=passed+failed。
仅全部 984 通过、无 runner errors、开始和结束输入相同才可 gatePassed=true。
筛选单项执行仅供排查，其余明确 notRun，不能通过正式门。
未知 console warning/error、page error、request failure、HTTP >=400 均使对应项失败；
内存 transport 的拒绝状态不会生成真实 HTTP 失败或被网络 allowlist 忽略。

root 应消费匹配正式源码提交的成功发布 artifact，核对 manifest 完整顺序、全部
984 行 passed、summary 精确计数、errors=[]、七个输入与 finalInputs 全等，
并自行从正式 jar 重新计算 bundleSha256。HTML、SDK 自测或 Happy DOM 不替代此报告。
本地报告不证明发布、宿主装载或生产授权通过。

默认项导航增加五类行为，各自运行完整主题、语言和宽度矩阵：应用/scope 默认详情
连续性及 query 保留、导航拒绝清敏、身份变化清敏、快速导航与迟到响应隔离。静态
transport 可以暂停一次规范导航和指定读取；测试仍点击原生 tab，装载生产 bundle，
使用真实 MutationObserver、requestAnimationFrame、计算样式和几何检查详情连续可见。
能力变化后立即清除旧详情，拒绝显示换号入口。快速导航验证宿主已接受路径与内容一致，
慢旧响应释放后不得覆盖新 scope 页面。此门不证明生产身份或数据库授权通过。
正式门使用 `.work/plugin-browser`，不复用外部 server。旧实现重放输入和报告单独保留，
不得把旧输入或诊断配置作为正式门输入。

连续 tab 导航另覆盖同路径 context 更新：transport 按宿主行为为每个 context 创建
新的 request 函数，在预取 capabilities 期间刷新 context，再连续切换 scope 和应用三轮。
每次只接受一次最终详情路径导航，核对原生选中状态、详情及零写请求；不把函数引用变化
当作身份变化。插件仍检查 signal、tenant、API 和来源路径，并通过最新 request 复核
issuer、subject 和实际管理能力。组件负例另验证身份、权限及生命周期变化拒绝旧导航。
完整预取最多尝试三轮；任一读取遇到 request 更新时，丢弃该轮数据并从新 request
重新读取能力、组和列表，再复核能力。三轮均遇到更新时显示异常且不导航，不得无限请求。
相同行为包含此持续更新负例，核对请求次数和原选中 tab。
每轮固定使用该轮 context 的 request；迟到结果和错误先核对轮次与 request 归属。
旧 transport 的 403/503 不作为新 transport 的授权结论；新 transport 的拒绝仍清敏并阻止导航。
连续 tab 行为同时执行这两组相反状态，真实浏览器检查旧错误后一次最终导航，以及新 403 后详情清除和零导航。

## 0384：精确 popup 实例回归

旧正式 SDK 存在已接收的 popup reference 归属缺陷：完成原生进入后，
再次点击桌面筛选 trigger 会在 SDK mouseup outside 关闭后被原生 click 重开。
旧输入下 `1280/filter-popup-buttons-reopen-scroll` 必须保持失败，不得标为 skip、
使用 expected-failure、换关闭按钮、放宽断言或靠过渡尚未完成取得绿灯。
该失败报告不能作为发布成功或 root 的 720 成功输入。

桌面筛选通过 trigger 的 `aria-describedby` 定位唯一 popup id，检查它处于
插件自己的 portal 且包含原生 `.filters-panel`；同一 id 贯穿关闭和重开，
不再用泛 `.kel-popover:visible` 的最后一个匹配项代表它。
下一步动作前，轮询该实例原生 enter/leave class 消失、原生动画结束，
不使用固定 sleep、不提高 timeout。滚轮后验证真实文档 scrollY 改变，
关闭后仍断言此精确实例隐藏和 trigger 解除关联，然后才允许再次打开。
每项附加 `filter-owned-instance-states`，包含 id、关联、过渡、动画、
滚动及几何快照，可区分误选、关闭后重开和真正关闭。

旧正式 SDK 的 16/16 稳定红例及失败 CI 证据保留在本仓
`.work/layer-plugin-publish-20261031-223634-dioctspf/`，不覆盖或改写为成功。
当前消费已完成发布的宿主 CI `41224044004` 对应固定镜像（见本仓
`host-contract.properties`），通过 `prepare-host.sh` 提取正式 SDK 后执行完整 720 项。
本轮本地证据使用 `.work/plugin-final-ui-20261101/`；本地通过仍不表示插件 CI 或发布通过。

命名空间新增三类具名行为：namespace-positive-complement-roundtrip、
namespace-invalid-no-write、namespace-legacy-domain。覆盖正负精确/子树范围说明、
非法输入无写请求、补集动作/IDs保存读回及旧管理域无数据授权说明，共72项。
中英真实矩阵；其余11语言新增文案为英文回退，只做key/非空/插值完整性检查。
