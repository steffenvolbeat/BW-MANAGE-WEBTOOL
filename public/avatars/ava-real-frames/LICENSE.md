# AVA neural portrait frames: sources and licensing

The source photograph is the fictional AVA portrait created for this project,
stored in `../ava-real.jpg`; its creation prompt is `../ava-real-prompt.txt`.
The images in this directory are locally generated variants of that same source,
not photographs of a named real person or stock avatar exports.

The authoring tool is `scripts/avatars/portrait-framepack.py`. It runs entirely
on the local CPU. Only the finished WebP frames and this manifest are needed by
the browser; no model service, subscription, key or remote inference is needed
to render the portrait.

Neural rendering uses the appearance/motion encoders and warping/generator from
[LivePortrait](https://github.com/KwaiVGI/LivePortrait), copyright (c) 2024
Kuaishou Visual Generation and Interaction Center, licensed MIT. A copy of the
upstream license is included as [LIVEPORTRAIT-LICENSE.txt](LIVEPORTRAIT-LICENSE.txt).
The pinned ONNX conversions were published under MIT by
[warmshao/FasterLivePortrait](https://huggingface.co/warmshao/FasterLivePortrait).
Each downloaded model's exact path, SHA-256 hash and source URL are listed in
`manifest.json`. The large model weights are retained only in the ignored local
`.cache/ava/portrait` directory, rather than bundled with the site.

The build does **not** use or redistribute InsightFace detection or recognition
models. It uses a fixed calibrated crop of the project-owned fictional portrait.
Two custom GridSample3D graph nodes are expressed as standard ONNX function
operators for CPU execution; trained weights remain unchanged.

Changes to the portrait: neural target poses for lip closure/compression,
opening, spreading and rounding; a separate closed-eye pose; a feathered neural
mouth region applied consistently to every frame; preservation of source skin
detail outside the lip region; encoding as WebP. Every frame retains the source
1080×1920 coordinate system and outside regions of the original photograph.

These are precomputed neural visual targets, not live synthesized video or a
perfect reconstruction of human speech. In particular, tongue-specific sounds
are approximations. Facial animation timing is supplied separately by the
application's actual speech timeline. The source authors do not endorse this
application or any claim of perfect photorealism or synchronization.
