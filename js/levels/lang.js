// Level content for chapter "lang": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@lang": {
    mid: "<p>Language models turn text into numbers and predict what comes next. Text is split into <b>tokens</b>, each token becomes an <b>embedding</b> vector, <b>attention</b> lets every word look at the words that matter to it, and a probability distribution over the next token is <b>sampled</b> with a temperature. Chat models are then tuned with <b>reinforcement learning from human feedback (RLHF)</b> to follow instructions.</p>",
    pro: "<p>A modern LLM is an autoregressive model <code>P(x<sub>1..T</sub>) = Π<sub>t</sub> P(x<sub>t</sub> | x<sub>&lt;t</sub>)</code> over BPE tokens, implemented as a Transformer: embeddings plus positions, stacked multi-head self-attention <code>softmax(QKᵀ/√d)V</code> and feed-forward blocks, trained by next-token cross-entropy. These lessons isolate each part: BPE tokenisation, distributional embeddings (PPMI and skip-gram with negative sampling), scaled dot-product attention, decoding (temperature, top-k, nucleus) on an n-gram model, and post-training with REINFORCE and an RLHF reward model with a KL penalty. Beyond: scaling laws, instruction tuning, PPO/DPO, retrieval and tool use.</p>",
  },
  "lang-tokens": {
    mid: "<b>Byte-pair encoding (BPE)</b>, used by GPT-2/3/4, builds a <b>sub-word vocabulary</b>: start from characters, repeatedly count adjacent symbol pairs (weighted by word frequency) and <b>merge</b> the most frequent pair into a new token. Robo learns up to 500 merges from a ~3,500-word corpus. Sub-words avoid both very long character sequences and the <b>out-of-vocabulary</b> problem of word vocabularies. The word map uses <b>PPMI</b> co-occurrence vectors, drawn in 2-D with <b>t-SNE</b>.",
    pro: {
      math: "<p>BPE training: given word counts <code>n(w)</code> and current segmentations, compute pair counts <code>c(a,b) = Σ<sub>w</sub> n(w) · #{(a,b) adjacent in w}</code>, merge <code>(a*,b*) = argmax c</code> into symbol <code>a*b*</code>, record its rank, repeat. Encoding applies merges in rank order. Pre-tokenisation (GPT-2-style regex) keeps a leading space attached to each word (shown as ·); the base vocabulary has 96 characters (real GPT-2 is byte-level, 50,257 tokens).</p><p>Word map: co-occurrence counts within ±2 words, <code>PPMI(w,c) = max(0, log P(w,c) / (P(w)P<sub>α</sub>(c)))</code> with context smoothing <code>P<sub>α</sub>(c) ∝ count(c)<sup>0.75</sup></code>, rows L2-normalised; analogies use <code>argmax cos(v, king − man + woman)</code>, excluding the inputs.</p>",
      notes: [
        "<b>Cost:</b> naive BPE training is O(merges × corpus size); real implementations update pair counts incrementally. Encoding is roughly linear in text length with a merge-rank table.",
        "<b>Quirks:</b> tokenisation explains odd LLM behaviour such as trouble counting letters, arithmetic on multi-digit tokens and higher cost for non-English text.",
        "<b>Variants:</b> WordPiece (BERT) picks merges by likelihood gain; Unigram LM (SentencePiece) prunes a large vocabulary probabilistically; byte-level BPE never needs an unknown token.",
        "<b>t-SNE</b> (perplexity 10 in the demo) preserves local neighbourhoods but not global distances, so neighbours and word maths are computed in the full space.",
        "<b>Vocabulary size</b> trades sequence length against embedding-table size: roughly 32k–200k tokens in current LLMs.",
      ],
      code: `from collections import Counter

text = "the lowest lower newest newer wider widest low low lower newest"
vocab = Counter(tuple(" " + w) for w in text.split())      # leading space stays with the word

def apply(sym, pair):
    out, i = [], 0
    while i < len(sym):
        if i + 1 < len(sym) and (sym[i], sym[i + 1]) == pair:
            out.append(sym[i] + sym[i + 1]); i += 2
        else:
            out.append(sym[i]); i += 1
    return tuple(out)

merges = []
for _ in range(12):
    pairs = Counter()
    for sym, n in vocab.items():
        for a, b in zip(sym, sym[1:]): pairs[a, b] += n    # weighted by word frequency
    best = max(pairs, key=pairs.get); merges.append(best)
    vocab = Counter({apply(sym, best): n for sym, n in vocab.items()})

word = tuple(" lowest")
for m in merges: word = apply(word, m)                     # encode: merges in rank order
print(merges[:6], word)`,
      read: [
        ["Sennrich, Haddow and Birch, Neural Machine Translation of Rare Words with Subword Units (2016)", "https://arxiv.org/abs/1508.07909"],
        ["Byte pair encoding (Wikipedia)", "https://en.wikipedia.org/wiki/Byte_pair_encoding"],
        ["Transformer Explainer (Polo Club)", "https://poloclub.github.io/transformer-explainer/"],
      ],
    },
  },
  "lang-follow": {
    mid: "A tiny <b>attention</b>-based <b>policy</b> learns to follow instructions like 'go to the red square' from reward alone. Each of the 9 words has a learned <b>embedding</b>; each object's colour and shape features become a <b>query</b>, and <b>softmax</b> attention over the words grounds language in what the agent sees. Training uses <b>REINFORCE</b>, a <b>policy-gradient</b> method, with a running <b>baseline</b>: +1 for the right object, −1 for a wrong one. Accuracy climbs from ~33% (chance) to ~95%.",
    pro: {
      math: "<p>Embeddings <code>e<sub>t</sub> ∈ ℝ<sup>8</sup></code>; object features f<sub>k</sub> (colour + shape one-hots) give queries <code>q<sub>k</sub> = W f<sub>k</sub></code>. Attention of object k on token t: <code>softmax<sub>t</sub>(q<sub>k</sub>·e<sub>t</sub>)</code>. Object scores <code>m<sub>k</sub> = Σ<sub>t</sub> q<sub>k</sub>·e<sub>t</sub></code>, <code>p = softmax(m)</code>; move probabilities mix moves approaching object k weighted by p<sub>k</sub>, plus 4% exploration.</p><p>REINFORCE: <code>θ ← θ + η (R − b) ∇<sub>θ</sub> log π<sub>θ</sub>(a)</code>, with <code>R ∈ {+1, −1, −0.5}</code> (right, wrong, timeout) and running-mean baseline b. The gradient flows through p into both the embeddings and W. Unbiased because <code>E[∇log π] = 0</code>, so subtracting b only lowers variance.</p>",
      notes: [
        "<b>Cost:</b> a few hundred parameters; ~1000 episodes, well under a second of compute.",
        "<b>Variance:</b> REINFORCE gradients are noisy; baselines, advantage estimates (actor-critic) and batching are the standard remedies.",
        "<b>Credit assignment:</b> one scalar reward per episode must explain every step; longer tasks need discounting and value functions.",
        "<b>Generalisation:</b> held-out tasks test whether the agent composes colour and shape rather than memorising combinations.",
        "<b>Real systems:</b> instruction-following agents and vision-language-action models use the same ingredients (token embeddings, attention-based grounding, RL or imitation) at vastly larger scale.",
      ],
      code: `import random, torch
torch.manual_seed(0); random.seed(0)
E = torch.randn(6, 8, requires_grad=True)          # words: red green blue circle square triangle
W = torch.randn(8, 6, requires_grad=True)          # object features -> query
opt = torch.optim.SGD([E, W], lr=0.05)

def task():
    objs = random.sample([(c, s) for c in range(3) for s in range(3)], 3)
    feats = torch.zeros(3, 6)
    for k, (c, s) in enumerate(objs): feats[k, c] = feats[k, 3 + s] = 1
    tgt = random.randrange(3)
    return feats, [objs[tgt][0], 3 + objs[tgt][1]], tgt

baseline = 0.0
for ep in range(3000):
    feats, words, tgt = task()
    m = ((feats @ W.T) @ E[words].T).sum(1)        # m_k = sum_t q_k . e_t
    dist = torch.distributions.Categorical(logits=m)
    k = dist.sample(); r = 1.0 if k.item() == tgt else -1.0
    loss = -(r - baseline) * dist.log_prob(k)      # REINFORCE with baseline
    opt.zero_grad(); loss.backward(); opt.step()
    baseline += 0.05 * (r - baseline)

with torch.no_grad():
    tests = [task() for _ in range(200)]
    acc = sum(int(((f @ W.T) @ E[w].T).sum(1).argmax() == t) for f, w, t in tests) / 200
print("held-out accuracy:", acc)`,
      read: [
        ["Williams, Simple statistical gradient-following algorithms (REINFORCE, 1992), via Sutton and Barto ch. 13", "http://incompleteideas.net/book/the-book-2nd.html"],
        ["Reinforcement learning (Wikipedia)", "https://en.wikipedia.org/wiki/Reinforcement_learning"],
      ],
    },
  },
  "lang-rlhf": {
    mid: "<b>RLHF</b> is the recipe used to align chat models like InstructGPT. Humans compare pairs of outputs; a <b>reward model</b> is fitted to those preferences with the <b>Bradley–Terry</b> loss <code>−log σ(r(A) − r(B))</code>. The <b>policy</b> is then improved by <b>policy gradient</b> to earn higher predicted reward, while a <b>KL penalty</b> keeps it close to the original policy. Without that leash, a flawed reward model gets exploited: <b>reward hacking</b>.",
    pro: {
      math: "<p>Reward model: linear <code>r<sub>φ</sub>(a) = φ·f(a)</code> over 9 features (8 trick one-hots + 'fast'). Bradley–Terry: <code>P(A ≻ B) = σ(r(A) − r(B))</code>; minimise <code>−Σ log σ(r(A<sub>i</sub>) − r(B<sub>i</sub>))</code> over comparisons. Accuracy is measured on 60 held-out pairs.</p><p>Policy: softmax over 16 actions (trick × speed), <code>π<sub>θ</sub>(a) ∝ e<sup>θ<sub>a</sub></sup></code>. REINFORCE with running-mean baseline: <code>θ ← θ + η(r − b)∇log π<sub>θ</sub>(a)</code>, where <code>∂log π(a)/∂θ<sub>j</sub> = 𝟙[j=a] − π(j)</code>.</p><p>Full RLHF objective: <code>max<sub>π</sub> E<sub>a~π</sub>[r<sub>φ</sub>(a)] − β KL(π ‖ π<sub>ref</sub>)</code>; the demo approximates the KL term by pulling logits back toward the original ones. Its optimum is <code>π*(a) ∝ π<sub>ref</sub>(a) e<sup>r(a)/β</sup></code>.</p>",
      notes: [
        "<b>Cost:</b> in real RLHF the reward model is itself a large network, and PPO needs four models in memory (policy, reference, reward, value).",
        "<b>Goodhart:</b> the reward model is a proxy learned from limited data; optimising it hard drifts into regions where it is wrong (verbosity, flattery).",
        "<b>β trade-off:</b> small β exploits the reward model; large β barely changes the policy.",
        "<b>Alternatives:</b> DPO optimises the closed-form KL-regularised objective directly from preferences, skipping explicit RL; RLAIF and constitutional methods use AI feedback.",
        "<b>Data quality:</b> labeller agreement, prompt diversity and held-out preference accuracy matter as much as the optimiser.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
A = 16                                                     # 8 tricks x {slow, fast}
feats = np.array([np.r_[np.eye(8)[a // 2], a % 2] for a in range(A)])
true_w = rng.normal(size=9)                                # hidden human taste
sig = lambda z: 1 / (1 + np.exp(-z))

phi = np.zeros(9)                                          # 1. Bradley-Terry reward model
for _ in range(3000):
    i, j = rng.choice(A, 2, replace=False)
    if feats[i] @ true_w < feats[j] @ true_w: i, j = j, i  # human prefers i
    d = feats[i] - feats[j]
    phi += 0.1 * (1 - sig(phi @ d)) * d                    # ascend log sigma(r_i - r_j)
r_hat = feats @ phi

theta0 = np.zeros(A); theta = theta0.copy()                # 2. policy gradient + KL leash
beta, b = 0.02, 0.0
for _ in range(3000):
    pi = np.exp(theta - theta.max()); pi /= pi.sum()
    a = rng.choice(A, p=pi)
    grad = -pi; grad[a] += 1                               # d log pi(a) / d theta
    theta += 0.1 * ((r_hat[a] - b) * grad - beta * (theta - theta0))
    b += 0.05 * (r_hat[a] - b)
print("reward model best:", r_hat.argmax(), " policy favourite:", pi.argmax(), " true best:", (feats @ true_w).argmax())`,
      read: [
        ["Ouyang et al., Training language models to follow instructions with human feedback (2022)", "https://arxiv.org/abs/2203.02155"],
        ["Christiano et al., Deep Reinforcement Learning from Human Preferences (2017)", "https://arxiv.org/abs/1706.03741"],
        ["Bradley–Terry model (Wikipedia)", "https://en.wikipedia.org/wiki/Bradley%E2%80%93Terry_model"],
      ],
    },
  },
  "lang-embed": {
    mid: "This is a miniature <b>word2vec</b>: every word gets a 12-number <b>embedding</b>, trained with <b>skip-gram with negative sampling (SGNS)</b>. For each word and each neighbour within ±2 positions, the model raises <code>σ(w·c)</code> for the real context word and lowers it for 5 random 'negative' words. Words used in similar contexts end up close by <b>cosine similarity</b>, and vector arithmetic like <code>king − man + woman</code> lands near 'queen'. Embeddings also absorb the <b>biases</b> of their training text.",
    pro: {
      math: "<p>Each word w has an input vector <code>v<sub>w</sub></code> and output vector <code>u<sub>w</sub></code> in ℝ<sup>12</sup>. For a (word, context) pair with k = 5 negatives <code>n<sub>i</sub> ~ P<sub>n</sub></code>:</p><p><code>ℓ = −log σ(u<sub>c</sub>·v<sub>w</sub>) − Σ<sub>i=1..k</sub> log σ(−u<sub>n<sub>i</sub></sub>·v<sub>w</sub>)</code>, minimised by plain SGD with learning rate decaying from 0.06. Gradients: <code>∂ℓ/∂v<sub>w</sub> = (σ(u<sub>c</sub>·v<sub>w</sub>) − 1)u<sub>c</sub> + Σ σ(u<sub>n</sub>·v<sub>w</sub>)u<sub>n</sub></code>.</p><p>Cosine: <code>cos(a,b) = a·b / (‖a‖‖b‖)</code>. Levy and Goldberg (2014) showed SGNS implicitly factorises a shifted PMI matrix <code>PMI(w,c) − log k</code>, linking it to the count-based PPMI map in the tokens lesson.</p>",
      notes: [
        "<b>Cost:</b> O(k·d) per (word, context) pair instead of O(V·d) for a full softmax; ~280k pairs train in a fraction of a second here.",
        "<b>Map score:</b> share of each word's 3 nearest neighbours in its own group; random vectors score about 20%, and jumbling the corpus returns it to chance.",
        "<b>Analogies are fragile:</b> they work here because the corpus pairs king/man with 'he' and queen/woman with 'she'; on real corpora results are much noisier.",
        "<b>Bias:</b> trained on news or web text, the same maths encodes stereotypes (occupations drifting toward one gender); debiasing is only partially effective.",
        "<b>Modern use:</b> Transformers learn context-dependent vectors, but their first layer is still an embedding table; sentence-embedding models power semantic search and RAG.",
      ],
      code: `import numpy as np

rng = np.random.default_rng(0)
groups = {"pet": ["cat", "dog", "rabbit"], "food": ["apple", "bread", "cake"]}
templates = {"pet": "my {} sleeps and plays all day", "food": "we eat {} with tea for lunch"}
sents = [templates[g].format(rng.choice(ws)).split() for _ in range(600) for g, ws in groups.items()]
vocab = sorted({w for s in sents for w in s}); ix = {w: i for i, w in enumerate(vocab)}
V, D, K = len(vocab), 12, 5
Win, Wout = rng.normal(0, 0.1, (V, D)), np.zeros((V, D))
sig = lambda z: 1 / (1 + np.exp(-z))

for n, s in enumerate(sents):
    lr = 0.06 * (1 - n / len(sents)) + 1e-3                 # decaying learning rate
    for i, w in enumerate(s):
        for j in range(max(0, i - 2), min(len(s), i + 3)):
            if j == i: continue
            ctx = [ix[s[j]]] + list(rng.integers(0, V, K))  # 1 true context + 5 negatives
            v = Win[ix[w]].copy()
            g = sig(Wout[ctx] @ v) - np.r_[1.0, np.zeros(K)]
            Win[ix[w]] -= lr * g @ Wout[ctx]
            Wout[ctx] -= lr * np.outer(g, v)

U = Win / np.linalg.norm(Win, axis=1, keepdims=True)
sims = U @ U[ix["cat"]]
print([vocab[i] for i in np.argsort(-sims)[1:4]])           # nearest to 'cat'`,
      read: [
        ["Mikolov et al., Distributed Representations of Words and Phrases and their Compositionality (2013)", "https://arxiv.org/abs/1310.4546"],
        ["Mikolov et al., Efficient Estimation of Word Representations in Vector Space (2013)", "https://arxiv.org/abs/1301.3781"],
        ["Word2vec (Wikipedia)", "https://en.wikipedia.org/wiki/Word2vec"],
      ],
    },
  },
  "lang-attend": {
    mid: "This is <b>scaled dot-product attention</b>, the core of the <b>Transformer</b>. The word 'it' forms a <b>query</b>, every word forms a <b>key</b>, and <code>softmax(q·k / √d)</code> gives attention weights that sum to 1. Training (with Adam) teaches the model to put its weight on the right noun. Attention ignores word order by itself, so a learned <b>positional vector</b> is added to each word. Real models use many <b>heads</b>, a <b>causal mask</b> and dozens of layers.",
    pro: {
      math: "<p>Token vectors <code>x<sub>j</sub> = e<sub>w<sub>j</sub></sub> + p<sub>j</sub></code> (embedding + position). Query <code>q = W<sub>q</sub>c</code> with <code>c = e<sub>it</sub> + e<sub>clue</sub></code>; keys <code>k<sub>j</sub> = W<sub>k</sub>x<sub>j</sub></code>; weights <code>a<sub>j</sub> = softmax<sub>j</sub>(q·k<sub>j</sub>/√d)</code>, d = 12; masked positions get score −∞ (weight exactly 0).</p><p>Loss: <code>ℒ = −log a<sub>j*</sub></code> for the correct noun j*. Gradients reach W<sub>q</sub>, W<sub>k</sub>, embeddings and positions (checked against finite differences, relative error ~1e-8). A full layer outputs <code>Σ<sub>j</sub> a<sub>j</sub> v<sub>j</sub></code> with values <code>v<sub>j</sub> = W<sub>v</sub>x<sub>j</sub></code>; in matrix form <code>Attention(Q,K,V) = softmax(QKᵀ/√d + M)V</code>.</p><p>The √d scaling keeps score variance near 1 when q, k have unit-variance entries, preventing softmax saturation and vanishing gradients.</p>",
      notes: [
        "<b>Cost:</b> O(T²d) time and O(T²) memory per head for sequence length T, the main bottleneck for long contexts; FlashAttention reduces memory traffic, not the O(T²) compute.",
        "<b>Multi-head:</b> h heads of size d/h attend to different relations (syntax, coreference, nearby words) at the same total cost.",
        "<b>Causal mask:</b> in decoders, <code>M<sub>ij</sub> = −∞</code> for j &gt; i so a token only sees earlier ones.",
        "<b>Positions:</b> learned absolute (as here), sinusoidal, or relative schemes such as RoPE and ALiBi used in current LLMs.",
        "<b>Demo simplification:</b> the clue word is fed directly into the query, and only the 'it' row is trained, so other heatmap rows are mostly noise.",
      ],
      code: `import math
import torch
import torch.nn.functional as F

torch.manual_seed(0)
T, d = 6, 12                                     # sentence length, model width
x = torch.randn(T, d)                            # token embedding + position vector
Wq, Wk, Wv = (torch.randn(d, d) / math.sqrt(d) for _ in range(3))
Q, K, V = x @ Wq.T, x @ Wk.T, x @ Wv.T

scores = Q @ K.T / math.sqrt(d)                  # scaled dot products
mask = torch.triu(torch.ones(T, T, dtype=torch.bool), diagonal=1)
scores = scores.masked_fill(mask, float("-inf")) # causal: no peeking at later words
A = scores.softmax(dim=-1)                       # each row sums to 1
out = A @ V

ref = F.scaled_dot_product_attention(Q[None], K[None], V[None], is_causal=True)[0]
print(A.round(decimals=2))
print("matches PyTorch:", torch.allclose(out, ref, atol=1e-5))`,
      read: [
        ["Vaswani et al., Attention Is All You Need (2017)", "https://arxiv.org/abs/1706.03762"],
        ["Transformer Explainer (Polo Club)", "https://poloclub.github.io/transformer-explainer/"],
        ["PyTorch: scaled_dot_product_attention", "https://pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html"],
      ],
    },
  },
  "lang-temp": {
    mid: "Robo is an <b>interpolated trigram language model</b>: it mixes counts of which word follows the last two, the last one, and overall word frequency. To generate, it reshapes the next-word distribution with <b>temperature</b> <code>T</code> (low = safe and repetitive, high = surprising), then optionally keeps only the <b>top-k</b> words or the smallest set covering probability p (<b>nucleus / top-p sampling</b>) before rolling the dice. This is the same <b>decoding</b> machinery LLMs use.",
    pro: {
      math: "<p>Model: <code>P(w | u,v) = 0.6 P<sub>3</sub>(w|u,v) + 0.37 P<sub>2</sub>(w|v) + 0.03 P<sub>1</sub>(w)</code>, maximum-likelihood counts, weights renormalised when the trigram context is unseen.</p><p>Temperature: with logits <code>z = log P</code>, sample from <code>q = softmax(z/T)</code>, i.e. <code>q ∝ P<sup>1/T</sup></code>. T → 0 gives argmax (greedy; T ≤ 0.01 treated as exact argmax), T = 1 the model itself, T → ∞ uniform.</p><p>Top-k keeps the k largest q and renormalises. Top-p keeps the smallest prefix S of the sorted distribution with <code>Σ<sub>w∈S</sub> q(w) ≥ p</code>. Filters are applied after temperature. Diversity is distinct-2 = unique bigrams ÷ all bigrams over five runs.</p>",
      notes: [
        "<b>Cost:</b> O(V log V) per step for sorting in top-p (O(V) with partial selection for top-k); negligible next to running the model.",
        "<b>Greedy failure:</b> maximising per-step likelihood leads to repetition loops; beam search has the same problem for open-ended text.",
        "<b>Adaptivity:</b> top-p narrows when the model is confident and widens when it is not, which fixed top-k cannot do.",
        "<b>Production defaults:</b> roughly T ≈ 0.7–1 with top-p ≈ 0.9; newer options include min-p, typical sampling and repetition penalties.",
        "<b>Evaluation:</b> the page's 'makes sense' score is a crude proxy; real evaluations use perplexity under a stronger model or human judgement.",
      ],
      code: `import numpy as np

def sample(probs, T=1.0, top_k=None, top_p=None, rng=np.random.default_rng(0)):
    probs = np.asarray(probs, dtype=float)
    if T <= 0.01:
        return int(probs.argmax())                       # greedy decoding
    z = np.log(probs + 1e-12) / T                        # temperature on the logits
    q = np.exp(z - z.max()); q /= q.sum()
    order = np.argsort(-q)
    keep = np.zeros_like(q, dtype=bool)
    if top_k: keep[order[:top_k]] = True
    else: keep[:] = True
    if top_p:                                            # nucleus: smallest set with mass >= p
        cum = np.cumsum(q[order])
        nucleus = order[: np.searchsorted(cum, top_p) + 1]
        keep &= np.isin(np.arange(len(q)), nucleus)
    q = np.where(keep, q, 0); q /= q.sum()
    return int(rng.choice(len(q), p=q))

words = ["cat", "dog", "sat", "ran", "moon"]
P = [0.5, 0.25, 0.15, 0.08, 0.02]
for T in [0.0, 0.7, 1.0, 2.0]:
    print(T, [words[sample(P, T=T, top_p=0.9)] for _ in range(8)])`,
      read: [
        ["Holtzman et al., The Curious Case of Neural Text Degeneration (2019)", "https://arxiv.org/abs/1904.09751"],
        ["Fan, Lewis and Dauphin, Hierarchical Neural Story Generation (2018)", "https://arxiv.org/abs/1805.04833"],
        ["Jurafsky and Martin, Speech and Language Processing, ch. 3 (n-gram models)", "https://web.stanford.edu/~jurafsky/slp3/"],
      ],
    },
  },
});
