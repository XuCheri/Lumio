# 发布容量保护与 H5 恢复

更新：2026-09-09。对应 T13，验证见[本轮记录](verification/2026-09-09-deployment-recovery.md)。本轮处理服务器磁盘耗尽和 H5 直接同步导致的部分发布；不改变数据库模型、业务接口或 Nginx 配置。

## 容量与构建

API 工作流在同步源码前、构建前各检查一次部署目录和 Docker 所在文件系统，默认要求至少 4 GiB 可用空间和 10,000 个空闲 inode。API 构建与 H5 发布共用部署用户的主机锁，最多等待 15 分钟，避免同时进行容量维护和发布。空间不足时：

1. 回收超过 1 小时、未使用的 Docker 构建缓存。
2. 如仍不足，仅考虑具有 `io.lumio.application=lumio`、对应 component 和当前 Compose 项目／服务标签的未使用镜像；保留所有运行及停止容器引用、所有带标签镜像，以及每个服务最新两个无标签备用镜像。
3. 删除前再检查标签，不使用强制删除。仍不足则失败退出，不开始构建。

旧镜像没有新增的明确归属标签，不会被本脚本自动删除。脚本不删除容器或数据卷，也不执行全局镜像清理。4 GiB 是开始构建的下限，无法保证任意体量的后续构建不会用尽磁盘；需要结合日志持续调整服务器容量。

API 和后台 Dockerfile 将依赖安装放在完整源码复制之前。业务源码更新可以复用依赖层；依赖清单或 Prisma 模型变化仍会重新安装。

```bash
python3 /opt/lumio/deploy/scripts/deployment-space.py check-api /opt/lumio
python3 /opt/lumio/deploy/scripts/deployment-space.py build-api /opt/lumio --revision FULL_VERIFIED_GIT_SHA
```

## H5 发布

CI 为全部文件记录 SHA-256、大小及提交 SHA，并生成压缩包。服务器先接收至部署用户的私有目录 `~/.cache/lumio-deploy/web-<路径摘要>/upload-<运行号>-<次数>/`，该目录权限 700，不放进 Nginx 根目录。

发布前验证路径、文件类型、指纹文件名、全部内容摘要、HTML 资源引用、版本标记和总量上限（512 MiB／10,000 文件）。仅特许 Expo 的 `_expo/.routes.json` 和 `assets/__node_modules/.pnpm/` 已知路径；其他隐藏文件、软硬链接、特殊文件和越界成员拒绝。

通过后依次执行：

1. 为将被替换的页面及元数据保存私有备份，并持久记录 `pending.json`。
2. 安装全部指纹资源，保留旧资源；同名指纹文件内容不同则拒绝覆盖。
3. 逐个原子替换页面及路由元数据，最后替换 `deploy-version.txt`。
4. 通过服务器本机 Nginx 校验首页、资料编辑页、版本标记及全部指纹资源的实际响应摘要。
5. 保存 `current.json`，将恢复记录提交为 `rollback.json`。

任一步发布／内部 HTTP 验证失败，自动恢复旧页面和版本。进程被强制中断而无法执行清理时，下次发布先处理 `pending.json`；也可以手工恢复。外部文件被改动或备份损坏时停止恢复，保留证据供排查，不覆盖未知内容。

这是文件级原子替换。现有根目录由 root 管理，当前方案不切换整站目录；短暂发布期间可能同时存在两代页面，但两代指纹资源都会保留。可选公网 URL 的工作流后置探测失败不会自动回滚已经通过内部验证的发布。

## 故障操作

用现有部署用户执行，不需要 sudo：

```bash
# 恢复尚未完成的一次发布；没有 pending 时不改文件
python3 /opt/lumio/deploy/scripts/publish-h5.py recover /var/www/lumio-mobile

# 有 pending 时先恢复 pending；否则恢复最近一次成功发布之前的页面
python3 /opt/lumio/deploy/scripts/publish-h5.py rollback /var/www/lumio-mobile

curl --fail http://127.0.0.1/deploy-version.txt
curl --fail http://127.0.0.1/profile/edit
```

恢复后检查页面及其资源，并重新运行目标提交的工作流。这里只回滚 H5；API、数据库迁移及业务数据不在该命令的恢复范围内。若磁盘连恢复所需的少量元数据都无法写入，需要先释放空间，再运行 recover。

私有目录中超过 24 小时的本工具暂存／备份目录会被清理，但保留 pending 和最近一次 rollback 引用的备份。公网指纹资源暂不自动删除，避免影响尚未刷新的页面；后续需补充受控保留策略及容量告警。
