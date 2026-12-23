#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor/mediapipe/wasm
curl --http1.1 -fL --retry 3 --retry-all-errors https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js -o vendor/three.module.js
base=https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21
curl --http1.1 -fL --retry 3 --retry-all-errors "$base/vision_bundle.mjs" -o vendor/mediapipe/vision_bundle.mjs
for name in vision_wasm_internal.js vision_wasm_internal.wasm vision_wasm_nosimd_internal.js vision_wasm_nosimd_internal.wasm; do
  curl --http1.1 -fL --retry 3 --retry-all-errors "$base/wasm/$name" -o "vendor/mediapipe/wasm/$name"
done
curl --http1.1 -fL --retry 3 --retry-all-errors https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task -o vendor/mediapipe/hand_landmarker.task
