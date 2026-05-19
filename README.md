# personal-llm-api-server

AWS EC2 Spot インスタンス上にコーディング特化 LLM（Qwen2.5-Coder）を自前デプロイし、ローカルエディタから OpenAI 互換 API 経由で利用するためのシステムです。

## 概要

| 項目 | 内容 |
|------|------|
| 推論エンジン | vLLM（OpenAI 互換 `/v1/chat/completions`） |
| デフォルトモデル | Qwen2.5-Coder-32B-Instruct-GPTQ-Int4 |
| デフォルトインスタンス | g6e.2xlarge（L40S 48GB） |
| アクセス方法 | AWS SSM ポートフォワーディング |
| セッション永続化 | S3（Spot 中断時も自動保存・復元） |

## アーキテクチャ

```
ローカル開発機
  └── SSM ポートフォワード: localhost:8001 → EC2:8001
           │
    ┌──────▼──────────────────────────────────┐
    │  EC2 Spot インスタンス                   │
    │  ├── session-proxy (Hono, :8001)         │
    │  │     OpenAI プロキシ + セッション管理  │
    │  └── vllm-server (vLLM, :8000, lo のみ) │
    └─────────────────────────────────────────┘
           │
    S3: セッション永続化 / モデルキャッシュ
```

## セットアップ

### 前提条件

- AWS CLI（プロファイル設定済み）
- AWS CDK v2
- pnpm 10+
- Session Manager Plugin

### デプロイ

```bash
pnpm install
cd cdk
pnpm build
cdk deploy -c instancePattern=C   # g6e.2xlarge（推奨）
```

### SSM トンネル起動

```bash
alias llm-start='aws ssm start-session \
  --target $(aws ec2 describe-instances \
    --filters "Name=tag:Name,Values=coding-llm" "Name=instance-state-name,Values=running" \
    --query "Reservations[0].Instances[0].InstanceId" --output text) \
  --document-name AWS-StartPortForwardingSession \
  --parameters portNumber=8001,localPortNumber=8001'

llm-start
```

### エディタ設定（Continue.dev）

```json
{
  "models": [{
    "title": "Qwen2.5-Coder (Self-hosted)",
    "provider": "openai",
    "model": "qwen2.5-coder-32b",
    "apiBase": "http://localhost:8001/v1",
    "apiKey": "<cognito-access-token>",
    "contextLength": 32768
  }]
}
```

詳細は [docs/editor-integration.md](docs/editor-integration.md) を参照。

## インスタンスパターン

| パターン | インスタンス | GPU / VRAM | モデル | Spot 単価 |
|---------|------------|-----------|--------|---------|
| A | g5.2xlarge | A10G / 24GB | 14B Int4 | ~$0.40/hr |
| B | g5.4xlarge | A10G / 24GB | 32B Int4 | ~$0.53/hr |
| **C** ★ | **g6e.2xlarge** | **L40S / 48GB** | **32B Int4** | **~$0.75/hr** |
| D | g6e.4xlarge | L40S / 48GB | 32B Int8 | ~$1.00/hr |

## ライセンス

MIT
