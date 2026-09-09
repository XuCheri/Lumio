# 双端水印选图与成品保存

T12d，2026-09-10。对应自己的云端流程：选图／替换文字和 Logo → 提交任务 → 查看状态和成品 → 保存。购买授权与扭蛋交付继续依赖 T06–T09。代码、Hermes 构建、系统设备验收分开记录，详见[验证记录](verification/2026-09-10-native-watermark-files.md)。

## 使用行为

- iOS／Android 从系统照片选择器选择一张图片，不要求读取整个相册。原生端按最长边 2560 缩放目标图，Logo 使用 1024；JPEG／HEIC 转为 JPEG，PNG／WebP 等保留为 PNG，避免丢失透明通道。处理后仍超过 8 MB 时提示重新选择较小图片。
- 套用页展示所选原图；提交后去「我的云端出图」查看真实成品。H5 保留即时预览，预览失败会显示提示，不再一直转圈。
- 成功的任务支持「查看成品」。H5 下载 PNG；原生提供「保存到相册」及「保存到文件／分享」。分享窗口不返回可靠的保存结果，因此关闭后不会提示“保存成功”。
- iOS 在点击保存时请求添加照片权限。Android 10 及以上使用现代媒体库创建接口；更旧版本先请求写入权限。拒绝权限会明确提示，并提供系统设置入口；系统分享不依赖相册权限。
- 保存操作完成前阻止重复点击；权限询问、读取图片和请求返回后重新检查当前账号。交给系统相册或分享窗口之后，系统已经执行的保存无法因应用退出而撤回。

## 实现边界

`pick-image.native.ts` 与 `image-file.native.ts` 由 Metro 在原生构建选择，H5 使用同名基础实现。选图转换后的像素嵌入编辑器数据，不依赖选择器临时文件；原生上传按实际 MIME 写入应用缓存临时文件，将带 `bytes()` 的 File 交给 Expo fetch，整个请求及令牌刷新重试完成后清理。T12e 实际设备验证发现并修复了旧 URI 描述对象不兼容的问题。

草稿素材和出图输入共用上传适配器。下载继续经过已登录的私有 API，不生成公开下载链接，不将访问令牌放进 URL。客户端检查 PNG 类型、大小、文件头与任务尺寸；服务端仍负责真实解码和产物验证。

成品保存及分享只使用应用自己的 PNG 临时副本；正常成功、取消分享或异常结束后删除副本。进程被系统杀死时，未清理缓存可能留待系统回收；不宣称已实现崩溃后的主动缓存清扫。不会删除用户相册原图。T12e 将原生私有响应转为自有 File，避免 Expo `Response.blob()` 的 RN 二进制构造错误；读取完成或迟到响应被丢弃时统一调用 `close()` 删除自有响应文件，兼容既有 RN Blob 的释放。

`app.json` 增加中文照片用途说明，阻止相机、录音、媒体位置和相册广泛读取权限进入 Android Manifest。保存能力没有接入相机和视频。

## 自动化与设备验收

```bash
pnpm --filter @lumio/mobile test
pnpm test:mobile-native
# 使用明确指定的独立测试库运行真实 API／H5 旅程
TEST_DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/lumio_test_native_files pnpm test:e2e:mobile
```

`test:mobile-native` 解析 Expo CNG 的实际权限配置，并生成两个平台的 Hermes 字节码、检查资产是否存在；CI 已增加独立 job。此命令没有生成 APK／IPA，也没有启动模拟器。失败运行不会保留该脚本上一轮的通过结果文件。

原生设备的待验收项：

1. 在 iOS／Android 安装实际应用；使用真实 API 登录、重启恢复。
2. 从系统选择器选 JPEG／HEIC、大尺寸照片和透明 Logo；检查方向、透明度、取消及拒绝权限。
3. 提交云端任务、等待完成、打开预览；保存到相册后重新打开文件，核对像素及尺寸。
4. 拒绝添加照片后打开系统设置、授权、返回重试；通过系统分享保存文件，并验证取消不会误报成功。
5. 下载或权限询问中退出／切换账号，验证不会把旧账号的成品显示给新账号。
6. Android Activity 被系统回收时的选图结果恢复、后台退出与磁盘不足；这部分还没有设备证据，待继续补齐。

T12e 已补齐本机项目内 JDK、Android SDK 与专用模拟器，新增[Android APK 和系统流程测试](android-native-testing.md)；具体通过范围见其验证记录。当前仍没有完整 Xcode，iOS 原生安装、实体手机和商店签名包未验收。上面的设备清单继续作为完整验收范围，不能因一个 Android 模拟器旅程通过就整体勾选。

## API 依据

- [Expo SDK 56 ImagePicker](https://docs.expo.dev/versions/v56.0.0/sdk/imagepicker/)：系统选图与 Android Activity 回收说明。
- [ImageManipulator](https://docs.expo.dev/versions/v56.0.0/sdk/imagemanipulator/)：图片转换、尺寸、PNG／JPEG 与 base64 输出。
- [FileSystem](https://docs.expo.dev/versions/v56.0.0/sdk/filesystem/)：应用缓存及文件 API。
- [MediaLibrary 迁移说明](https://docs.expo.dev/guides/sdk-libraries-migration/media-library/)：现代 Asset API 与旧版保存入口的区别。iOS 保留支持仅添加照片的 legacy 保存接口，Android 使用现代 Asset 创建。

实现同时核对了安装版本的 TypeScript 和 Kotlin／Swift 源码。类型检查曾发现 Asset 是 JavaScript 包装对象、没有 `release()`；已移除该错误调用。不能由“JavaScript 已打包”推断所有原生接口在运行时可用。
