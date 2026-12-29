#!/bin/sh
set -eu

count() {
  find "$1" -type f | wc -l
}

before=$(count /data/uploads)
cp --recursive --no-clobber --preserve=timestamps /import/. /data/uploads/
copied=$(($(count /data/uploads) - before))
echo "Imagens copiadas: $copied. Já existiam e ficaram como estavam: $(($(count /import) - copied))."
