# 正式产物与发布协议

正式长期分发入口为本仓 GitHub Release，tag 为 `commit-<完整 40 位源码提交>`。
独立 `publish.yml` 只在本仓 `build.yml` 的 push/main 源 CI 已完成且成功后运行。
它下载该源 CI 的 `kestra-rbac-authorizer` artifact，核对 metadata、实际 ZIP 摘要、
安全路径、jar、固定宿主 provenance 及既有报告检查器，不重新编译 jar，不构建镜像。
该发布机制须经所选提交的源 CI、发布 CI 和实际下载审计；本段不是某一版本已发布的证明。

每个 Release 精确包含四个资产：

- `kestra-rbac-authorizer.jar`：已测试的薄 jar。
- `plugin-bundle.zip`：源 CI artifact ZIP 的原始字节，保留完整报告和隐藏目录。
- `plugin-release.json`：schemaVersion 1，记录 repository、commit、tagName、成功 sourceCi
  快照、publisher 身份、host 镜像与 executable SHA-256、jar hash、bundle hash 及来源 artifact ID/run/digest。
  `sourceCiEvidence` 原样保存实际 `gh run view --json headSha,status,conclusion,url,jobs`
  结果，保留真实 job databaseId、步骤及其状态，供未来核对 PostgreSQL 门；不合成用例或 job 身份。
- `SHA256SUMS`：jar、ZIP 和 manifest 的 SHA-256；不包含自身以避免循环摘要。

发布先创建 draft，上传并重新下载核验全部资产，再公开。后续渠道步骤按提交祖先关系推进
GitHub Latest 与轻量 `dev` tag；较旧提交晚完成不得倒退渠道，分叉必须人工审查。
`dev` 只指向源码提交，不创建另一套 Release 资产；精确 `commit-<SHA>` tag 不移动。
必须核对 tag 最终指向该完整 commit，支持轻量 tag 和 annotated tag；不会移动或删除 tag。
已有正式 Release 不覆盖资产：同 commit、host、jar 且全部资产验证成功时保留原 manifest
和报告，另发本次验证回执；冲突的正式发布或 draft 必须由维护者审查。
匹配的部分 draft 可继续补齐缺少的资产，不使用 `--clobber`。
回执记录实际 API 的 `immutable` 状态；未开启仓库 Release 不可变设置时，不宣称资产不可变。

验证回执 artifact 为 `plugin-release-<完整 commit>`，保留 90 天，文件为
`release-receipt.json`。它记录 Release ID、source/publisher run ID、commit、host/jar hash
以及四个资产的 ID、name、digest。初次选用必须确认源 CI、发布 CI 和回执均成功；
幂等验证的 publisher run 可晚于原 manifest 的创建 run，不改写历史来源。
长期安装固定 Release/asset ID 和 digest，核对 manifest、tag、SHA256SUMS、完整 ZIP 及报告；
不要求已过期的 Actions artifact 或历史 CI API 仍可下载。Release 保留至维护者删除，
不受 Actions artifact 保留期限制，但仍应备份已核对输入。

在新目录取用全部资产（调用前设置已核对的 `SOURCE_COMMIT` 与不存在的目标目录）：

```bash
gh release download "commit-$SOURCE_COMMIT" --repo ai-specs/kestra-plugin-rbac --dir "$RELEASE_DIRECTORY"
cd "$RELEASE_DIRECTORY"
shasum -a 256 -c SHA256SUMS
```

该命令只提供下载和文件摘要检查；部署仓还必须执行上述来源、固定资产 ID、jar/ZIP
一致性与完整报告审计及真实组合验收，不能只检查 jar 或下载成功。
私有仓需要该仓的读取权限；跨仓 `actions: read` 不自动授予私有仓读取权限。
发布 workflow 仅申请 `contents: write`、`actions: read`，不修改仓库不可变设置。
Actions artifact 继续作为源 CI 报告入口，既有消费者迁移由部署仓负责。
离线协议回归可运行 `python3 scripts/test-publish-release.py`，无需 Docker、数据库或相邻构建。
