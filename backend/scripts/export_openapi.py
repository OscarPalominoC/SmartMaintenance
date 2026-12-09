"""Export the API contract and detect drift against the committed baseline (C-11).

    python scripts/export_openapi.py           # write openapi.json (not versioned)
    python scripts/export_openapi.py --write   # update openapi-baseline.json (versioned)
    python scripts/export_openapi.py --check   # exit 1 and list the drift (CI)

Run from backend/ with PYTHONPATH=. A change of the baseline goes in the same commit as
the matching change of frontend/src/types/domain.ts and services.ts (D-07: the frontend
types are kept by hand; this check is their safety net).
"""

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parents[1]
BASELINE = BACKEND / "openapi-baseline.json"
EXPORT = BACKEND / "openapi.json"
METHODS = ("get", "post", "put", "patch", "delete")


def current_contract() -> dict[str, Any]:
    """The OpenAPI document of the application as it is now."""
    # The contract must not depend on the local .env (ROOT_PATH, CORS, ...).
    os.environ.setdefault("ENVIRONMENT", "test")
    from app.main import app

    app.openapi_schema = None  # rebuild: never a stale cached copy
    return app.openapi()


def render(spec: dict[str, Any]) -> str:
    """Stable text: sorted keys, two-space indent, UTF-8 and a final newline."""
    return json.dumps(spec, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True)


def _diff(kind: str, old: dict[str, Any], new: dict[str, Any]) -> list[str]:
    lines = [f"- removed {kind}{name}" for name in sorted(old.keys() - new.keys())]
    lines += [f"+ added {kind}{name}" for name in sorted(new.keys() - old.keys())]
    lines += [
        f"~ changed {kind}{name}"
        for name in sorted(old.keys() & new.keys())
        if _canonical(old[name]) != _canonical(new[name])
    ]
    return lines


def _operations(spec: dict[str, Any]) -> dict[str, Any]:
    return {
        f"{method.upper()} {path}": operation
        for path, item in spec.get("paths", {}).items()
        for method, operation in item.items()
        if method in METHODS
    }


def contract_drift(baseline: dict[str, Any], current: dict[str, Any]) -> list[str]:
    """One line per operation or schema that was removed, added or changed."""
    old_schemas = baseline.get("components", {}).get("schemas", {})
    new_schemas = current.get("components", {}).get("schemas", {})
    return _diff("", _operations(baseline), _operations(current)) + _diff("schema ", old_schemas, new_schemas)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="update openapi-baseline.json")
    mode.add_argument("--check", action="store_true", help="fail if the API drifted from the baseline")
    args = parser.parse_args(argv)

    spec = current_contract()
    if args.check:
        if not BASELINE.is_file():
            print(f"Missing {BASELINE.name}: run with --write first.", file=sys.stderr)
            return 1
        drift = contract_drift(json.loads(BASELINE.read_text(encoding="utf-8")), spec)
        if drift:
            print("The API contract drifted from openapi-baseline.json:", file=sys.stderr)
            print("\n".join(drift), file=sys.stderr)
            print("If intended: run --write and update domain.ts/services.ts in the same commit.", file=sys.stderr)
            return 1
        print("OpenAPI contract matches the baseline.")
        return 0
    target = BASELINE if args.write else EXPORT
    target.write_text(render(spec), encoding="utf-8", newline="\n")
    print(f"Wrote {target.name} ({len(_operations(spec))} operations).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
