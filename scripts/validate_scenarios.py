#!/usr/bin/env python3
"""Validate Guardian AI scenario JSON files using only the Python standard library."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCENARIO_DIR = ROOT / "data" / "scenarios"
EXPECTED_SIGNAL_KEYS = {"urgency", "legal_threat", "isolation", "transfer_demand"}
EXPECTED_BASE_FIELDS = {
    "schema_version", "id", "title", "scenario_type", "category", "language",
    "source_modality", "message_example", "spoken_script", "expected_risk_level",
    "expected_signals", "expected_signal_labels", "expected_attack_vectors",
    "expected_scam_type", "expected_entities", "expected_action", "tts_voice", "tts_rate",
}


def fail(path: Path, message: str) -> None:
    raise ValueError(f"{path.name}: {message}")


def main() -> int:
    paths = sorted(SCENARIO_DIR.glob("*.json"))
    if not paths:
        print(f"No scenario JSON files found in {SCENARIO_DIR}", file=sys.stderr)
        return 2

    ids: set[str] = set()
    scam_count = 0
    normal_count = 0
    errors: list[str] = []

    for path in paths:
        try:
            item: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
            missing = EXPECTED_BASE_FIELDS - set(item)
            if missing:
                fail(path, f"missing fields: {', '.join(sorted(missing))}")
            scenario_id = item["id"]
            if not isinstance(scenario_id, str) or not scenario_id:
                fail(path, "id must be a non-empty string")
            if scenario_id in ids:
                fail(path, f"duplicate id: {scenario_id}")
            ids.add(scenario_id)
            if path.stem != scenario_id:
                fail(path, f"filename must be {scenario_id}.json")
            if item["scenario_type"] not in {"scam", "normal"}:
                fail(path, "scenario_type must be scam or normal")
            if item["expected_risk_level"] not in {"LOW", "MEDIUM", "HIGH"}:
                fail(path, "expected_risk_level must be LOW, MEDIUM or HIGH")
            if item["expected_action"] not in {"allow", "review"}:
                fail(path, "expected_action must be allow or review")
            for field in ("title", "category", "message_example", "spoken_script", "tts_voice", "tts_rate"):
                if not isinstance(item[field], str) or not item[field].strip():
                    fail(path, f"{field} must be a non-empty string")
            if len(item["spoken_script"]) < 100:
                fail(path, "spoken_script is too short for useful STT testing (<100 chars)")
            signals = item["expected_signals"]
            if set(signals) != EXPECTED_SIGNAL_KEYS:
                fail(path, f"expected_signals keys must be exactly {sorted(EXPECTED_SIGNAL_KEYS)}")
            for key, score in signals.items():
                if not isinstance(score, int) or not 0 <= score <= 25:
                    fail(path, f"expected_signals.{key} must be an integer from 0 to 25")
            if not isinstance(item["expected_signal_labels"], list):
                fail(path, "expected_signal_labels must be an array")
            if not set(item["expected_signal_labels"]).issubset(EXPECTED_SIGNAL_KEYS):
                fail(path, "expected_signal_labels contains a signal not in the current API contract")
            if not isinstance(item["expected_attack_vectors"], list):
                fail(path, "expected_attack_vectors must be an array")
            if not isinstance(item["source_modality"], list) or not item["source_modality"]:
                fail(path, "source_modality must be a non-empty array")
            if item["scenario_type"] == "scam":
                scam_count += 1
                if item["expected_risk_level"] == "LOW" or item["expected_action"] != "review":
                    fail(path, "scam scenario should currently be labeled MEDIUM/HIGH and review")
            else:
                normal_count += 1
                if item["expected_risk_level"] != "LOW" or item["expected_action"] != "allow":
                    fail(path, "normal scenario should be labeled LOW and allow")
                if item["expected_attack_vectors"]:
                    fail(path, "normal scenario should have an empty expected_attack_vectors array")
            print(f"[OK] {scenario_id}: {item['title']}")
        except Exception as exc:
            errors.append(str(exc))

    print(f"\nSummary: {len(paths)} files, {scam_count} scam, {normal_count} normal.")
    if errors:
        print("Validation errors:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    if scam_count != 8 or normal_count != 2:
        print("Expected exactly 8 scam and 2 normal scenarios.", file=sys.stderr)
        return 1
    print("All scenario files passed validation.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
