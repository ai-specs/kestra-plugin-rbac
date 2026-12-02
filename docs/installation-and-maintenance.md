# 安装前置与目录维护

本文维护插件自己的配置、首次初始化与显式迁移契约。它不提供 Compose 部署流程；
容器、凭据配置和恢复窗口由[部署仓](https://github.com/ai-specs/kestra-monorepo)负责。
所有命令只使用匹配的正式宿主 executable 与正式插件 jar；本地编译路径用于开发复验，
生产维护须替换为已下载核对的正式文件路径。不得为部署重新编译宿主。

正式使用要求：选择已通过宿主完整发布门的固定镜像，独立插件 CI/产物发布通过，并完成
部署仓 Compose 验收。公开契约的正式输入由 host-contract.properties 和提取 provenance
确定；不能仅根据本文、源码或单元测试启用生产管理功能。

```yaml
kestra:
  rbac:
    enabled: true
    typed:
      enabled: true
    evaluation:
      enabled: true
    management:
      enabled: true
    application-groups:
      enabled: true
    policy-source: database
```

该片段须合并到宿主已发布 README 的完整 OIDC/PostgreSQL 配置，不替代 issuer、client、
audience、回调、静态资源和首次安装要求。数据库是唯一运行策略来源。必须移除旧 roles、
subjects、role-mapping、instance-admin-roles 和 management-admin-subjects；它们不能提供
普通或管理员权限。无有效应用组 scope 的账号零授权，旧 roles claim 也不补授权。

应用组、scope、应用支持登记、用户 scope 授予和应用权限声明由插件自己的数据库与
`/ui/main/extensions/rbac` 管理页面维护。scope 使用不可改的 `key`、可改的名称 `name`
与 `description`。应用支持范围与用户授予求交，决定用户在该应用可获得的 scope。
应用支持集由全部权限的 scopeKeys 并集推导，不提供独立写入口，不保留插件 approved。
当前配置 Kestra client 的同一权限实体是实际 typed 策略唯一来源；外部 details 仅是纯文本
说明，不授予本实例资源权限。enabled 只控制 Kestra 执行，不改变支持集。有效支持或
用户授予变化推进组 epoch；纯 name/description/details 不推进，真实 grants 变化只更新
策略版本。新评估读取同连接当前快照，固定评估快照最长60秒后失败关闭，不无限复用旧允许。

IDENTITY、LOCAL_POLICY 和 BUSINESS_INSTANCE 是机器契约的三个独立管理域，READ 与
MANAGE 不互含。用户界面分别称用户及应用组管理、Kestra 实际权限；BUSINESS_INSTANCE 仅保留旧记录读取与编辑，不授予任何普通数据权限。
LOCAL_POLICY 的空 `applicationGroupIds` 只指所属应用组，非空集合精确列出目标组。
BUSINESS_INSTANCE 不授予另外两个管理域。新增账号不自动授予任何 scope。

应用组入口是卡片。点击卡片先进入只读详情，显式点击编辑后修改。scope、应用支持和
用户授予使用各自对象修订；创建组子对象使用组修订，创建权限用应用修订，修改权限用权限修订。
写入必须发送强 If-Match。查看与修改分开检查，保存回执不附带未经 READ 授权的策略。

宿主签发、refresh、账号/client 生命周期与插件业务写入复用正式公开协议安全锁。
业务写入在可写 READ_COMMITTED 事务中重新校验可信身份、当前对象修订、支持与授予，
并保护有效管理员；失败回滚全部写入。标准身份状态只通过正式 OidcProtocolStateV1
读取，插件不查询宿主私有表。运行时使用当前应用组快照和实际策略，故障失败关闭。普通授权消费正式 `TrustedIdentityV2.currentForAuthorization()`；只有明确目录/策略依赖不可用传播宿主 `AuthorizationUnavailableException` 并返回503，安全拒绝与未分类异常保持拒绝。V1回退及生命周期借用连接契约不变。
scope 名称和说明不授予资源权限。旧项目路径、完整恢复和旧目录代理不保留兼容入口。

组内分页带 `directoryRevision`；消费者必须核对各页同版本。账号列表使用标准账号目录
自己的分页契约。删除非内置组要求对象修订匹配且没有 scope、应用或用户授予；退役 ID
不可复用。第一个内置应用组始终不可删除。

## 新安装应用组

### 网页自动首装

已实现的流程是部署方准备正式兼容 jar 并开启 RBAC 后，在宿主 `/oidc/setup` 页面创建首个账号。
插件通过宿主 `OidcInitialAccountParticipantV1` 在借用的同一 PostgreSQL 事务内创建目录、
统一 typed 权限和首账号授予；不执行 CLI，不提供额外匿名初始化 API，不依据账号名字
授予管理员。当前 `host-contract.properties` 固定的正式镜像包含该 SPI。不得使用相邻源码、候选 executable 或临时
接口编译本插件；本插件自身 CI、jar 发布与根仓组合验收通过前，不代表能力已交付。

初始业务规则：唯一内置组 `main`，人类名称 `Kestra`；scope `admin`，人类名称
`Administrator`；仅本次可信首账号获得该 scope，UI client 是普通应用成员。初始所有
修订与授权版本为 1。单条可编辑的 `initial-administrator` 权限包含：

- `IDENTITY`、`LOCAL_POLICY` 各 `READ/MANAGE`；LOCAL_POLICY 明确仅组 `main`，不生成 BUSINESS_INSTANCE。
- `METADATA` 为 `main` tenant 的 `READ/LIST`；`MCP_SERVER` 为该 tenant 的 `READ/LIST/CREATE/UPDATE/DELETE`。
- NAMESPACE 资源 FLOW、EXECUTION、TRIGGER、NAMESPACE、KVSTORE、SECRET、NAMESPACE_FILE、LOG、METRIC、DASHBOARD、BLUEPRINT
  各声明 `company` 及子空间，动作明确为 `READ/LIST/CREATE/UPDATE/DELETE/EXECUTE/ACCESS_OUTPUTS`。
- 同一资源各另声明 `namespace:"!company.*"`，仅 `READ/LIST`、`ids:[],allIds:true`。
  它是 main 内排除 company 子树的允许域，不是全局 deny，company 正向项仍独立生效。
- AI 使用独立 `TENANT/main` 的 `READ/EXECUTE`，不通过 namespace 补集授予。
- 资源 audience 精确为当前 issuer 下 `/api/v1/main/mcp/default`；不登记外部应用，不采用通配 audience。

`EXTENSION_ROUTE` 入口能力不属于首装初始 grant。需要启用扩展入口时，管理员必须通过现有
权限表显式新增 `NAMESPACE/main` grant，动作只能是 `EXECUTE`，并填写扩展公开的 capability
ID（例如 `amis-apps`）。该授权沿用 namespace 表达式、scope 交集和撤权规则；入口授权不
授予 FLOW，普通 FLOW 授权也不反向授予入口。已有安装不会自动补授，新首装用户也不会因
首装身份获得入口能力。

`company` 是首装普通数据写范围。补集仅只读，不隐含执行、输出访问或任何写动作。
这不是永久超级权限，不根据首账号身份直接放行。其他账号不继承首账号权限；管理员可通过现有
管理页面复核并修改初始权限。已存在任意 `rbac_` 表时不允许网页首装隐式覆盖或升级。
回调不提交、不回滚、不关闭连接；宿主后续失败必须使插件写入一起回滚。

### 现有正式手动维护入口

先使用宿主正式首装流程创建初始账号和配置中的 UI client。停止业务 JVM，在同一部署的
数据库和持久卷上运行插件 CLI。命令要求 `RBAC_POLICY_JDBC_URL`、`RBAC_POLICY_JDBC_USER`、
`RBAC_POLICY_JDBC_PASSWORD` 和宿主完整 `KESTRA_CONFIGURATION`；它通过公开协议服务
核对 issuer、真实安装凭据、标准安装 ID、账号可登录性及已注册的应用。

`group-plan.json` 包含 `formatVersion:2`、`installationId`、`issuer`、`uiClientId`、
`builtInApplicationGroupId` 与一个 `applicationGroups` 项。该项包含 `applicationGroup`
（`id/displayName/description/active/revision/authorizationVersion`）、`scopes`（`key/name/description/revision`）、
`applications`（`clientId/description/audiences/permissions/revision`）及 `userGrants`
（`issuer/subject/scopeKeys/revision`）。`subject` 是成员的登录用户名（账号表 `username`
列），不是安装回执 UUID 或账号内部标识；安装校验与管理 API 都按登录用户名查询账号。
初始修订和撤权版本均为 1。UI client 是普通应用成员。
不接受 `firstPartyUi`、`projects`、旧 scope 字段或恢复快照。初始账号必须获授实际管理策略
所用的 scope。权限字段、enabled 和完整示例见 `application-groups.md` 的“初始化 CLI
输入”段落。一次事务初始化目录及全部权限，不再运行策略或声明初始化 CLI；安装计划
必须提供实际 IDENTITY 与 LOCAL_POLICY 管理 grants，不按管理员名称推断。真实登录
仍属于部署验收，离线初始化不能证明会话/撤权已通过。

```bash
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationGroupDirectoryCommand preview group-plan.json
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationGroupDirectoryCommand apply group-plan.json <reviewed-approval-hash>
```

preview 不创建表或更改数据库，输出规范计划与完整计划的 SHA-256。apply 必须提供审查过的
同一 hash，并在协议安全锁内再次核对安装状态，只允许空目录初始化。它原子保存内置组、
scope、应用内全部权限、用户授予与撤权版本；不能覆盖已安装目录。启用上述配置并启动
JVM，完成部署仓的真实 new-install 验收。


## 命名空间表达式与已有目录升级

NAMESPACE grant 的规范输入为 `company`、`company.*`、`!company` 或 `!company.*`，
含义见 [权限表达式规则](application-groups.md#权限表达式规则)。新 JSON 输出不再含 descendants；旧目录的
双字段输入在读取边界等价转换，混合 `.*` 与旧字段必须拒绝。TENANT grant 不接受表达式。
补集没有默认动作；明确配置写动作的补集也仅授权其允许范围。

列表先在每个有效 scope 内将 READ/LIST 相关域求交，再合并各 scope 的完整结果，
最后与请求域求交。namespace 包含、排除与 IDs 始终绑定在同一项。查询上限为256项、
每项包含/排除各128选择器、256 IDs、4096交集配对。超限整体拒绝，不截断或回退全域。
已有合法1000 grants目录仍可读取；是否可评估取决于相应动作的实际域复杂度。

已有目录不自动改写，不补授补集，不重跑首装。BUSINESS_INSTANCE 旧记录仍可读取、
编辑或删除，但无普通数据授权作用。管理员使用现有权限 CRUD、强 If-Match 显式维护
普通 grants，保存后读回并验证允许/拒绝。真实 grants 变更保持原策略修订与评估失效边界。
旧版本不能读取含 ! 的新目录，V1 provider 也不能消费 V2；回退必须恢复匹配备份与产物。
尚未适配的 bulk/import/backfill 等路径拒绝，不能计为支持；不以特殊管理域绕过普通权限。
当前固定正式宿主支持 NAMESPACE_FILE 受限路径的 COMPLETE_QUERY 与精确 READ：
NAMESPACE_FILE_METADATA 在 SQL 中使用 path 精确过滤，namespace/path 项保持关联，
tenant、deleted、当前/历史 revision 及其他条件继续求交，在分页和 total 前执行。
路径 ID 不解释为前缀许可；列表仍在同一 scope 内求 READ/LIST 交集，不改变插件策略。
这不授予写入或删除，也不把 Flow 运行单文件读取服务的许可扩展为文件列表。
其他未适配资源的受限 ID 查询继续失败关闭；生产列表、读取与拒绝副作用由部署仓验收。

新增 UI 文案提供中文和英文；其余11语言使用英文回退，仅检查key、非空及插值参数，
不声称翻译质量通过。生产登录、数据范围及无副作用仍由部署仓验证。

## 离线 schema2 维护与显式迁移

旧 schema2 升级使用独立 declaration-upgrade，不并入 schema1 历史迁移。维护窗口停写，
使用正式产物和同一数据库环境，先导出 sourceHash，编写完整显式映射，再 preview/apply。
映射字段、冲突规则和初始版本见 `application-groups.md` 的“schema2 declaration-upgrade
命令与显式映射”。不得从显示名或外部 details 推断 Kestra grants。

```bash
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationPermissionUpgradeCommand source
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationPermissionUpgradeCommand preview mapping.json
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationPermissionUpgradeCommand apply mapping.json <reviewed-approval-hash>
```

命令读取相同的 `RBAC_POLICY_JDBC_URL`、`RBAC_POLICY_JDBC_USER`、`RBAC_POLICY_JDBC_PASSWORD`
及完整 `KESTRA_CONFIGURATION`。旧策略/声明初始化命令不再作为新安装流程，旧表不再是
另一份运行事实源。升级后重新登录，验证真实允许/拒绝和旧凭据没有自动扩权，再结束维护窗口。
schema2 升级的真实 PostgreSQL 发布门由 `scripts/check-declaration-upgrade-tests.py .evidence/postgres/results`
检查；检查器末行 JSON 由部署仓消费，H2 报告或旧 schema1 结果不能替代。

旧ApplicationScopeDeclarationMigration不再作为生产MigrationScript bean发现，即使
功能关闭且repository=postgres也不会自动创建旧声明表。旧迁移类及其scriptId/checksum、
显式ApplicationScopeDeclarationCommand和schema2升级读取保留，不能将它们作为默认
新安装步骤。NewInstallMigrationTest对实际生产迁移集合执行feature-off、五表初始化、
feature-on及再次关闭回归；PostgreSQL发布门还独立运行原declaration-upgrade八例。

### schema1 历史迁移工具（不是 schema2 declaration-upgrade）

以下工具仅在兼容正式宿主 executable 与本插件 jar 的 classpath 使用，不是生产 HTTP
首次引导接口，也不自动创建登录账号或授予 scope。凭据必须放入环境变量或被忽略的
.env，不写入命令历史。首次初始化只允许空库；已有 schema1 必须显式审批迁移，不双读。

```bash
export RBAC_POLICY_JDBC_URL RBAC_POLICY_JDBC_USER RBAC_POLICY_JDBC_PASSWORD
export RBAC_POLICY_OPERATOR_SUBJECT
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationGroupPolicyCommand validate <schema2-policy.json>
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationGroupPolicyCommand preview-migration \
  <schema2-policy.json> <role-decisions.json> <new-review.json>
java -cp '.integration/host-webserver.jar:build/libs/kestra-rbac-authorizer.jar' \
  io.kestra.extensions.rbac.store.ApplicationGroupPolicyCommand migrate \
  <schema2-policy.json> <review.json> <explicitly-approved-review-sha256>
```

role-decisions 必须逐旧角色明确 MAP 或 DROP、目标项目/scope 与原因；每个目标 scope 必须
存在。review 保留旧角色、subjects、roleMapping、完整旧/新 grants 和定义增减，标记旧
跨角色 READ/LIST 组合的不等价。操作者必须审查并显式批准完整报告 SHA-256；执行再次锁定
源 revision、源规范 hash、批准目标与操作者，任何变化拒绝，不覆写旧快照。
旧 PolicyImportCommand 的 schema1 initialize 已拒绝，schema1 validator 只用于离线源解析。
历史 examples/management-policy.json 是 schema1 调查输入，不得当成新运行策略初始化。

离线审批仅批准本地存储变换，不证明真实授予、管理员登录或撤权已经发生。旧部署 subject
管理员旁路来自配置，不在旧 JSON 中，必须单列其来源配置 hash、明确移除项、批准的新
scope、完整管理域/动作、client/audience、身份端实际授予及管理员重新登录证据。不得根据
旧 admin 名称推导 IDENTITY、LOCAL_POLICY 或 BUSINESS_INSTANCE，不得用警告代替撤权。

维护窗口必须备份本地策略、身份目录与安装凭据，停止旧写入口，执行已批准身份授予，
移除部署旁路并切换正式产物。必须真实验证旧 cookie、code、access/refresh/UI/IdP/MCP
凭据失效、新管理员可达、普通账号前后允许/拒绝矩阵和完整恢复。只重启 JVM 不证明撤权。
部分成功必须保持拒绝并记录实际状态；回退须恢复匹配的备份、身份授予与旧产物，不能只换 jar。
