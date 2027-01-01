#!/bin/sh
# Braucht clang und lld (ab 16). Nur nötig, wenn sich kern.c ändert, das Ergebnis ist eingecheckt.
cd "$(dirname "$0")" && clang --target=wasm32 -O3 -ffast-math -msimd128 -nostdlib -ffreestanding -fno-builtin -Wl,--no-entry -Wl,-z,stack-size=65536 -o ../kern.wasm kern.c
