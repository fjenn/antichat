#!/bin/zsh
# Fetches the pinned parts of the document engine into .cache/ (once).
set -e
cd "${0:A:h}"; mkdir -p .cache/wheels
[ -d .cache/node_modules/pyodide ] || npm i --prefix .cache pyodide@314.0.8 --no-audit --no-fund --silent
B=https://cdn.jsdelivr.net/pyodide/v314.0.8/full
for f in lxml-6.1.3-cp314-cp314-pyemscripten_2026_0_wasm32.whl pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl typing_extensions-4.15.0-py3-none-any.whl; do
  [ -f .cache/wheels/$f ] || curl -sSfL -o .cache/wheels/$f $B/$f; done
pip3 download --no-deps -q -d .cache/wheels --only-binary=:all: python-docx==1.2.0 python-pptx==1.0.2 openpyxl==3.1.5 et_xmlfile==2.0.0 xlsxwriter==3.3.6 pypdf==6.21.4
ls .cache/wheels
