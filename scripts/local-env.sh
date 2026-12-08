#!/bin/sh
set -eu

workspace=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cache="$workspace/.cache"
mkdir -p "$cache/tmp"

exec env -i \
  PATH="$workspace/node_modules/.bin:$PATH" \
  TMPDIR="$cache/tmp" \
  XDG_CONFIG_HOME="$cache/config" \
  XDG_CACHE_HOME="$cache" \
  XDG_DATA_HOME="$cache/data" \
  PLAYWRIGHT_BROWSERS_PATH="$cache/ms-playwright" \
  NETRC="$cache/netrc" \
  npm_config_userconfig=/dev/null \
  npm_config_globalconfig="$cache/npm-globalconfig" \
  npm_config_cache="$cache/npm" \
  npm_config_update_notifier=false \
  npm_config_registry=https://registry.npmjs.org/ \
  UV_CACHE_DIR="$cache/uv" \
  UV_PYTHON_INSTALL_DIR="$cache/uv-python" \
  UV_PYTHON_BIN_DIR="$cache/uv-bin" \
  UV_NO_CONFIG=1 \
  UV_PYTHON_DOWNLOADS=never \
  CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false \
  WRANGLER_SEND_METRICS=false \
  "$@"
