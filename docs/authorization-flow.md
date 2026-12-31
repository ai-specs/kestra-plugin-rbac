# OAuth2/OIDC 到 RBAC 的运行机制

本文解释当前应用组模式的授权链。安装步骤见[安装与维护](installation-and-maintenance.md)，
字段及修订语义见[管理 API](management-api.md)，集合语义见[应用组契约](application-groups.md)。
旧 roles、role-mapping 和 subject 绑定示例已移至[历史机制说明](archive/authorization-flow-history.md)，
不得用作当前运行配置或验收依据。

## 参与者和一次请求

```mermaid
sequenceDiagram
    participant U as 用户或客户端
    participant H as overlay
    participant P as RBAC 插件
    participant D as 插件目录与业务存储
    U->>H: 登录并请求资源
    H->>H: 校验会话、签名、issuer、client 和 CSRF
    H->>P: 可信身份与类型化操作计划
    P->>D: 读取一致的应用组策略快照
    P->>P: 核对身份版本、支持与授予、各资源动作要求
    alt 允许
        P-->>H: 允许及受限查询域
        H->>D: 执行获准查询或业务操作
    else 拒绝或依赖不可用
        P-->>H: 拒绝或明确不可用异常
        H-->>U: 按公开契约返回错误
    end
```

宿主负责认证、标准账号/client 和实际资源适配。插件不验证 JWT，不解析原始身份
header，不按 URL、Controller 或前端路由推断宿主授权。宿主把实际 REST、MCP、查询
及运行时执行操作转换为公开的类型化要求；插件只评估当前应用组的业务策略。
登录成功、菜单可见或页面返回 200 都不等于获准访问业务数据。

## 当前策略与身份

运行时事实源是插件目录内当前 Kestra 应用的统一 permissions。权限的 scopeKeys 形成
支持并集，与用户持久授予相交后，再与可信凭据允许的范围核对。外部应用 details 不参与
Kestra 执行。普通数据 grants 与 IDENTITY、LOCAL_POLICY 管理 grants 分别评估；
无有效 scope、账号禁用、issuer/client/audience 不匹配、目录身份版本失效时拒绝。

资源动作要求逐条评估：单条要求可由任一有效 scope 内完整匹配的 grant 提供，
不得从不同 grant 拼接同一条要求的 namespace、action 与 ID 条件。
本插件的 typed adapter 不把所有 operation 绑定到同一个 scope；完整操作计划和
运行时各道检查由宿主执行链协调。列表在每个 scope 内求 READ/LIST 交集，再合并完整结果；
namespace 包含、排除和 ID 始终关联，不展平为更大的笛卡尔积。宿主必须在分页、total、
聚合和返回内容前应用查询范围，抓取整页后过滤不能代替查询授权。

`company`、`company.*`、`!company`、`!company.*` 的含义见
[表达式规则](application-groups.md#权限表达式规则)。补集不提供默认动作；
BUSINESS_INSTANCE 旧记录不授予普通数据权限，未知 SYSTEM 操作不兜底放行。
已有目录升级不会自动补授或重新首装。

## 一致性、撤权与管理写入

一次 evaluation 使用相干快照。默认快照最长 60 秒，由
`kestra.rbac.policy-snapshot-max-age-seconds` 配置；到期失败关闭，下一次 evaluation
读取新快照。该时限不是撤销已获准副作用的保证。metadata 更新不误推进组 epoch；
用户授予、有效支持和成员变化按契约推进身份版本，typed grants 更新推进策略版本。

普通身份授权与策略读取使用 PostgreSQL 的只读 `REPEATABLE_READ`，不取得写侧安全锁。
插件向宿主显式声明支持借用只读连接。打开策略快照时重新核对账号版本、client、组 epoch
和 scope；写事务提交后启动的新读取必须看到变化。该行为只适用于包含公开只读契约的
固定宿主，正式状态以对应提交的 CI 和发布为准。

管理写入在宿主公开安全锁下使用借用的同一 READ_COMMITTED 连接，复查可信调用人、
双域管理权、对象 If-Match、引用和最后管理员。插件参与者不得另开事务或
commit/rollback/close 宿主连接。账号删除先清理全部组内该 issuer/subject 的授予并
保护最后管理员，再由宿主删除标准账号和撤销协议凭据；任一异常整体回滚。
密码、启停及 secret 轮换只记录约定的生命周期审计，明文凭据只返回一次且不写日志。

## 普通授权读取预算（实施前声明）

当前状态：普通身份授权打开一个只读 `REPEATABLE_READ` 快照后，在同一条连接内依次执行
身份核验、边界投影和策略投影。三条路径各自读取并反序列化全部组文档
（`ApplicationGroupDirectoryStore.readAll` 三次）；边界投影还逐组查询 `builtinGroupId`、
逐应用查询 `client`、对含登录 client 的组逐授予查询 `account`，最后再读一次
`catalogRevision`。每条语句超时 5 秒。一个组的普通请求，授权准备成本也随其他组的目录
规模增长。该实现尚未达到 [管理方案 §5](rbac-management-plan.md) 的性能预算：每边界最多
一次当前 revision 查询；禁止每个 grant／operation 往返数据库。

实施前按 §5 声明如下，数值已由维护者确认（2026-12-30），作为验收依据：

| 项 | 声明 |
|---|---|
| 策略规模 | 目录 N 组，每组不超过 10 个应用、100 条授予；语句数以 N=1 与 N=50 对照 |
| 语句数 | 一次普通授权的 JDBC 语句数与 N 无关，两次对照必须相等；用计数 Connection 代理断言 |
| 并发 | 与现有 PostgreSQL 测试一致，单连接顺序；不声明并发 p95 |
| 连接池 | 沿用宿主默认，不新增连接 |
| 查询超时 | 5 秒，不变 |
| 时延 | 本地 PostgreSQL、N=50：单次普通授权 p95 不超过 50 ms；未测量前不称性能通过 |
| 正确性 | 撤权、快照一致性、60 秒时效失败关闭的现有测试全部保留并全绿 |

分工：阶段一仅改本仓，在同一条快照连接内目录只读一次并向下传递，去掉逐组
`builtinGroupId` 查询；不改 SPI，不改事务与隔离级别，`Context` 返回前读取事务结束。
阶段二需要宿主 SPI（经 overlay 发布）批量解析 `account`／`client`，消掉逐授予、逐应用
往返。语句数断言与 p95 测量都写入交付记录。

## Flow 执行与依赖

`SafeFlowDependencies` 消费实际 ProcessedFlow 声明。inputs、variables、checks、labels
只接受字面值；outputs 另外允许完整的固定 `{{ outputs.task.field }}` 引用。
Secret/KV/namespace/file 函数、过滤器、动态索引、插值和非法 YAML 拒绝。
合法声明返回空的额外读取要求，不表示跳过 FLOW、EXECUTION 或输出访问权限。

实际 execution ID、解析后的 Flow 和输出访问仍由宿主执行链检查；预路由放行不替代
运行时检查。此解析器不检查任务内部实现，也不提供任务沙箱。MCP 的 OAuth 工具能力、
类型化业务权限及执行依赖都必须满足，任何一层允许都不能替代其他层。

## AI 与扩展入口

租户 AI 授权使用 main tenant 的 READ/EXECUTE，二者独立，并继续受宿主线程所属用户
检查约束。AI 入口允许不授予工具所需 Flow、执行、日志或输出权限。旧 NAMESPACE AI
声明不匹配租户入口，也不会在升级时转换或补授。

EXTENSION_ROUTE 需显式的入口 capability ID 和 EXECUTE，仍受命名空间与 scope 交集约束；
入口权限不代替扩展内部具体资源要求。初始管理员不会自动获得未来扩展的入口许可。

## 错误与验收边界

明确的目录或策略不可用通过公开 `AuthorizationUnavailableException` 交给宿主映射；
安全拒绝、未知异常及缺失/重复授权组件保持公开拒绝契约。管理控制器的非法输入、
并发冲突和依赖故障按[接口错误语义](management-api.md)处理，不返回密码、哈希或 SQL。
受限 ID 查询及 bulk/import/backfill 等路径只有宿主公开适配明确支持时才能放行，
全拒绝不能描述为正常支持。

独立测试验证模型、公开适配、数据库事务和插件页面；生产登录、真实范围、允许写读回、
拒绝无即时及延迟副作用、refresh/撤权、缺插件和关闭功能由部署仓执行组合验收。
历史结果见[验证记录](validation.md)，不代表当前部署版本已经通过。
