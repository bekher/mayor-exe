#!/bin/bash
set -euo pipefail
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v whisper-cli >/dev/null; then
  brew install whisper.cpp
fi
command -v whisper-cli
dir="$HOME/.cache/mayor-exe"
mkdir -p "$dir"
model="$dir/ggml-small.en.bin"
sha=c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d
verified() {
  printf '%s  %s\n' "$sha" "$1" | shasum -a 256 -c -
}
if [[ ! -f "$model" && -f "$HOME/.cache/bekher-city/ggml-small.en.bin" ]] && verified "$HOME/.cache/bekher-city/ggml-small.en.bin"; then
  cp "$HOME/.cache/bekher-city/ggml-small.en.bin" "$model"
fi
if [[ ! -f "$model" ]] || ! verified "$model"; then
  tmp=$(mktemp "$dir/whisper.XXXXXX")
  trap 'rm -f "$tmp"' EXIT
  curl --fail --location --proto '=https' --retry 3 --progress-bar \
    https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin -o "$tmp"
  verified "$tmp"
  mv "$tmp" "$model"
fi
echo "Local dictation ready. Start or restart mayor.exe, then reload the city."
