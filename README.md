# DSH ZCode Provider

DSH Desktop 的 GLM Coding Plan 模型供应商组合包（预览版 0.1.1）。本项目为独立社区项目，与智谱、ZCode 和 DeepSeek 无官方隶属关系。

## 当前范围

本版本使用付费 Coding Plan 官方 API Key，复用 DSH 的原生 pi-ai Provider Row，而不是复制 ZCode 登录态。没有第三方 OAuth 授权证明之前，不读取 ZCode 私有凭据、不模拟官方客户端、不接入 Start Plan、不调用普通余额计费端点。

**状态：实验性预览。未完成真实桌面宿主、付费账号或套餐扣减验证。**

## 安装

要求 DSH Desktop 内置 `@deepseek-ai/dsh-llm-pi-ai`，且该版本导出 `/provider` Provider Row 插件。实际最低宿主版本待验证。

优先在桌面端插件管理器添加 `github:code-new-bie/dsh-zcode-provider`（仅当该版本支持 GitHub bundle 安装）。若仅接受 npm 或本地 tgz，从 GitHub Actions 的 Bundle CI 下载对应平台的 artifact，解压后使用宿主支持的本地包安装方式；也可克隆本仓库执行 `npm pack`。不要将桌面插件安装到另一个 profile。安装后按宿主提示重启。

打开设置 → 模型，选择 ZCode Coding Plan (BigModel) 或 ZCode Coding Plan (Z.ai)，按所属区域填入对应的 **Coding Plan API Key**。只配置自己实际购买的区域。国内团队版须使用团队套餐专属 API Key，个人套餐使用个人套餐 Key；切换密钥前先结束正在进行的任务。本版本不自动识别或切换个人/团队账号。不要将凭据写入仓库、命令行日志或 patch 文件。

预置模型为 glm-5.4 与 glm-5.3-flash，使用官方文档所列 Anthropic Messages 通道。模型元数据使用 1000000 上下文、131072 最大输出（1M / 128K）。ZCode 智能配置对 GLM-5.4 / GLM-5.3 推荐 500000 上下文，与模型能力上限不同；DSH 的压缩规则及实际 Coding Plan Anthropic 端点限制仍须验证。模型 ID、工具调用、推理参数和额度扣减仍需实际验证。根据 ZCode 官方文档，两个模型均声明 text/image 和 low/high/max，默认 max（与 ZCode 默认最高档位一致）。使用 forceAdaptiveThinking 尝试确保 Anthropic 请求传递实际档位，而非仅显示菜单；必须在宿主运行时验证实际请求行为。

卸载通过桌面端插件管理器进行；独立 provider row 不替换已有 provider 字典。若需删除保存的密钥，使用宿主凭据管理界面。若宿主不支持 Provider Row，可卸载并使用原生自定义模型 API 配置，不要修改 app.asar。

## 参考

- [ZCode 模型连接](https://zcode.z.ai/cn/docs/configuration)
- [ZCode FAQ](https://zcode.z.ai/cn/docs/qa)
- [智谱原厂 GLM-5.4 模型规格（阿里云）](https://help.aliyun.com/zh/model-studio/glm-5-4-by-zhipu)
- [GLM 系列模型规格（腾讯云）](https://cloud.tencent.com/document/product/1823/132061)
- [DSH Provider Row](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/llm/llm-pi-ai/README.md)
- [DSH Bundle 发布](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md)

## 验证层级

- `npm test`：静态配置与打包契约检查。
- CI `host-schema`：使用公开 npm DSH 的独立临时 profile，安装、组合、加载 schema、卸载。记录实际 DSH 版本；不是 Desktop 实机测试，不消耗套餐。
- Desktop：使用客户端自己的插件管理器实测；不要用 npm CLI 修改保留的 Desktop profile。
- 真实付费模型：参照 [桌面验收手册](docs/desktop-validation.md)，由账号持有人在本机执行，不提交 API Key。

## 验收清单

1. 桌面插件安装、重启、模型列表展示，原有 DeepSeek 和其他供应商不受影响。
2. 两个区域分别验证对应付费账号；错误密钥、过期套餐和限流必须明确失败，不回退按量接口。
3. 验证流式对话、多轮工具调用、取消、Subagent、压缩和缓存统计。
4. 对照智谱套餐管理页验证额度扣减。
5. 完成卸载和重装验证。

后续：仅在服务方提供正式第三方授权接口且允许本场景时实现 OAuth；套餐额度查询和模型发现亦须先确认公开接口。
