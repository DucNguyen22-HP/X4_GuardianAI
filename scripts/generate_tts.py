#!/usr/bin/env python3
"""Generate Vietnamese MP3 samples from Guardian AI scenario JSON fixtures.

Run from the repository root:
    py -m pip install -r requirements-tts.txt
    py scripts/validate_scenarios.py
    py scripts/generate_tts.py --id SCAM-01
    py scripts/generate_tts.py --all
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCENARIO_DIR = ROOT / "data" / "scenarios"
DEFAULT_AUDIO_DIR = ROOT / "data" / "audio"
DEFAULT_VOICE = "vi-VN-HoaiMyNeural"


def load_scenarios() -> list[dict[str, Any]]:
    if not SCENARIO_DIR.exists():
        raise FileNotFoundError(f"Scenario directory not found: {SCENARIO_DIR}")
    scenarios: list[dict[str, Any]] = []
    for path in sorted(SCENARIO_DIR.glob("*.json")):
        try:
            item = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"Invalid JSON in {path.name}: {exc}") from exc
        if not isinstance(item.get("id"), str) or not item["id"].strip():
            raise ValueError(f"{path.name} has no valid id")
        for field in ("spoken_script", "tts_voice"):
            if not isinstance(item.get(field), str) or not item[field].strip():
                raise ValueError(f"{path.name} is missing a non-empty {field}")
        scenarios.append(item)
    return scenarios


def safe_filename(scenario_id: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9_-]+", "-", scenario_id).strip("-_")
    if not safe:
        raise ValueError(f"Invalid scenario id for filename: {scenario_id!r}")
    return f"{safe}.mp3"


async def generate_one(
    scenario: dict[str, Any],
    output_dir: Path,
    overwrite: bool,
    rate_override: str | None,
    voice_override: str | None,
    text_field: str,
) -> tuple[str, str]:
    try:
        import edge_tts  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError("edge-tts is not installed. Run: py -m pip install -r requirements-tts.txt") from exc

    scenario_id = str(scenario["id"])
    output = output_dir / safe_filename(scenario_id)
    if output.exists() and output.stat().st_size > 0 and not overwrite:
        return scenario_id, f"skipped (already exists): {output.name}"

    text = scenario.get(text_field)
    if not isinstance(text, str) or not text.strip():
        raise ValueError(f"{scenario_id} has no usable {text_field}")

    voice = voice_override or str(scenario.get("tts_voice") or DEFAULT_VOICE)
    rate = rate_override or str(scenario.get("tts_rate") or "+0%")
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=output_dir,
            prefix=f".{output.stem}.",
            suffix=".tmp",
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)

        await communicate.save(str(temporary_path))
        if not temporary_path.exists() or temporary_path.stat().st_size == 0:
            raise RuntimeError("TTS provider returned without creating a non-empty MP3 file")

        os.replace(temporary_path, output)
        temporary_path = None
    finally:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)
        if output.exists() and output.stat().st_size == 0:
            output.unlink()
    return scenario_id, f"generated {output.name} ({voice}, {rate})"


async def run(args: argparse.Namespace) -> int:
    scenarios = load_scenarios()
    if args.id:
        wanted = args.id.upper()
        scenarios = [item for item in scenarios if str(item["id"]).upper() == wanted]
        if not scenarios:
            print(f"Scenario not found: {wanted}", file=sys.stderr)
            return 2

    output_dir = Path(args.output_dir).expanduser().resolve() if args.output_dir else DEFAULT_AUDIO_DIR
    output_dir.mkdir(parents=True, exist_ok=True)
    failures = 0

    for scenario in scenarios:
        try:
            scenario_id, result = await generate_one(
                scenario=scenario,
                output_dir=output_dir,
                overwrite=args.overwrite,
                rate_override=args.rate,
                voice_override=args.voice,
                text_field=args.text_field,
            )
            print(f"[OK] {scenario_id}: {result}")
        except Exception as exc:
            failures += 1
            print(f"[ERROR] {scenario.get('id', '<unknown>')}: {exc}", file=sys.stderr)

    print(f"\nSummary: {len(scenarios) - failures} generated/skipped, {failures} failed.")
    print(f"Audio directory: {output_dir}")
    if failures:
        print("Check the network connection, voice name and Edge TTS installation; retry failed IDs individually.")
        return 1
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate Guardian AI Vietnamese scenario audio with Edge TTS.")
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument("--all", action="store_true", help="Generate audio for all 10 scenario JSON files.")
    selection.add_argument("--id", help="Generate one scenario, e.g. SCAM-01.")
    parser.add_argument("--overwrite", action="store_true", help="Overwrite an existing MP3.")
    parser.add_argument("--voice", help="Override the voice for this run, e.g. vi-VN-HoaiMyNeural.")
    parser.add_argument("--rate", help="Override speech rate, e.g. -5%% or +3%%.")
    parser.add_argument("--text-field", choices=("spoken_script", "message_example"), default="spoken_script", help="Text to synthesize (default: spoken_script).")
    parser.add_argument("--output-dir", help="Optional output directory; default is data/audio/.")
    return parser.parse_args()


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(run(parse_args())))
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        raise SystemExit(2)
