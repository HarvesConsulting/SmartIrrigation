#!/usr/bin/env python3
"""Generate the static Ukrainian voice library locally (HolosTTS ONNX + FFmpeg)."""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = "patriotyk/HolosTTS/onnx-int8"


def load_phrases(manifest, destination):
    data = json.loads(manifest.read_text(encoding="utf-8"))
    if data.get("language") != "uk-UA" or data.get("format") != "mp3":
        raise ValueError("Expected Ukrainian MP3 manifest")
    phrases = data["phrases"]
    if data.get("totalPhrases") != len(phrases):
        raise ValueError("Manifest count mismatch")
    seen = set()
    for p in phrases:
        ident, category = p["id"], p["category"]
        if not all(re.fullmatch(r"[a-z0-9_-]+", s) for s in (ident, category)):
            raise ValueError(f"Invalid ID or category: {ident}")
        filename = f"{category}/{ident}.mp3"
        if ident in seen or p["filename"] != filename or p["path"] != f"/audio/uk/{filename}":
            raise ValueError(f"Invalid or duplicate path: {ident}")
        if not isinstance(p["text"], str) or not p["text"].strip() or category not in data["categories"]:
            raise ValueError(f"Invalid text/category: {ident}")
        target = (destination / filename).resolve()
        if not target.is_relative_to(destination.resolve()):
            raise ValueError(f"Unsafe destination: {target}")
        seen.add(ident)
        yield p, target


def valid_mp3(path):
    if not path.is_file() or path.stat().st_size < 128:
        return False
    with path.open("rb") as src:
        head = src.read(3)
    return head == b"ID3" or (head[0] == 255 and head[1] & 224 == 224)


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=ROOT / "public/audio/uk/manifest.json")
    parser.add_argument("--output", type=Path, default=ROOT / "public/audio/uk")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="Local ONNX bundle or Hugging Face ID")
    parser.add_argument("--voice", help="Exact preset voice name; use --list-voices first")
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--only", nargs="+", help="Generate only these phrase IDs for review")
    parser.add_argument("--state", type=Path, default=ROOT / ".voice-build-state.json")
    parser.add_argument("--list-voices", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true", help="Regenerate selected files even if already valid")
    args = parser.parse_args()
    if not 0.7 <= args.speed <= 1.3:
        parser.error("--speed must be between 0.7 and 1.3")
    phrases = list(load_phrases(args.manifest, args.output))
    if args.only:
        available = {p["id"] for p, _ in phrases}
        if unknown := set(args.only) - available:
            parser.error("Unknown IDs: " + ", ".join(sorted(unknown)))
        phrases = [(p, dst) for p, dst in phrases if p["id"] in args.only]
    if args.dry_run:
        print(f"Valid manifest: {len(phrases)} selected phrases. No files written.")
        return 0
    if not args.list_voices and not args.voice:
        parser.error("Choose a voice explicitly with --voice (see --list-voices)")
    if not args.list_voices and not shutil.which("ffmpeg"):
        parser.error("FFmpeg executable is required on PATH")
    from holos_onnx import HolosTTS
    model = HolosTTS(args.model, providers=["CPUExecutionProvider"])
    voices = list(model.list_voices())
    if args.list_voices:
        print("\n".join(str(v) for v in voices))
        return 0
    if args.voice not in voices:
        parser.error(f"Unknown voice {args.voice!r}; use --list-voices")
    import numpy as np
    from ipa_uk import ipa
    from ukrainian_word_stress import Stressifier
    stressify = Stressifier()
    state = json.loads(args.state.read_text(encoding="utf-8")) if args.state.exists() else {}
    sample_rate = int(model.sample_rate)
    bad = []
    for i, (phrase, dst) in enumerate(phrases, 1):
        ident = phrase["id"]
        spec = [args.model, args.voice, args.speed, sample_rate, phrase["text"], "mp3-64k-v1"]
        key = hashlib.sha256(json.dumps(spec, ensure_ascii=False).encode()).hexdigest()
        state_key = str(dst)
        if not args.force and state.get(state_key) == key and valid_mp3(dst):
            print(f"[{i}/{len(phrases)}] SKIP {ident}", flush=True)
            continue
        tmp = dst.with_name(dst.stem + ".tmp.mp3")
        try:
            phonemes = ipa(stressify(phrase["text"]))
            audio = np.asarray(model.generate(phonemes, voice=args.voice, speed=args.speed), dtype=np.float32).squeeze()
            if audio.ndim != 1 or audio.size < sample_rate // 20 or not np.isfinite(audio).all():
                raise ValueError("Invalid audio samples")
            peak = float(np.max(np.abs(audio)))
            if peak < 1e-4:
                raise ValueError("Silent audio")
            # Only prevent clipping; don't impose artificial pauses or cut speech.
            if peak > 0.98:
                audio = audio * (0.98 / peak)
            dst.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                            "-f", "f32le", "-ar", str(sample_rate), "-ac", "1", "-i", "pipe:0",
                            "-codec:a", "libmp3lame", "-b:a", "64k", str(tmp)],
                           input=audio.astype("<f4").tobytes(), check=True)
            if not valid_mp3(tmp):
                raise ValueError("FFmpeg produced invalid MP3")
            os.replace(tmp, dst)
            state[state_key] = key
            atomic_json(args.state, state)
            print(f"[{i}/{len(phrases)}] OK {ident}", flush=True)
        except Exception as exc:
            tmp.unlink(missing_ok=True)
            bad.append(ident)
            print(f"[{i}/{len(phrases)}] ERROR {ident}: {exc}", file=sys.stderr, flush=True)
    if bad:
        print("Failed: " + ", ".join(bad), file=sys.stderr)
        return 1
    print(f"Completed {len(phrases)} selected phrases.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
