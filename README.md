# kestra-plugin-rbac

为 Kestra OSS overlay 提供基于数据库的细粒度授权和应用组管理。插件管理应用组、
scope（应用组内的权限标识）、应用权限和用户授予，为 REST、UI、MCP 和实际 Flow
执行提供统一策略判断。管理页面入口为 `/ui/main/extensions/rbac`。

产物是薄 jar `kestra-rbac-authorizer.jar`，包含插件自己的后端、管理页面和 bean 索引，
不包含宿主或第三方 Java 类。插件需要兼容的正式 overlay，不能单独启动为服务。

## 从哪里开始

| 你的目标 | 阅读入口 |
| --- | --- |
| 部署并启用 RBAC | [部署仓 README](https://github.com/ai-specs/kestra-monorepo#readme)，再核对本仓[安装前置](docs/installation-and-maintenance.md) |
| 下载 jar、完整报告和来源信息 | [正式产物与发布协议](docs/release-delivery.md) |
| 理解应用组、scope、权限及资源范围 | [应用组契约](docs/application-groups.md) |
| 调用管理 API 或理解页面行为 | [管理接口契约](docs/management-api.md) |
| 编译插件或运行独立验证 | [构建与验证](docs/build-and-validation.md) |
| 首装、目录升级或历史策略迁移 | [安装与维护](docs/installation-and-maintenance.md) |
| 追踪授权链和失败边界 | [运行机制](docs/authorization-flow.md) |
| 区分持续契约、历史设计与验证记录 | [文档索引](docs/README.md) |

## 权限如何生效

应用组包含 scope、应用和用户授予。应用下的每个 permission 是独立实体，可以关联多个
scope；同一 scope 可以激活多个 permission。支持的 scope 从应用全部 permission 的
`scopeKeys` 取并集，再与用户持久授予求交。外部应用的 `details` 只是说明，
不会产生 Kestra 权限。

当前配置的 Kestra client 使用类型化 `grants` 和 `managementGrants`。普通数据权限与
管理权限分别声明；READ 不隐含 MANAGE，MANAGE 也不隐含 READ。每条资源动作要求
分别评估，匹配的 grant 必须完整覆盖该要求的租户、命名空间和 ID 条件。
列表另在每个有效 scope 内求 READ/LIST 交集，再合并各 scope 的结果，
保留命名空间与资源 ID 的关联；不能从两个 scope 各取 READ、LIST 拼出列表范围。

新安装通过宿主首次账号事务初始化 `main` 组和可编辑的 `admin` scope 权限，
只向本次首账号授予。初始普通写范围为 `company` 子树，其他命名空间只有 READ/LIST；
TENANT 资源及管理域另行明确声明。已有安装不会重新首装或自动补授。
账号名称、登录成功或 OAuth scope 本身不代替插件的实际业务权限检查。

## 权限表达式规则

页面、API、持久化和运行时统一使用一个 `namespace` 表达式：

| 表达式 | 当前租户内的允许范围 |
| --- | --- |
| `company` | 仅精确名称 company |
| `company.*` | company 自身及全部后代 |
| `!company` | 除精确名称 company 外的命名空间，包含其后代 |
| `!company.*` | 除 company 自身及全部后代外的命名空间 |

`company2` 不属于 company 子树。补集是允许范围，不是全局 deny；另一条正向 grant
仍可提供权限。补集不会自动提供 READ、LIST、写入或执行等任何动作，动作必须明确声明。
表达式只适用于 NAMESPACE 资源，TENANT 资源另行声明，不接受命名空间表达式。

只允许开头一个 `!` 和结尾一个 `.*`。裸 `!`、裸 `*`、中间通配符、多重感叹号、
空白和末尾孤立点拒绝。新 JSON 不输出 `descendants`；旧双字段只在读取边界等价转换，
旧 true 追加 `.*`，旧 false 保持精确名称。混合新子树后缀与旧字段必须拒绝。
完整资源 ID 关联、READ/LIST 交集与展示合并规则见
[应用组契约](docs/application-groups.md#权限表达式规则)。

## 项目边界与部署前置

| 所属项目 | 责任 |
| --- | --- |
| 本插件 | 应用组与权限业务、管理 API/页面、策略存储、迁移、最后管理员保护、独立构建和发布 |
| [overlay](https://github.com/ai-specs/kestra-overlay#readme) | OIDC、标准账号/client、可信身份、公开 SPI/SDK、宿主查询与执行激活点、镜像发布 |
| [部署仓](https://github.com/ai-specs/kestra-monorepo#readme) | 镜像与插件版本组合、Compose 配置、生产登录、保存读回、授权及拒绝副作用验收 |

构建只消费 [host-contract.properties](host-contract.properties) 固定的已发布宿主，
通过本仓 `scripts/prepare-host.sh` 提取公开输入，不读取相邻仓源码或触发宿主构建。
生产策略来自插件应用组数据库；旧 `roles`、`subjects`、`role-mapping`、
`instance-admin-roles`、`management-admin-subjects` 不是运行配置。

部署时将 jar 只读装载到 `/app/libs/kestra-rbac-authorizer.jar`；`/app/plugins`
不是本扩展 Web bean 的发现目录。只替换 jar 后必须重启 JVM；配置变化由部署仓
通过 Compose 更新容器。完整部署命令、OIDC/PostgreSQL 配置及凭据前置归部署仓维护。

## 发布与验证边界

正式长期输入是 `commit-<完整40位SHA>` GitHub Release，包含 jar、
`plugin-bundle.zip`、`plugin-release.json`、`SHA256SUMS` 四个资产。
独立发布 workflow 在源 CI 成功后推广被测 ZIP，不重新编译插件 jar。
GitHub Latest 与 `dev` 是发现最新成功版本的渠道；固定部署必须保存精确 Release ID、
asset ID 和 digest。下载及校验步骤见[发布协议](docs/release-delivery.md)。

插件 CI 验证 Java、PostgreSQL 生命周期与独立真实 Chromium 页面矩阵；页面测试的
内存 transport 不代表生产身份、持久化或授权验证。部署仓另验生产登录、真实业务写入、
权限范围、撤权和拒绝无副作用。源码存在、单元测试通过、插件 CI 通过、Release 发布及
Compose 验收通过是不同结论。历史记录见[验证记录](docs/validation.md)，不得作为当前版本锁。

## 管理功能方案

当前业务以[应用组契约](docs/application-groups.md)和[管理 API](docs/management-api.md)为准。
[最初管理调查](docs/rbac-management-plan.md)只解释旧方案，不是未来实施清单。

## Build independently

独立编译命令、正式宿主输入和薄 jar 门见[构建与验证](docs/build-and-validation.md#编译插件-jar)。

## 插件独立真实浏览器门

完整页面矩阵及报告入口见[真实浏览器门](docs/build-and-validation.md#插件独立真实浏览器门)。

## 数据库管理模式

插件配置及权限事实源见[安装与维护](docs/installation-and-maintenance.md)，
独立 PostgreSQL 检查见[发布门](docs/build-and-validation.md#postgresql-发布门)。

## 新安装应用组

首次账号初始化及手动维护入口见[新安装应用组](docs/installation-and-maintenance.md#新安装应用组)。

### 网页自动首装

已实现的初始化流程和初始权限见[网页自动首装](docs/installation-and-maintenance.md#网页自动首装)。
原含“本轮范围修订尚未发布”的阶段标题已取消，正式状态须核对具体产物。
<a id="网页自动首装本轮范围修订尚未发布"></a>

### 现有正式手动维护入口

计划格式及 preview/apply 见[手动维护入口](docs/installation-and-maintenance.md#现有正式手动维护入口)。

## 命名空间表达式与已有目录升级

已有目录不自动补授，兼容与回退限制见[目录升级](docs/installation-and-maintenance.md#命名空间表达式与已有目录升级)。

## 离线 schema2 维护与显式迁移

显式 source/preview/apply 和事务审批见[维护指南](docs/installation-and-maintenance.md#离线-schema2-维护与显式迁移)。

### schema1 历史迁移工具

旧数据调查和审批流程见[schema1 迁移](docs/installation-and-maintenance.md#schema1-历史迁移工具不是-schema2-declaration-upgrade)。
<a id="schema1-历史调查工具非本轮-declaration-upgrade"></a>

## Configure and deploy

执行[部署仓流程](https://github.com/ai-specs/kestra-monorepo#readme)，
并核对本仓[配置及维护前置](docs/installation-and-maintenance.md)。

## Input/output dependency policy

实际 Flow 声明的保守依赖子集见[执行与依赖](docs/authorization-flow.md#flow-执行与依赖)。

## 真实组合验收

生产登录、写入读回、撤权、拒绝无副作用及缺插件回归归部署仓；
边界见[授权运行机制](docs/authorization-flow.md#错误与验收边界)，历史结果见[验证记录](docs/validation.md)。

## Obtain the built jar

按[正式产物与发布协议](docs/release-delivery.md)下载并核对精确 Release 的全部四个资产。
