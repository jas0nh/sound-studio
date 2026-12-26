"""Separate one mono float32 clip at 44.1 kHz. No audio is written to disk."""
import sys

import numpy as np
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model


def separate():
    samples = np.frombuffer(sys.stdin.buffer.read(), dtype="<f4")
    if not np.isfinite(samples).all() or np.max(np.abs(samples)) > 16:
        raise ValueError("Invalid PCM")
    torch.set_num_threads(4)
    model = get_model("htdemucs").eval()
    audio = torch.from_numpy(samples.copy()).repeat(2, 1)
    mean, scale = audio.mean(), audio.std().clamp_min(1e-6)
    with torch.inference_mode():
        result = apply_model(model, ((audio - mean) / scale)[None], shifts=0)[0]
        tracks = result.mean(dim=1) * scale + mean
        for name in ("vocals", "bass", "drums", "other"):
            sys.stdout.buffer.write(tracks[model.sources.index(name)].numpy().astype("<f4").tobytes())


if __name__ == "__main__":
    separate()
