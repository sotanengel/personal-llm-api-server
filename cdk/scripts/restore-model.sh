#!/bin/bash
# Restore model from S3 to NVMe (for Pattern C/D with ephemeral NVMe)
set -euo pipefail

MODEL_BUCKET="${1:?MODEL_BUCKET required}"
MODEL_ID="${2:?MODEL_ID required}"
NVME_MOUNT="/mnt/nvme"
MODELS_DIR="${NVME_MOUNT}/models"

# Format and mount NVMe if not already mounted
if ! mountpoint -q "${NVME_MOUNT}"; then
  NVME_DEVICE=$(lsblk -d -o NAME,TYPE | awk '$2=="disk" && $1!="xvda" {print "/dev/"$1; exit}')
  if [[ -z "${NVME_DEVICE}" ]]; then
    echo "ERROR: No NVMe device found" >&2
    exit 1
  fi
  mkfs.xfs "${NVME_DEVICE}"
  mkdir -p "${NVME_MOUNT}"
  mount "${NVME_DEVICE}" "${NVME_MOUNT}"
fi

mkdir -p "${MODELS_DIR}"

MODEL_S3_PATH="s3://${MODEL_BUCKET}/${MODEL_ID}/"
echo "Syncing model from ${MODEL_S3_PATH} to ${MODELS_DIR}/${MODEL_ID}/"

aws s3 sync "${MODEL_S3_PATH}" "${MODELS_DIR}/${MODEL_ID}/" \
  --no-progress \
  --exact-timestamps

echo "Model restore complete: ${MODELS_DIR}/${MODEL_ID}/"
