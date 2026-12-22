# Agora Auto Service Advisor Demo

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

この文書のみ翻訳しています。画面は英語です。会話は英語です。

年式、メーカー、車種、簡単な症状を入力します。サンプル車も選べます。ウォッシャー液の警告について Mazda 米国版取扱説明書の抜粋とリンクを表示します。音声または画面でサービスと空き枠を選択し、日時とタイムゾーンを確認して予約します。店舗は架空です。書き込みを有効にすると実際に Cal.com に予約されます。

**[オンラインデモを試す →](https://agora-vehicle-service-demo.vercel.app/?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_live_demo_v1)**

![Auto Service Advisor recipe cover](docs/recipe-cover.webp)

**[Explore more voice AI demos on Agora Recipes →](https://recipes.agora.io/topics/popular-use-cases?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_topics_v1#recipes)**

[![Agora](https://img.shields.io/badge/Voice_AI-Agora-099DFD)](https://www.agora.io/en/products/conversational-ai-engine/)
[![Next.js](https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white)](https://nextjs.org/docs)
[![MIT License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[機能](#features) · [技術構成](#tech-stack) · [ローカル実行](#run-locally) · [Vercel へのデプロイ](#deploy-to-vercel) · [使い方](#how-it-works) · [カスタマイズ](#customize) · [よくある質問](#faq) · [関連リンク](#more)

<a id="what-you-can-do"></a>
<a id="features"></a>

## 機能

- 年式、メーカー、車種、簡単な症状を入力します。サンプル車も選べます。
- ウォッシャー液の警告について Mazda 米国版取扱説明書の抜粋とリンクを表示します。
- 音声または画面でサービスと空き枠を選択し、日時とタイムゾーンを確認して予約します。
- **フィードバック：** 通話後に使い心地と作りたいものを伝えられます。用途が合わない場合は、開始ボタンの下の **Don't see your use case?** を選びます。セルフホストの場合は、`lib/submit-feedback.ts` で送信先を設定すると回答を収集できます。

<a id="tech-stack"></a>

## 技術構成

- **フロントエンド：**  Next.js、React、TypeScript。
- **音声 AI：**  Agora Conversational AI v3（`agora-agents` 3.x）、RTC、RTM。v2 版は [`v2` ブランチ](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/tree/v2)にあります。
- **モデル：**  Deepgram STT、OpenAI LLM、MiniMax TTS。

<a id="quick-start"></a>

<a id="run-it"></a>

<a id="try-it"></a>

<a id="conversation"></a>

## はじめに

<a id="run-locally"></a>

### npm でプロジェクトを作成

Node.js 24 で編集可能なプロジェクト全体を作成します。

```bash
npx agora-vehicle-service-demo@latest my-app
cd my-app
```

続いて、以下の手順で依存関係と認証情報を設定してください。作成先は存在しないか、空のディレクトリである必要があります。生成ツールは依存関係のインストールや認証情報の設定を行いません。`@latest` は npm の最新公開版を使用するため、リポジトリと異なる場合があります。メンテナー向けの説明は [npm リリースと Vercel 自動化（英語）](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/blob/main/docs/npm-release.md) を参照してください。

### ローカル実行

Node.js 24、pnpm 9.15.9、Conversational AI を有効にした [Agora プロジェクト](https://console.agora.io/)が必要です。

**1. インストールと設定**

このリポジトリをクローンまたはダウンロードし、そのディレクトリでターミナルを開きます。npm で作成した場合は、生成先のディレクトリで続けます。

```bash
pnpm install --frozen-lockfile

if [ ! -f .env.local ]; then
  cp env.local.example .env.local
fi
```

[Agora Console](https://console.agora.io/) でプロジェクトを作成または選択します。**Manage credentials** を開き、**App ID** と **Primary certificate** を `.env.local` にコピーします（[手順](https://docs.agora.io/en/introduction/console-setup)）。

```dotenv
NEXT_PUBLIC_AGORA_APP_ID=your_agora_app_id
NEXT_AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

デフォルトの音声・言語モデルには別途 API キーは不要です。App Certificate はサーバー専用です。`.env.local` に保存し、ブラウザーのコードに公開しないでください。設定例は [env.local.example](env.local.example) を参照してください。

**2. アプリを起動**

```bash
pnpm run doctor
pnpm run dev --port 3213
```

[http://localhost:3213](http://localhost:3213) を開き、**Talk to a service advisor** を選んでマイクの使用を許可します。必要に応じて要約を依頼し、終了ボタン（**End session**）で通話を終えます。

各セッションは10分後に自動終了します。続けるには Start again を選択してください。

音声と画面からの新規セッションは環境ごとに毎分 10 件、UTC の 1 日あたり 100 件までです。Vercel では IP ごとに毎分 3 件までです。既存セッションは対象外です。共有 Redis の月間使用率が 80% に達すると[確認コマンド](README.md#protect-a-shared-redis-instance)が警告します。

<a id="deployment"></a>

<a id="deploy-to-vercel"></a>

### Vercel へのデプロイ

ローカルの単一プロセスではメモリを使えます。Vercel や複数インスタンスでは、サーバー側の `REDIS_URL` を設定して 10 分間のセッションを共有します。`pnpm run check:redis` で複数プロセスの動作を確認できます。

[![Vercel にデプロイ](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAgoraIO-Community%2Fagora-vehicle-service-demo&env=NEXT_PUBLIC_AGORA_APP_ID%2CNEXT_AGORA_APP_CERTIFICATE&envDescription=Agora%20App%20ID%20and%20App%20Certificate%20from%20Agora%20Console.%20Enable%20Conversational%20AI%20for%20the%20project.&envLink=https%3A%2F%2Fdocs.agora.io%2Fen%2Fintroduction%2Fconsole-setup&project-name=agora-vehicle-service-demo&repository-name=agora-vehicle-service-demo)

1. ボタンからリポジトリを自分の Git アカウントにクローンし、Vercel に取り込みます。
2. **Next.js** と Node.js 24 を選びます。
3. **Environment Variables** で `NEXT_PUBLIC_AGORA_APP_ID` と `NEXT_AGORA_APP_CERTIFICATE` を設定してデプロイします。

Community の公式デモは、GitHub Actions で検証に成功した後に本番へデプロイします。README やドキュメントのみの変更ではデプロイせず、`main` のアプリ、静的アセット、依存関係、ビルド設定の変更で実行します。認証情報、パスフィルター、手動デプロイは[メンテナー向けデプロイ設定（英語）](https://github.com/AgoraIO-Community/agora-vehicle-service-demo/blob/main/docs/npm-release.md#production-website-deployment-with-github-actions)を参照してください。本番デプロイの workflow は Community リポジトリでのみ実行します。

<a id="how-it-works"></a>

## 使い方

1. **Use without voice** では認証情報なしで検索できます。音声には Agora の設定が必要です。
2. My 2023 Mazda CX-5 has a low washer fluid warning.
3. 年式を 2022 年に変更し、一致する資料がない場合の表示を確認します。
4. 点検または整備を選びます。結果が不明な場合は店舗に確認し、再送信しないでください。

音声ツールには同じデプロイ先を指す HTTPS の `AGENT_TOOL_SERVER_URL`、RTM 通知には `AGORA_CUSTOMER_ID` と `AGORA_CUSTOMER_SECRET` が必要です。専用の Cal カレンダーで `CAL_API_KEY`、点検 30 分と整備 60 分の個別イベントを設定します。平日 9 時から 17 時までのボストン時間で、氏名とメールのみを受け付けます。初期設定は読み取り専用です。 [README](README.md#service-configuration) · [Architecture](ARCHITECTURE.md)

<a id="faq-and-limitations"></a>

<a id="faq"></a>

## よくある質問

### 何を試せますか？

My 2023 Mazda3 rattles over bumps. Can I book a general inspection?

### 対応範囲は何ですか？

年式、メーカー、車種、簡単な症状を入力します。サンプル車も選べます。ウォッシャー液の警告について Mazda 米国版取扱説明書の抜粋とリンクを表示します。音声または画面でサービスと空き枠を選択し、日時とタイムゾーンを確認して予約します。店舗は架空です。書き込みを有効にすると実際に Cal.com に予約されます。

### 実行されないことは何ですか？

故障診断、見積もり、けん引、リコール照会は行いません。VIN やナンバーは不要です。予約の連絡先は画面での入力を推奨します。

### 音声セッションを開始できないのはなぜですか？

ブラウザーのマイク権限、入力機器、Agora App ID、App Certificate、Conversational AI の利用権限を確認します。localhost または HTTPS を使ってください。`pnpm run doctor` でローカル設定を確認し、画面のエラーに従って再試行します。

### 会話のコピーを保存できますか？

はい。Inspector で **Export session evidence** を選び、現在または直前の通話を JSON でダウンロードできます。次の通話やページ更新の前にエクスポートしてください。

<a id="customize"></a>

### 実際の業務に近づけるにはどうしますか？

`lib/vehicle-guidance.ts` に確認済みの出典を追加し、`lib/scenario-knowledge.ts` のメニューを調整します。

### 自分の用途に合わせるにはどうしますか？

用途に合わせて Agent のプロンプト、業務ツール、インターフェースを変更します。

### 変更を確認するにはどうしますか？

`pnpm run verify` でテンプレート、モック API の契約、本番ビルドを確認します。会話はブラウザーで実際に通話して確認してください。[シナリオガイド](RECIPE.md)を参照してください。

## ライセンスと出典

[MIT License](LICENSE) の下で公開しています。[第三者の権利表記](THIRD_PARTY_NOTICES.md)を保持してください。

[LiveKit のホームページのサンプル](https://github.com/livekit/agents/tree/main/examples/homepage)を参考に、独自に作成したプロンプトと架空の例を使用しています。

<a id="more"></a>

## 関連リンク

- **[Recipes](https://recipes.agora.io/)：** Agora のデモや連携例を探せます。
- **[Docs](https://docs.agora.io/en/ai)：** 音声 Agent の構築と拡張を学べます。
- **[Console](https://console.agora.io/)：** プロジェクト、認証情報、使用量を管理します。
