# Free local neural speech

Clarity uses [Kokoro JS](https://github.com/hexgrad/kokoro/tree/main/kokoro.js) 1.2.1 with the Apache-2.0 [Kokoro 82M ONNX model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), quantized for CPU inference. Heart is the default US voice; Emma supplies British English. This is AI-generated speech.

On the owner's Windows computer, install once with Node 24 and pnpm:

```powershell
cd local-speech
pnpm install --ignore-workspace
cd ..
node local-speech/speech.mjs
```

The last command downloads the model into ignored `data/speech-models/` and writes `data/kokoro-preview.wav`. Then run `Start.bat`. The configured cloud bridge loads the model and runs a separate speech worker alongside its Codex workers. Keep this computer awake for new audio. Model loading retries on failure; missing dependencies leave AI coaching operational.

The authenticated backend queues the owner's saved chunk and examples in all five supported voices when a manual or daily card is written. On upgrade it also queues the newest 30 cards once. Playback requests take priority and can join synthesis already in progress. The queue survives disconnects and restarts. The local worker returns PCM WAV through the existing bridge. The private SQLite cache stores losslessly compressed audio, reads earlier WAV entries, and evicts least-recently-used recordings beyond 600 clips or 128 MiB. Cached clips remain playable while the computer is offline. Evicted clips regenerate on demand. Synthesis uses the existing local model.

The optional package and model are excluded from the cloud Docker image. Speech leases, 120-second deadlines, input/audio size limits and a bounded queue protect the bridge. Reading buttons show preparation, playback and completion without inserting a player into the page. If autoplay is blocked, tap the same reading button again or the floating Play action; the prepared clip is reused. Byte-range responses remain available for mobile playback. Browser speech remains an explicitly selected backup; model failures never silently switch to a system voice.
