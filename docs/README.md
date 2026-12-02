# 文档索引与状态

本仓拥有应用组与权限业务；部署步骤归部署仓，OIDC、宿主 SPI/SDK 及资源适配归 overlay。
本索引按内容用途分类，不以文档日期判断能力是否发布。

## 持续契约与使用指南

| 文档 | 用途与状态 |
| --- | --- |
| [应用组契约](application-groups.md) | 当前模型、表达式、事实源、生命周期、初始化与升级格式 |
| [管理 API](management-api.md) | 当前路由、DTO、If-Match、错误及页面交互契约 |
| [授权运行机制](authorization-flow.md) | 当前应用组身份到查询与执行的完整链路 |
| [安装与维护](installation-and-maintenance.md) | 插件配置、首装、显式迁移及回退限制；不替代 Compose 部署说明 |
| [构建与验证](build-and-validation.md) | 独立编译、Java/PostgreSQL/Chromium 门及报告入口 |
| [正式产物与发布](release-delivery.md) | Release 资产、来源校验、渠道、权限及持久保存 |
| [REST 适配边界](rest-spi.md) | 插件消费宿主公开契约的边界与保守拒绝 |

“已实现”指当前源码存在接线；是否正式可用须检查所选提交的成功 CI、发布资产与部署仓
对应组合报告。本次整理没有执行构建、CI、发布或 Compose 验收，不增加新的通过结论。
新功能或尚未支持路径仍在相关当前契约列明，不因旧方案归档而视为已经实现。

## 历史方案与验证记录

| 文档 | 保留原因 |
| --- | --- |
| [验证记录](validation.md) | 指定历史提交、输入与验证范围；不作为当前版本锁 |
| [应用组演进](archive/application-groups-history.md) | 已被统一 permissions、插件自有目录及当前首装取代的候选与检查点 |
| [旧授权机制](archive/authorization-flow-history.md) | 旧角色映射流程及历史限制；当前部署不读取这些配置 |
| [应用项目模型](application-projects.md) | 旧术语、宿主目录归属和项目级策略方案；原路径保留供既有链接查阅 |
| [应用项目实施设计](application-project-implementation.md) | 旧类、旧路径和迁移裁决背景；不指示恢复旧业务模型 |
| [最初管理方案](rbac-management-plan.md) | 旧 roles/bindings 和配置管理员阶段调查，不作为未来任务清单 |

归档依据为当前代码：ApplicationPermission、ApplicationGroupDirectoryService、
InitialApplicationGroupParticipant、InitialApplicationGroupPlan、ApplicationGroupAuthorization、
ApplicationPermissionUpgradeCommand，以及管理控制器和当前发布脚本。历史宿主缺口不自动
成为当前缺口；未支持的受限查询、迁移及生产恢复要求须按当前契约继续验证。
