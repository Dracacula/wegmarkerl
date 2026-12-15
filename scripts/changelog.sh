#!/usr/bin/env bash
# Write the CHANGELOG.md section for the next release from commit messages.
# Usage: scripts/changelog.sh <version> [--dry-run]     e.g. scripts/changelog.sh 0.1.3
# Uses git-cliff if installed, otherwise its Docker image.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=${1:?usage: scripts/changelog.sh <version> [--dry-run]}
VERSION=${VERSION#v}

if command -v git-cliff >/dev/null; then
  cliff() { git-cliff "$@"; }
else
  cliff() { docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/app" -w /app orhunp/git-cliff:latest "$@"; }
fi

section=$(cliff --config cliff.toml --unreleased --tag "v$VERSION" --strip all)
if ! grep -q '^### ' <<<"$section"; then
  echo "No user-facing commits (feat/fix/security/perf/deps) since the last tag." >&2
  exit 1
fi

if [ "${2:-}" = "--dry-run" ]; then
  printf '%s\n' "$section"
  exit 0
fi

grep -q "^## \[$VERSION\]" CHANGELOG.md && { echo "CHANGELOG.md already has [$VERSION]" >&2; exit 1; }
SECTION="$section" python3 - <<'PY'
import os, pathlib
p = pathlib.Path("CHANGELOG.md")
text = p.read_text()
marker = "## [Unreleased]\n"
if marker not in text:
    raise SystemExit("CHANGELOG.md has no '## [Unreleased]' heading")
p.write_text(text.replace(marker, marker + "\n" + os.environ["SECTION"].strip() + "\n", 1))
PY
echo "Added [$VERSION] to CHANGELOG.md. Review it, commit, then tag v$VERSION."
