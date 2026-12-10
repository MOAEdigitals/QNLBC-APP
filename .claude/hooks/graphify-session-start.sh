#!/usr/bin/env bash
# Makes sure graphify is installed and the code graph in graphify-out/ is current.
# Runs at the start of every Claude Code session. Never blocks the session.
set -u
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
export PATH="$HOME/.local/bin:$PATH"

if ! command -v graphify >/dev/null 2>&1; then
  if command -v uv >/dev/null 2>&1; then
    uv tool install --quiet "graphifyy[sql]==0.9.129" >/dev/null 2>&1
  elif command -v pipx >/dev/null 2>&1; then
    pipx install "graphifyy[sql]==0.9.129" >/dev/null 2>&1
  elif command -v pip >/dev/null 2>&1; then
    pip install --quiet --user "graphifyy[sql]==0.9.129" >/dev/null 2>&1
  fi
fi
command -v graphify >/dev/null 2>&1 || exit 0

# Code-only build: local AST parsing, no API key and no LLM tokens spent.
if [ -f graphify-out/graph.json ]; then
  graphify update . >/dev/null 2>&1
else
  graphify extract . --code-only >/dev/null 2>&1 && graphify cluster-only . --no-label >/dev/null 2>&1
fi
exit 0
