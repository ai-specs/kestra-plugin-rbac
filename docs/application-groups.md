# 应用组与 Kestra 权限契约

本文维护当前源码实现的持续业务契约。具体版本是否通过独立 CI、发布与生产组合验收，
必须核对对应正式产物；本文不以历史日期判断当前发布状态。宿主输入以
[host-contract.properties](../host-contract.properties) 和实际 host provenance 为准。
历史方案、候选进度与旧责任裁决见 [应用组演进记录](archive/application-groups-history.md)。

## 权限表达式规则

首装 admin 必须通过可编辑的普通权限明细获得以下能力：查看全部命名空间的 Flow、KV
等业务资源；在 `company` 及子空间创建、修改业务资源；不得在该范围之外创建、修改。
不得按首账号身份放行。后续账号不继承首账号权限。

维护者偏好明确的补集表达，而非在管理域中封装数据范围。统一采用 `!company.*` 表达 main tenant 内除 `company` 及子空间以外的命名空间。
它是允许域表达式，不是全局 deny：对 company 的另一条正向 grant 仍独立生效。
`company2` 不属于 `company` 子树；新增命名空间自动按表达式判断，不在保存时枚举。
持久化语法、规范化及公开 DTO 已统一为下述输入。界面以明确文案说明子树，
不接受 `!company.`，不把感叹号传入宿主结构化域契约。

2026-11-24 维护者确认统一表达式：`company` 精确包含，`company.*` 包含自身及所有后代，
`!company` 仅排除精确名称，`!company.*` 排除整个子树。页面、API、持久化与授权执行
使用同一语义；本节是持久化、DTO 与运行时共用的表达式规则。
新JSON只使用namespace表达式，不再输出descendants；旧双字段仅在读取边界等价转换。
末尾孤立点不合法，`.*` 只允许在末尾，混合新子树后缀与旧descendants字段必须拒绝。
列表例子：`main · !company.* · FLOW · READ / LIST · *`。
补集在悬停或键盘聚焦时解释，不在明细中常驻自然语言前缀。
同一权限key内的明细在展示层尽量合并：只有范围及其他维度相同时，才对资源、动作或ID
其中一个维度取并集。不得把不同资源/动作/ID之间的关联展平为更大的笛卡尔积。
合并资源前缀时，后续动作集合与ID范围必须完全相同；例如
`FLOW · READ · *` 与 `EXECUTION · LIST · *` 不得合并成
`FLOW / EXECUTION · READ / LIST · *`。
未合并的多条grant始终是合法输入；不自动改写存储、编辑表单或API载荷。
正向 `company` 精确匹配，`company.*` 匹配自身及后代。裸 `!`、多重感叹号、空名称、非法通配符、
非 main tenant 及非法点分隔必须拒绝。补集仅适用于 NAMESPACE 资源，TENANT 的
METADATA/MCP_SERVER/AI 仍使用各自明确声明，不接受 namespace 表达式。

补集与正向 grant 使用相同动作规则。首装补集只授 READ/LIST，不隐含执行、输出访问、
修改或删除。其他管理员若明确为补集配置写动作，其授权仅限该补集，不自动扩到被
排除的子树。不能因为表达式带 `!` 就赋予任何默认动作。

首装明细目标为 company 子树的明确动作，以及其补集的 READ/LIST。第二测试账号只
授予 `company.sub` 及子空间的 FLOW/KVSTORE 明细，必须证明其列表、详情和写入均
不能越到 company 的其他子空间或范围外。用户 scope 与应用支持集的交集规则不变。

BUSINESS_INSTANCE 不得授予普通资源的读写，不得替代 tenant 或 namespace 数据域。
确需保留的补缺能力只能是与数据范围无关的明确特殊功能，必须逐项可声明、可撤销、
可测试。未分类的 SYSTEM.EXECUTE 不能作为通用兜底许可。


## 账号、清理与凭据边界

当前表`rbac_management_audit`只含event_id、occurred_at、issuer、actor_subject、
operation、target_subject或client_id、group_id。没有target_revision/outcome/schema_version
或secret/hash/hint/profile/request/errors。Java枚举限制五种操作，数据库CHECK限制二选一目标。
没有账号/组外键，不级联删除；store只提供append/read，没有更新/删除API。
表结构版本由代码固定并通过显式初始化/升级入口实施，不新增无消费者的版本文件。

账号事件按操作前目录快照的全部所属组逐组记录；无任何授予的目标只记录到actor当前
可信applicationGroupId，且该组必须存在。client事件必须有真实组成员归属，不向actor
组回退。读API为GET `/api/v1/main/extensions/rbac/audit?page=1&size=25`，在同连接
重新校验身份，以actor当前有效组为机制入参检查IDENTITY.READ；IDENTITY沿原需求
为issuer范围，不发明组READ隔离。SQL在items和total前统一限制可信issuer，包含
同issuer跨组及退役/删除组历史。无READ返回403，MANAGE不隐含READ；跨issuer记录
不泄漏。groupId只是事件归属，不是新权限域。初始版不提供自由筛选参数或枚举。

新安装目录初始化创建第五业务表；declaration-upgrade apply在其事务创建该表。
现有统一权限schema2安装使用ManagementAuditSchemaCommand preview和apply
<approvalHash>，hash绑定目录内置ID、catalog修订及完整当前快照，维护停写后同锁
复核创建空表；没有SQL回填事件。缺表时append和read失败关闭。参与者必须同借用
连接append，写失败使宿主标准操作回滚，不能用控制器成功后补写。生产参与者已通过
正式公开契约接线；d099 独立 Java/PG 门已验证该层，最终生产 HTTP/UI/Compose 仍由
根仓验收，不以 store/API/upgrade 源码存在替代事件运行证据。

真实PG门保留：普通密码重置与R20 secret轮换脱敏、目标删除和actor删除后原subject
逐字段保留、参与者/宿主失败零记录、并发最后管理员拒绝零记录、schema2升级，
以及READ-only/MANAGE-only/零授权/issuer范围items和total。审计记录必须由真实参与者
调用生产writer产生；独立store单测只验证存储语义，不能替代真实生命周期证据。


`TemporaryAccountCommands` 定义只含username/name/email的Create和只含
subject/revision/temporaryPassword的Created，删除只接收subject与账号修订。
Created的toString不含临时密码。控制器只返回精确回执，不以MANAGE调用用户列表或详情。
`UserDirectoryAccess`新增内部默认入口；正式V1适配器默认失败关闭，不能用旧create带
调用方密码模拟临时账号。当前 PublishedUserDirectoryAccess 已映射正式 UserDirectoryV2
的真实临时凭据及删除能力，不在插件生成密码、维护标准账号表或签发受限会话。

`AccountGrantCleanup.beforeAccountDelete`是插件内部参与者业务方法，不是宿主SPI实现，
没有生产bean注册。宿主安全锁必须先持有；仅接收可写READ_COMMITTED借用连接。
Actor必须来自宿主已重验的生命周期Change，不能从HTTP请求体构造。Guard必须使用
同一连接重验可信身份及IDENTITY.MANAGE，不能复用capabilities或旧请求快照。
插件拒绝跨issuer和自身删除，锁定目录，精确按issuer/subject删除全部组的授予，
包含零scope记录，保留其他issuer同名subject。随后在同一连接检查排除目标后的
IDENTITY与精确目标LOCAL_POLICY管理员可达性。宿主再执行标准账号物理删除和协议
凭据撤销。任一异常必须由宿主回滚整个事务，参与者不commit/rollback/close，也不
另开事务。组功能开启时唯一参与者门仍由宿主保证，缺失/重复不得继续账号变更。
fake guard 仅检查调用顺序、拒绝传播和事务回滚；当前正式 V2 参与者已有独立 PG
检查，实际生产组合仍须另验，不能按 fake guard 或独立 PG 通过宣称组合已通过。

`ClientCredentialManagement`定义目标组/client、状态、轮换回执和内部Host/Access接口。
状态只要求READ，轮换只要求MANAGE；内部读取宿主状态不等于向调用者授予READ。
public与部署维护模式不调用轮换；强凭据修订原样交给宿主原子比较，不自动重试。
宿主返回的client必须精确匹配目标，新修订必须递增；历史maskedHint=null原样保留，
不生成提示。轮换回执toString不含secret。正式适配器必须校验同issuer的真实组成员，
把模式转为公开wire小写值，并只返回clientId/credentialRevision/clientSecret。
控制器负责no-store和标准CSRF；宿主rotate在其事务内通过唯一参与者再次授权，
不能以服务入口的初次检查替代事务内复查。当前 PublishedClientCredentials 与
ClientCredentialController 已消费正式 ClientCredentialsV1 并接入 HTTP 路由，
不再仅有 fake Host 测试；生产 HTTP/UI/Compose 的最终组合仍须独立验收。

应用成员集合变化必须推进组epoch，包含空支持应用的移出和重新登记。应用描述等
纯metadata不推进epoch。支持集不变的权限关系变化继续不误撤权；成员变化不能仅
比较非空支持集而遗漏。

## 模型与唯一事实源

应用权限是应用下独立实体：`key,name,description,scopeKeys,grants,managementGrants,details,revision`。
key 在应用内唯一且不可修改；name 必填；description 可空。scopeKeys 是组内 scope key
的集合，允许空集。多个权限可以引用同一个 scope，一个权限可以引用多个 scope。
`implementationKind` 由当前配置的 Kestra client 精确决定，调用者不得切换。
Kestra 权限只能保存类型化 grants/managementGrants，details 不作为执行语言；外部
权限只能保存 details，不得携带 Kestra grants。metadata 不能获得本实例权限。

支持集仅从全部权限 scopeKeys 取并集。有效签发上限为支持集与 subject 持久授予交集。
同 scope 激活的权限聚合为完整 ScopeDefinition，不跨 scope 拼接资源或管理动作。
协议 consent 从相同对象生成按 scope 分组的只读 key/name/摘要，不设声明写副本。
取消插件 approved；宿主 active/pending/owner/consent 检查不变。
组和应用有 description。counts 使用同一组快照：scopes/applications/subjects，subject
包含零 scope 与禁用账号记录，不等于账号目录总数。

## 前端 DTO/API 约定

业务唯一冲突保持明确：同组 scope name 重复返回 409 `scope_name_exists`；
同 clientId 跨组重复归属返回 409 `client_already_assigned`。组显示名和 permission name
没有新增唯一约束。非法引用 400、修订冲突 412 与业务唯一冲突不得混用。

根路径 `/api/v1/main/extensions/rbac/application-groups/{id}`，clientKey 沿用 `~` 加
base64url 编码。权限 key 使用稳定 `[a-z][a-z0-9-]{0,127}`，与 scope 的64字符上限不同。

| 方法与相对路径 | 输入与输出 |
| --- | --- |
| GET `applications/{clientKey}/permissions` | `{items,total,page,size,parentRevision}`，每项完整 Permission DTO |
| GET `applications/{clientKey}/permissions/{key}` | 完整 Permission DTO 与 ETag |
| POST `applications/{clientKey}/permissions` | 输入 key/name/description/scopeKeys 及类型对应内容；If-Match 为应用 revision |
| PUT `applications/{clientKey}/permissions/{key}` | 同一对象全量输入，不替换整应用；If-Match 为权限 revision |
| DELETE `applications/{clientKey}/permissions/{key}` | If-Match 为权限 revision |

Permission DTO 包含上述字段及 `implementationKind`、`parentRevision`，不返回独立可写
支持集。写成功统一回执 `{key,revision,parentRevision}`，不得借 MANAGE 获得 READ。
公共必需输入仅 `key,name,scopeKeys`；description选填并默认空。Kestra内容必需
`grants,managementGrants`，创建enabled选填默认true，更新enabled必填；外部内容仅details，
不要求且拒绝enabled/grants/managementGrants。不接受implementationKind。
应用读取DTO和权限列表顶层也返回implementationKind，以支持空权限应用的类型识别。
权限及所有管理HTTP列表默认size=25，UI消费10/25/50/100；内部测试仍允许1–100。
目录按稳定key/subject排序后分页，clientId/subject比较使用Unicode码点而非UTF16自然序。
标准账号列表的排序与快照由宿主公开用户目录负责，不跨多次读拼接漂移快照。
旧 scope-declarations/runtime-permissions 写路由必须不注册，不做兼容转发。
缺 If-Match 428、格式错 400、过期 412、重复 key 409、未知 scope 400、引用阻塞
409 scope_in_use、拒绝 403、未知目标 404、依赖失败 503。关闭功能 404。

读取 Kestra 权限要求 LOCAL_POLICY.READ，写要求 LOCAL_POLICY.MANAGE；外部权限
使用 IDENTITY.READ/MANAGE。READ 与 MANAGE 互不隐含。Kestra 写若改变支持并集，
还要求 IDENTITY.MANAGE。集合`permissions/-/mutation-metadata`和逐项
`permissions/{key}/mutation-metadata`仅返回已知目标revision/允许动作，不泄露内容。
合法key `mutation-metadata`不保留、不改名，普通详情GET仍需READ，不再遮盖为集合
MANAGE路由；旧集合别名不注册。
scope 引用错误只有对应 READ 才展示权限/subject 名称；MANAGE-only 返回不含名单的冲突。

## 事务、失效与升级

### new-install 表、bean 与故障入口（供部署验收消费）

新安装唯一运行文档保存在 `rbac_application_group_state.document_json`，permissions 嵌入
applications。目录 CLI 创建以下五表；不创建旧 policy/declaration 表：

```text
rbac_application_group_state
rbac_application_group_bootstrap
rbac_application_group_invalidation
rbac_application_group_retired
rbac_management_audit
```

`rbac_permission_upgrade_receipt` 仅在显式 declaration-upgrade apply 创建，不属于空库
new-install requiredTables。旧 `rbac_application_group_policy_head/snapshot` 与
`rbac_application_scope_declaration` 仅由离线升级读取；生产不注册这两个旧 store bean，
RuntimePolicies 不再 fallback 到旧 store。BeanDiscoveryTest 和工厂测试检查此边界。
CLI/历史迁移类仍可存在薄 jar，类存在不表示运行时 bean 或第二事实源。

ApplicationScopeDeclarationMigration已退出生产MigrationScript自动发现，不能仅靠
application-groups开关限制：功能关闭首装也不得建旧声明表。其类和历史scriptId/
checksum保留用于明确历史入口；显式旧CLI与schema2 declaration-upgrade继续能读取
原声明数据。新安装生产迁移回归必须设置repository=postgres，并覆盖feature-off
（group开/关）、显式五表初始化、feature-on与再次关闭，检查实际MigrationScript
bean集合及数据库表；仅检查旧store bean缺失不能证明不会建旧表。

部署 requiredClasses 可新增 `applicationgroup/ApplicationPermission.class`、
`management/ApplicationPermissionController.class`、`store/ApplicationPermissionUpgrade.class`、
`store/ApplicationPermissionUpgradeCommand.class`（均带包前缀 `io/kestra/extensions/rbac/`）。
旧声明控制器不再有 Controller 注解，runtime-permissions 全部路由注解去除。

原 policy-unavailable 故障用例应改为“统一权限存储不可用”：在隔离维护窗口临时重命名
`rbac_application_group_state`，而不是旧 policy_head。当前身份复核/投影读取必须失败关闭，
普通授权前置门返回宿主固定安全503 ProblemDetail；进入管理控制器后的目录故障返回503 `directory_unavailable`。业务门必须拒绝且无数据库/队列副作用；恢复
原表后重新验证。普通授权仅将明确目录/策略不可用传播为宿主公开 `AuthorizationUnavailableException`，同步及异步评估不转换为deny；未知异常、安全拒绝和缺失/重复授权组件保持原拒绝门。生命周期V2借用连接契约不变。控制器投影阶段本身失败映射503 `policy_unavailable`；账号/epoch不匹配仍为
403，不得将真实数据库故障伪装零授权成功。具体宿主HTTP映射和恢复仍由真实Compose检查。

策略快照 lifetime 是部署参数 `kestra.rbac.policy-snapshot-max-age-seconds`，默认60秒，
必须为正整数且换算纳秒不能溢出。它不是技术必然上界；维护者调整时必须同时更新根需求、
验收等待上限和部署配置。固定 evaluation 在期限内保持一个相干快照，期限到达后失败
关闭，不能无限保留旧允许；下一次 evaluation 读取最新事务快照。默认60秒测试使用
单调时钟，不以固定 sleep 冒充真实撤权。该参数不控制组 epoch，不因metadata误拒凭据。

当前 Kestra 应用 audiences 是 typed执行边界，不取外部应用audiences并集扩权。MCP部署
初始化必须显式登记 `[kestra-ui,精确MCP资源URL]`；外部MCP应用仍独立登记精确资源URL、
支持关系与用户授予交集，但外部details不是Kestra执行策略，也不更改标准access token aud。

同连接顺序：宿主安全锁、目录、策略/权限、标准身份。READ_COMMITTED。更新必须原子
重验身份、对象修订、组内引用、双域权限和最后管理员。移出应用同时删除其权限，再检查
管理员可达性；失败全部回滚。scope 删除阻塞权限关系、subject 授予和残留旧策略引用。

metadata 只推进对象/父修订，不推进 epoch。关联变化但支持并集不变也不推进 epoch。
有效支持/subject 授予变化推进组 epoch。真实 typed grants 变更只推进策略版本，缓存
60 秒内采用新策略，不因支持不变的 grants 修改而推进组 epoch；60 秒是主控代定且
维护者可调参数，不冒称既有宿主固定时限。
支持扩大不自动扩大已有凭据的 scopes。纯 metadata revision 不得导致身份失效。

schema2 declaration-upgrade 必须显式 preview/apply，默认拒绝静默升级。preview 返回
源版本/hash、目标、冲突与显式映射。相同权限内容合并 scope 关系，冲突内容必须提供
管理员审核映射；旧 Kestra 结构化策略必须保留，不从文本推断 grants。空明细支持通过
显式空内容权限保留。apply 校验源 hash 与审批 hash，同事务更新、记录 receipt、清除旧
写源；任一失败回滚。相同审批 hash 重放幂等，不允许覆盖升级后的新写入。
初始化 CLI 必须使用新权限格式。PG preview/apply/冲突/故障注入/回滚/幂等是真实必需门，
使用独占隔离数据库运行；H2 不能替代 PostgreSQL。

### 网页首账号事务初始化

宿主公开 `OidcInitialAccountParticipantV1` 的借用连接回调是新的首次安装入口。
插件仅消费宿主生成的 `issuer/installationId/configuredLoginClientId/subject`，
不从网页输入接受组、scope、grants 或管理员身份。该回调早于标准账号/client 行写入，
不能调用要求安装已完成的 `verifyInstallation`，也不能自行提交、回滚或关闭连接。

`InitialApplicationGroupPlan` 生成一组 `main`、一个 `admin` scope、配置 UI client、
一条 `initial-administrator` typed 权限和首账号唯一授予。默认资源范围与管理权限
逐项列在 [安装与维护](installation-and-maintenance.md#网页自动首装)；所有初始修订为1。它不是第二个策略源：
实际策略仍为目录应用内 permissions，投影、编辑及撤权仍走现有运行机制。

`InitialApplicationGroupParticipant` 在同一协议安全锁内拒绝任何已有 `rbac_` 表，
之后创建当前五张统一业务表并原子保存内置组。历史、部分或已有目录不通过首装
隐式修复；外部应用不自动登记，普通名为 admin 的其他账号不会获得授权。
宿主失败时数据库变更一起回滚，初始化成功后不提供可重复调用的匿名插件写 API。
当前固定宿主包含该公开 SPI；具体 jar 与生产部署仍须核对其独立 CI、发布和组合报告。

### 初始化 CLI 输入（现有手动维护入口）

保留 `ApplicationGroupDirectoryCommand preview <plan.json>` 和
`ApplicationGroupDirectoryCommand apply <plan.json> <approvalHash>`，formatVersion=2。
Java 全类名为 `io.kestra.extensions.rbac.store.ApplicationGroupDirectoryCommand`。该命令
一次原子初始化目录及应用内嵌全部 permissions，不再调用 ApplicationGroupPolicyCommand
或 ApplicationScopeDeclarationCommand。新计划没有顶层 schemaVersion 字段：formatVersion
为2，运行时 typed 投影 schemaVersion 固定2；未知字段拒绝。
当前 Kestra client 从正式配置 `micronaut.security.oauth2.clients.kestra.client-id` 取得，
命令通过公开 `verifyInstallation` 校验该值与安装记录及 plan.uiClientId 完全一致；不按
应用名称、权限名称或第一条记录推断。旧测试 policy.scopes 是规格输入，不是第二运行表。
不再用另一份可写 policy.json 初始化权限。applicationGroup 描述为必填可空字符串。
应用输入为 clientId/description/audiences/permissions/revision，禁止 approved 与
supportedScopeKeys。权限统一包含 key/name/description/scopeKeys/grants/managementGrants/
details/enabled/revision。存储和安装输入采用统一精确字段；Kestra details 必须空；
external grants/managementGrants 必须空且 enabled 必须 true，不引入外部执行开关。
Kestra enabled 必须显式填入（HTTP 创建可默认 true），升级保留旧 disabled。
全部 name/displayName 最多256 Unicode code point、description 最多4096，外部 details
最多16384。Group 字段为 id/displayName/description/active/revision/authorizationVersion；
Scope 为 key/name/description/revision；UserGrant 为 issuer/subject/scopeKeys/revision。

UI沿用公开KsInput。HTML maxlength按UTF-16 code unit计数，因此名称/描述/details的
硬上界分别为512/8192/32768，提交前仍用Array.from(value).length按code point检查
256/4096/16384，不能仅依赖HTML上界。组创建/修改、scope、应用描述和权限字段均
执行业务校验，不截断或修改管理员输入。ASCII machine key格式及长度保持原规则。
Node边界回归不替代浏览器补充字符输入与实际保存验收。

```json
{
  "formatVersion": 2,
  "installationId": "00000000-0000-0000-0000-000000000001",
  "issuer": "https://issuer.example",
  "uiClientId": "kestra",
  "builtInApplicationGroupId": "main",
  "applicationGroups": [{
    "applicationGroup": {"id":"main","displayName":"Main","description":"","active":true,"revision":1,"authorizationVersion":1},
    "scopes": [{"key":"admin","name":"Admin","description":"","revision":1}],
    "applications": [{"clientId":"kestra","description":"","audiences":["kestra"],"revision":1,"permissions":[
      {"key":"allow-admin","name":"Admin","description":"","scopeKeys":["admin"],"grants":[],
       "managementGrants":[{"domain":"IDENTITY","actions":["READ","MANAGE"],"applicationGroupIds":[]},
         {"domain":"LOCAL_POLICY","actions":["READ","MANAGE"],"applicationGroupIds":["main"]}],"details":"","enabled":true,"revision":1}
    ]}],
    "userGrants": [{"issuer":"https://issuer.example","subject":"admin","scopeKeys":["admin"],"revision":1}]
  }]
}
```

root 的旧 policy.scopes 仅作测试规格，转换为每 scope 一条 `allow-<scope>` 权限，
scopeKeys=[scope]，grants/managementGrants 原值。无绑定 scope 用空 grants；空 grants
只支持协议 scope，不能构造资源授权。新安装所有对象 revision/authorizationVersion=1。
显式升级入口为 `ApplicationPermissionUpgradeCommand preview <mapping.json>` 和
`ApplicationPermissionUpgradeCommand apply <mapping.json> <approvalHash>`。映射输入、冲突处理与审批规则见下一节。

### schema2 declaration-upgrade 命令与显式映射

全类名 `io.kestra.extensions.rbac.store.ApplicationPermissionUpgradeCommand`。维护窗口停写，
使用同一被忽略的数据库凭据环境与完整 KESTRA_CONFIGURATION：

```text
ApplicationPermissionUpgradeCommand source
ApplicationPermissionUpgradeCommand preview mapping.json
ApplicationPermissionUpgradeCommand apply mapping.json <approvalHash>
```

source 输出源 schema2 typed policy、旧目录 JSON、旧 scope 声明及 sourceHash，不写库。
mapping.json 精确字段为 `formatVersion:1,sourceHash,applicationGroups,declarationMappings,
runtimeMappings,approvedFalseDecisions`。applicationGroups 是完整目标 Snapshot 数组，字段
为 `group,scopes,applications,userGrants`；不是安装文件的 applicationGroup 字段。目标保留
scope 与 subject 授予，Group revision/authorizationVersion 各为源+1，Application revision
源+1，Permission revision=1。新增 description 设空。支持不得扩大；旧未获准 client 必须
显式 DROP_SUPPORT，不能因删除 approved 自动激活。

declarationMappings 每项 `{groupId,clientId,scopeKey,permissionKey,targetKey}`，将旧嵌套
声明逐条映射到目标权限，保留 name。相同 key/name 可显式合并多个 scope，不同内容必须
分别指定 targetKey，不能猜测或覆盖。runtimeMappings 每项 `{groupId,scopeKey,targetKey}`，
逐条指定旧 typed ScopeDefinition 的权限归属；grants/managementGrants 完整保留，enabled
保留原有执行效力。没有声明的支持必须在目标明确创建空 grants 的关系权限，不能默默丢弃。
approvedFalseDecisions 默认为空数组；遇到旧 approved=false，必须显式列出
`{groupId,clientId,decision:"DROP_SUPPORT"}`，并清空其目标支持。没有该决策必定冲突。
字段/目标/映射不完整、未知引用、有效策略或支持不等价、最后管理员不可达均拒绝。

preview 的 conflicts 是逐项冲突代码与稳定目标标识，非空不得 apply。approvalHash 绑定
完整显式目标、映射和源 hash。apply 使用同一安全锁事务重核源并更新目录、组 epoch、
撤权行、目录 catalog 和 receipt，清除旧声明行；旧策略表只保留历史，不再供运行评估。
同 approvalHash 且目标未再修改时重放返回 applied=false；升级后有新写入则拒绝重放。
任一写入或参与者失败须整事务回滚。真实 PG 检查器是
`scripts/check-declaration-upgrade-tests.py <.evidence/postgres/results>`；逐项覆盖由
ApplicationPermissionUpgradeTest 的8个具名用例提供。H2 成功不能算该发布门通过。

## 验证责任与公开接收形状

### F3/F4 HTTP 接收形状（当前正式契约已接线）

以下路径相对 `/api/v1/main/extensions/rbac`。编译只消费 host-contract.properties
固定的已发布宿主产物，不以文档描述或相邻源码替代正式公开类型。

| 入口 | 请求/响应与权限 |
| --- | --- |
| POST `/users` | 仅 username/name/email；IDENTITY.MANAGE；响应 `{subject,revision,temporaryPassword}`、ETag、no-store，只有本次临时明文，不返回完整 User，不提供 GET 补取 |
| DELETE `/users/detail?subject=...` | 强 If-Match；IDENTITY.MANAGE；成功204，账号与全组授予同事务清理 |
| PUT `/users/profile`、`/users/state`、`/users/password` | 保留其明确输入字段；IDENTITY.MANAGE；成功只返回 `{subject,revision}` 与 ETag，不返回完整 User |
| GET `/application-groups/{id}/applications/{clientKey}/credentials` | IDENTITY.READ；`{clientId,clientType,secretSet,maskedHint,credentialRevision,rotationMode}`；clientType 为 public/confidential，rotationMode 为 none/online/deployment-maintenance |
| POST `/application-groups/{id}/applications/{clientKey}/credentials/rotate` | 无请求体、强 If-Match；IDENTITY.MANAGE；响应 `{clientId,credentialRevision,clientSecret}`、ETag、no-store；仅本次明文，不返回哈希或额外目录数据 |

配置登录 client 在线轮换返回409 `maintenance_required`；public 返回400
`public_client_no_secret`。用户创建失败或响应中断不提供默认可登录密码；首次修改流程
及受限身份由宿主实现。UserDirectoryV2、TrustedIdentityV2、
IdentityLifecycleParticipantV1、ClientCredentialsV1 已按正式公开签名与固定 digest 接线。
独立 CI/JavaPG 已过不替代生产流程及最终根仓组合验收。

保留原有安全单元断言、薄 jar 与 bean 索引门。增加多对多并集/授予交集、同 scope
完整授权、外部说明不扩权、metadata 不 epoch、实际 grants 失效、双域拒绝无副作用、
最后管理员与并发修订、旧路由不注册测试。报告入口见 [构建与验证](build-and-validation.md)。
宿主 F3/F4、真实 PG、正式独立克隆 CI/发布、真实 UI/Compose 由各自责任方验收。



## AI 租户入口授权

该输入与校验已存在于 ApplicationGroupPolicy、ApplicationGroupAuthorization 及当前权限编辑器。
此处列出持续契约，不以历史“候选”标签代替所选产物的发布状态。

AI 入口采用显式租户授权：`scope=TENANT`、`tenant=main`、`namespace=null`、
`ids=[]`、`allIds=true`（新输出不含descendants）。动作仅接受 `READ` 和 `EXECUTE` 的非空子集。
新安装的初始权限显式包含这两个动作；已有安装不得自动补授。
旧 `NAMESPACE` AI 声明保持原字段和动作，可读取、保存及升级，但不授予租户 AI 入口。
管理员必须通过权限 CRUD 明确新增租户 AI 授权。schema2 declaration-upgrade 继续保持
原 grants 和有效策略，不允许在升级映射中把旧命名空间授权转换为租户授权。
