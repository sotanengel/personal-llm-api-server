#!/bin/bash
set -euo pipefail

# Placeholders replaced by CDK at synth time
S3_BUCKET="__S3_BUCKET__"
MODEL_ID="__MODEL_ID__"
MAX_MODEL_LEN="__MAX_MODEL_LEN__"
QUANTIZATION="__QUANTIZATION__"
DTYPE="__DTYPE__"
GPU_MEM_UTIL="__GPU_MEM_UTIL__"
MAX_NUM_SEQS="__MAX_NUM_SEQS__"
COGNITO_USER_POOL_ID="__COGNITO_USER_POOL_ID__"
COGNITO_CLIENT_ID="__COGNITO_CLIENT_ID__"
HF_TOKEN_SECRET_ARN="__HF_TOKEN_SECRET_ARN__"

AWS_REGION=$(TOKEN=$(curl -sf -X PUT "http://169.254.169.254/latest/api/token" \
  -H "X-aws-ec2-metadata-token-ttl-seconds: 21600") && \
  curl -sf -H "X-aws-ec2-metadata-token: $TOKEN" \
  http://169.254.169.254/latest/meta-data/placement/region)

# Fetch HuggingFace token from Secrets Manager
HF_TOKEN=$(aws secretsmanager get-secret-value \
  --secret-id "$HF_TOKEN_SECRET_ARN" \
  --region "$AWS_REGION" \
  --query 'SecretString' --output text)

# Install Docker
dnf install -y docker
systemctl enable --now docker
usermod -aG docker ec2-user

# Install NVIDIA Container Toolkit
curl -fsSL https://nvidia.github.io/libnvidia-container/stable/rpm/nvidia-container-toolkit.repo \
  | tee /etc/yum.repos.d/nvidia-container-toolkit.repo
dnf install -y nvidia-container-toolkit
nvidia-ctk runtime configure --runtime=docker
systemctl restart docker

# Install Docker Compose plugin
mkdir -p /usr/local/lib/docker/cli-plugins
curl -SL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64" \
  -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Install Node.js 20
dnf install -y nodejs npm

# Setup workspace
mkdir -p /opt/llm-server
cd /opt/llm-server

# Write docker-compose.yml
cat > docker-compose.yml << COMPOSE
services:
  vllm-server:
    image: vllm/vllm-openai:latest
    user: "2000:2000"
    runtime: nvidia
    environment:
      - NVIDIA_VISIBLE_DEVICES=all
      - HUGGING_FACE_HUB_TOKEN=${HF_TOKEN}
    ports:
      - "127.0.0.1:8000:8000"
    volumes:
      - /models:/models:ro
      - /workspace:/workspace:rw
      - /tmp:/tmp:rw
    command: >
      --model ${MODEL_ID}
      --quantization ${QUANTIZATION}
      --dtype ${DTYPE}
      --max-model-len ${MAX_MODEL_LEN}
      --gpu-memory-utilization ${GPU_MEM_UTIL}
      --max-num-seqs ${MAX_NUM_SEQS}
      --host 0.0.0.0
      --port 8000
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    cap_add:
      - SYS_NICE
    restart: unless-stopped

  session-proxy:
    image: ghcr.io/sotanengel/personal-llm-api-server/session-proxy:latest
    user: "1000:1000"
    environment:
      - S3_BUCKET=${S3_BUCKET}
      - AWS_REGION=${AWS_REGION}
      - VLLM_BASE_URL=http://localhost:8000
      - COGNITO_USER_POOL_ID=${COGNITO_USER_POOL_ID}
      - COGNITO_CLIENT_ID=${COGNITO_CLIENT_ID}
      - PORT=8001
    ports:
      - "127.0.0.1:8001:8001"
    depends_on:
      - vllm-server
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    restart: unless-stopped
COMPOSE

# Restore sessions from S3 if available (done by session-proxy on startup)
# Start services
docker compose up -d

echo "LLM server started successfully"
