# Local AVA portrait pose generation

`portrait-framepack.py` generates the deployed AVA portrait frames locally on the
CPU from `public/avatars/ava-real.jpg`. The input is the project's newly generated
fictional portrait. No photograph is uploaded to a provider. No API key, hosted
inference, subscription, GPU, InsightFace detector, or ongoing Python service is
required by the deployed website.

The authoring pipeline uses LivePortrait's MIT-licensed appearance encoder,
motion encoder and neural warping/generator. The three pinned ONNX exports are
downloaded from the publisher's MIT model repository only when `--download` is
explicitly used. Files and their SHA-256 hashes are recorded in the generated
manifest. The runtime images are generated once, then served as ordinary assets.

```sh
python3 -m venv --system-site-packages .cache/ava/portrait/venv
.cache/ava/portrait/venv/bin/python -m pip install -r scripts/avatars/portrait-requirements.txt
.cache/ava/portrait/venv/bin/python scripts/avatars/portrait-framepack.py --download
```

The isolated environment belongs to the portrait authoring tool; do not reuse or
replace the separate local speech environment. The model cache and raw generated
poses stay in the ignored `.cache/ava/portrait` directory. Subsequent runs reuse
the original model weights and rendered pose cache without downloading them.
On the verified CPU, the appearance/motion pass took under one second and a
512-pixel neural target pose took approximately 6–9 seconds after initialization.

The export includes 15 named mouth target images and a closed-eye image, all in
the original 1080×1920 portrait coordinate system. Shape controls vary lip
rounding, spreading, compression and jaw opening. A consistent neural mouth
patch is used for all poses, including silence, to avoid an old closed-mouth
contour appearing through an open one. Small skin details are restored outside
the lip region. The forehead, hair, clothes and background remain the source
photograph. The eyes are a separate compositing region so blinking does not
replace a speaking mouth.

`manifest.json` is replaced atomically. Its `ready` flag becomes true only after
all 15 mouth targets and the blink image exist. Browser animation should follow
the actual speech audio clock; this tool does not create a timing track.

This is a precomputed neural portrait technique, not live video generation or a
claim of perfect biomechanical speech. The named visemes are calibrated visual
approximations; tongue-specific articulation is not reconstructed separately.
Quality is bounded by a finite pose library and the neural generator's 512-pixel
face reconstruction. Full source and model provenance are included alongside
the images in `public/avatars/ava-real-frames/LICENSE.md`.

Sources:

- https://github.com/KwaiVGI/LivePortrait
- https://huggingface.co/warmshao/FasterLivePortrait
- https://onnx.ai/onnx/operators/onnx__GridSample.html
