"""Packs the fine-tuning files into one Colab notebook, so there is only one file to upload.

  python3 finetune/build_notebook.py          writes train_coach.ipynb
  python3 finetune/build_notebook.py --check  fails if the notebook is out of date
"""
import base64
import io
import json
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).parent
FILES = ["contract.py", "dataset.py", "evaluate.py", "cards.json", "seeds.jsonl", "distilled.jsonl", "gold.jsonl"]

INTRO = """# Scam Dojo: fine-tune the coach
We teach a small open model (Gemma 4 E4B) to name the trick in one exchange, explain it, and offer a line to say back, in Telugu, Hindi and English.
**We never fine-tune the scammer.** A downloadable model trained to scam people is the one thing this project must not create.

1. **Runtime > Change runtime type > T4 GPU > Save.**
2. **Runtime > Run all.** Say yes when it asks to use your Google Drive. That is where results are kept.
3. Leave the tab open. If Colab disconnects, open the notebook again and choose **Run all** again: finished steps are skipped and training carries on from its last save.

Everything it makes lands in the Drive folder **scam-dojo**."""

SETUP = '''#@title 1. Set up (about 5 minutes)
import os, shutil, subprocess, sys
REHEARSE = os.environ.get('SCAM_DOJO_REHEARSE')  # used only by our own test, with a tiny model and no GPU
if REHEARSE:
    WORK, SAVE = REHEARSE + '/work', REHEARSE + '/drive'
else:
    import torch
    assert torch.cuda.is_available(), 'No GPU. Choose Runtime > Change runtime type > T4 GPU > Save, then Runtime > Run all.'
    WORK, SAVE = '/content/coach', '/content/drive/MyDrive/scam-dojo'
    from google.colab import drive
    drive.mount('/content/drive')
    # Colab's own torch stays: replacing it breaks the GPU libraries. Everything else is pinned to the versions we tested.
    PINS = 'unsloth==2026.12.17 unsloth_zoo==2026.12.15 trl==1.20.0 transformers==5.27.1 peft==0.22.0 accelerate==1.16.0 bitsandbytes==0.51.0 torchao==0.18.0'
    pip = lambda args: subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', *args.split()], check=True)
    pip('datasets==5.2.0 huggingface_hub==2.8.0 tokenizers==0.23.3 safetensors==0.8.0 regex==2026.12.32 kernels==0.19.3 structlog==26.1.0 json5==0.18.0 cut_cross_entropy==25.1.1 sentencepiece==0.2.3 einops==0.8.2 diffusers==0.44.0 pyarrow>=21 certifi>=2026.10.19 protobuf nest-asyncio typer>=0.19,<0.29 pyyaml pydantic rich triton')
    pip('--no-deps ' + PINS)
    test = subprocess.run([sys.executable, '-c', 'import unsloth, trl, bitsandbytes'], capture_output=True, text=True)
    assert test.returncode == 0, 'The libraries did not install properly. Send this message to Claude:\\n' + test.stderr[-1500:]
os.makedirs(WORK, exist_ok=True); os.makedirs(SAVE, exist_ok=True); os.chdir(WORK)
import base64, io, zipfile
zipfile.ZipFile(io.BytesIO(base64.b64decode(BUNDLE))).extractall(WORK)
sys.path.insert(0, WORK)
print('Ready. Results will be saved in', SAVE)'''

LOAD = '''#@title 2. Load the model (about 5 minutes)
from unsloth import FastModel
from unsloth.chat_templates import get_chat_template, train_on_responses_only
import json, torch
BASE = os.environ.get('SCAM_DOJO_MODEL', 'unsloth/gemma-4-E4B-it')
model, tok = FastModel.from_pretrained(BASE, max_seq_length=1024, load_in_4bit=not REHEARSE, full_finetuning=False)
tok = get_chat_template(tok, chat_template='gemma-4')
text_tok = getattr(tok, 'tokenizer', tok)

@torch.inference_mode()
def chat(chats, max_new=300):
    texts = [tok.apply_chat_template(m, tokenize=False, add_generation_prompt=True) for m in chats]
    text_tok.padding_side = 'left'
    # Exactly one <bos>: none from the template text, one from here.
    enc = text_tok(['<bos>' + t.removeprefix('<bos>') for t in texts], return_tensors='pt', padding=True, add_special_tokens=False).to(model.device)
    out = model.generate(**enc, max_new_tokens=8 if REHEARSE else max_new, do_sample=False, use_cache=True)
    return text_tok.batch_decode(out[:, enc['input_ids'].shape[1]:], skip_special_tokens=True)

FastModel.for_inference(model)
print(chat([[{'role': 'user', 'content': 'Say hello in one short Telugu sentence.'}]])[0])'''

SCORE = '''#@title 3. Score the untouched model (about 5 minutes)
# Same model, same prompt, no training. This is the number to beat.
import evaluate
if os.path.exists(f'{SAVE}/base.json'):
    base = json.load(open(f'{SAVE}/base.json'))
else:
    base = evaluate.run(chat, batch=8)
    json.dump(base, open(f'{SAVE}/base.json', 'w'), ensure_ascii=False)
evaluate.summary(base)'''

TRAIN = '''#@title 4. Train (about 1 hour)
import dataset
from contract import messages
from datasets import Dataset
from transformers.trainer_utils import get_last_checkpoint
from trl import SFTConfig, SFTTrainer

fit, held = dataset.split()
assert REHEARSE or len(fit) > 400, 'This notebook was built before the training exchanges were written. Get the newer one.'
if REHEARSE: fit, held = fit[:16], held[:4]
as_text = lambda rows: Dataset.from_list([{'text': '<bos>' + tok.apply_chat_template(messages(r, with_answer=True), tokenize=False).removeprefix('<bos>')} for r in rows])
FastModel.for_training(model)
model = FastModel.get_peft_model(model, finetune_vision_layers=False, finetune_language_layers=True, finetune_attention_modules=True, finetune_mlp_modules=True,
                                 r=16, lora_alpha=16, lora_dropout=0, bias='none', random_state=7)
text_tok.padding_side = 'right'
trainer = SFTTrainer(model=model, processing_class=text_tok, train_dataset=as_text(fit), eval_dataset=as_text(held), args=SFTConfig(
    dataset_text_field='text', max_length=1024, per_device_train_batch_size=1, per_device_eval_batch_size=1, gradient_accumulation_steps=8,
    num_train_epochs=2, learning_rate=1e-4, warmup_steps=10, lr_scheduler_type='cosine', optim='adamw_torch' if REHEARSE else 'adamw_8bit', weight_decay=0.01,
    logging_steps=1 if REHEARSE else 10, eval_strategy='epoch', save_strategy='steps', save_steps=2 if REHEARSE else 50, save_total_limit=2,
    output_dir=f'{SAVE}/checkpoints', seed=7, report_to='none'))
trainer = train_on_responses_only(trainer, instruction_part='<|turn>user\\n', response_part='<|turn>model\\n')

# Look at one training example before spending an hour: one <bos>, and only the coach's answer is learned.
one = trainer.train_dataset[0]
learned = text_tok.decode([t for t in one['labels'] if t != -100])
assert one['input_ids'].count(text_tok.bos_token_id) == 1, 'the start mark is missing or doubled'
assert learned.strip().startswith('{"tactic"') and learned.rstrip().endswith('<turn|>'), learned
print('The model learns only this part:', learned)

if not os.path.exists(f'{SAVE}/lora/adapter_model.safetensors'):
    last = get_last_checkpoint(f'{SAVE}/checkpoints') if os.path.isdir(f'{SAVE}/checkpoints') else None
    print('Carrying on from', last) if last else print('Starting training')
    trainer.train(resume_from_checkpoint=last)
    model.save_pretrained(f'{SAVE}/lora'); text_tok.save_pretrained(f'{SAVE}/lora')
    json.dump(trainer.state.log_history, open(f'{SAVE}/training_log.json', 'w'))
else:
    from peft import set_peft_model_state_dict
    from safetensors.torch import load_file
    set_peft_model_state_dict(model, load_file(f'{SAVE}/lora/adapter_model.safetensors'))
    print('Training was already finished. Loaded the saved result.')'''

COMPARE = '''#@title 5. Compare (about 5 minutes)
# Quote these numbers only if the last line says it is a clear win. The test set is small, so the range matters more than the average.
FastModel.for_inference(model)
tuned = evaluate.run(chat, batch=8)
results = evaluate.report(base, tuned); shutil.copy('results.json', SAVE)'''

PACK = '''#@title 6. Pack the results
# The adapter is only what training changed (small). The app loads it on top of the normal Gemma 4 E4B file.
shutil.make_archive(f'{SAVE}/scam-dojo-coach', 'zip', f'{SAVE}/lora')
shutil.copy(f'{SAVE}/results.json', f'{SAVE}/lora/results.json')
print('Finished. Two files to bring back, both in the Drive folder scam-dojo:')
for f in ('scam-dojo-coach.zip', 'results.json'): print(' ', f, round(os.path.getsize(f'{SAVE}/{f}') / 1e6, 1), 'MB')'''


def bundle():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in FILES:
            z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), (HERE / name).read_bytes(), zipfile.ZIP_DEFLATED)
    return base64.b64encode(buf.getvalue()).decode()


def files_of(nb):
    """The packed files inside a notebook. Compared by content, since zip bytes differ between zlib versions."""
    src = next("".join(c["source"]) for c in nb["cells"] if "BUNDLE = " in "".join(c["source"]))
    z = zipfile.ZipFile(io.BytesIO(base64.b64decode(src.split("'")[1])))
    return {n: z.read(n) for n in z.namelist()}


def notebook():
    code = lambda s, **meta: {"cell_type": "code", "metadata": meta, "execution_count": None, "outputs": [], "source": s.splitlines(True)}
    cells = [{"cell_type": "markdown", "metadata": {}, "source": INTRO.splitlines(True)},
             code("#@title The data and scoring code, packed (nothing to do here)\nBUNDLE = '" + bundle() + "'", cellView="form")]
    cells += [code(s) for s in (SETUP, LOAD, SCORE, TRAIN, COMPARE, PACK)]
    for i, c in enumerate(cells):
        c["id"] = f"cell-{i}"
    return {"cells": cells, "metadata": {"accelerator": "GPU", "colab": {"gpuType": "T4", "provenance": []},
                                         "kernelspec": {"display_name": "Python 3", "name": "python3"}, "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 5}


if __name__ == "__main__":
    path, nb = HERE / "train_coach.ipynb", notebook()
    if "--check" in sys.argv:
        old = json.loads(path.read_text(encoding="utf-8"))
        code_of = lambda n: ["".join(c["source"]) for c in n["cells"] if "BUNDLE = " not in "".join(c["source"])]
        if code_of(old) != code_of(nb) or files_of(old) != files_of(nb):
            sys.exit("train_coach.ipynb is out of date: run python3 finetune/build_notebook.py")
    else:
        path.write_text(json.dumps(nb, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print("wrote", path)
