#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${1:-all}"

run_backend() {
  echo "==> Backend: build & test"
  (cd "$ROOT_DIR/backend" && dotnet build Wegmarkerl.sln -c Release --nologo && dotnet test Wegmarkerl.sln -c Release --no-build --nologo)
}

run_frontend() {
  echo "==> Frontend: typecheck, test & build"
  (cd "$ROOT_DIR/frontend" && npx tsc -b --noEmit && npm test && npm run build)
}

run_android() {
  echo "==> Android: test the phone core"
  (cd "$ROOT_DIR/android" && dotnet test Wegmarkerl.Mobile.Tests -c Release --nologo)
}

case "$MODE" in
  --backend)  run_backend ;;
  --frontend) run_frontend ;;
  --android)  run_android ;;
  all|"")     run_backend; run_frontend; run_android ;;
  *)
    echo "Usage: $0 [--backend|--frontend|--android]" >&2
    exit 1
    ;;
esac

echo "==> Gate passed!"
