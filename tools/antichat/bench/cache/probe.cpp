// Runs chat requests through llama.rn's own completion code (rn-completion.cpp)
// and reports how much of each prompt came out of the cache.
#include "rn-llama.h"
#include "log.h"
#include <thread>
#include "rn-completion.h"
#include <nlohmann/json.hpp>
#include <chrono>
#include <fstream>
#include <iostream>
using json = nlohmann::ordered_json;
int main(int argc, char **argv) {
  llama_log_set([](ggml_log_level, const char *, void *) {}, nullptr);
  common_log_set_verbosity_thold(-1);
  common_params p;
  p.model.path = argv[1];
  p.n_ctx = 16384; p.n_batch = 512; p.n_ubatch = 512; p.cpuparams.n_threads = 4; p.use_jinja = true;
  p.warmup = false; p.ctx_shift = false; p.fit_params = false;
  p.flash_attn_type = LLAMA_FLASH_ATTN_TYPE_DISABLED;
  rnllama::llama_rn_context ctx;
  if (!ctx.loadModel(p)) { std::cerr << "load failed\n"; return 1; }
  if (ctx.completion == nullptr) ctx.completion = new rnllama::llama_rn_context_completion(&ctx);
  std::string line;
  while (std::getline(std::cin, line)) {
    json q = json::parse(line);
    auto *c = ctx.completion;
    c->rewind();
    bool think = q.value("thinking", false);
    std::string tools = q.contains("tools") && !q["tools"].empty() ? q["tools"].dump() : "";
    auto chat = ctx.getFormattedChatWithJinja(q["messages"].dump(), "", "", tools, false,
      "", think, "auto", q.value("add_generation_prompt", true), "",
      {{"enable_thinking", think ? "true" : "false"}});
    ctx.params.prompt = chat.prompt.str();
    ctx.params.n_predict = 0;
    ctx.params.sampling.temp = 0;
    if (!c->initSampling()) return 2;
    c->beginCompletion();
    auto t0 = std::chrono::steady_clock::now();
    c->loadPrompt({});
    int cached = c->n_past, total = (int) c->num_prompt_tokens;
    if (c->context_full) { std::cout << json{{"label", q["label"]}, {"full", true}}.dump() << std::endl; c->endCompletion(); continue; }
    if (q.contains("abort_after")) { // Stop pressed while the prompt is read
      int ms = q["abort_after"];
      std::thread([&ctx, c, ms] { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); c->is_interrupted = true; }).detach();
    }
    while (c->has_next_token && !c->is_interrupted) c->doCompletion();
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    if (q.contains("reply")) { // what the model wrote, token for token
      auto toks = common_tokenize(ctx.ctx, q["reply"].get<std::string>(), false, true);
      c->embd.insert(c->embd.end(), toks.begin(), toks.end());
      c->has_next_token = true;
      while (c->has_next_token) c->doCompletion();
    }
    c->endCompletion();
    std::cout << json{{"label", q["label"]}, {"prompt", total}, {"cached", cached}, {"read", total - cached}, {"ms", (int) ms}}.dump() << std::endl;
    if (q.contains("dump")) std::cerr << chat.prompt.str() << "\n=====\n";
  }
}
