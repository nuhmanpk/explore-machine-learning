// Level content for chapter "live": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@live": {
    mid: "<p>Every lesson here runs a real <b>pretrained model</b>, exported to <b>ONNX</b> and executed by <b>ONNX Runtime Web</b> (via Transformers.js) on <b>WebAssembly</b> or <b>WebGPU</b>. Nothing is trained in the page: this is pure <b>inference</b>, and it all happens on your device, so camera and microphone data never leave it.</p>",
    pro: "<p>Models are pulled from the Hugging Face Hub as ONNX graphs, usually <b>8-bit quantised</b> (<code>q8</code>) or <code>fp16</code> to cut download size, and cached by the browser. The pipeline is always <i>pre-process → ONNX session → post-process</i>: image resize/normalise or log-mel spectrograms in, then NMS, softmax, beam/greedy decoding or pooling out. The lessons cover detection (YOLOS), monocular depth (Depth Anything V2), speech recognition (Whisper), text classification (DistilBERT), sentence embeddings for retrieval (MiniLM) and contrastive zero-shot classification (CLIP). Trade-offs to watch: quantisation shifts outputs (see Mood Racer), input resolution sets latency, and WebGPU vs WASM can differ by 5–20×.</p>",
  },
});

// ---- live-scavenger ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "live-scavenger": {
    mid: "This is <b>object detection</b>: the model answers both <i>what</i> and <i>where</i>, outputting a list of <b>bounding boxes</b>, each with a class label and a <b>confidence score</b>. YOLOS is a <b>Vision Transformer</b> that cuts the frame into 16×16 patches and adds 100 learnable “detection tokens”; each token ends up describing one box or “no object”. The game keeps a detection only if <code>score ≥ threshold</code> for <code>N</code> frames in a row, a simple <b>temporal filter</b> that trades a little lag for far fewer false alarms.",
    pro: {
      math: "Input: image split into <code>P = (H/16)·(W/16)</code> patch tokens plus <code>100</code> learnable [DET] tokens, all through a DeiT-Tiny encoder (12 layers, d = 192, 3 heads, ≈6.5M params). Per [DET] token <code>i</code>: <code>p̂<sub>i</sub> = softmax(W<sub>c</sub> h<sub>i</sub>) ∈ Δ<sup>92</sup></code> (91 COCO ids + ∅) and <code>b̂<sub>i</sub> = σ(MLP(h<sub>i</sub>)) = (cx, cy, w, h) ∈ [0,1]<sup>4</sup></code>. Training uses DETR's set loss: find the permutation <code>σ̂ = argmin<sub>σ</sub> Σ<sub>i</sub> L<sub>match</sub>(y<sub>i</sub>, ŷ<sub>σ(i)</sub>)</code> by the Hungarian algorithm, then <code>L = Σ<sub>i</sub> [−log p̂<sub>σ̂(i)</sub>(c<sub>i</sub>) + 𝟙<sub>c<sub>i</sub>≠∅</sub>(λ<sub>1</sub>‖b<sub>i</sub> − b̂<sub>σ̂(i)</sub>‖<sub>1</sub> + λ<sub>g</sub> L<sub>GIoU</sub>)]</code>. Because matching is one-to-one, no non-maximum suppression is needed at inference: keep tokens with <code>max<sub>c≠∅</sub> p̂<sub>i</sub>(c) ≥ τ</code>.",
      notes: [
        "Cost: attention is <code>O((P + 100)<sup>2</sup>·d)</code> per layer, so latency grows roughly with the square of the input area. Dropping the short side from 512 to 320 px cuts patch tokens from ≈1,340 to ≈520 and is the single biggest speed knob in the browser.",
        "Transformers.js gotcha: the YOLOS processor scales the image <i>up</i> until the long side hits <code>longest_edge</code> (default 1333). For live video set both <code>shortest_edge</code> and <code>longest_edge</code> to match your frame aspect, or every frame becomes a 1333-px inference.",
        "YOLOS-tiny scores about 28.7 AP on COCO val, far below modern YOLO / RT-DETR models (≈50+ AP); it is chosen here because it is tiny (26 MB fp32, 9.7 MB int8) and runs through a stock pipeline. Small objects (spoons, toothbrushes) and heavy occlusion are the main failure modes.",
        "The confidence threshold is a precision/recall trade-off; the N-consecutive-frames rule is a cheap alternative to a proper tracker (e.g. SORT/ByteTrack, which associate boxes across frames by IoU and a Kalman filter).",
        "Closed vocabulary: only the 80 COCO classes exist. For “find something purple” you would need an open-vocabulary detector such as OWL-ViT or Grounding DINO, which score boxes against a text prompt.",
      ],
      code: `from transformers import pipeline
from PIL import Image
import requests

detector = pipeline("object-detection", model="hustvl/yolos-tiny")
url = "https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/cats.jpg"
image = Image.open(requests.get(url, stream=True).raw).convert("RGB")

targets = {"cup", "book", "remote", "cell phone", "scissors"}
found = set()
for det in detector(image, threshold=0.6):
    box = [round(v) for v in det["box"].values()]
    hit = det["label"] in targets
    if hit:
        found.add(det["label"])
    print(f'{det["label"]:>12} {det["score"]:.2f} {box} {"<- on the list!" if hit else ""}')
print(f"Found {len(found)} of {len(targets)}: {sorted(found)}")`,
      read: [
        ["Fang et al., You Only Look at One Sequence: Rethinking Transformer in Vision through Object Detection (2021)", "https://arxiv.org/abs/2106.00666"],
        ["Carion et al., End-to-End Object Detection with Transformers (DETR) (2020)", "https://arxiv.org/abs/2005.12872"],
        ["Lin et al., Microsoft COCO: Common Objects in Context (2014)", "https://arxiv.org/abs/1405.0312"],
        ["Transformers.js documentation: pipelines", "https://huggingface.co/docs/transformers.js/api/pipelines"],
      ],
    },
  },
});

window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "live-scavenger": {
    name: "A real object spotter",
    real: "YOLOS-tiny (Vision Transformer object detector, pretrained on COCO), run live with Transformers.js",
    icon: "camera",
    kid: "A model that already studied over 100,000 labelled photos. It looks at your camera picture, draws a box around every thing it knows (80 kinds!) and says how sure it is.",
    learn: [
      "Grab a still picture from the camera and cut it into little squares.",
      "100 searchers each look at all the squares, then draw one box and guess what's inside (or say “nothing here”).",
      "Keep the boxes it's sure enough about. If your item shows up a few looks in a row, tick it off!",
    ],
  },
});

// ---- live-depth ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "live-depth": {
    mid: "This is <b>monocular depth estimation</b>: predicting a depth value for every pixel from a <i>single</i> image. With one camera there is no stereo disparity, so the network learns <b>depth cues</b> (relative size, occlusion, perspective lines, texture gradients, haze) from millions of examples. Depth Anything outputs <b>relative inverse depth</b>, correct only up to an unknown scale and shift, so we can say “nearer” and “farther” but not “1.2 metres”. The cut-out is just a per-pixel threshold on that map: <code>keep = depth ≥ t</code>.",
    pro: {
      math: "Encoder: DINOv2 ViT-S/14 turns an <code>H×W</code> image into <code>(H/14)(W/14)</code> tokens (d = 384). DPT head: tokens from 4 layers are <i>reassembled</i> into feature maps at strides 4, 8, 16, 32, fused coarse-to-fine with residual conv units, and upsampled to a dense map <code>d̂ ∈ ℝ<sup>H×W</sup></code> (≈25M params total). Training uses the <b>scale-and-shift-invariant loss</b> from MiDaS: align with <code>(s, t) = argmin Σ<sub>i</sub> (s·d̂<sub>i</sub> + t − d<sub>i</sub>)<sup>2</sup></code>, then penalise <code>L<sub>ssi</sub> = (1/M) Σ<sub>i</sub> |s·d̂<sub>i</sub> + t − d<sub>i</sub>|</code>, where <code>d</code> is ground-truth inverse depth (disparity). V2 recipe: train a large teacher only on synthetic images with exact depth, pseudo-label ≈62M real images, distil into the small student. Display: <code>u = 255·(d̂ − min d̂)/(max d̂ − min d̂)</code>; cut-out alpha <code>α = clamp((u − t + s/2)/s, 0, 1)</code>, output <code>α·I + (1 − α)·B</code>.",
      notes: [
        "Affine ambiguity: per-frame min–max normalisation means colours are relative to the current frame. Step back and you stay red if you are still the nearest thing. Metric depth needs a metric-fine-tuned head (e.g. Depth Anything V2 Metric, ZoeDepth, Metric3D) or a known scale reference.",
        "Speed: cost scales with token count, <code>(H/14)(W/14)</code>. Inputs must be multiples of 14; 266 px instead of the default 518 is ≈4× fewer tokens. On WebGPU use fp16 weights (needs the <code>shader-f16</code> feature); on WASM the int8 (q8) file is ~27 MB and runs at roughly 1–4 frames per second.",
        "Temporal flicker: single-image models are not temporally consistent. An exponential moving average helps; video-specific models (Video Depth Anything) or optical-flow-guided smoothing do better.",
        "Failure modes: reflective and transparent surfaces, screens, textureless walls, sky, and pictures-of-scenes (a photo of a room is reconstructed as deep). Upsampling from a 14-px patch grid blurs depth edges, which shows up as a halo around cut-outs; guided filtering or a matting model fixes it.",
        "Inverse depth vs depth: larger output = nearer. If you need depth, invert after aligning scale/shift: <code>z = 1 / (s·d̂ + t)</code>; inverting the raw output is meaningless.",
      ],
      code: `from transformers import pipeline
from PIL import Image
import numpy as np, requests

depth = pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Small-hf")
url = "https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/portrait-of-woman_small.jpg"
image = Image.open(requests.get(url, stream=True).raw).convert("RGB")

out = depth(image)
near = np.asarray(out["depth"], dtype=np.float32) / 255.0  # 1 = nearest, 0 = farthest (relative)
img = np.asarray(image, dtype=np.float32)

t, s = 0.55, 0.08  # cut-out line and softness
alpha = np.clip((near - (t - s / 2)) / s, 0, 1)[..., None]
space = np.empty_like(img); space[...] = (20, 18, 70)
cutout = (alpha * img + (1 - alpha) * space).astype(np.uint8)
Image.fromarray(cutout).save("cutout.png")
print(f"kept {alpha.mean():.0%} of the pixels")`,
      read: [
        ["Yang et al., Depth Anything V2 (2024)", "https://arxiv.org/abs/2406.09414"],
        ["Yang et al., Depth Anything: Unleashing the Power of Large-Scale Unlabeled Data (2024)", "https://arxiv.org/abs/2401.10891"],
        ["Ranftl et al., Vision Transformers for Dense Prediction (DPT) (2021)", "https://arxiv.org/abs/2103.13413"],
        ["Ranftl et al., Towards Robust Monocular Depth Estimation: Mixing Datasets for Zero-shot Cross-dataset Transfer (MiDaS) (2020)", "https://arxiv.org/abs/1907.01341"],
      ],
    },
  },
});

window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "live-depth": {
    name: "A one-eyed depth guesser",
    real: "Depth Anything V2 Small (DINOv2 ViT-S encoder + DPT decoder), monocular relative depth, run live with Transformers.js",
    icon: "eye",
    kid: "A model that learned near and far from millions of pictures. From one flat camera picture it gives every pixel a “how near” number, using the same clues artists use to draw in 3D.",
    learn: [
      "Grab a still picture from the camera and cut it into little squares.",
      "Look for depth clues: big things are near, near things hide far things, lines shrink into the distance.",
      "Give every pixel a nearness number, paint it red (near) to blue (far), and cut along the line you choose.",
    ],
  },
});

// ---- live-whisper ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "live-whisper": {
    mid: "This is <b>automatic speech recognition</b> (ASR). Whisper is an <b>encoder–decoder transformer</b>: the encoder reads a <b>log-Mel spectrogram</b> (a picture of which pitches are loud at each moment), and the decoder writes <b>tokens</b> one at a time, like a chatbot that listens. Because the decoder also behaves like a language model, it prefers likely phrases, which is why tongue twisters and made-up words trip it up. We score a try with <b>word error rate</b>: line up the words with an edit-distance alignment and count the mistakes, <code>WER = (S + D + I) / N</code> (substitutions, deletions, insertions, over the number of target words).",
    pro: {
      math: "Front end: audio at 16 kHz is padded to 30 s, framed with a 400-sample (25 ms) Hann window and hop 160 (10 ms), giving <code>X = log<sub>10</sub>(max(M·|STFT(x)|<sup>2</sup>, 10<sup>−10</sup>))</code> with <code>M</code> an 80-band Mel filterbank, so <code>X ∈ ℝ<sup>80×3000</sup></code> (then clamped to 8 below its max and scaled). Two 1-D convolutions (the second with stride 2) give 1500 frames; the encoder (tiny: 4 layers, <code>d = 384</code>, 6 heads, sinusoidal positions) outputs <code>H ∈ ℝ<sup>1500×384</sup></code>. The decoder models <code>p(y<sub>t</sub> | y<sub>&lt;t</sub>, H) = softmax(W·h<sub>t</sub>)</code> over a byte-pair vocabulary using causal self-attention plus <b>cross-attention</b> to <code>H</code>; greedy decoding takes <code>y<sub>t</sub> = argmax</code>. Training: cross-entropy on 680k hours of weakly supervised (audio, transcript) pairs. Word timestamps: average the cross-attention maps of selected <code>alignment_heads</code>, median-filter, and run <b>dynamic time warping</b> on cost <code>−A</code> to map each token to a frame range (20 ms per encoder frame). Scoring: Levenshtein distance on normalised word sequences, <code>WER = (S + D + I) / N</code>, accuracy = <code>max(0, 1 − WER)</code>.",
      notes: [
        "Cost: the encoder always sees 30 s (1500 frames), so a 2-second clip costs almost as much as a 25-second one; decoder cost grows with the number of output tokens. Whisper tiny.en has ~39M parameters; fp32 encoder + q8 decoder is ~65 MB and transcribes a short clip in roughly 0.5–3 s on a laptop CPU with WASM.",
        "Hallucination: on silence or noise Whisper can produce fluent text that was never said (\"Thank you for watching.\"). Trim silence or run a voice-activity detector first, and treat repeated or very long outputs on short audio as a warning sign.",
        "Normalisation decides your WER: casing, punctuation, digits vs words (\"6\" vs \"six\"), contractions and compounds (\"seashells\" vs \"sea shells\") can each swing the score. Use one fixed normaliser (Whisper ships an <code>EnglishTextNormalizer</code>) for reference and hypothesis alike.",
        "Resampling matters: feeding 44.1/48 kHz audio straight in, or down-sampling without a low-pass filter, aliases energy above 8 kHz into the speech band and quietly hurts accuracy.",
        "Quantisation: 8-bit weights barely hurt the decoder but noticeably degrade the tiny encoder; keep the encoder in fp32/fp16 when accuracy matters. English-only <code>.en</code> checkpoints beat the multilingual tiny model on English.",
      ],
      code: `from transformers import pipeline
import re

asr = pipeline("automatic-speech-recognition", model="openai/whisper-tiny.en")
out = asr("twister.wav", return_timestamps="word")  # any audio file; resampled to 16 kHz for you
for w in out["chunks"]:
    print(f'{w["timestamp"][0]:5.2f}-{w["timestamp"][1]:5.2f}s {w["text"]}')

def words(s): return re.sub(r"[^a-z0-9 ]", " ", s.lower().replace("'", "")).split()
ref, hyp = words("Peter Piper picked a peck of pickled peppers."), words(out["text"])
d = [[i + j if i * j == 0 else 0 for j in range(len(hyp) + 1)] for i in range(len(ref) + 1)]
for i in range(1, len(ref) + 1):
    for j in range(1, len(hyp) + 1):
        d[i][j] = min(d[i-1][j-1] + (ref[i-1] != hyp[j-1]), d[i-1][j] + 1, d[i][j-1] + 1)
print("heard:", out["text"], "| WER =", round(d[-1][-1] / len(ref), 3))`,
      read: [
        ["Radford et al., Robust Speech Recognition via Large-Scale Weak Supervision (2022)", "https://arxiv.org/abs/2212.04356"],
        ["Hugging Face Audio Course: Evaluation metrics for ASR (2023)", "https://huggingface.co/learn/audio-course/chapter5/evaluation"],
        ["Transformers.js docs: AutomaticSpeechRecognitionPipeline", "https://huggingface.co/docs/transformers.js/api/pipelines"],
      ],
    },
  },
});
window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "live-whisper": { name: "A listener and a writer", real: "Whisper tiny.en (encoder–decoder transformer)", icon: "wave",
    kid: "One half turns your voice into a sound picture and studies it. The other half writes down the words it thinks you said, one little piece at a time.",
    learn: ["(Already done!) Listen to 680,000 hours of people talking, each with the words written down.", "Guess the next piece of the words that were said.", "Fix its knobs whenever the guess was wrong, over and over."] },
});

// ---- live-mood ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "live-mood": {
    mid: "This is <b>sentiment analysis</b>, a <b>text classification</b> task. A pretrained transformer (<b>DistilBERT</b>) was <b>fine-tuned</b> on movie-review sentences labelled positive or negative (SST-2). It outputs two scores (<b>logits</b>) that a softmax turns into probabilities: <code>P(pos) = σ(z<sub>pos</sub> − z<sub>neg</sub>)</code>. The <b>word X-ray</b> is <b>occlusion</b> (leave-one-out): delete each word, re-score, and see how much the score moved. It is fooled by <b>sarcasm</b> and often by <b>negation</b>, and it has no “neutral” answer, because it only learned word patterns from reviews, not what people mean.",
    pro: {
      math: "Input: WordPiece tokens <code>[CLS] w<sub>1</sub> … w<sub>T</sub> [SEP]</code> (uncased, 30,522 vocab). Encoder: 6 transformer layers, <code>d = 768</code>, 12 heads, ~66M parameters, distilled from BERT-base with a loss mixing soft-target cross-entropy, masked-LM and hidden-state cosine terms. Head: <code>h = H<sub>[CLS]</sub></code>, <code>z = W<sub>2</sub>·ReLU(W<sub>1</sub>h + b<sub>1</sub>) + b<sub>2</sub> ∈ ℝ<sup>2</sup></code>, <code>p = softmax(z)</code>, trained with cross-entropy on SST-2. Log-odds <code>m(x) = z<sub>pos</sub> − z<sub>neg</sub></code>, so <code>P(pos) = σ(m)</code>. Occlusion importance of word <i>i</i>: <code>Δ<sub>i</sub> = m(x) − m(x<sub>∖i</sub>)</code> (positive means the word pushed toward positive); a word is a <i>flipper</i> if <code>sign(m(x)) ≠ sign(m(x<sub>∖i</sub>))</code>. Race physics: target speed <code>v* = 4 + 26·p</code> m/s, first-order lag <code>v ← v + (v* − v)(1 − e<sup>−Δt/0.7</sup>)</code>.",
      notes: [
        "Occlusion costs n + 1 forward passes for n words; batch them in one padded call. It is model-agnostic but ignores interactions (in “not bad”, both words matter only together) and deleted-word sentences are off-distribution. Compare with Integrated Gradients, attention rollout or SHAP, and never read attention weights alone as explanations. Measure Δ in log-odds, not probability: when p ≈ 0 or 1 the softmax saturates (in “I am not happy with this terrible movie” only “not” moves p at all).",
        "Failure modes, measured with this q8 model: sarcasm (“Oh fantastic, it is raining on my birthday.” → 0.9998 positive), negation (“This is not the worst day.” → 0.19–0.32 with q8, but 0.89 with the fp32 original: quantisation flipped a borderline case), no neutral class (“The table is brown.” → 0.001), plus domain shift away from movie reviews. Behavioural test suites such as CheckList probe exactly these.",
        "Dynamic int8 quantisation computes activation scales per call, so a sentence can score differently alone vs inside a padded batch, and borderline cases can flip relative to fp32. Validate a quantised model against the original before shipping.",
        "Probabilities are over-confident (not calibrated). Use temperature scaling on held-out data if you threshold them, and add a neutral class or an abstain band (e.g. 0.3 < p < 0.7) for real products.",
        "Bias: the model card shows identical template sentences scoring differently by country name. Audit on your own data, and never use sentiment scores to judge people.",
      ],
      code: `import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification

name = "distilbert/distilbert-base-uncased-finetuned-sst-2-english"
tok = AutoTokenizer.from_pretrained(name)
model = AutoModelForSequenceClassification.from_pretrained(name).eval()

text = "This is not the worst day."
words = text.split()
batch = [text] + [" ".join(words[:i] + words[i + 1:]) for i in range(len(words))]
with torch.no_grad():
    z = model(**tok(batch, padding=True, return_tensors="pt")).logits
margin = z[:, 1] - z[:, 0]                      # log-odds of POSITIVE
print(f"P(positive) = {torch.sigmoid(margin[0]):.3f}")
for w, d in zip(words, margin[0] - margin[1:]):
    print(f"{w:>8} {d:+.2f}")                    # > 0: this word pushed the mood up`,
      read: [
        ["Sanh et al., DistilBERT, a distilled version of BERT (2019)", "https://arxiv.org/abs/1910.01108"],
        ["Socher et al., Recursive Deep Models for Semantic Compositionality Over a Sentiment Treebank (2013)", "https://aclanthology.org/D13-1170/"],
        ["Zeiler & Fergus, Visualizing and Understanding Convolutional Networks (occlusion) (2014)", "https://arxiv.org/abs/1311.2901"],
        ["Ribeiro et al., Beyond Accuracy: Behavioral Testing of NLP Models with CheckList (2020)", "https://arxiv.org/abs/2005.04118"],
      ],
    },
  },
});
window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "live-mood": { name: "A mood reader", real: "DistilBERT fine-tuned on SST-2 (sentiment classifier)", icon: "gauge",
    kid: "It reads your whole sentence at once, lets every word look at all the others, then gives two scores: happy and grumpy.",
    learn: ["(Already done!) Read lots of books and web pages, guessing words that were hidden.", "Then read thousands of movie-review sentences marked happy or grumpy.", "Guess the mood, check the answer, and nudge its knobs when it was wrong."] },
});

// ---- live-rag ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "live-rag": {
    mid: "A <b>sentence embedding</b> model maps any text to a fixed-length vector (here 384 numbers) so that texts with similar meaning land close together. <b>Semantic search</b> embeds every document once, embeds the query, and returns the <b>top-k</b> documents by <b>cosine similarity</b>: <code>cos(q, d) = q·d / (|q||d|)</code>. Unlike <b>keyword search</b> (BM25), it finds matches that share no words. This retrieval step is the \"R\" in <b>RAG</b>: the retrieved text is pasted into a language model's prompt so it answers from real sources.",
    pro: {
      math: "Encoder <code>f</code> (6-layer MiniLM Transformer) gives token states <code>h₁…h_T ∈ ℝ³⁸⁴</code>; mean pooling <code>e = (1/T)Σ h_t</code>, then <code>ê = e/‖e‖₂</code>. Retrieval: <code>top-k_d ê_q·ê_d</code> (cosine = dot product for unit vectors). Training (contrastive, in-batch negatives): <code>L = −log exp(s(q,d⁺)/τ) / Σ_j exp(s(q,d_j)/τ)</code>. BM25 baseline: <code>Σ_{w∈q} idf(w)·f(w,d)(k₁+1) / (f(w,d) + k₁(1−b+b|d|/avgdl))</code>. RAG prompt: <code>LLM(instructions ⊕ [1] c₁ ⊕ … ⊕ [k] c_k ⊕ question)</code>.",
      notes: [
        "Cost: embedding the corpus is one forward pass per chunk (done once, offline); each query is one pass plus <code>O(N·d)</code> brute-force dot products. Beyond ~10⁵–10⁶ chunks use an approximate nearest-neighbour index (HNSW, IVF-PQ, e.g. FAISS) for sub-linear search.",
        "Chunking matters as much as the model: split documents into ~100–500-token passages with some overlap; too long dilutes the vector, too short loses context. Store the source/position with each chunk so the answer can cite it.",
        "Failure modes: dense retrievers miss exact identifiers, names, numbers and rare jargon (keyword search excels there), and drift on out-of-domain text. Hybrid search (BM25 + dense, merged with reciprocal rank fusion) plus a cross-encoder re-ranker is a strong default.",
        "Asymmetric search: short questions vs long passages. Some models want prefixes (e.g. <code>query:</code>/<code>passage:</code> for E5, instructions for BGE); MiniLM does not. Always embed queries and documents with the same model and normalisation.",
        "Retrieval quality caps RAG quality: if the right chunk is not in the top-k, the LLM cannot use it. Evaluate retrieval separately (recall@k, MRR) before tuning prompts, and instruct the LLM to say \"I don't know\" when the context lacks the answer.",
      ],
      code: `from sentence_transformers import SentenceTransformer, util

notes = [
    "Blue whales are the largest animals that have ever lived.",
    "Mars looks red because its dusty ground is full of rust.",
    "Octopuses have three hearts and blue blood.",
    "Sleep helps you remember: your brain saves the day's lessons at night.",
]
model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
doc_emb = model.encode(notes, normalize_embeddings=True)

query = "What's the biggest beast in the sea?"
q_emb = model.encode(query, normalize_embeddings=True)
hits = util.semantic_search(q_emb, doc_emb, top_k=2)[0]

context = "\\n".join(f"[{i+1}] {notes[h['corpus_id']]}" for i, h in enumerate(hits))
prompt = f"Answer using only these notes, cite like [1].\\n{context}\\nQuestion: {query}\\nAnswer:"
print(prompt)`,
      read: [
        ["Lewis et al., Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks (2020)", "https://arxiv.org/abs/2005.11401"],
        ["Reimers & Gurevych, Sentence-BERT (2019)", "https://arxiv.org/abs/1908.10084"],
        ["Karpukhin et al., Dense Passage Retrieval (2020)", "https://arxiv.org/abs/2004.04906"],
        ["Sentence-Transformers: semantic search docs", "https://www.sbert.net/examples/sentence_transformer/applications/semantic-search/README.html"],
      ],
    },
  },
});

window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "live-rag": {
    name: "A meaning finder",
    real: "Sentence embeddings (all-MiniLM-L6-v2, pretrained) + cosine-similarity top-k retrieval, compared with BM25-style keyword search",
    icon: "search",
    kid: "A real pretrained model turns every note, and your question, into 384 numbers that describe its meaning. Notes whose numbers point the same way as your question's are the ones Robo picks, even if they use different words.",
    learn: [
      "Read every note once and turn it into a meaning code (384 numbers).",
      "Turn the question into a meaning code the same way.",
      "Compare the question with every note (cosine similarity) and hand the closest few to the answer, with sources.",
    ],
  },
});

// ---- live-sketch ----
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "live-sketch": {
    mid: "<b>CLIP</b> has two encoders, one for images and one for text, trained so that a picture and its caption get similar vectors. That makes <b>zero-shot classification</b> possible: wrap each label in a <b>prompt template</b> (\"a simple black and white drawing of a cat\"), embed all prompts, embed the drawing, and pick the label with the highest <b>cosine similarity</b>. Probabilities come from <code>softmax(100 · cos(image, text))</code>. No drawing was ever used for training, which is why messy sketches sometimes fool it.",
    pro: {
      math: "Image encoder <code>f</code> (ViT-B/32: 224×224 → 7×7 patches of 32 px → 12 Transformer layers → [CLS]) and text encoder <code>g</code> (12-layer Transformer, [EOS] token), each linearly projected to 512-d and L2-normalised: <code>u = f(x)/‖f(x)‖</code>, <code>v_c = g(t_c)/‖g(t_c)‖</code>. Training on N pairs per batch, logits <code>S_ij = u_i·v_j / τ</code>, symmetric InfoNCE <code>L = ½[CE(S, I) + CE(Sᵀ, I)]</code>, learned <code>1/τ</code> clipped at 100. Zero-shot: <code>p(c|x) = softmax_c(100 · u·v_c)</code> over prompts <code>t_c = template(c)</code>.",
      notes: [
        "Cost: text embeddings for all labels are computed once and cached; each guess is a single vision-encoder pass (~4.4 GFLOPs for ViT-B/32), about 0.1–0.5 s on a laptop CPU with WASM and 8-bit weights. Throttle and never queue overlapping calls.",
        "Prompt engineering is real accuracy: the CLIP paper reports gains of several ImageNet points from templates like \"a photo of a {}\" and from <b>prompt ensembling</b> (average the normalised text embeddings of many templates per class).",
        "Domain shift: CLIP saw web photos, so sketches are out of distribution; similar silhouettes (sun/flower, cat/dog) get confused, and written words in the image can dominate (typographic attacks).",
        "Softmax over a closed label set always returns a winner, even for a blank canvas: the probabilities are relative, not calibrated confidence. Add a \"scribble\"/\"blank\" class or a similarity threshold if you need rejection.",
        "For a dedicated sketch game, a small CNN trained on Quick, Draw! strokes beats zero-shot CLIP; CLIP wins when the label set must change at run time with no retraining.",
      ],
      code: `from transformers import pipeline
from PIL import Image, ImageDraw

# A tiny "drawing": a circle with rays, i.e. a sun
img = Image.new("RGB", (224, 224), "white")
d = ImageDraw.Draw(img)
d.ellipse((72, 72, 152, 152), outline="black", width=6)
for x0, y0, x1, y1 in [(112, 10, 112, 55), (112, 170, 112, 214), (10, 112, 55, 112), (170, 112, 214, 112)]:
    d.line((x0, y0, x1, y1), fill="black", width=6)

clf = pipeline("zero-shot-image-classification", model="openai/clip-vit-base-patch32")
words = ["sun", "flower", "clock", "cat", "house", "star"]
out = clf(img, candidate_labels=words,
          hypothesis_template="a simple black and white drawing of a {}")
for r in out[:3]:
    print(f"{r['label']:>8}: {r['score']:.2f}")`,
      read: [
        ["Radford et al., Learning Transferable Visual Models From Natural Language Supervision (2021)", "https://arxiv.org/abs/2103.00020"],
        ["Dosovitskiy et al., An Image is Worth 16x16 Words (ViT, 2020)", "https://arxiv.org/abs/2010.11929"],
        ["Hugging Face docs: zero-shot image classification", "https://huggingface.co/docs/transformers/tasks/zero_shot_image_classification"],
      ],
    },
  },
});

window.MODELS_PART = Object.assign(window.MODELS_PART || {}, {
  "live-sketch": {
    name: "A picture-and-words matcher",
    real: "CLIP ViT-B/32 (pretrained, 8-bit), zero-shot image classification with a prompt template over a fixed word list",
    icon: "pencil",
    kid: "A real model that learned from 400 million pictures with captions. It turns your drawing into 512 numbers and every secret word into 512 numbers, then guesses the words whose numbers match your drawing best.",
    learn: [
      "Turn every word, as \"a simple black and white drawing of a …\", into 512 numbers, once.",
      "After each stroke, turn the drawing into 512 numbers too.",
      "Compare the drawing with every word and shout the closest ones. Your word near the top = you win!",
    ],
  },
});
