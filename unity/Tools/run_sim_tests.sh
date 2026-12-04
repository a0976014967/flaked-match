#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -z "${DOTNET_ROOT:-}" ]]; then
  if [[ -x /workspace/dotnet/dotnet ]]; then
    export DOTNET_ROOT=/workspace/dotnet
  elif command -v dotnet >/dev/null 2>&1; then
    export DOTNET_ROOT="$(dirname "$(command -v dotnet)")"
  fi
fi
if [[ -n "${DOTNET_ROOT:-}" ]]; then
  export PATH="$DOTNET_ROOT:$PATH"
fi
if ! command -v dotnet >/dev/null 2>&1; then
  echo "未找到 dotnet。请安装 .NET 8 SDK，或设置 DOTNET_ROOT。" >&2
  exit 1
fi
cd "$ROOT/Tools/Flaked.Sim.Tests"
dotnet run -c Release
