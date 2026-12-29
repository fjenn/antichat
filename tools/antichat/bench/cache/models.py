"""Tiny models with random weights: real tokenizer, template and layer types."""
import numpy as np, sys
from gguf import GGUFReader, GGUFWriter, GGUFValueType
rng=np.random.default_rng(1)
def copy_tok(r,w):
    for k,f in r.fields.items():
        if not k.startswith('tokenizer.') : continue
        t=f.types[0]
        if k=='tokenizer.chat_template' and tpl: w.add_chat_template(tpl); continue
        if t==GGUFValueType.ARRAY: w.add_key_value(k,f.contents(),t,sub_type=f.types[-1])
        else: w.add_key_value(k,f.contents(),t)
def T(w,name,*ne):
    scale=0.02 if len(ne)>1 else 0
    a=rng.normal(0,scale,ne[::-1]).astype(np.float32) if scale else np.ones(ne[::-1],np.float32)
    w.add_tensor(name,a)
E=256; H=4; HD=64; FF=512; L=8
which=sys.argv[1]
if which in('qwen35','qwen3'):
    r=GGUFReader('gguf/qwen35.gguf'); tpl=open('gguf/qwen35.jinja').read()
    V=len(r.fields['tokenizer.ggml.tokens'].data)
    w=GGUFWriter(f'gguf/tiny-{which}.gguf',which); copy_tok(r,w); p=which
    w.add_block_count(L); w.add_context_length(32768); w.add_embedding_length(E); w.add_feed_forward_length(FF)
    w.add_head_count(H); w.add_head_count_kv(H); w.add_key_length(HD); w.add_value_length(HD)
    w.add_rope_freq_base(1e6); w.add_layer_norm_rms_eps(1e-6)
    hyb=which=='qwen35'
    if hyb:
        w.add_array(f'{p}.rope.dimension_sections',[11,11,10,0]); w.add_rope_dimension_count(HD)
        w.add_uint32(f'{p}.ssm.conv_kernel',4); w.add_uint32(f'{p}.ssm.inner_size',128); w.add_uint32(f'{p}.ssm.state_size',32)
        w.add_uint32(f'{p}.ssm.time_step_rank',4); w.add_uint32(f'{p}.ssm.group_count',4); w.add_uint32(f'{p}.full_attention_interval',4)
    T(w,'token_embd.weight',E,V); T(w,'output_norm.weight',E)
    for i in range(L):
        b=f'blk.{i}.'
        T(w,b+'attn_norm.weight',E)
        T(w,b+('post_attention_norm.weight' if hyb else 'ffn_norm.weight'),E)
        if not hyb or (i+1)%4==0:
            T(w,b+'attn_q.weight',E,HD*H*(2 if hyb else 1)); T(w,b+'attn_k.weight',E,HD*H); T(w,b+'attn_v.weight',E,HD*H)
            T(w,b+'attn_output.weight',HD*H,E); T(w,b+'attn_q_norm.weight',HD); T(w,b+'attn_k_norm.weight',HD)
        else:
            K=128; C=384
            T(w,b+'attn_qkv.weight',E,C); T(w,b+'attn_gate.weight',E,K); T(w,b+'ssm_conv1d.weight',4,C)
            T(w,b+'ssm_dt.bias',4); T(w,b+'ssm_a',4); T(w,b+'ssm_beta.weight',E,4); T(w,b+'ssm_alpha.weight',E,4)
            T(w,b+'ssm_norm.weight',32); T(w,b+'ssm_out.weight',K,E)
        T(w,b+'ffn_gate.weight',E,FF); T(w,b+'ffn_down.weight',FF,E); T(w,b+'ffn_up.weight',E,FF)
else:
    r=GGUFReader('gguf/gemma-4.gguf'); tpl=None
    V=len(r.fields['tokenizer.ggml.tokens'].data); E=128; HD=32; FF=256
    w=GGUFWriter('gguf/tiny-gemma4.gguf','gemma4'); copy_tok(r,w)
    w.add_block_count(6); w.add_context_length(32768); w.add_embedding_length(E); w.add_feed_forward_length(FF)
    w.add_head_count(H); w.add_head_count_kv(H); w.add_key_length(HD); w.add_value_length(HD)
    w.add_rope_freq_base(1e6); w.add_float32('gemma4.rope.freq_base_swa',1e4); w.add_layer_norm_rms_eps(1e-6)
    w.add_uint32('gemma4.attention.sliding_window',512); w.add_uint32('gemma4.attention.shared_kv_layers',0)
    w.add_uint32('gemma4.embedding_length_per_layer_input',0)
    w.add_array('gemma4.attention.sliding_window_pattern',[True,True,False]*2)
    w.add_uint32('gemma4.attention.key_length_swa',HD); w.add_uint32('gemma4.attention.value_length_swa',HD)
    w.add_rope_dimension_count(HD); w.add_uint32('gemma4.rope.dimension_count_swa',HD)
    T(w,'token_embd.weight',E,V); T(w,'output_norm.weight',E); T(w,'rope_freqs.weight',HD//2)
    for i in range(6):
        b=f'blk.{i}.'
        for n in('attn_norm','post_attention_norm','ffn_norm','post_ffw_norm'): T(w,b+n+'.weight',E)
        for n in('attn_q','attn_k','attn_v'): T(w,b+n+'.weight',E,HD*H)
        T(w,b+'attn_output.weight',HD*H,E); T(w,b+'attn_q_norm.weight',HD); T(w,b+'attn_k_norm.weight',HD)
        T(w,b+'ffn_gate.weight',E,FF); T(w,b+'ffn_down.weight',FF,E); T(w,b+'ffn_up.weight',E,FF)
w.write_header_to_file(); w.write_kv_data_to_file(); w.write_tensors_to_file(); w.close()
