#!/usr/bin/env python3
"""Prepare local phoneme targets for the illustrated AVA head sprite.

The source illustration's dimensions, registration and alpha are preserved.
Only calibrated mouth/eye regions are reconstructed by the existing local
LivePortrait models. No model service or runtime inference is needed afterwards.

Example:
  <portrait-venv>/bin/python scripts/avatars/comic-facepack.py \
    --source public/avatars/ava-comic/head.png \
    --crop 40,20,760,740 --mouth-region .28,.58,.44,.20 \
    --eyes-region .24,.32,.52,.16

Regions are x,y,width,height in normalized source-image coordinates; --crop is
left,top,right,bottom in source pixels. Inspect a small --poses sil,aa,O,blink
proof before baking the complete pack. Large model files stay in .cache/ava.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import time

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
_base_spec = importlib.util.spec_from_file_location("ava_portrait_authoring", Path(__file__).with_name("portrait-framepack.py"))
if _base_spec is None or _base_spec.loader is None:
    raise RuntimeError("The local portrait authoring helper is missing.")
base = importlib.util.module_from_spec(_base_spec)
_base_spec.loader.exec_module(base)


def numbers(value: str, count: int = 4) -> tuple[float, ...]:
    result = tuple(float(part.strip()) for part in value.split(","))
    if len(result) != count or not all(np.isfinite(part) for part in result):
        raise argparse.ArgumentTypeError(f"Expected {count} finite comma-separated numbers.")
    return result


def region(value: str) -> tuple[float, ...]:
    x, y, width, height = numbers(value)
    if x < 0 or y < 0 or width <= 0 or height <= 0 or x + width > 1 or y + height > 1:
        raise argparse.ArgumentTypeError("Regions must fit inside normalized source coordinates.")
    return x, y, width, height


def region_mask(size: tuple[int, int], bounds: tuple[float, ...]) -> np.ndarray:
    width, height = size
    x, y, rw, rh = bounds
    mask = Image.new("L", size)
    ImageDraw.Draw(mask).ellipse((x * width, y * height, (x + rw) * width, (y + rh) * height), fill=255)
    feather = min(rw * width, rh * height) * .06
    return np.asarray(mask.filter(ImageFilter.GaussianBlur(feather)), np.float32)[..., None] / 255


def reconstructed_field(source: Image.Image, rendered: np.ndarray, crop: tuple[int, ...]) -> np.ndarray:
    left, top, right, bottom = crop
    crop_width, crop_height = right - left, bottom - top
    enlarged = np.stack([np.asarray(Image.fromarray(rendered[..., channel], "F").resize(
        (crop_width, crop_height), Image.Resampling.BICUBIC)) for channel in range(3)], axis=-1)
    result = np.asarray(source.convert("RGB"), np.float32).copy()
    x0, y0, x1, y1 = max(0, left), max(0, top), min(source.width, right), min(source.height, bottom)
    if x1 <= x0 or y1 <= y0:
        raise ValueError("The calibrated face crop does not intersect the source image.")
    result[y0:y1, x0:x1] = enlarged[y0-top:y1-top, x0-left:x1-left]
    return result


def compose(source: Image.Image, rendered: np.ndarray, crop: tuple[int, ...], bounds: tuple[float, ...]) -> Image.Image:
    # The SAME reconstructed patch is used for sil and speech: no old closed
    # contour can remain visible underneath a new open mouth.
    original = np.asarray(source.convert("RGB"), np.float32)
    field = reconstructed_field(source, rendered, crop)
    mix = region_mask(source.size, bounds)
    rgb = np.clip(original * (1 - mix) + field * mix, 0, 255).astype(np.uint8)
    rgba = np.dstack((rgb, np.asarray(source.getchannel("A"))))
    return Image.fromarray(rgba, "RGBA")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "public/avatars/ava-comic/face")
    parser.add_argument("--crop", type=numbers, required=True)
    parser.add_argument("--mouth-region", type=region, required=True)
    parser.add_argument("--eyes-region", type=region, required=True)
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/ava/comic-face")
    parser.add_argument("--model-cache", type=Path, default=ROOT / ".cache/ava/portrait/models")
    parser.add_argument("--threads", type=int, default=8)
    parser.add_argument("--poses", default=",".join(base.CONTROLS) + ",blink")
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    args.source = args.source.resolve()
    args.output = args.output.resolve()
    if not 1 <= args.threads <= 32:
        raise ValueError("Threads must be between 1 and 32.")
    crop = tuple(round(value) for value in args.crop)
    if not 64 <= crop[2] - crop[0] <= 4096 or not 64 <= crop[3] - crop[1] <= 4096:
        raise ValueError("A face crop must be 64–4096 pixels on each axis.")
    selected = [name.strip() for name in args.poses.split(",") if name.strip()]
    if any(name not in base.CONTROLS and name != "blink" for name in selected):
        raise ValueError("Unknown mouth pose.")
    ort.disable_telemetry_events()
    base.acquire_models(args.model_cache, args.download)
    decoder_path = base.cpu_decoder(args.model_cache)
    source = Image.open(args.source).convert("RGBA")
    if not 64 <= source.width <= 4096 or not 64 <= source.height <= 4096:
        raise ValueError("The source sprite must be 64–4096 pixels on each axis.")
    matte = Image.new("RGBA", source.size, "#d9b388")
    matte.alpha_composite(source)
    encoder_crop = matte.convert("RGB").crop(crop).resize((256, 256), Image.Resampling.LANCZOS)
    args.cache.mkdir(parents=True, exist_ok=True)
    encoder_crop.save(args.cache / "encoder-crop.png")
    input_image = np.asarray(encoder_crop, np.float32).transpose(2, 0, 1)[None] / 255
    appearance_session = base.session(args.model_cache / "appearance_feature_extractor.onnx", args.threads)
    appearance = appearance_session.run(None, {"img": input_image})[0]
    motion_session = base.session(args.model_cache / "motion_extractor.onnx", args.threads)
    info = {output.name: value for output, value in zip(motion_session.get_outputs(), motion_session.run(None, {"img": input_image}))}
    rotation = base.pose_rotation(info)
    kp, expression = info["kp"].reshape(1, 21, 3), info["exp"].reshape(1, 21, 3)

    def points(exp: np.ndarray) -> np.ndarray:
        result = (kp @ rotation + exp) * info["scale"].reshape(1, 1, 1)
        result[:, :, :2] += info["t"][:, None, :2]
        return result.astype(np.float32)

    decoder = base.session(decoder_path, args.threads)
    source_points = points(expression)
    source_hash = base.sha256(args.source)
    args.output.mkdir(parents=True, exist_ok=True)
    manifest_path = args.output / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    calibration = [list(crop), list(args.mouth_region), list(args.eyes_region)]
    if manifest.get("sourceSha256") != source_hash or manifest.get("calibration") != calibration:
        manifest = {}
    manifest.update({"version": 1, "ready": False, "width": source.width, "height": source.height,
        "sourceSha256": source_hash, "sourceImage": str(args.source.relative_to(ROOT)) if args.source.is_relative_to(ROOT) else args.source.name,
        "generator": "local-liveportrait-comic-posepack", "alpha": "source-preserved", "calibration": calibration,
        "poses": manifest.get("poses", {}), "assets": manifest.get("assets", {}),
        "mouthRegion": dict(zip(("x", "y", "width", "height"), args.mouth_region)),
        "eyesRegion": dict(zip(("x", "y", "width", "height"), args.eyes_region)),
        "limitations": ["Precomputed illustrated targets; facial appearance follows a finite pose library.", "Tongue-specific articulation is approximated."],
        "models": [{"file": name, "sha256": digest, "source": base.MODEL_SOURCE + name, "license": "MIT"} for name, digest in base.MODEL_FILES.items()]})

    def write_manifest():
        temporary = manifest_path.with_suffix(".tmp")
        temporary.write_text(json.dumps(manifest, indent=2) + "\n")
        temporary.replace(manifest_path)

    write_manifest()
    for name in selected:
        controls = base.CONTROLS.get(name, base.CONTROLS["sil"])
        key = hashlib.sha256(json.dumps([source_hash, list(crop), controls, name == "blink", "comic-v1"]).encode()).hexdigest()[:24]
        cache = args.cache / f"{name}-{key}.npy"
        start = time.monotonic()
        if cache.exists():
            rendered = np.load(cache)
        else:
            output = decoder.run(None, {"feature_3d": appearance, "kp_driving": points(base.articulation(expression, controls, name == "blink")), "kp_source": source_points})[0]
            rendered = np.clip(output[0].transpose(1, 2, 0), 0, 1) * 255
            if not np.isfinite(rendered).all():
                raise RuntimeError("Nonfinite neural output.")
            np.save(cache, rendered)
        result = compose(source, rendered, crop, args.eyes_region if name == "blink" else args.mouth_region)
        asset = args.output / f"{name}.webp"
        temporary_asset = args.output / f"{name}.tmp.webp"
        result.save(temporary_asset, "WEBP", quality=96, method=6, exact=True)
        with Image.open(temporary_asset) as check:
            if check.size != source.size or not np.array_equal(np.asarray(check.getchannel("A")), np.asarray(source.getchannel("A"))):
                raise RuntimeError("The head sprite registration or source alpha changed.")
        temporary_asset.replace(asset)
        if name == "blink": manifest["blink"] = asset.name
        else: manifest["poses"][name] = asset.name
        manifest["assets"][name] = {"file": asset.name, "sha256": base.sha256(asset), "bytes": asset.stat().st_size, "cpuSeconds": round(time.monotonic()-start, 3), "controls": list(controls)}
        write_manifest()
        Image.fromarray(np.clip(rendered, 0, 255).astype(np.uint8)).save(args.cache / f"{name}-neural.png")
        print(f"Saved {asset}", flush=True)
    complete = all(name in manifest["poses"] for name in base.CONTROLS) and bool(manifest.get("blink"))
    if complete:
        for name in [*base.CONTROLS, "blink"]:
            asset = manifest["assets"][name]
            if base.sha256(args.output / asset["file"]) != asset["sha256"]:
                raise RuntimeError("A rendered frame failed the final integrity check.")
    manifest["ready"] = complete
    write_manifest()
    upstream = ROOT / "public/avatars/ava-real-frames/LIVEPORTRAIT-LICENSE.txt"
    if upstream.exists(): shutil.copyfile(upstream, args.output / "LIVEPORTRAIT-LICENSE.txt")
    (args.output / "LICENSE.md").write_text("# Illustrated AVA facial targets\n\nThese frames derive from the project's newly generated illustrated head sprite.\nThey were prepared locally with the MIT-licensed LivePortrait core models and\npinned MIT ONNX exports. Source model hashes and URLs are in manifest.json.\nThe upstream MIT license is copied in LIVEPORTRAIT-LICENSE.txt. No InsightFace\nmodels, hosted inference, API key, or runtime model service are used.\n\nThe original source alpha and dimensions are preserved. Mouth/eye targets are\nprecomputed approximations; they are not a full reconstruction of the tongue.\n")


if __name__ == "__main__":
    main()
