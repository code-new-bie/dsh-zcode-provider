# DSH ZCode Provider

DSH Desktop 的付费 GLM Coding Plan 模型配置与额度插件（发布候选版 1.0.0-rc.2）。独立社区项目，与智谱、ZCode 和 DeepSeek 无官方隶属关系。

## 兼容性与状态

V0.1.2 的真实 CI 在 DSH 0.2.2-rc.5 上发现 `@deepseek-ai/dsh-llm-pi-ai/provider` 尚未导出。1.0.0-rc.2 继续兼容旧宿主，默认安装只加载 Host/Client 插件；用户可在设置 → 模型页面底部的 GLM Coding Plan 区域明确确认后，通过原生 settings.mutate 一键添加所选地区的模型供应商。不会在安装时自动写配置，也不会覆盖同名或已有模型供应商。新版本专用 Provider Row 另存为 [providers/provider-rows.yml](providers/provider-rows.yml)，仅在实际宿主导出该接口且 schema 验证成功时手动作为 overlay 使用。

目前已有原生 slot 客户端和 Host RPC 代码、模拟请求测试；仍需要 Windows DSH Desktop 实机验收，不保证客户端已经成功渲染。

## 1.0.0-rc.2 协议兼容修复

保留 Anthropic 默认预设，也识别用户手动选择的官方 Coding Plan OpenAI Chat Completions / Responses 协议，要求区域、Base URL 与专用凭据引用匹配。参考 [国内官方接入文档](https://docs.bigmodel.cn/cn/coding-plan/quick-start) 和 [国际官方接入文档](https://docs.z.ai/devpack/quick-start)。遵守套餐规定的使用环境；协议兼容不等同于获得第三方客户端授权。

| 协议 | 国内 Base URL | 国际 Base URL |
| --- | --- | --- |
| anthropic-messages | https://open.bigmodel.cn/api/anthropic | https://api.z.ai/api/anthropic |
| openai-completions | https://open.bigmodel.cn/api/coding/paas/v4 | https://api.z.ai/api/coding/paas/v4 |
| openai-responses | https://open.bigmodel.cn/api/v1 | https://api.z.ai/api/v1 |

切换 OpenAI 协议后若仍保留 `forceAdaptiveThinking`，设置卡片会提示修复协议兼容参数。明确确认后通过带 revision 的路径级 unset 仅移除当前供应商、models、modelOverrides 中不兼容的此字段，不重置其他配置。地址与协议不匹配时须先手动纠正；如果宿主拒绝加载该供应商，先在配置文件备份后手动删除此字段。保留其他有效 compat 字段。此修复不保证其他兼容字段或网关模型能力均已验证。OpenAI 协议真实模型调用和额度扣减仍待实测。

## 1.0.0-rc.1 发布候选版

本版冻结实验功能。禁用或卸载插件时取消在途模型连接测试和额度查询；测试期间更换凭据则丢弃旧结果。新增 Windows 已安装宿主 Schema/Connection 检查，以及 Linux 隔离 CLI profile 从 0.6.0 卸载后重新安装候选包的检查。它们不是 Windows Desktop 原位升级实测。保留现有 Provider、Key、模型能力配置和原生卡片，不执行自动迁移。

发布前实机验收见 [Release Candidate 验收清单](docs/release-acceptance.md)。

## 0.6.0 稳定化

V0.5.0 已取得 Windows DSH Desktop 用户反馈：国内原生 Provider 卡片、Lite 积分额度及 GLM-5.3-Flash 短文本请求成功。此反馈不覆盖全部平台、套餐类型或模型能力。

- 已配置的原生 Provider 卡片进入页面时读取一次额度（60 秒内可复用同一凭据的缓存），无定时轮询。手动刷新绕过缓存；已有同凭据的在途查询会合并。
- 更换密钥时隔离旧在途查询，返回前再检查凭据；禁用插件时取消在途额度请求。
- 只显示服务端实际返回的积分数与重置时间；无法取得绝对值时仍显示百分比，不估算。
- 模型测试展示首段可见文本时间、总耗时、已知 Token 统计与脱敏错误代码，避免把思考输出当成可见文本；不返回原始错误、请求正文或密钥。
- 额度响应体限制 256 KiB，10 秒请求超时覆盖响应读取。

## 0.5.0 原生供应商卡片

- 设置 → 模型 → 对应 ZCode Coding Plan 卡片：原生 API Key 编辑、套餐额度、模型连接测试集中在同一卡片。
- 页面底部只保留国内/国际添加入口，以及按需展开的备用诊断。插件仅为自己的两个 route 渲染卡片扩展。DSH 的 keyed slot 由同一 adapter 家族共享，使用低优先级以免覆盖常规优先级的其他插件；如卡片被其他插件占用，使用底部备用诊断。
- 模型测试必须明确确认，使用 DSH 原生 llm.stream、固定测试文本、low 推理及 128 最大输出 Token，30 秒取消信号；可能消耗少量真实套餐额度。只有收到非空文本和正常终止才算通过，结果只返回耗时及已知用量数字，不返回生成正文、推理或密钥。不代表工具调用等已通过。
- 暂时移除实验性模型目录的 UI，保留只读模块及回归测试，不自动修改模型列表。优先使用 DSH 原生模型管理。

## 0.4.3 额度查询修复

兼容新版积分额度 `CREDIT_LIMIT` 和旧版 `TOKENS_LIMIT`；仍支持 `TIME_LIMIT` MCP 窗口。新增脱敏诊断分类（HTTP 状态、请求超时、服务拒绝、空额度、未知额度类型、重复窗口等），不会显示原始响应或密钥。若团队版返回空额度，可能需组织级查询权限；本版不猜测或自动填写组织参数。参考 [智谱官方反馈中的积分额度响应](https://github.com/zai-org/feedback/issues/1353)。

## 0.4.2 原生设置集成

使用 DSH 0.2.2-rc.5 已公开的 Models footer 扩展槽位，不再注册 shell.overlay，不替换原生 Provider 卡片。已有模型、凭据和 Host RPC 保持不变。没有独立的密钥表单，继续使用宿主原生 API Key 编辑器。若宿主没有声明 Models footer，插件不会注入替代浮窗；请核对宿主版本。

## 0.4.1 激活修复

修复 Desktop 启用失败 `cannot get property "webServer" without inject`：不再调用依赖 WebServer 的独立 `connection.rpc.handle`，改为原生 `connection.fetch.register` 精确路由与客户端共享 `/api` RPC envelope。无需添加 WebServer 或修改宿主。显式声明 settings 依赖。CI 增加真实已安装 Connection 服务的无 WebServer 激活与 owner / 非 owner 请求测试；不是完整 Desktop GUI 实测。

## 安装

在桌面插件管理器添加 `github:code-new-bie/dsh-zcode-provider`（取决于宿主支持的安装来源），或下载 [Bundle CI](https://github.com/code-new-bie/dsh-zcode-provider/actions) 生成的 TGZ 安装包。也可在源码目录执行 `npm pack`。只使用 Desktop 自身插件管理器安装，不用独立 CLI 改动 Desktop profile。按宿主提示重启。

旧版 0.1.x 用户须卸载旧组合包再安装 1.0.0-rc.2，检查旧的 /provider 行已从组合配置消失，避免启动错误。

## 连接模型

1. 打开 DSH 设置 → 模型，滚动至页面底部的 ZCode · GLM Coding Plan 区域，选择国内或国际，点击添加 GLM 模型并确认。新增操作仅写入 llm-pi-ai 的单个 providers 路径，使用宿主 revision 防止并发覆盖。已存在的同名配置不修改；失败时保留原配置。
2. 在同一页面上方编辑新增供应商（若列表尚未更新，重新进入模型设置），使用原生 API Key 输入框填写对应付费套餐专属密钥并保存。插件不会读取 ZCode 登录态，也不会把密钥放进模型配置。
3. 在对应原生供应商卡片点击测试连接并确认，再在会话模型选择器选用 GLM。若宿主不提供可写 settings 服务，则使用原生 Models 手动添加，按账号所属区域填写：

| 字段 | 国内 BigModel | 国际 Z.ai |
| --- | --- | --- |
| Provider 名称 | ZCode Coding Plan (BigModel) | ZCode Coding Plan (Z.ai) |
| API 协议 | Anthropic Messages | Anthropic Messages |
| Base URL | https://open.bigmodel.cn/api/anthropic | https://api.z.ai/api/anthropic |
| 凭据引用 | ZCODE_CODING_PLAN_CN_API_KEY | ZCODE_CODING_PLAN_GLOBAL_API_KEY |

使用对应区域付费 Coding Plan API Key，个人和团队专属密钥不得混用。只配置实际购买的区域。不要使用普通按量计费端点。额度插件仅查询上述两个专属凭据名，不自动扫描其他平台或其他 Key。若宿主不允许在 Models 页面设置凭据引用，参考 [模型配置说明](docs/provider-setup.md)，或在启动环境安全设置对应变量。勿把密钥写入 patch、日志或命令历史。

模型 ID：glm-5.4、glm-5.3-flash；声明 1000000 上下文、131072 最大输出，text/image 和 low/high/max 推理档位。实际 Coding Plan 网关与宿主适配能力需验证。ZCode 智能配置的 500K 推荐上下文不等于模型能力上限。原生设置预置及新宿主的可选 overlay 均含 forceAdaptiveThinking；已发布 0.2.2-rc.5 的源码 schema 包含该字段，真实请求参数仍需实测。

## 原生额度面板（实验性）

插件通过原生 `settings.models.provider-card` 在对应供应商卡片显示额度和测试入口，底部 `settings.models.footer` 只提供添加与备用诊断。不注册浮动面板。点击对应供应商的刷新额度：

- 查询 5 小时、每周和 MCP 月度窗口（存在时），显示剩余百分比及重置时间。
- 套餐档位由服务端返回，未知字段明确显示未知；不推断个人/团队类型。
- Host 只通过 DSH `credentials.resolve` 读取固定区域凭据；客户端不接收已保存的 API Key；输入密钥使用 DSH 原生 Models 页面。
- 共享 `/api` 精确路由由 DSH 原生认证及 owner Peer 授权保护，固定 endpoint 和区域；仅在已配置卡片首次读取或用户手动刷新时访问官方 HTTPS 域名，不自动轮询。
- 60 秒内同一凭据的普通读取复用成功响应；手动刷新绕过缓存，同区域同凭据在途请求合并；查询结束时复查密钥，不持久化缓存。
- 网络超时 10 秒、拒绝重定向；错误不会返回原始响应或密钥。

界面通过原生 slot 挂载，不修改 app.asar、不注入宿主 CSS、不启动后台代理。额度查询失败不影响模型调用。额度匹配遵循 [ZCode 额度 API 文档](https://github.com/zai-org/ZCode/blob/main/docs/coding-plan-quota-remaining-api.md)：5 小时与每周窗口同时兼容 TOKENS_LIMIT / CREDIT_LIMIT；每周窗口按 unit=6 判断，不限制 number。原始 API Key 鉴权（不添加 Bearer），剩余百分比为 100 减已用百分比。国内 Lite 积分响应已获实机成功反馈；国际版、其他档位和团队套餐仍待验证。

CLI 备用查询：在本地源码目录或解包目录中，安全设置对应环境变量后运行 `node lib/quota.mjs cn` 或 `node lib/quota.mjs global`。

## 模型目录（保留实验模块，暂不展示）

0.5.0 起暂时取消目录查询界面，仍保留受控只读 RPC 和模块测试，供后续兼容性验证。仅在明确点击后使用当前区域的专用 Coding Plan 凭据，尝试访问对应 Anthropic 网关的标准 `/v1/models` 列表接口。ZCode 官方确认 Anthropic 推理端点，但尚未确认 Coding Plan 网关实现模型列表操作，因此 404/405/501 显示不支持，不切换至普通按量端点。

查询只读；仅展示返回的 GLM 模型 ID，不自动新增、移除或改写预置模型，不将列表结果视为套餐可用性证明。未返回的容量保持未知；max_input_tokens 不是总上下文容量。限制响应 256 KiB、最多 100 个唯一 GLM 模型，拒绝重定向、10 秒超时。列表可能不完整。客户端不会收到密钥。

个人/团队套餐身份：仍由用户选择对应付费套餐专用 Key，不根据套餐档位或模型列表推断身份；同一地区暂不支持同时保存两个身份。

## 验证与卸载

- `npm test`：静态配置、RPC、凭据隔离、缓存、客户端 slot 注册、revision 保护、官方额度规则及模型目录查询的模拟测试。
- CI `host-schema`：固定 0.2.2-rc.5 已发布 DSH，使用真实已安装的 pi-ai adapter Config 验证两组预置模型，再执行隔离 profile 安装、组合及 schema 检查、卸载。包含原生 Connection 的 owner-only RPC 和连接测试确认门禁（使用假 LLM，无网络）；不代表 Desktop 实际渲染或真实付费模型调用通过。
- 真实账号与 Desktop 测试：[桌面验收手册](docs/desktop-validation.md)。
- 卸载通过桌面插件管理器；本版手动添加的模型供应商由用户自行保留或移除，不应由插件删除。凭据通过宿主凭据设置管理。

## 发布

GitHub Actions 的 Bundle CI 提供手动预发布选项；只有 Windows/Linux 打包、固定宿主 Schema/Connection 验证以及旧版卸载重装检查均成功时才会发布 GitHub prerelease，并附带 TGZ 和 SHA-256 校验文件。默认 push 不发布。当前版本仍为 RC，不代表所有付费套餐及桌面 GUI 已验收。

## 当前限制

未实现 ZCode 登录 OAuth 复用、自动续期、自动识别个人/团队套餐、模型自动同步。旧版 Provider 通过确认后的原生设置写入实现；当前测试为模拟 settings 服务测试，V0.4.1 已有用户反馈面板及添加成功；V0.4.2 已收到用户关于额度面板的实际反馈；V0.5.0 国内卡片、额度和 Flash 文本调用已有实机成功反馈；RC 的升级、生命周期和 GLM-5.4 真实请求仍待实机复验。保留只读模型目录模块，暂时取消不稳定的查询界面，不自动采用未经核实的模型元数据。ZCode 的 OAuth 与短期 Project Access Token 是其账号认证流程；未确认官方开放第三方客户端注册或原始模型授权接口。未找到正式第三方授权接口，不读取 ZCode 私有令牌，不模拟官方客户端，不接入 Start Plan。真实付费接口和桌面 GUI 尚待实机验证。

## 参考

- [ZCode 模型连接](https://zcode.z.ai/cn/docs/configuration)
- [ZCode FAQ](https://zcode.z.ai/cn/docs/qa)
- [DSH 模型配置](https://deepseek-harness.github.io/deepseek-harness/en/guide/providers)
- [DSH Provider Row](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/llm/llm-pi-ai/README.md)
- [DSH 客户端 slot](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/slots.md)
