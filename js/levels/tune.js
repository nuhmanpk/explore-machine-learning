// Level content for chapter "tune": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@tune": {
    mid: "<p><b>Fine-tuning</b> continues training a <b>pretrained</b> model on a smaller, task-specific dataset. Because the early layers already encode useful features, a few examples can be enough. This chapter compares <b>linear probing</b> and <b>full fine-tuning</b>, shows <b>LoRA</b> adapters that train a tiny low-rank update, fights <b>catastrophic forgetting</b>, and compresses a big model into a small one with <b>knowledge distillation</b>.</p>",
    pro: "<p>All four lessons are variations on one question: which parameters move, and what keeps them near a useful solution? Transfer reuses a pretrained initialisation θ<sub>0</sub> as a prior; LoRA restricts the update to <code>ΔW = BA</code> with <code>rank ≤ r</code>; EWC penalises <code>Σ F<sub>i</sub>(θ<sub>i</sub> − θ*<sub>i</sub>)²</code> and replay keeps old data in the loss; distillation replaces one-hot targets with a teacher's tempered distribution. Every model here is a small MLP trained live in the browser with hand-written backprop and Adam.</p>",
  },
  "tune-transfer": {
    mid: "A <b>pretrained</b> MLP learned 12 shapes from 4,000 examples; we replace its <b>head</b> and adapt to 4 new letters with only N examples. A <b>linear probe</b> trains only the new head on <b>frozen features</b>; <b>full fine-tuning</b> updates everything with a smaller learning rate for the body. Both beat training <b>from scratch</b> at small N, and the gap shrinks as N grows (<b>sample efficiency</b>). The probe solves <code>min<sub>W</sub> CE(softmax(W·φ(x)), y)</code> with φ fixed.",
    pro: {
      math: "<p>Body <code>φ(x) = tanh(W<sub>2</sub> tanh(W<sub>1</sub>x + b<sub>1</sub>) + b<sub>2</sub>) ∈ ℝ<sup>24</sup></code>, head <code>p = softmax(W<sub>h</sub>φ(x) + b<sub>h</sub>)</code>.</p><p>Probe: optimise only <code>W<sub>h</sub>, b<sub>h</sub></code> (100 parameters). Fine-tune: optimise all, with learning rate <code>η<sub>body</sub> = 0.1·η<sub>head</sub></code> (discriminative learning rates). Scratch: same architecture from random init.</p>",
      notes: [
        "<b>Why it works:</b> the source task forced the body to learn stroke detectors that the target letters also need; the pretrained init acts as a strong prior.",
        "<b>Probe vs fine-tune:</b> the probe has low variance and wins at tiny N; fine-tuning adapts features and tends to win as N grows.",
        "<b>Negative transfer:</b> if source and target share little structure, pretrained features can hurt.",
        "<b>Practice:</b> freeze, train the head, then unfreeze with a small LR (ULMFiT-style gradual unfreezing) is a common recipe.",
      ],
      code: `import torch, torch.nn as nn, torchvision

model = torchvision.models.resnet18(weights="IMAGENET1K_V1")   # pretrained body
model.fc = nn.Linear(model.fc.in_features, 4)                 # new head: 4 classes

probe = False
for p in model.parameters():
    p.requires_grad = not probe
for p in model.fc.parameters():
    p.requires_grad = True

opt = torch.optim.AdamW([
    {"params": [p for n, p in model.named_parameters() if not n.startswith("fc")], "lr": 1e-4},
    {"params": model.fc.parameters(), "lr": 1e-3},
])
x, y = torch.randn(8, 3, 224, 224), torch.randint(0, 4, (8,))
loss = nn.functional.cross_entropy(model(x), y)
loss.backward(); opt.step()`,
      read: [["How transferable are features in deep neural networks? (2014)", "https://arxiv.org/abs/1411.1792"], ["Transfer learning (Wikipedia)", "https://en.wikipedia.org/wiki/Transfer_learning"]],
    },
  },
  "tune-lora": {
    mid: "<b>LoRA</b> freezes a pretrained weight <code>W<sub>0</sub></code> and learns a <b>low-rank</b> update <code>ΔW = (α/r)·BA</code> with <code>B ∈ ℝ<sup>d×r</sup></code>, <code>A ∈ ℝ<sup>r×d</sup></code>. B starts at zero so training begins exactly at the pretrained model. Trainable parameters drop from <code>d²</code> to <code>2dr</code>, and <b>rank(BA) ≤ r</b>. Adapters can be <b>merged</b> into W for free inference or swapped per task.",
    pro: {
      math: "<p><code>h = W<sub>0</sub>x + (α/r)·B(Ax)</code>. With <code>G = ∂L/∂ΔW</code>: <code>∂L/∂B = (α/r)·G·Aᵀ</code>, <code>∂L/∂A = (α/r)·Bᵀ·G</code>.</p><p>Demo: d = 32, α = 4, regression <code>y = (W<sub>0</sub> + ΔW*)x + ε</code> with ΔW* of rank 3 (Job B) or 2 (Job C) plus small full-rank fuzz; score <code>1 − ‖Ŷ − Y‖² / ‖Y<sub>0</sub> − Y‖²</code>.</p>",
      notes: [
        "<b>Rank bound:</b> singular values of BA beyond index r are exactly zero, which the demo's Jacobi SVD shows.",
        "<b>Diminishing returns:</b> once r reaches the update's intrinsic rank, extra rank only fits the small fuzz.",
        "<b>Init:</b> A random, B = 0, so ΔW = 0 at step 0 and the gradient w.r.t. A is zero on the first step.",
        "<b>Variants:</b> QLoRA (4-bit base), DoRA, and multi-adapter serving share one base model across many tasks.",
      ],
      code: `from transformers import AutoModelForCausalLM
from peft import LoraConfig, get_peft_model

base = AutoModelForCausalLM.from_pretrained("gpt2")
cfg = LoraConfig(r=8, lora_alpha=16, target_modules=["c_attn"],
                 lora_dropout=0.0, task_type="CAUSAL_LM")
model = get_peft_model(base, cfg)
model.print_trainable_parameters()     # a tiny fraction of the whole model

# ... train as usual ...
merged = model.merge_and_unload()      # W <- W + (alpha/r) * B @ A`,
      read: [["LoRA: Low-Rank Adaptation of Large Language Models (2021)", "https://arxiv.org/abs/2106.09685"], ["PEFT LoRA docs", "https://huggingface.co/docs/peft/main/en/conceptual_guides/lora"]],
    },
  },
  "tune-forget": {
    mid: "Training one network on task A and then only on task B causes <b>catastrophic forgetting</b>: nothing in the B loss protects A. <b>Replay</b> mixes stored A examples into each batch. <b>EWC</b> adds a penalty <code>(λ/2)·Σ F<sub>i</sub>(θ<sub>i</sub> − θ*<sub>i</sub>)²</code>, where the diagonal <b>Fisher information</b> F marks weights that mattered for A. Freezing the first layer or lowering the learning rate helps far less here.",
    pro: {
      math: "<p><code>L(θ) = L<sub>B</sub>(θ) + (λ/2)·Σ<sub>i</sub> F<sub>i</sub>(θ<sub>i</sub> − θ*<sub>A,i</sub>)²</code>, with the empirical Fisher <code>F<sub>i</sub> = E<sub>(x,y)∼A</sub>[(∂ log p<sub>θ</sub>(y|x)/∂θ<sub>i</sub>)²]</code> at θ*<sub>A</sub>, normalised to mean 1.</p><p>Replay: batch of 32 = (1−p)·32 from B + p·32 from a 30-example A buffer.</p>",
      notes: [
        "<b>Setup:</b> MLP 2→24→24→2, Adam; task B puts its points on the right with the label rule flipped, so a B-only solution extrapolates wrongly over A.",
        "<b>Trade-off:</b> large λ keeps A but blocks learning B (stability vs plasticity).",
        "<b>EWC is a Laplace approximation</b> of the posterior after task A; it uses the diagonal only.",
        "<b>At scale:</b> mixing pretraining data back in and KL/L2 regularisation towards the base model play the same roles when fine-tuning LLMs.",
      ],
      code: `import torch, torch.nn.functional as F

def fisher_diag(model, loader):
    fis = {n: torch.zeros_like(p) for n, p in model.named_parameters()}
    for x, y in loader:                       # batch size 1 for per-example grads
        model.zero_grad()
        F.cross_entropy(model(x), y).backward()
        for n, p in model.named_parameters():
            fis[n] += p.grad.detach() ** 2 / len(loader)
    return fis

def ewc_penalty(model, old, fis, lam):
    return lam / 2 * sum((fis[n] * (p - old[n]) ** 2).sum()
                         for n, p in model.named_parameters())

# loss = F.cross_entropy(model(xb), yb) + ewc_penalty(model, old_params, fis, 30.0)`,
      read: [["Overcoming catastrophic forgetting in neural networks (2017)", "https://arxiv.org/abs/1612.00796"], ["Catastrophic interference (Wikipedia)", "https://en.wikipedia.org/wiki/Catastrophic_interference"]],
    },
  },
  "tune-distill": {
    mid: "<b>Knowledge distillation</b> trains a small <b>student</b> to match a big <b>teacher</b>'s softened outputs <code>softmax(z/T)</code>. Higher <b>temperature</b> T exposes the teacher's small probabilities for wrong classes (<b>dark knowledge</b>). The loss mixes hard-label cross-entropy with <code>α·T²·KL(q<sub>T</sub> ‖ p<sub>T</sub>)</code>. Here a 39-parameter student on 60 noisy points does far better with the teacher's targets than with the labels alone.",
    pro: {
      math: "<p><code>L = (1−α)·CE(y, softmax(z)) + α·T²·KL(softmax(t/T) ‖ softmax(z/T))</code>.</p><p><code>∂L/∂z = (1−α)(p − y) + α·T·(p<sub>T</sub> − q<sub>T</sub>)</code>; the T² factor keeps the soft-term gradients on the same scale as T changes.</p>",
      notes: [
        "<b>Setup:</b> 3-arm spiral, 20% label noise; teacher MLP 2→32→32→3 on 600 points; students 2→6→3 on a 60-point transfer set.",
        "<b>Why it helps here:</b> soft targets carry more bits per example and the teacher has averaged away much of the label noise.",
        "<b>Temperature:</b> with only 3 classes T matters less; with many classes the relative sizes of small logits carry a lot of similarity structure.",
        "<b>Speed:</b> multiply-adds per prediction fall from 1,184 to 30.",
      ],
      code: `import torch, torch.nn.functional as F

def distill_loss(student_logits, teacher_logits, y, T=4.0, alpha=0.9):
    soft = F.kl_div(F.log_softmax(student_logits / T, dim=-1),
                    F.softmax(teacher_logits / T, dim=-1),
                    reduction="batchmean") * T * T
    hard = F.cross_entropy(student_logits, y)
    return alpha * soft + (1 - alpha) * hard

s, t = torch.randn(16, 3, requires_grad=True), torch.randn(16, 3)
y = torch.randint(0, 3, (16,))
loss = distill_loss(s, t, y)
loss.backward()
print(loss.item())`,
      read: [["Distilling the Knowledge in a Neural Network (2015)", "https://arxiv.org/abs/1503.02531"], ["Knowledge distillation (Wikipedia)", "https://en.wikipedia.org/wiki/Knowledge_distillation"]],
    },
  },
});
