// Level content for chapter "vlm": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@vlm": {
    mid: "<p><b>Vision-language models</b> connect an image encoder (usually a <b>Vision Transformer</b>) to text. Some map images and captions into a <b>shared embedding space</b> (CLIP); others let a text decoder read image tokens through <b>cross-attention</b> to write captions or answer questions.</p>",
    pro: "<p>Three families appear here: <b>dual encoders</b> trained with a contrastive InfoNCE loss (retrieval, zero-shot classification), <b>encoder–decoders</b> trained with next-token cross-entropy conditioned on image tokens (captioning), and <b>query-to-patch attention</b> with a classification head (VQA). Modern assistants (BLIP-2, Flamingo, LLaVA, Qwen-VL) combine a frozen or tuned ViT, a projector or resampler, and a large language model, then instruction-tune on image–dialogue data.</p>",
  },
  "vlm-match": {
    mid: "<b>CLIP</b> has two encoders, a <b>Vision Transformer</b> for images and a Transformer for text, each producing a 512-number <b>embedding</b> that is L2-normalised. Training on ~400M image–caption pairs pulls matching pairs together and pushes others apart. To classify, compare the image with each label prompt using <b>cosine similarity</b> <code>s = u·v</code>, then apply <code>softmax(100·s)</code>.",
    pro: {
      math: "<p>For a batch of N pairs with normalised image embeddings u<sub>i</sub> and text embeddings v<sub>j</sub>, logits are <code>L<sub>ij</sub> = τ⁻¹ u<sub>i</sub>·v<sub>j</sub></code> with learned temperature τ (logit scale τ⁻¹ = 100 at the end of training). The symmetric <b>InfoNCE</b> loss is <code>ℒ = ½[CE(L, I) + CE(Lᵀ, I)]</code>, i.e. each row and column is a softmax classification whose correct class is the diagonal.</p><p>Zero-shot: for prompts t<sub>k</sub> (\"a photo of a {label}\"), <code>p(k | x) = exp(100·u·v<sub>k</sub>) / Σ<sub>k′</sub> exp(100·u·v<sub>k′</sub>)</code>. Raw cosines are only ≈0.2–0.3, so the temperature is what turns small gaps into confident probabilities.</p>",
      notes: [
        "Cost: one image forward (ViT-B/32: 7×7 = 49 patches + CLS) and one text forward per label; label embeddings can be cached, so classifying against K labels is a K×512 matrix–vector product.",
        "Contrastive training needs large batches (CLIP used 32,768) because every other item in the batch is a negative.",
        "<b>Prompt engineering</b> matters: averaging embeddings over templates (\"a drawing of a …\", \"a photo of a …\") is a cheap accuracy gain.",
        "<b>Modality gap</b>: image and text embeddings occupy separate cones of the sphere, so joint 2-D projections mostly separate modality, not meaning.",
        "Variants: OpenCLIP (LAION data), SigLIP (sigmoid pairwise loss, no batch-wide softmax), ALIGN; quantised ViT-B/32 is what runs in the browser here.",
      ],
      code: `import torch
from PIL import Image
from transformers import CLIPModel, CLIPProcessor

model = CLIPModel.from_pretrained("openai/clip-vit-base-patch32")
proc = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")

image = Image.new("RGB", (224, 224), "orange")  # replace with a real photo
labels = ["a drawing of a cat", "a drawing of a sun", "a drawing of a house"]
inputs = proc(text=labels, images=image, return_tensors="pt", padding=True)

with torch.no_grad():
    out = model(**inputs)
probs = out.logits_per_image.softmax(dim=-1)[0]  # logit scale ~100 already applied
for label, p in zip(labels, probs):
    print(f"{p:.3f}  {label}")`,
      read: [
        ["Radford et al., Learning Transferable Visual Models From Natural Language Supervision (2021)", "https://arxiv.org/abs/2103.00020"],
        ["Hugging Face Transformers: CLIP", "https://huggingface.co/docs/transformers/model_doc/clip"],
      ],
    },
  },
  "vlm-caption": {
    mid: "A <b>vision encoder–decoder</b>: a ViT turns the 224×224 image into 197 tokens, and a <b>GPT-2</b> decoder writes the caption one token at a time, reading the image through <b>cross-attention</b>. Each step outputs a softmax over a 50,257-token vocabulary; <b>greedy decoding</b> takes the argmax, <b>temperature / top-k sampling</b> draws at random from the most likely tokens.",
    pro: {
      math: "<p>The model factorises a caption y = (y<sub>1</sub>…y<sub>T</sub>) given image x as <code>p(y | x) = Π<sub>t</sub> p<sub>θ</sub>(y<sub>t</sub> | y<sub>&lt;t</sub>, E(x))</code>, where E(x) ∈ ℝ<sup>197×768</sup> is the ViT output (196 patches of 16 px plus CLS). Training minimises teacher-forced cross-entropy <code>−Σ<sub>t</sub> log p<sub>θ</sub>(y<sub>t</sub> | y<sub>&lt;t</sub>, E(x))</code> on COCO captions.</p><p>Cross-attention in each decoder block: <code>softmax(Q<sub>text</sub>K<sub>img</sub>ᵀ/√d)V<sub>img</sub></code>. Sampling with temperature T and top-k: keep the k largest logits z<sub>i</sub>, then <code>p<sub>i</sub> ∝ exp(z<sub>i</sub>/T)</code>. A no-repeat-n-gram rule sets the logit of any token that would repeat an existing 3-gram to −∞.</p>",
      notes: [
        "The encoder runs once per image; each new token costs one decoder pass (with a KV cache, O(t·d) attention per step).",
        "Greedy and beam search favour short, generic, high-likelihood captions; sampling adds variety at the cost of occasional nonsense.",
        "Tokens are <b>byte-pair</b> pieces, so a \"word\" may take several steps.",
        "Captioners trained on COCO describe COCO-like scenes; drawings and unusual objects are out of distribution and get hallucinated detail.",
        "Modern VLMs (BLIP-2, LLaVA, Florence-2, SmolVLM) replace GPT-2 with a much larger language model and can follow questions, at hundreds of MB to several GB.",
      ],
      code: `from PIL import Image
from transformers import VisionEncoderDecoderModel, ViTImageProcessor, AutoTokenizer

name = "nlpconnect/vit-gpt2-image-captioning"
model = VisionEncoderDecoderModel.from_pretrained(name)
proc = ViTImageProcessor.from_pretrained(name)
tok = AutoTokenizer.from_pretrained(name)

image = Image.new("RGB", (224, 224), "skyblue")  # replace with a real photo
pixels = proc(images=image, return_tensors="pt").pixel_values

greedy = model.generate(pixels, max_new_tokens=16, no_repeat_ngram_size=3)
creative = model.generate(pixels, max_new_tokens=16, do_sample=True,
                          temperature=1.0, top_k=40, no_repeat_ngram_size=3)
print("greedy:  ", tok.decode(greedy[0], skip_special_tokens=True))
print("sampled: ", tok.decode(creative[0], skip_special_tokens=True))`,
      read: [
        ["Dosovitskiy et al., An Image is Worth 16x16 Words (ViT, 2020)", "https://arxiv.org/abs/2010.11929"],
        ["Hugging Face Transformers: Vision Encoder Decoder Models", "https://huggingface.co/docs/transformers/model_doc/vision-encoder-decoder"],
        ["Hugging Face: Text generation strategies", "https://huggingface.co/docs/transformers/generation_strategies"],
      ],
    },
  },
  "vlm-ask": {
    mid: "A miniature <b>visual question answering</b> model trained live. The 20×20 image is cut into 16 <b>patches</b> (ViT-style) and each is embedded; the question has its own learned embedding that acts as a <b>query</b> in <b>cross-attention</b> over the patches. The attention-weighted mix of patches, plus the question, goes to a small MLP that picks one of 9 answers.",
    pro: {
      math: "<p>Patch embeddings <code>e<sub>i</sub> = ReLU(W<sub>p</sub>x<sub>i</sub> + b)</code>, x<sub>i</sub> ∈ ℝ<sup>75</sup> (a flattened 5×5×3 patch), e<sub>i</sub> ∈ ℝ<sup>24</sup>. With question embedding q: <code>k<sub>i</sub> = W<sub>k</sub>e<sub>i</sub></code>, <code>v<sub>i</sub> = W<sub>v</sub>e<sub>i</sub></code>, <code>a<sub>i</sub> = softmax<sub>i</sub>(q·k<sub>i</sub>/√d)</code>, <code>c = Σ<sub>i</sub> a<sub>i</sub>v<sub>i</sub></code>. The answer head is an MLP on [c; q] (32 ReLU units) giving logits over 9 classes, trained with softmax cross-entropy and Adam, batch 16.</p><p>Because Σa<sub>i</sub> = 1, attention computes a weighted <i>average</i>, not a sum. Counting must therefore be read indirectly from how attention mass splits between matching patches and background, which is why count questions are the hardest.</p>",
      notes: [
        "Cost per example: 16 patches × one head, O(N·d) attention; tiny enough to train with hand-written backprop in the browser.",
        "No positional embedding: the model is permutation-invariant over patches, which is fine because no question asks <i>where</i>.",
        "Held-out quiz: 200 fixed generated examples. Scenes with more than 5 shapes are out of distribution, a small case of <b>distribution shift</b>.",
        "Real VLMs use many heads and layers, positional encodings, a pretrained text encoder or LLM, and free-form answer generation instead of a 9-way classifier.",
        "Synthetic benchmarks such as CLEVR control for language priors; on natural VQA, models can often guess from the question alone.",
      ],
      code: `import torch, torch.nn as nn, torch.nn.functional as F

class TinyVQA(nn.Module):
    def __init__(self, n_q=15, n_ans=9, d=24):
        super().__init__()
        self.patch = nn.Linear(75, d)          # 5x5x3 patch -> d
        self.q = nn.Embedding(n_q, d)          # stand-in text encoder
        self.k, self.v = nn.Linear(d, d), nn.Linear(d, d)
        self.head = nn.Sequential(nn.Linear(2 * d, 32), nn.ReLU(), nn.Linear(32, n_ans))

    def forward(self, img, qid):               # img: (B,3,20,20)
        p = img.unfold(2, 5, 5).unfold(3, 5, 5)                    # (B,3,4,4,5,5)
        p = p.permute(0, 2, 3, 1, 4, 5).reshape(img.size(0), 16, 75)
        e = F.relu(self.patch(p))
        q = self.q(qid)                                            # (B,d)
        a = torch.softmax((self.k(e) @ q.unsqueeze(-1)).squeeze(-1) / e.size(-1) ** 0.5, -1)
        c = (a.unsqueeze(-1) * self.v(e)).sum(1)
        return self.head(torch.cat([c, q], -1)), a                 # logits, attention glow

model = TinyVQA()
logits, attn = model(torch.rand(2, 3, 20, 20), torch.tensor([0, 3]))
print(logits.shape, attn.shape)`,
      read: [
        ["Antol et al., VQA: Visual Question Answering (2015)", "https://arxiv.org/abs/1505.00468"],
        ["Johnson et al., CLEVR: A Diagnostic Dataset for Compositional Language and Elementary Visual Reasoning (2016)", "https://arxiv.org/abs/1612.06890"],
        ["Alayrac et al., Flamingo: a Visual Language Model for Few-Shot Learning (2022)", "https://arxiv.org/abs/2204.14198"],
      ],
    },
  },
});
