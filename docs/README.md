# Lumio 文档导航

更新：2026-09-12。依据用户明确的一期方向、当前代码及各工作包验证记录整理。

## 从这里开始

| 要回答的问题 | 唯一维护位置 |
| --- | --- |
| 一期做什么、哪些规则尚未确定？ | [一期需求基线](prd-v1.md) |
| 代码实际做到了哪里、有什么缺口？ | [开发现状与差距](project-status.md) |
| 当前结构是什么、接下来怎样演进？ | [架构与演进方案](architecture.md) |
| 下一步做什么、依赖什么、怎样验收？ | [实施路线图](roadmap.md) |
| 怎样按 10 月 1 日正式上线倒排？ | [10 月 1 日上线计划](release-2026-10-01.md) |
| 现在要申请什么、官方地址在哪里、材料谁准备？ | [申请办理清单与官方入口](user-actions.md) |
| 接口和用户流程怎样做自动化测试？ | [自动化测试方案](testing.md) |
| 能否发布？ | [上线验收清单](pre-launch-checklist.md) |
| 如何启动本地工程？ | [项目 README](../README.md)及各包 README |
| Apple 订单怎样绑定购买、验签与到账？ | [Apple 购买核验](apple-iap-verification.md) |
| App 怎样调起 StoreKit、同步未完成购买并隔离账号？ | [App 内购买与恢复](apple-purchase-client.md) |
| 安卓支付宝怎样下单、验签到账与恢复？ | [支付宝 APP 支付](alipay-app-pay.md) |
| 如何在后台核对用户、订单与余额？ | [用户与交易查询](admin-customer-queries.md) |
| 如何维护首页广告、排期和跳转？ | [首页广告管理](home-advertisements.md) |
| 如何准备各期奖池、整理作品并检查缺项？ | [奖池筹备](pool-drafts.md) |
| 怎样正式发布奖池、换版和停售？ | [奖池发布与历史版本](pool-publishing.md) |
| 怎样记录画笔操作、换图重放并在手机导出？ | [可重放水印绘制](watermark-painting.md) |
| 怎样保存自己的水印流程、换设备编辑和套用？ | [水印云端草稿](watermark-cloud-drafts.md) |
| 怎样提交水印审核、预览固定版本并查看审核结果？ | [水印内容审核](watermark-review.md) |
| 怎样提交云端出图、重试与查看私有成品？ | [云端出图任务](watermark-render-jobs.md) |
| iOS／Android 怎样选图、保存到相册或文件，哪些还没验收？ | [双端水印文件接入](native-watermark-files.md) |
| 怎样构建 Android APK 并执行真实系统选图／保存测试？ | [Android 原生功能测试](android-native-testing.md) |
| App 如何处理登录恢复、过期和账号切换？ | [App 会话说明](mobile-session-lifecycle.md) |
| 改密、换号填错为何保留登录，怎样验证？ | [账号操作说明](account-management.md) |
| 注册失败怎样重试，找回密码后旧会话怎样失效？ | [注册与密码恢复](registration-recovery.md) |
| 发布失败、磁盘不足或需要恢复页面？ | [容量保护与 H5 恢复](deployment-recovery.md) |
| 如何部署现有服务？ | [API 部署](DEPLOY-API.md)、[管理后台部署](DEPLOY-ADMIN.md)、[H5 部署](aliyun-staging-deployment.md) |

## 文档规则

- 用户最新明确要求优先于历史文档。当前一期核心为**扭蛋、水印坊**，首页和会员配套，并建设运营后台及后端。
- 需求基线只写产品范围与待决规则；现状文档只记录有代码或验证依据的状态；路线图集中维护任务。避免在多处复制进度勾选。
- 上线计划维护日期、职责及发布检查点，引用路线图任务编号；不再复制一份任务完成状态。2026-10-01 为用户确认目标，平台、资源及范围建议需明确区分。
- “用户已确认”“工程建议”“待确认”分别标注。建议的模型、接口和规则不能写成已实现或已拍板。
- 页面可点击、本地模拟、服务端实现、真实环境验收是不同状态。新增表、凭证校验或测试通过均不等于业务闭环完成。
- 修改接口时同步 DTO、共享契约、OpenAPI 快照及消费方；修改数据模型时提交迁移并说明存量数据处理。
- 完成任务时同步现状、路线图和相关验收证据。文档的日期及验证环境必须随结果更新。

## 研究材料与历史

下列材料保留设计背景，不能直接用作当前范围或完成度依据；其中外部产品、版本、商业及平台规则没有在本轮重新核验。

- [水印编辑器研究](watermark-editor-tech-research.md)
- [水印流程市场研究](watermark-flow-marketplace-plan.md)
- [栅格绘画研究](watermark-raster-painting-plan.md)
- [竞品覆盖历史材料](competitor-coverage.md)
- [整理前文档快照](archive/2026-09-07/README.md)：保留旧计划、PR 记录和线下事项线索。

[TODO 入口](TODO.md)只做导航，不再维护第二份任务清单。
