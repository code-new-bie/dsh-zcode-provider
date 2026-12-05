# 模型配置兼容说明

0.4.2 推荐打开 Desktop 设置 → 模型，在页面底部 ZCode · GLM Coding Plan 区域选择地区 → 添加 GLM 模型 → 确认添加，再在同一页面上方的对应 Provider 原生编辑器填写密钥。若刚添加未显示，重新进入模型设置。插件使用 settings.mutate 的单条路径写入及 revision 校验，发现同名配置时不覆盖。若设置服务不可用或拒绝写入，回退到手动设置。添加自定义模型 API，使用正确区域的付费套餐密钥。保留原有 DeepSeek 及其他供应商，禁止整个 providers 字典被新字典覆盖。

## 0.2.2-rc.5

官方原生模型配置使用 llm-pi-ai 的 providers 字典，而不是独立 provider 插件。以下仅为一个国内 route 示例（不含真实密钥）；需要合并到现有 llm-pi-ai 的 config.providers 下，**不是直接追加一个替换整个配置的 patch**。通过设置页面保存更安全。若手动编辑用户 profile，先备份并完整保留其余字段、其他 provider 及现有配置。

```yaml
zcode-coding-plan-cn:
  displayName: ZCode Coding Plan (BigModel)
  apiKeyEnv: ZCODE_CODING_PLAN_CN_API_KEY
  api: anthropic-messages
  baseURL: https://open.bigmodel.cn/api/anthropic
  reasoning: max
  models:
    - id: glm-5.4
      name: GLM-5.4
      contextWindow: 1000000
      maxTokens: 131072
      input: [text, image]
      reasoningEfforts:
        low: low
        high: high
        max: max
    - id: glm-5.3-flash
      name: GLM-5.3-Flash
      contextWindow: 1000000
      maxTokens: 131072
      input: [text, image]
      reasoningEfforts:
        low: low
        high: high
        max: max
```

国际版 route id 为 zcode-coding-plan-global，displayName 改为 ZCode Coding Plan (Z.ai)，apiKeyEnv 为 ZCODE_CODING_PLAN_GLOBAL_API_KEY，baseURL 为 https://api.z.ai/api/anthropic；其他相同。已发布 0.2.2-rc.5 源码 schema 包含 forceAdaptiveThinking 字段；一键添加将其写入每个模型的 compat，但实际推理请求仍待验证。若旧宿主拒绝能力字段，先核对实际版本的模型配置 schema，不强行写入。设置页面若能指定凭据引用，使用上述专属名称；如果不支持，通过启动环境配置。不要将 key 放在 YAML 中。

## 新版 Provider Row

[provider-rows.yml](../providers/provider-rows.yml) 是可选 overlay，保留两个独立原生 route 配置和模型能力。仅在实际发布的宿主导出 @deepseek-ai/dsh-llm-pi-ai/provider 且其 schema 接受字段时使用。不要在 0.2.2-rc.5 上加载此 overlay。暂未验证新宿主正式版本；默认安装包不加载它。

参考：https://deepseek-harness.github.io/deepseek-harness/en/guide/providers
