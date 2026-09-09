# 水印云端出图（T08a）

本包将作者套用自己的云端流程接入服务端任务。H5 保留即时预览；导出时上传本人底图与替换图、提交保存版本，进入“我的云端出图”。离开页面不取消任务，回来可查看、重试、取消或下载。

当前生产者只接受作者自己的草稿与素材，未实现付费流程授权或扭蛋资产交付。未来购买者生产者须检查具体权益并适配来源模型，不能放宽本包归属校验来冒充授权。内容审核通过仍不等于商品上架。

## 数据与执行

第 19 份迁移建立 `WatermarkRenderJob`、`WatermarkRenderInput`。任务固化保存版本、底图和替换值；源码版本、底图及辅助素材以账号复合外键约束，后续草稿编辑不影响已排队任务。

API 的 PostgreSQL 队列采用 `FOR UPDATE SKIP LOCKED` 领取。Worker 通过独立密钥调用内部接口，没有数据库或存储凭证。每次执行建立独立 Chromium sandbox，传入经字节数／SHA-256 核验的内存图片和可信脚本，禁止浏览器网络。沿用 shared 尺寸求解和图层渲染；复杂效果组合及原生编辑仍需验收。

状态为 `queued → running → succeeded`；失败退避后重新排队或进入 `failed`。租约 120 秒，每 25 秒续期；渲染最多 30 秒、单任务总时限 180 秒。自动执行最多 3 次，普通失败 5 秒后再领取；人工重试最多 5 次，重置本轮自动计数。用户可取消排队／执行中任务。

请求 UUID 及内容用于创建幂等，操作 UUID 与任务修订保护重试／取消。回传需要有效租约，重复成功回传须匹配完成租约与文件摘要。每次上传独立对象键，只有提交成功的对象可下载，迟到执行或重复回传不会删除正确成品。任务与审计同事务提交，存储网络操作在数据库锁外进行。

## 接口与权限

| 调用方 | 接口 | 范围 |
| --- | --- | --- |
| 用户 | `POST /api/me/watermark/renders` | 本人保存版本、底图及声明的替换槽位 |
| 用户 | `GET /api/me/watermark/renders`、`/:id` | 本人任务状态与分页 |
| 用户 | `POST /:id/retry`、`/:id/cancel` | 状态、修订和并行数量校验 |
| 用户 | `GET /:id/content` | 本人 PNG，实际读取并检查大小、摘要及存储私有性 |
| 后台 owner | `/api/admin/watermark-renders` 及 `/:id/retry`、`/:id/cancel` | 状态和异常处理，不提供用户底图或成品像素 |
| 内部 Worker | `/api/internal/watermark-render/claim`、`/:id/heartbeat`、`/:id/materials/:materialId`、`/:id/complete`、`/:id/fail` | 独立密钥、执行租约；内部接口不进入公开 OpenAPI |

后台 viewer 不能查看或操作用户出图记录。作者账号失效后拒绝新请求、下载和续租，任务不再领取。

## 工程限制和部署

每账号最多 5 个未完成任务、200 条总记录、24 小时内创建 50 次。这是资源保护，不是会员套餐或商业额度。输入最多 64 份素材、总计 40 MB，单份按素材服务限制 8 MB；目标最长边 4096、面积最多 16,777,216。输出 PNG 最多 20 MB，账号成品空间 256 MB；拒绝时不扣款或创建商业权益。

API 和 Worker 共用独立 `WATERMARK_WORKER_TOKEN`。留空时拒绝新建任务。生产部署目录 `.env` 另设 `COMPOSE_PROFILES=render` 启用 Worker；仅填密钥不会启动进程。该 profile 提供非 root、只读文件系统、临时空间、内存／CPU／进程限制和沙箱。密钥不进入客户端、日志或镜像。上传结果不确定且无法读回数据库时保留文件；孤立对象回收及用户删除／额度释放尚待后续实现，不能自动删除未知对象规避这一缺口。

后台入口 `/renders`，用户入口 `/watermark/renders`。当前接通 H5 下载和微信长按保存，原生相册保存尚待实现。Linux 镜像及目标服务器是否实测通过，以本包验证记录为准。

## 验证

`pnpm test:integration` 包含真实 PostgreSQL、HTTP、MinIO 及 Worker 子进程；`pnpm test:e2e` 覆盖后台操作；`pnpm test:e2e:mobile` 覆盖上传、响应丢失重试、刷新、PNG 解码和切号隔离。`pnpm test:worker-deployment` 在无网络、非 root、只读容器内运行真实渲染测试。

开发机器浏览器成功不能替代 Linux 容器、生产存储、原生 App 或支付验收。
