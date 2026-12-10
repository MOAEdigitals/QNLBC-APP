#!/usr/bin/env bash
# Runs graphify's PreToolUse guard when graphify is installed; does nothing otherwise.
export PATH="$HOME/.local/bin:$PATH"
command -v graphify >/dev/null 2>&1 || exit 0
exec graphify hook-guard "$@"
