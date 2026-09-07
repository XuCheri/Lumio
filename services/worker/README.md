# @lumio/worker · 待建设

此目录目前只有说明，没有 package.json、队列消费或渲染服务。不能通过根级 dev 命令启动 Worker。

一期水印坊需要持久化出图任务：接收已授权的流程版本与输入素材，渲染并保存成品，记录状态，支持幂等重试和失败恢复。具体建设归属[路线图 T08](../../docs/roadmap.md)。

建议将队列用于图像异步任务，复用 shared 的流程求解语义；服务端渲染器需独立验证，H5 Canvas 实现不能直接当 Node 渲染服务。

隐形盲水印是否首发强制取决于需求 D04。现有 traceId／WatermarkTrace 模型预留不等于已实现嵌入和反查。完整设计见[架构方案](../../docs/architecture.md)，验证要求见[测试方案](../../docs/testing.md)。
