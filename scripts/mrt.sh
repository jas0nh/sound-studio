#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local
revision=19ac8a6606773c6a3af460b42d46b4f3981bf5da
if [[ ! -d .local/mrt/.git ]]; then
  git clone --no-checkout --depth 1 https://github.com/magenta/self-hosted-lyria-rt-alternative .local/mrt
  git -C .local/mrt fetch --depth=1 origin "$revision"
  git -C .local/mrt checkout --detach "$revision"
fi
[[ $(git -C .local/mrt rev-parse HEAD) == "$revision" ]] || { echo 'Unexpected .local/mrt version'; exit 1; }
model=${MRT_MODEL_SIZE:-mrt2_base}
case "$model" in mrt2_base|mrt2_small) ;; *) exit 2 ;; esac
export NO_BROWSER=1 MRT_BACKEND=mlx MRT_MODELS="$model" MRT_MODEL_SIZE="$model"
export MAGENTA_HOME="$PWD/.local/models" HF_HOME="$PWD/.local/hf"
export UV_CACHE_DIR="$PWD/.local/uv" PORT=8048
export ALLOWED_ORIGINS="http://127.0.0.1:3210,http://localhost:3210,http://127.0.0.1:8048"
if [[ -x .local/mrt/.venv-local-mlx/bin/python ]] &&
   .local/mrt/.venv-local-mlx/bin/python -c 'import fastapi, uvicorn, websockets, magenta_rt, mlx.core, huggingface_hub' 2>/dev/null; then
  cd .local/mrt
  export MRT_IDLE_DISCONNECT_MIN=0
  exec .venv-local-mlx/bin/python -m app.server --host 127.0.0.1 --port "$PORT"
fi
exec bash .local/mrt/scripts/run_local.sh
