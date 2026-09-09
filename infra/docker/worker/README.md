# Chromium 沙箱配置

`seccomp.json` 基于 [Playwright v1.63.0](https://github.com/microsoft/playwright/blob/v1.63.0/utils/docker/seccomp_profile.json)，许可证见本目录 `PLAYWRIGHT-LICENSE`。保留原配置其他系统调用限制并允许 Chromium 创建用户命名空间；本项目仅移除 `chroot` 规则的外层 capability 条件，使 `cap_drop: ALL` 时 Chromium 仍能在自己新建的用户命名空间内收窄文件系统。外层容器不增加 capability；配置用途见 [Playwright 官方 Docker 文档](https://playwright.dev/docs/docker#recommended-docker-configuration)。

Worker 以非 root 用户运行，Chromium 显式开启 sandbox。不要改成 privileged、seccomp=unconfined 或关闭 Chromium 沙箱来绕过启动错误。服务只执行项目自带渲染器及校验后的流程数据，浏览器中的全部网络请求被拦截。

上线前在目标服务器检查用户命名空间及容器运行条件，执行 Worker 镜像中的真实渲染测试。本地成功不替代目标服务器验证。
