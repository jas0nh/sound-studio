#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -x .local/stems/bin/python ]]; then
  uv venv --python 3.12 .local/stems
fi
uv pip install --python .local/stems/bin/python demucs==4.0.1 torch==2.7.1 torchaudio==2.7.1 numpy
TORCH_HOME="$PWD/.local/torch" .local/stems/bin/python -c 'from demucs.pretrained import get_model; print(get_model("htdemucs").sources)'
