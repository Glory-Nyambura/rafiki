"""Inspect an approved local WESAD copy without training or uploading data."""

from __future__ import annotations

import argparse
import json
import pickle
from pathlib import Path
from typing import Iterable

import numpy as np


WESAD_LABELS = {
    0: "not defined/transient",
    1: "baseline",
    2: "stress",
    3: "amusement",
    4: "meditation",
}

WRIST_SAMPLING_HZ = {
    "ACC": 32,
    "BVP": 64,
    "EDA": 4,
    "TEMP": 4,
}

CHEST_SAMPLING_HZ = {
    "ACC": 700,
    "ECG": 700,
    "EMG": 700,
    "EDA": 700,
    "Temp": 700,
    "Resp": 700,
}


def participant_id(path: Path) -> str:
    return path.parent.name


def load_subject(path: Path) -> dict:
    with path.open("rb") as handle:
        data = pickle.load(handle, encoding="latin1")
    if not isinstance(data, dict):
        raise ValueError(f"{path} does not contain a WESAD dictionary")
    normalized = {
        (key.decode("utf-8") if isinstance(key, bytes) else str(key)): value
        for key, value in data.items()
    }
    if "label" not in normalized or "signal" not in normalized:
        raise ValueError(f"{path} is missing label or signal fields")
    return normalized


def ndarray_shape(value: object) -> list[int]:
    array = np.asarray(value)
    return list(array.shape)


def sampling_hz(location: str, sensor: str) -> int | None:
    if location.lower() == "wrist":
        return WRIST_SAMPLING_HZ.get(sensor)
    if location.lower() == "chest":
        return CHEST_SAMPLING_HZ.get(sensor)
    return None


def counts(values: Iterable[object]) -> dict[str, int]:
    result: dict[str, int] = {}
    for value in values:
        key = str(int(value))
        result[key] = result.get(key, 0) + 1
    return dict(sorted(result.items()))


def inspect_subject(path: Path) -> dict:
    data = load_subject(path)
    labels = np.asarray(data["label"]).reshape(-1)
    signal = data["signal"]
    if not isinstance(signal, dict):
        raise ValueError(f"{path} has an invalid signal field")

    signal = {
        (key.decode("utf-8") if isinstance(key, bytes) else str(key)): sensor_map
        for key, sensor_map in signal.items()
    }
    signal_shapes = {
        location: {
            (
                sensor.decode("utf-8") if isinstance(sensor, bytes) else str(sensor)
            ): {
                "shape": ndarray_shape(values),
                "sampling_hz": sampling_hz(
                    location,
                    sensor.decode("utf-8") if isinstance(sensor, bytes) else str(sensor),
                ),
            }
            for sensor, values in sensor_map.items()
        }
        for location, sensor_map in signal.items()
    }
    label_counts = counts(labels)
    named_labels = {
        str(code): {
            "name": WESAD_LABELS.get(code, "unknown"),
            "count": count,
        }
        for code, count in ((int(key), int(value)) for key, value in label_counts.items())
    }

    return {
        "participant": participant_id(path),
        "file": str(path),
        "label_count": int(labels.size),
        "labels": named_labels,
        "signal_shapes": signal_shapes,
    }


def split_participants(participants: list[str], holdout_fraction: float) -> tuple[list[str], list[str]]:
    if not 0 < holdout_fraction < 1:
        raise ValueError("holdout_fraction must be between 0 and 1")
    holdout_count = max(1, round(len(participants) * holdout_fraction))
    ordered = sorted(participants)
    return ordered[:-holdout_count], ordered[-holdout_count:]


def discover_subject_files(data_dir: Path) -> list[Path]:
    candidates = sorted(data_dir.glob("S*/S*.pkl"))
    if not candidates:
        raise FileNotFoundError(f"No WESAD subject files found under {data_dir}")
    return candidates


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data_dir", type=Path, help="Directory containing subject folders such as S2/S2.pkl")
    parser.add_argument("--holdout-fraction", type=float, default=0.2)
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON")
    args = parser.parse_args()

    subject_files = discover_subject_files(args.data_dir)
    subjects = [inspect_subject(path) for path in subject_files]
    participants = sorted({subject["participant"] for subject in subjects})
    train, holdout = split_participants(participants, args.holdout_fraction)
    report = {
        "participant_count": len(participants),
        "participants": participants,
        "holdout_fraction": args.holdout_fraction,
        "participant_split": {
            "train": train,
            "holdout": holdout,
        },
        "subjects": subjects,
    }

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"Participants: {len(participants)}")
        print(f"Train: {', '.join(train)}")
        print(f"Holdout: {', '.join(holdout)}")
        for subject in subjects:
            print(
                f"{subject['participant']}: "
                f"{subject['label_count']} samples, "
                f"{len(subject['labels'])} label values"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
