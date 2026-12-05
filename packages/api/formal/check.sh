#!/bin/sh
set -eu
cd "$(dirname "$0")"

TLA_VERSION=1.7.4
TLA_SHA256=936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/shisetsu-viewer"
JAR="$CACHE/tla2tools-$TLA_VERSION.jar"

if [ ! -f "$JAR" ]; then
  mkdir -p "$CACHE"
  curl -fsSL -o "$JAR.tmp" "https://github.com/tlaplus/tlaplus/releases/download/v$TLA_VERSION/tla2tools.jar"
  echo "$TLA_SHA256  $JAR.tmp" | shasum -a 256 -c - >/dev/null
  mv "$JAR.tmp" "$JAR"
fi

# macOS の /usr/bin/java は JDK が無くてもスタブとして存在する
JAVA="${JAVA:-}"
if [ -z "$JAVA" ]; then
  if java -version >/dev/null 2>&1; then JAVA=java
  elif [ -x /opt/homebrew/opt/openjdk/bin/java ]; then JAVA=/opt/homebrew/opt/openjdk/bin/java
  else echo "Java が見つからない（brew install openjdk）" >&2; exit 2
  fi
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# 期待値の violates:<不変条件> は未修正の既知の不具合。直したら pass に戻す
status=0
for entry in SameDay:pass AcrossMidnight:violates:WithinFreeTier; do
  cfg=${entry%%:*}
  expected=${entry#*:}
  out="$WORK/$cfg.out"
  "$JAVA" -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers auto -deadlock \
    -metadir "$WORK/$cfg" -config "$cfg.cfg" MC.tla >"$out" 2>&1 || true
  if grep -q "No error has been found" "$out"; then
    actual=pass
  elif violated=$(sed -n 's/^Error: Invariant \(.*\) is violated\.$/\1/p' "$out") && [ -n "$violated" ]; then
    actual="violates:$violated"
  else
    actual=error
  fi
  if [ "$actual" = "$expected" ]; then
    echo "ok   $cfg: $actual"
  else
    echo "FAIL $cfg: expected $expected, got $actual"
    sed -n "/^Error:/,\$p" "$out"
    status=1
  fi
done
rm -f MC_TTrace_*.tla MC_TTrace_*.bin
exit $status
