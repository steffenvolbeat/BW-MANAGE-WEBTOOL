#!/usr/bin/env python3
"""Bake AVA's local neural portrait poses once; the website needs no inference service.

Setup (separate from the speech environment):
  python3 -m venv --system-site-packages .cache/ava/portrait/venv
  .cache/ava/portrait/venv/bin/pip install onnxruntime==1.20.1 onnx==1.17.0 pillow numpy
  .cache/ava/portrait/venv/bin/python scripts/avatars/portrait-framepack.py --download

Only the explicit --download flag contacts the public model repository. Rendering
uses CPUExecutionProvider and the fixed, project-owned source portrait. No face
detector, InsightFace model, API key, paid API or hosted inference is used.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import time
import urllib.request

import numpy as np
import onnx
from onnx import helper
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
MODEL_SOURCE = "https://huggingface.co/warmshao/FasterLivePortrait/resolve/eb937f4/liveportrait_onnx/"
MODEL_FILES = {
    "appearance_feature_extractor.onnx": "d070afccca7f528ffb0ef5052b21588b42225a996661833f7bdede562d1ab921",
    "motion_extractor.onnx": "219a46174297b2b411bb3c5dce48d3a8c8e07a9d82120a0da21f49f58b67fca6",
    "warping_spade-fix.onnx": "1bae996fef2fe742d87f10b88c1b9c8fb601fd283ab004e3efa49def9fe58c2d",
}

# Three independent mouth articulators, calibrated on the fixed portrait. These
# are visual target poses, not a claim that an image model reconstructs a tongue.
# (jaw opening, lip spreading, lip rounding, lip compression)
CONTROLS = {
    "sil": (0, 0, 0, 0),
    "PP": (-3, 0, 0, 1.0),
    "FF": (7, 4, -2, 0),
    "TH": (12, 3, 0, 0),
    "DD": (7, 5, 0, 0),
    "kk": (17, 1, 0, 0),
    "CH": (7, -2, 9, 0),
    "SS": (3, 8, 0, 0),
    "nn": (4, 3, 0, 0),
    "RR": (10, 0, 8, 0),
    "aa": (42, 0, -1, 0),
    "E": (18, 10, -2, 0),
    "I": (9, 10, 0, 0),
    "O": (26, -2, 14, 0),
    "U": (8, -2, 18, 0),
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def acquire_models(directory: Path, download: bool) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for name, expected in MODEL_FILES.items():
        path = directory / name
        if not path.exists():
            if not download:
                raise RuntimeError(f"Missing {path}; run once with --download.")
            print(f"Downloading public MIT model: {name}", flush=True)
            temporary = path.with_suffix(".download")
            urllib.request.urlretrieve(MODEL_SOURCE + name, temporary)
            temporary.replace(path)
        if sha256(path) != expected:
            raise RuntimeError(f"Model integrity check failed: {name}")


def cpu_decoder(directory: Path) -> Path:
    """Express the export's two custom samplers as standard ONNX CPU functions.

    The original graph stays at opset 16, while function-scoped opset 20 allows
    5-D GridSample. All trained tensors remain untouched. ORT 1.20.1 calls the
    linear interpolation mode 'bilinear', also for a trilinear 5-D input.
    """
    target = directory / "warping_spade_cpu.onnx"
    if target.exists():
        return target
    model = onnx.load(directory / "warping_spade-fix.onnx")
    count = 0
    for node in model.graph.node:
        if node.op_type != "GridSample3D":
            continue
        attributes = {a.name: helper.get_attribute_value(a) for a in node.attribute}
        if attributes != {"align_corners": 0, "mode": b"bilinear", "padding_mode": b"zeros"}:
            raise RuntimeError("Unexpected sampler semantics; refusing to alter the model.")
        node.domain = "bw.ava"
        del node.attribute[:]
        count += 1
    if count != 2:
        raise RuntimeError(f"Expected two custom samplers, found {count}.")
    function = helper.make_function(
        "bw.ava", "GridSample3D", ["X", "grid"], ["Y"],
        [helper.make_node("GridSample", ["X", "grid"], ["Y"], align_corners=0,
                          mode="bilinear", padding_mode="zeros")],
        [helper.make_opsetid("", 20)],
    )
    model.functions.append(function)
    model.opset_import.append(helper.make_opsetid("bw.ava", 1))
    onnx.save(model, target)
    return target


def session(path: Path, threads: int) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    options.log_severity_level = 3
    return ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])


def pose_rotation(info: dict[str, np.ndarray]) -> np.ndarray:
    angles = []
    for name in ("pitch", "yaw", "roll"):
        logits = info[name]
        probabilities = np.exp(logits - logits.max(axis=1, keepdims=True))
        probabilities /= probabilities.sum(axis=1, keepdims=True)
        degrees = float((probabilities * np.arange(66)[None]).sum() * 3 - 97.5)
        angles.append(math.radians(degrees))
    x, y, z = angles
    sx, sy, sz = math.sin(x), math.sin(y), math.sin(z)
    cx, cy, cz = math.cos(x), math.cos(y), math.cos(z)
    # Row-vector Euler transform: transpose of Rz @ Ry @ Rx.
    return np.array([
        [cz * cy, sz * cy, -sy],
        [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx],
        [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx],
    ], dtype=np.float32)


def articulation(expression: np.ndarray, controls: tuple[float, ...], blink: bool = False) -> np.ndarray:
    result = expression.copy()
    jaw, spread, rounding, compression = controls
    # The learned latent landmarks combine lower-lip travel, lip width and
    # protrusion; consequently the result varies in shape, not just jaw height.
    adjustments = [
        (19, 1, jaw * .001), (19, 2, jaw * .0001), (17, 1, jaw * -.0001),
        (20, 2, spread * -.001), (20, 1, spread * -.001),
        (14, 1, spread * -.001 + rounding * .001),
        (3, 1, rounding * -.0005), (7, 1, rounding * -.0005),
        (17, 2, rounding * -.0005),
        (20, 1, compression * .0015), (19, 1, compression * -.0015),
    ]
    if blink:
        adjustments.extend([(11, 1, .018), (13, 1, -.0054), (15, 1, .018), (16, 1, -.0054)])
    for landmark, axis, value in adjustments:
        result[0, landmark, axis] += value
    return result


def soft_mask(size: tuple[int, int], blink: bool) -> np.ndarray:
    width, height = size
    mask = Image.new("L", size)
    draw = ImageDraw.Draw(mask)
    # Fixed source-frame regions; no third-party detector or facial data upload.
    rect = (.25, .333, .75, .40) if blink else (.245, .443, .795, .654)
    draw.ellipse(tuple(round(value * (width if i % 2 == 0 else height))
                       for i, value in enumerate(rect)), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(width * (.009 if blink else .017)))
    return np.asarray(mask, dtype=np.float32)[..., None] / 255


def compose(source: Image.Image, rendered: np.ndarray,
            crop_box: tuple[int, int, int, int], blink: bool) -> Image.Image:
    # Use a consistent neural patch even at rest: subtracting a reconstruction
    # from the original can leave a second old lip contour around an open mouth.
    # Everything outside the calibrated region remains the source photograph.
    crop_width, crop_height = crop_box[2] - crop_box[0], crop_box[3] - crop_box[1]
    channels = [np.asarray(Image.fromarray(rendered[..., i], "F").resize(
        (crop_width, crop_height), Image.Resampling.BICUBIC)) for i in range(3)]
    enlarged = np.stack(channels, axis=-1)
    original = np.asarray(source, dtype=np.float32)
    field = original.copy()
    left, top, right, bottom = crop_box
    x0, y0, x1, y1 = max(0, left), max(0, top), min(source.width, right), min(source.height, bottom)
    field[y0:y1, x0:x1] = enlarged[y0-top:y1-top, x0-left:x1-left]
    if not blink:
        # Restore small skin details on the cheeks/chin, while keeping the old
        # lips completely out of the new mouth and teeth region.
        detail = original - np.asarray(source.filter(ImageFilter.GaussianBlur(2)), dtype=np.float32)
        lips = Image.new("L", source.size)
        ImageDraw.Draw(lips).ellipse((source.width * .32, source.height * .464,
                                     source.width * .74, source.height * .586), fill=255)
        lip_mask = np.asarray(lips.filter(ImageFilter.GaussianBlur(10)), dtype=np.float32)[..., None] / 255
        field += detail * (1 - lip_mask)
    alpha = soft_mask(source.size, blink)
    result = np.clip(original * (1 - alpha) + field * alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(result)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "public/avatars/ava-real.jpg")
    parser.add_argument("--output", type=Path, default=ROOT / "public/avatars/ava-real-frames")
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/ava/portrait")
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--threads", type=int, default=12)
    parser.add_argument("--poses", default=",".join(CONTROLS) + ",blink")
    args = parser.parse_args()
    if not 1 <= args.threads <= 32:
        raise ValueError("--threads must be between 1 and 32")
    models = args.cache / "models"
    acquire_models(models, args.download)
    decoder_path = cpu_decoder(models)
    source = Image.open(args.source).convert("RGB")
    if source.size != (1080, 1920):
        raise RuntimeError("This calibrated pack expects the project's fixed 1080×1920 AVA photograph.")
    crop_box = (-120, 140, 1200, 1460)
    crop = source.crop(crop_box).resize((256, 256), Image.Resampling.LANCZOS)
    inputs = np.asarray(crop, dtype=np.float32).transpose(2, 0, 1)[None] / 255
    appearance_session = session(models / "appearance_feature_extractor.onnx", args.threads)
    appearance = appearance_session.run(None, {"img": inputs})[0]
    motion_session = session(models / "motion_extractor.onnx", args.threads)
    motion_values = motion_session.run(None, {"img": inputs})
    info = {output.name: value for output, value in zip(motion_session.get_outputs(), motion_values)}
    rotation = pose_rotation(info)
    landmarks = info["kp"].reshape(1, 21, 3)
    expression = info["exp"].reshape(1, 21, 3)

    def points(exp: np.ndarray) -> np.ndarray:
        result = (landmarks @ rotation + exp) * info["scale"].reshape(1, 1, 1)
        result[:, :, :2] += info["t"][:, None, :2]
        return result.astype(np.float32)

    source_points = points(expression)
    decoder = session(decoder_path, args.threads)
    raw_cache = args.cache / "poses"
    raw_cache.mkdir(parents=True, exist_ok=True)
    source_hash = sha256(args.source)

    def render(name: str) -> tuple[np.ndarray, float]:
        controls = CONTROLS["sil"] if name == "blink" else CONTROLS[name]
        key = hashlib.sha256(json.dumps([source_hash, crop_box, controls, name == "blink",
                                        "liveportrait-controls-v1"]).encode()).hexdigest()[:24]
        path = raw_cache / f"{name}-{key}.npy"
        if path.exists():
            print(f"{name}: using local pose cache", flush=True)
            return np.load(path), 0.0
        start = time.monotonic()
        target = points(articulation(expression, controls, name == "blink"))
        result = decoder.run(None, {"feature_3d": appearance,
                                   "kp_driving": target, "kp_source": source_points})[0]
        image = np.clip(result[0].transpose(1, 2, 0), 0, 1) * 255
        if not np.isfinite(image).all():
            raise RuntimeError(f"Non-finite neural output for {name}")
        np.save(path, image)
        elapsed = time.monotonic() - start
        print(f"{name}: CPU pose rendered in {elapsed:.2f}s", flush=True)
        return image, elapsed

    selected = [name.strip() for name in args.poses.split(",") if name.strip()]
    if any(name not in CONTROLS and name != "blink" for name in selected):
        raise ValueError("Unknown pose in --poses")
    args.output.mkdir(parents=True, exist_ok=True)
    neutral, neutral_seconds = render("sil")
    manifest_path = args.output / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    if manifest.get("sourceSha256") != source_hash or manifest.get("version") != 2:
        manifest = {}
    manifest.update({"version": 2, "ready": False, "width": source.width, "height": source.height,
                     "sourceSha256": source_hash, "generator": "local-liveportrait-cpu-posepack",
                     "sourceImage": "../ava-real.jpg", "eyesRegion": {"x": .23, "y": .30, "width": .54, "height": .12},
                     "poses": manifest.get("poses", {}), "assets": manifest.get("assets", {}),
                     "limitations": ["Precomputed neural target poses, not live video synthesis.",
                                     "Viseme targets are approximate; tongue detail is not individually reconstructed."],
                     "models": [{"file": name, "sha256": digest,
                                 "source": MODEL_SOURCE + name, "license": "MIT"}
                                for name, digest in MODEL_FILES.items()]})
    def write_manifest() -> None:
        temporary = manifest_path.with_suffix(".tmp")
        temporary.write_text(json.dumps(manifest, indent=2) + "\n")
        temporary.replace(manifest_path)

    write_manifest()
    for name in selected:
        rendered, seconds = (neutral, neutral_seconds) if name == "sil" else render(name)
        result = compose(source, rendered, crop_box, name == "blink")
        output = args.output / f"{name}.webp"
        result.save(output, "WEBP", quality=96, method=6)
        if name == "blink":
            manifest["blink"] = output.name
        else:
            manifest["poses"][name] = output.name
        manifest["assets"][name] = {"file": output.name, "sha256": sha256(output),
                                    "bytes": output.stat().st_size, "cpuSeconds": round(seconds, 3),
                                    "controls": list(CONTROLS.get(name, CONTROLS["sil"]))}
        # Keep the 512px raw neural result for visual QA outside the public bundle.
        Image.fromarray(np.clip(rendered, 0, 255).astype(np.uint8)).save(raw_cache / f"{name}-preview.png")
        print(f"Saved {output} ({output.stat().st_size} bytes)", flush=True)
    complete = all(name in manifest["poses"] for name in CONTROLS) and bool(manifest.get("blink"))
    if complete:
        for name in [*CONTROLS, "blink"]:
            asset = manifest["assets"][name]
            asset_path = args.output / asset["file"]
            if sha256(asset_path) != asset["sha256"]:
                raise RuntimeError(f"Output integrity mismatch: {asset_path}")
            with Image.open(asset_path) as check:
                if check.size != source.size:
                    raise RuntimeError(f"Output dimensions differ: {asset_path}")
    manifest["ready"] = complete
    write_manifest()


if __name__ == "__main__":
    main()
