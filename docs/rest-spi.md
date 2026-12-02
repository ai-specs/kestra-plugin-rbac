# REST 与执行授权的公开适配边界

当前应用组策略由插件的 ApplicationGroupTypedPolicy 评估；宿主拥有实际 REST/MCP
资源分类、查询范围应用与执行激活点。插件依赖宿主已发布的公开类型，不复制 SPI，
不从相邻源码编译，也不按宿主 URL、Controller 或方法名自行建立权限映射。

运行时身份、同 scope 完整要求和命名空间查询代数见
[授权运行机制](authorization-flow.md) 与[应用组契约](application-groups.md)。
早期单 namespace EQUALS、旧角色映射及不受限 ID 的调查结果不是当前查询能力上限；
实际可用的资源、ID 范围和 COMPLETE_QUERY 由所选正式宿主公开契约决定。

创建 execution 的入口要求不能替代运行时检查：宿主必须对实际 execution ID、
解析后的 Flow、Flow READ/EXECUTE、execution CREATE 及返回输出所需 ACCESS_OUTPUTS
再次构造完整要求，并在读取敏感输入、checks 或队列写入前执行。
插件 SafeFlowDependencies 只接受保守的声明子集，详见[依赖边界](authorization-flow.md#flow-执行与依赖)。

未解析成完整操作计划的 bulk/asynchronous 路径、未知操作、缺失组件以及不支持的受限 ID
查询必须失败关闭。拒绝不等于正常支持；不得开放宽泛 SYSTEM/UI 旁路。
执行文件与 namespace 文件也不得因入口获准而跨 execution 或资源前缀读取。

宿主契约由 [overlay](https://github.com/ai-specs/kestra-overlay#readme) 维护；
真实请求身份、查询过滤、输出、即时与延迟副作用、缺插件及关闭功能由
[部署仓](https://github.com/ai-specs/kestra-monorepo#readme)验证。
本仓的[独立门](build-and-validation.md)和[历史验证记录](validation.md)不能替代该组合验收。
