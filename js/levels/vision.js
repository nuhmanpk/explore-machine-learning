// Level content for chapter "vision": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@vision": {
    mid: "<p><b>Computer vision</b> treats an image as a grid of numbers. <b>Convolution</b> filters slide over it to detect local patterns such as edges, and <b>convolutional neural networks (CNNs)</b> stack many learned filters to recognise objects. This chapter goes from hand-made filters to a learned kernel, a pretrained <b>MobileNet</b> classifier, <b>transfer learning</b> with embeddings, and <b>object detection</b> with bounding boxes.</p>",
    pro: "<p>Images are tensors <code>H × W × C</code>; CNNs exploit locality and translation equivariance through weight-shared kernels, building a hierarchy of features (edges → textures → parts → objects) trained end-to-end by backprop on a task loss. The lessons cover the convolution operator, ImageNet classification with MobileNetV2, reuse of penultimate-layer embeddings for k-NN few-shot learning, occlusion-based attribution, and single-shot detection with IoU, NMS and mAP. Beyond: residual networks, vision transformers, self-supervised pretraining (contrastive, masked autoencoding), segmentation and vision-language models.</p>",
  },
  "vision-pixels": {
    mid: "An RGB image is a <b>tensor</b> of shape H × W × 3 with values 0–255. Each pair of 'glasses' is a 3×3 <b>convolution kernel</b> slid over the image: <b>Sobel</b> kernels find horizontal and vertical edges, and their combined <b>gradient magnitude</b> <code>√(G<sub>x</sub>² + G<sub>y</sub>²)</code> finds all edges; another kernel blurs. 'Stacking the glasses' mimics a two-layer <b>CNN</b>: the second layer combines edge maps to light up corners. In real CNNs these kernel weights are <b>learned</b>.",
    pro: {
      math: "<p>Deep-learning 'convolution' is cross-correlation: <code>out[y,x] = Σ<sub>i,j</sub> K[i,j] · in[y+i, x+j]</code>, here 3×3, stride 1, edges clamped, on luminance <code>Y = 0.299R + 0.587G + 0.114B</code>.</p><p>Sobel: <code>K<sub>x</sub> = [[−1,0,1],[−2,0,2],[−1,0,1]]</code>, <code>K<sub>y</sub> = K<sub>x</sub>ᵀ</code>; edge strength <code>√(G<sub>x</sub>² + G<sub>y</sub>²)</code>. Blur: <code>[[1,2,1],[2,4,2],[1,2,1]]/16</code>, a Gaussian approximation.</p><p>'Stack': layer 1 gives <code>|G<sub>x</sub>|, |G<sub>y</sub>|</code>; layer 2 blurs and multiplies them, which is large only where both directions are present, resembling the structure tensor in the Harris corner detector.</p>",
      notes: [
        "<b>Cost:</b> a k×k kernel over an H×W image is O(HWk²); a CNN layer with C<sub>in</sub> → C<sub>out</sub> channels costs O(HW k² C<sub>in</sub> C<sub>out</sub>).",
        "<b>Real CNN layers</b> have dozens to hundreds of kernels, each spanning all input channels, followed by a non-linearity (ReLU) and often pooling.",
        "<b>Learned first-layer filters</b> famously resemble oriented edge and colour-blob detectors like these hand-made ones.",
        "<b>Boundary handling:</b> clamping, zero padding or 'valid' (no padding) change the output size and edge artefacts.",
        "<b>Separable kernels</b> (Sobel and Gaussian factor into 1-D passes) cut cost from k² to 2k per pixel; depthwise-separable convolutions use the same idea in MobileNet.",
      ],
      code: `import torch
import torch.nn.functional as F

img = torch.rand(1, 3, 64, 64)                                     # RGB, values in [0, 1]
gray = (0.299 * img[:, 0] + 0.587 * img[:, 1] + 0.114 * img[:, 2]).unsqueeze(1)

kx = torch.tensor([[-1., 0., 1.], [-2., 0., 2.], [-1., 0., 1.]])  # Sobel x
blur = torch.tensor([[1., 2., 1.], [2., 4., 2.], [1., 2., 1.]]) / 16
kernels = torch.stack([kx, kx.T]).unsqueeze(1)                     # (2 out, 1 in, 3, 3)

padded = F.pad(gray, (1, 1, 1, 1), mode="replicate")              # clamp edges
g = F.conv2d(padded, kernels)                                      # cross-correlation
edges = torch.sqrt(g[:, :1] ** 2 + g[:, 1:] ** 2)                  # gradient magnitude

ax, ay = g.abs().split(1, dim=1)                                   # layer 1: |Gx|, |Gy|
smooth = lambda t: F.conv2d(F.pad(t, (1, 1, 1, 1), mode="replicate"), blur.view(1, 1, 3, 3))
corners = smooth(ax) * smooth(ay)                                  # layer 2: both directions
print(img.numel(), "numbers;", edges.shape, corners.shape)`,
      read: [
        ["CNN Explainer (Polo Club)", "https://poloclub.github.io/cnn-explainer/"],
        ["Image Kernels explained visually (Setosa)", "https://setosa.io/ev/image-kernels/"],
        ["Sobel operator (Wikipedia)", "https://en.wikipedia.org/wiki/Sobel_operator"],
      ],
    },
  },
  "vision-teach": {
    mid: "This is <b>transfer learning</b>, as in Teachable Machine. A <b>MobileNet v2</b> pretrained on ImageNet runs in the browser; its last classification layer is dropped and the 1280-number penultimate activation becomes an <b>embedding</b> of each photo. A hand-written <b>k-nearest neighbours</b> classifier with <b>cosine similarity</b> votes over your stored examples, so 'training' is instant and needs no gradient descent. The idea map is a live <b>PCA</b> of the embeddings.",
    pro: {
      math: "<p>Embedding <code>e = φ(x) ∈ ℝ<sup>1280</sup></code>, L2-normalised: <code>ê = e/‖e‖</code>. Similarity to stored example i: <code>s<sub>i</sub> = ê·ê<sub>i</sub></code> (cosine).</p><p>Take the k = min(5, smallest class size) most similar examples; each votes with weight <code>exp(20(s<sub>i</sub> − s<sub>max</sub>))</code>, a softmax with temperature 1/20. Confidence for class c is <code>Σ<sub>i∈c</sub> w<sub>i</sub> / Σ<sub>i</sub> w<sub>i</sub></code>.</p><p>The self-quiz is leave-one-out accuracy over up to 80 examples. The 2-D map uses the top two principal components, found by power iteration with deflation (<code>C ← C − λ<sub>1</sub>v<sub>1</sub>v<sub>1</sub>ᵀ</code>).</p>",
      notes: [
        "<b>Cost:</b> one CNN forward pass per image (~300M multiply-adds for MobileNetV2 at 224²) plus an O(n·1280) similarity scan.",
        "<b>Shortcut learning:</b> the model may key on background or lighting ('dark room' instead of 'hand'); vary backgrounds and poses.",
        "<b>Class imbalance</b> and too few, too similar examples hurt; the leave-one-out score exposes overlap between classes.",
        "<b>Upgrades:</b> train a logistic-regression or small MLP head on frozen embeddings (linear probe), then fine-tune the backbone with a low learning rate if data allow.",
        "<b>Modern backbones:</b> CLIP, DINOv2 and other self-supervised models give stronger general-purpose embeddings for the same k-NN recipe.",
      ],
      code: `import torch
import torch.nn.functional as F
from torchvision.models import mobilenet_v2, MobileNet_V2_Weights

weights = MobileNet_V2_Weights.IMAGENET1K_V1
net = mobilenet_v2(weights=weights).eval()
net.classifier = torch.nn.Identity()                  # drop the 1000-class head: 1280-d output
prep = weights.transforms()

@torch.no_grad()
def embed(images):                                    # images: list of PIL images or tensors
    return F.normalize(net(torch.stack([prep(im) for im in images])), dim=1)

def knn_predict(query, bank, labels, k=5):
    s = bank @ query                                  # cosine similarities
    top = s.topk(min(k, len(s)))
    w = torch.exp(20 * (top.values - top.values.max()))
    votes = {}
    for wi, idx in zip(w.tolist(), top.indices.tolist()):
        votes[labels[idx]] = votes.get(labels[idx], 0) + wi
    total = sum(votes.values())
    return {c: v / total for c, v in votes.items()}

bank = embed([torch.rand(3, 256, 256) for _ in range(6)])   # stand-ins for your photos
print(knn_predict(bank[0], bank[1:], ["cup", "cup", "hand", "hand", "hand"]))`,
      read: [
        ["Sandler et al., MobileNetV2: Inverted Residuals and Linear Bottlenecks (2018)", "https://arxiv.org/abs/1801.04381"],
        ["Teachable Machine", "https://teachablemachine.withgoogle.com/"],
        ["Transfer learning (Wikipedia)", "https://en.wikipedia.org/wiki/Transfer_learning"],
      ],
    },
  },
  "vision-guess": {
    mid: "The model is <b>MobileNet v2</b>, a <b>convolutional neural network</b> trained on <b>ImageNet-1k</b>. Your photo is centre-cropped, resized to 224×224, scaled to [−1, 1], and the network's 1000 <b>logits</b> pass through a <b>softmax</b> to give class probabilities. 'Where does Robo look?' is <b>occlusion sensitivity</b>: cover patches with grey and see how much the top class's probability drops. The model can only name ImageNet classes, a direct case of <b>dataset bias</b>.",
    pro: {
      math: "<p>Softmax over logits z: <code>p<sub>c</sub> = e<sup>z<sub>c</sub></sup> / Σ<sub>j=1..1000</sub> e<sup>z<sub>j</sub></sup></code>.</p><p>MobileNetV2 blocks are <b>inverted residuals</b>: 1×1 expansion (×6) → 3×3 depthwise conv → 1×1 linear projection, with a skip connection when shapes match. A depthwise-separable conv costs <code>HW·C(k² + C′)</code> instead of <code>HW·k²CC′</code>, roughly a k² = 9× saving; the whole net has ~3.5M parameters.</p><p>Occlusion map (Zeiler and Fergus, 2014): for each patch position P with 50% overlap, <code>Δ(P) = p<sub>c*</sub>(x) − p<sub>c*</sub>(x with P greyed)</code>, where c* is the original top class.</p>",
      notes: [
        "<b>Cost:</b> ~300M multiply-adds per 224² image; occlusion needs one forward pass per patch (batched in the demo).",
        "<b>Attribution methods:</b> occlusion is model-agnostic and honest but coarse; Grad-CAM, integrated gradients and SHAP give finer or more principled maps, each with caveats.",
        "<b>Dataset limits:</b> ImageNet-1k is photo-centric, has ~120 dog breeds and no 'person' class, so drawings and people get odd guesses.",
        "<b>Calibration:</b> softmax confidence is not reliable on out-of-distribution inputs; a drawing can still get 90% for some class.",
        "<b>Modern variants:</b> EfficientNet, ConvNeXt and vision transformers; zero-shot models such as CLIP name arbitrary text classes.",
      ],
      code: `import torch
from torchvision.models import mobilenet_v2, MobileNet_V2_Weights

weights = MobileNet_V2_Weights.IMAGENET1K_V1
net, prep = mobilenet_v2(weights=weights).eval(), weights.transforms()
img = torch.rand(3, 300, 300)                     # replace with torchvision.io.read_image(...) / 255
x = prep(img).unsqueeze(0)                        # resize, centre-crop 224, normalise

with torch.no_grad():
    p = net(x).softmax(1)[0]
    top = p.topk(3)
    for prob, idx in zip(top.values, top.indices):
        print(f"{weights.meta['categories'][idx]:20s} {prob:.3f}")

    c, patch, stride = top.indices[0], 56, 28     # occlusion sensitivity, 50% overlap
    heat = torch.zeros(7, 7)
    for i in range(7):
        for j in range(7):
            xo = x.clone(); xo[..., i*stride:i*stride+patch, j*stride:j*stride+patch] = 0
            heat[i, j] = p[c] - net(xo).softmax(1)[0, c]
print(heat.round(decimals=2))`,
      read: [
        ["Sandler et al., MobileNetV2 (2018)", "https://arxiv.org/abs/1801.04381"],
        ["Zeiler and Fergus, Visualizing and Understanding Convolutional Networks (2013)", "https://arxiv.org/abs/1311.2901"],
        ["Feature Visualization (Distill, 2017)", "https://distill.pub/2017/feature-visualization/"],
      ],
    },
  },
  "vision-scan": {
    mid: "This is a single <b>2D convolution layer</b> with one 3×3 <b>kernel</b>, computing <code>y[i,j] = Σ<sub>a,b</sub> x[i+a, j+b]·w[a,b]</code> (technically <b>cross-correlation</b>) with no padding and stride 1, so 12×12 becomes 10×10. The kernel is <b>learned</b> by gradient descent on mean squared error against a hidden target filter. <b>Weight sharing</b> makes the layer <b>translation-equivariant</b>, and <b>max pooling</b> adds tolerance to small shifts.",
    pro: {
      math: "<p>Valid cross-correlation: <code>y[i,j] = Σ<sub>a=0..2</sub> Σ<sub>b=0..2</sub> x[i+a, j+b] · w[a,b]</code>, output <code>(H−2) × (W−2)</code>.</p><p>Loss: <code>MSE = mean<sub>i,j</sub> (y[i,j] − t[i,j])²</code> over several random pictures. Gradient: <code>∂MSE/∂w[a,b] = mean<sub>i,j</sub> 2(y[i,j] − t[i,j]) · x[i+a, j+b]</code>, itself a cross-correlation of the input with the error map. Update <code>w ← w − η∇<sub>w</sub>MSE</code>. The loss is quadratic in w (a linear least-squares problem), so small η gives monotone decrease.</p><p>Equivariance: <code>conv(shift(x)) = shift(conv(x))</code>. 2×2 max pooling with stride 2 keeps <code>max</code> of each block, giving approximate local invariance.</p>",
      notes: [
        "<b>Cost:</b> O(HW·k²) per kernel per image for both forward and gradient.",
        "<b>Parameter efficiency:</b> 9 shared weights versus 144 × 100 for a dense layer mapping 12×12 to 10×10.",
        "<b>Output size:</b> <code>⌊(H + 2p − k)/s⌋ + 1</code> for padding p and stride s; dilation enlarges the receptive field without more weights.",
        "<b>Real CNNs</b> are not told the target filter; they learn kernels that reduce a task loss, and early ones often end up edge-like (the hidden targets here are Sobel-style and a corner detector).",
        "<b>Shift invariance is imperfect:</b> strided pooling aliases; anti-aliased pooling and global average pooling help.",
      ],
      code: `import torch
import torch.nn.functional as F

torch.manual_seed(0)
target = torch.tensor([[-1., 0., 1.], [-2., 0., 2.], [-1., 0., 1.]]).view(1, 1, 3, 3)  # hidden Sobel
w = torch.zeros(1, 1, 3, 3, requires_grad=True)
opt = torch.optim.SGD([w], lr=0.05)

for step in range(301):
    x = torch.rand(8, 1, 12, 12)                    # random 12x12 pictures
    t = F.conv2d(x, target)                         # valid conv: 10x10 targets
    loss = F.mse_loss(F.conv2d(x, w), t)
    opt.zero_grad(); loss.backward(); opt.step()
    if step % 100 == 0: print(step, f"{loss.item():.5f}")

print(w.detach().view(3, 3).round(decimals=2))
pooled = F.max_pool2d(F.conv2d(x, w), 2)            # 10x10 -> 5x5
print(pooled.shape)`,
      read: [
        ["CS231n: Convolutional Neural Networks", "https://cs231n.github.io/convolutional-networks/"],
        ["Goodfellow, Bengio and Courville, Deep Learning, ch. 9", "https://www.deeplearningbook.org/contents/convnets.html"],
        ["PyTorch: torch.nn.Conv2d", "https://pytorch.org/docs/stable/generated/torch.nn.Conv2d.html"],
      ],
    },
  },
  "vision-detect": {
    mid: "<b>Object detection</b> outputs a variable-size set of (class, <b>bounding box</b>, confidence) triples. This tiny <b>YOLO-style</b> single-shot detector splits a 64×64 scene into an 8×8 grid; each cell predicts <b>objectness</b>, a box and class scores. Box overlap is measured by <b>IoU</b> <code>= area(A∩B)/area(A∪B)</code>, and <b>non-max suppression</b> removes duplicate boxes. Benchmarks summarise the precision–recall trade-off with <b>mAP</b>.",
    pro: {
      math: "<p>Per cell: objectness logit o, box (centre offset from cell centre, width and height through a sigmoid), 3 class logits; one shared net (169 inputs from a 12×12 fine and 5×5 coarse crop, 40 tanh units, 8 outputs) runs on every cell.</p><p>Loss: <code>ℒ = Σ<sub>pos</sub> ‖b̂ − b‖² + Σ<sub>cells</sub> BCE(σ(o), 𝟙[pos]) (positives ×2) + Σ<sub>pos</sub> CE(softmax(ĉ), c)</code>, trained with Adam on batches of 8 fresh scenes. Cells near an object's centre are all positives (like FCOS centre sampling).</p><p>NMS: sort by confidence, keep the top box, drop remaining boxes with IoU &gt; 0.4 against it, repeat. mAP: per class, area under the precision–recall curve at IoU ≥ 0.5, averaged over classes (COCO also averages IoU thresholds 0.5:0.95).</p>",
      notes: [
        "<b>Cost:</b> single-shot detectors run one pass over all cells (real time); NMS is O(n²) in candidate boxes, O(n log n) for the sort.",
        "<b>Centre sampling</b> gives big objects many positive cells, hence duplicates that NMS must clean up.",
        "<b>Real detectors</b> use a CNN or transformer backbone, multi-scale feature pyramids and anchor boxes or anchor-free heads (FCOS, YOLOv8).",
        "<b>Evaluation:</b> the demo's held-out score is mean best IoU per true object; real benchmarks use mAP, which sweeps the confidence threshold.",
        "<b>Set prediction:</b> DETR casts detection as bipartite matching with a transformer, removing NMS altogether.",
      ],
      code: `import numpy as np

def iou(a, b):                                   # boxes as (x1, y1, x2, y2)
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union

def nms(boxes, scores, thresh=0.4):
    order, keep = list(np.argsort(scores)[::-1]), []
    while order:
        best = order.pop(0); keep.append(int(best))
        order = [i for i in order if iou(boxes[best], boxes[i]) <= thresh]
    return keep

boxes = np.array([[10, 10, 30, 30], [12, 11, 31, 29], [40, 40, 60, 58], [11, 9, 29, 32]])
scores = np.array([0.9, 0.75, 0.8, 0.6])
print("kept boxes:", nms(boxes, scores))         # duplicates of the first box removed
print("IoU(0, 1) =", round(iou(boxes[0], boxes[1]), 3))`,
      read: [
        ["Redmon et al., You Only Look Once: Unified, Real-Time Object Detection (2016)", "https://arxiv.org/abs/1506.02640"],
        ["Tian et al., FCOS: Fully Convolutional One-Stage Object Detection (2019)", "https://arxiv.org/abs/1904.01355"],
        ["torchvision.ops.nms", "https://pytorch.org/vision/stable/generated/torchvision.ops.nms.html"],
      ],
    },
  },
});
