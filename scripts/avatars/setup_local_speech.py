#!/usr/bin/env python3
"""Install AVA's isolated offline speech runtime and sample-aligned neural voices.

Run: python3 scripts/avatars/setup_local_speech.py
Only this explicit setup command downloads software/models. Runtime does not.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request
import venv

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "ava"
PYTHON = CACHE / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REPOSITORY = "rhasspy/piper-voices"
MODEL_REVISION = "0ca208afc2a2ee102b1e961e72e0a7e4907be3d0"
VOICES = {
    "de": {"id": "de_DE-kerstin-low", "path": "de/de_DE/kerstin/low", "name": "Kerstin", "datasetLicense": "CC0", "dataset": "https://github.com/rhasspy/dataset-voice-kerstin"},
    "de-thorsten": {"id": "de_DE-thorsten-high", "path": "de/de_DE/thorsten/high", "name": "Thorsten", "datasetLicense": "CC0", "dataset": "https://github.com/thorstenMueller/Thorsten-Voice"},
    "en": {"id": "en_US-ljspeech-high", "path": "en/en_US/ljspeech/high", "name": "LJ Speech", "datasetLicense": "Public domain", "dataset": "https://keithito.com/LJ-Speech-Dataset/"},
}


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def request(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "BW-Manage-AVA-Local-Setup/1"}), timeout=120)


def download(url, path, expected=None):
    if path.exists() and (expected is None or sha256(path) == expected):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".part")
    print(f"Downloading {path.name}", flush=True)
    try:
        with request(url) as source, temporary.open("wb") as destination:
            shutil.copyfileobj(source, destination, length=1024 * 1024)
        if expected and sha256(temporary) != expected:
            raise RuntimeError(f"Downloaded checksum does not match: {path.name}")
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-install", action="store_true", help="Keep the existing isolated Python packages")
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    if not PYTHON.exists():
        venv.EnvBuilder(with_pip=True).create(CACHE / "venv")
    if not args.skip_install:
        subprocess.run([str(PYTHON), "-m", "pip", "install", "--disable-pip-version-check", "-r", str(Path(__file__).with_name("local-speech-requirements.txt"))], check=True)
    # Freeze one repository revision for all voice files and preserve their provenance.
    existing = CACHE / "speech-models.json"
    previous = json.loads(existing.read_text()) if existing.exists() else {}
    revision = previous.get("revision")
    if not revision:
        revision = MODEL_REVISION
    sources = {"repository": REPOSITORY, "revision": revision, "engine": "piper-tts", "engineVersion": "1.8.0", "engineLicense": "GPL-3.0-or-later", "voices": {}}
    for language, definition in VOICES.items():
        folder = CACHE / "models" / definition["id"]
        folder.mkdir(parents=True, exist_ok=True)
        with request(f"https://huggingface.co/api/models/{REPOSITORY}/tree/{revision}/{definition['path']}") as response:
            files = {Path(item["path"]).name: item for item in json.load(response)}
        base = f"https://huggingface.co/{REPOSITORY}/resolve/{revision}/{definition['path']}"
        model_name = definition["id"] + ".onnx"
        source = folder / "source.onnx"
        expected = files[model_name].get("lfs", {}).get("oid")
        download(f"{base}/{model_name}", source, expected)
        download(f"{base}/{model_name}.json", folder / "model.onnx.json")
        download(f"{base}/MODEL_CARD", folder / "MODEL_CARD")
        model = folder / "model.onnx"
        # Never change the downloaded source; patch only our private runtime copy.
        if not model.exists():
            shutil.copyfile(source, model)
            subprocess.run([str(PYTHON), "-m", "piper.patch_voice_with_alignment", str(model)], check=True)
        sources["voices"][language] = {**definition, "source": f"{base}/{model_name}", "sourceSha256": sha256(source), "modelSha256": sha256(model), "bytes": model.stat().st_size, "model": str(model.relative_to(CACHE)), "config": str((folder / "model.onnx.json").relative_to(CACHE))}
        print(f"Ready: {definition['id']} with phoneme alignments", flush=True)
    (CACHE / "speech-models.json").write_text(json.dumps(sources, indent=2) + "\n")
    subprocess.run([str(PYTHON), "-m", "pip", "freeze"], check=True, stdout=(CACHE / "speech-runtime.lock.txt").open("w"))
    print("AVA local speech is ready. No background server or API key is required.", flush=True)


if __name__ == "__main__":
    main()
