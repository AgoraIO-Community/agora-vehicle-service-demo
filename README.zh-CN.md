# Agora Auto Service Advisor Demo

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

本文仅翻译文档；应用界面使用英语。语音对话使用英语。

输入年款、品牌、车型和简短症状，也可选择示例车。玻璃水低液位示例提供 Mazda 美国官网手册原文和链接。用语音或点击选择服务与时段，复核日期、时间、时区后明确确认。门店为虚构，启用写入后会创建真实 Cal.com 预约。

**[在线试用 →](https://agora-vehicle-service-demo.vercel.app/?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_live_demo_v1)**

![Auto Service Advisor recipe cover](docs/recipe-cover.webp)

**[Explore more voice AI demos on Agora Recipes →](https://recipes.agora.io/topics/popular-use-cases?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_topics_v1#recipes)**

[![Agora](https://img.shields.io/badge/Voice_AI-Agora-099DFD)](https://www.agora.io/en/products/conversational-ai-engine/)
[![Next.js](https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white)](https://nextjs.org/docs)
[![MIT License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[功能](#features) · [技术栈](#tech-stack) · [本地运行](#run-locally) · [部署到 Vercel](#deploy-to-vercel) · [使用流程](#how-it-works) · [定制](#customize) · [常见问题](#faq) · [更多](#more)

<a id="what-you-can-do"></a>
<a id="features"></a>

## 功能

- 输入年款、品牌、车型和简短症状，也可选择示例车。
- 玻璃水低液位示例提供 Mazda 美国官网手册原文和链接。
- 用语音或点击选择服务与时段，复核日期、时间、时区后明确确认。
- **意见反馈：** 通话结束后告诉我们体验如何、你想做什么。如果这不是你的场景，点击开始按钮下方的 **Don't see your use case?**。自托管时，在 `lib/submit-feedback.ts` 中配置提交方式即可收集反馈。

<a id="tech-stack"></a>

## 技术栈

- **前端：**  Next.js、React、TypeScript。
- **语音 AI：**  Agora Conversational AI v3（`agora-agents` 3.x）、RTC、RTM。v2 版本保留在 [`v2` 分支](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/tree/v2)。
- **模型：**  Deepgram STT、OpenAI LLM、MiniMax TTS。

<a id="quick-start"></a>

<a id="run-it"></a>

<a id="try-it"></a>

<a id="conversation"></a>

## 快速开始

<a id="run-locally"></a>

### 使用 npm 创建项目

使用 Node.js 24 创建完整、可编辑的项目：

```bash
npx agora-vehicle-service-demo@latest my-app
cd my-app
```

然后按照下方步骤安装依赖并配置凭据。目标目录必须不存在或为空；生成器不会安装依赖或配置凭据。`@latest` 使用 npm 最新已发布版本，可能与仓库不同。维护者请参阅 [npm 发布与 Vercel 自动化说明（英文）](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/blob/main/docs/npm-release.md)。

### 本地运行

需要 Node.js 24、pnpm 9.15.9，以及已启用 Conversational AI 的 [Agora 项目](https://console.agora.io/)。

**1. 安装与配置**

克隆或下载本仓库，然后在仓库目录打开终端。如果已用 npm 创建项目，直接在生成的目录继续。

```bash
pnpm install --frozen-lockfile

if [ ! -f .env.local ]; then
  cp env.local.example .env.local
fi
```

在 [Agora Console](https://console.agora.io/) 创建或选择项目。打开 **Manage credentials**，将 **App ID** 和 **Primary certificate** 复制到 `.env.local`（[操作说明](https://docs.agora.io/en/introduction/console-setup)）：

```dotenv
NEXT_PUBLIC_AGORA_APP_ID=your_agora_app_id
NEXT_AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

默认语音和语言模型无需单独配置 API Key。App Certificate 仅限服务端使用，请保存在 `.env.local`，不要暴露在浏览器代码中。配置模板见 [env.local.example](env.local.example)。

**2. 启动应用**

```bash
pnpm run doctor
pnpm run dev --port 3213
```

打开 [http://localhost:3213](http://localhost:3213)，选择 **Talk to a service advisor** 并允许使用麦克风。需要时可请助手总结对话，点击挂断按钮（**End session**）结束。

每次会话满 10 分钟自动结束，点击 Start again 可重新开始。

每个环境的语音和点击入口合计每分钟默认 10 次、每个 UTC 日 100 次，Vercel 还限制每个 IP 每分钟 3 次。已有会话不受影响。共享 Redis 的月度用量预警线为 80%，[独立检查命令及配置](README.md#protect-a-shared-redis-instance)。

<a id="deployment"></a>

<a id="deploy-to-vercel"></a>

### 部署到 Vercel

单进程本地运行可使用内存。Vercel 和多实例部署请配置服务端 `REDIS_URL` 共享十分钟会话。通过 `pnpm run check:redis` 在本机验证跨进程确认和超时恢复。

[![部署到 Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAgoraIO-Community%2Fagora-vehicle-service-demo&env=NEXT_PUBLIC_AGORA_APP_ID%2CNEXT_AGORA_APP_CERTIFICATE&envDescription=Agora%20App%20ID%20and%20App%20Certificate%20from%20Agora%20Console.%20Enable%20Conversational%20AI%20for%20the%20project.&envLink=https%3A%2F%2Fdocs.agora.io%2Fen%2Fintroduction%2Fconsole-setup&project-name=agora-vehicle-service-demo&repository-name=agora-vehicle-service-demo)

1. 点击按钮，将本仓库克隆到你的 Git 账户并导入 Vercel。
2. 选择 **Next.js** 和 Node.js 24。
3. 在 **Environment Variables** 中填写 `NEXT_PUBLIC_AGORA_APP_ID` 和 `NEXT_AGORA_APP_CERTIFICATE`，然后部署。

Community 官方演示站通过 GitHub Actions 在验证通过后部署生产环境。仅修改 README 或文档不会部署；`main` 上的应用、静态资源、依赖和构建配置变更会触发部署。凭据、路径过滤和手动部署详见[维护者部署说明（英文）](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/blob/main/docs/npm-release.md#production-website-deployment-with-github-actions)。生产部署 workflow 仅在 Community 仓库运行。

<a id="how-it-works"></a>

## 使用流程

1. 选择 **Use without voice** 可免凭据试用检索。语音模式需配置 Agora。
2. My 2023 Mazda CX-5 has a low washer fluid warning.
3. 将年款改成 2022，检查未匹配时的提示。
4. 选择检查或保养。结果未明时请联系门店核实，不要重复提交。

语音工具需要指向同一部署的 HTTPS 地址 `AGENT_TOOL_SERVER_URL`。RTM 通知需要 `AGORA_CUSTOMER_ID` 和 `AGORA_CUSTOMER_SECRET`。专用 Cal 日历使用 `CAL_API_KEY`、30 分钟检查和 60 分钟保养两个独立事件。周一至周五波士顿时间 9 点至 17 点，仅收姓名、邮箱。默认只读。 [README](README.md#service-configuration) · [Architecture](ARCHITECTURE.md)

<a id="faq-and-limitations"></a>

<a id="faq"></a>

## 常见问题

### 可以尝试什么？

My 2023 Mazda3 rattles over bumps. Can I book a general inspection?

### 能力范围是什么？

输入年款、品牌、车型和简短症状，也可选择示例车。玻璃水低液位示例提供 Mazda 美国官网手册原文和链接。用语音或点击选择服务与时段，复核日期、时间、时区后明确确认。门店为虚构，启用写入后会创建真实 Cal.com 预约。

### 哪些内容不会实际执行？

不提供诊断、报价、拖车和召回查询。请勿提供 VIN 和车牌。预约联系方式优先在页面填写。

### 为什么无法启动语音会话？

检查浏览器麦克风权限、输入设备、Agora App ID、App Certificate 和 Conversational AI 权限。请使用 localhost 或 HTTPS。运行 `pnpm run doctor` 检查本地配置，再按页面错误提示重试。

### 可以保存对话副本吗？

可以。在 Inspector 中选择 **Export session evidence**，将当前或最近一次通话下载为 JSON。请在开始新通话或刷新页面前导出。

<a id="customize"></a>

### 如何让演示更贴近真实业务？

在 `lib/vehicle-guidance.ts` 补充核验过的来源，并在 `lib/scenario-knowledge.ts` 调整门店目录。

### 如何适配自己的场景？

按你的场景定制 Agent 提示词、业务工具和界面。

### 怎样验证改动？

运行 `pnpm run verify` 检查模板、模拟 API 契约和生产构建。通过实际浏览器语音通话验证对话。详见[场景指南](RECIPE.md)。

## 许可与来源

采用 [MIT License](LICENSE)。请保留[第三方声明](THIRD_PARTY_NOTICES.md)。

场景灵感来自 [LiveKit 首页示例](https://github.com/livekit/agents/tree/main/examples/homepage)，采用独立编写的提示词和虚构示例。

<a id="more"></a>

## 更多

- **[Recipes](https://recipes.agora.io/)：** 探索更多 Agora 演示与集成。
- **[Docs](https://docs.agora.io/en/ai)：** 学习构建和扩展语音 Agent。
- **[Console](https://console.agora.io/)：** 创建项目，管理凭据和用量。
