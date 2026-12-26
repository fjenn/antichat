# Benchmarks that need no phone

## stream: a streaming answer, on Hermes

Runs the real chat adapter, clean-up and store on the app's JavaScript engine
and prints the time, the database writes and hashes of what was shown and
stored (they must not change).

    HERMES=<hermes binary> ESBUILD=<esbuild> node tools/antichat/bench/run.mjs stream [short,typical,long,thinking,rich,fast]

Build Hermes at the version in `node_modules/hermes-compiler/package.json`.

## cache: how much of the chat the model reads again, on llama.rn

Compiles llama.rn's own C++ for this computer and runs chats through
`rn-completion.cpp`. The models are tiny and have random weights; tokenizer,
template and layer types are the real ones, and those decide what the cache
keeps. Milliseconds are this computer's, token counts are the phone's.

    cd tools/antichat/bench/cache
    pip install gguf numpy; mkdir -p gguf
    base=https://raw.githubusercontent.com/ggml-org/llama.cpp/master/models
    curl -o gguf/qwen35.gguf  $base/ggml-vocab-qwen35.gguf
    curl -o gguf/gemma-4.gguf $base/ggml-vocab-gemma-4.gguf
    curl -o gguf/qwen35.jinja $base/templates/Qwen3.5-4B.jinja
    for m in qwen3 qwen35 gemma4; do python3 models.py $m; done
    cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -B build . && ninja -C build
    node scenario.mjs prime 6 | ./build/probe gguf/tiny-qwen35.gguf 2>/dev/null

Modes: `plain` (nothing runs after a reply), `followups`, `prime`.
`ABORT=150` stops the reading ahead after 150 ms.

## words: word lists checked against a message, on Hermes

    HERMES=<hermes binary> ESBUILD=<esbuild> node tools/antichat/bench/run.mjs words

The bundle, run on Node with a number and a seed, prints a hash of that many
random results: equal hashes mean two versions find the same.

## launch: the conversation store with many chats, on Node

    esbuild tools/antichat/bench/launch.ts --bundle --platform=node --outfile=/tmp/launch.js && node /tmp/launch.js
