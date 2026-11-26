// Level content for chapter "audio": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@audio": {
    mid: "<p>Sound is a sampled pressure signal. Most audio ML starts by turning it into a <b>spectrogram</b> with the <b>Fourier transform</b>, which shows how much energy each frequency has over time. From there you can classify sounds, detect pitch, or model sequences of musical tokens.</p>",
    pro: "<p>The core representation is the short-time Fourier transform <code>X(m, k) = Σ<sub>n</sub> x[n] w[n − mH] e<sup>−2πikn/N</sup></code>, usually pooled to a log-mel spectrogram. These lessons cover a classifier on spectrogram features (k-NN), a symbolic sequence model (n-gram over notes), and classical signal processing for pitch (FFT peak, autocorrelation, harmonic product spectrum). At scale: CNN / transformer audio encoders (Whisper, AST), neural codecs (EnCodec, SoundStream) that tokenise audio, and autoregressive or diffusion models over those tokens (MusicGen, AudioLM).</p>",
  },
  "audio-ear": {
    mid: "The microphone signal goes through an <b>FFT</b> about 60 times a second; magnitudes are pooled into 32 log-spaced bands (80 Hz–8 kHz), a rough <b>mel spectrogram</b>. An <b>onset detector</b> cuts each sound from its start, the clip becomes a small 32×12 time–frequency image, and a <b>k-nearest neighbours</b> classifier (k = 3, cosine distance) votes. Accuracy is measured with <b>leave-one-out</b> cross-validation.",
    pro: {
      math: "<p>Band energies: <code>E<sub>b</sub>(m) = Σ<sub>k∈b</sub> |X(m, k)|</code> over log-spaced bands b. Each clip becomes a feature vector f (32×12 pooled image normalised by its peak, plus the mean spectrum). Cosine distance <code>d(f, g) = 1 − f·g / (‖f‖‖g‖)</code>.</p><p>Distance-weighted vote over the k = 3 nearest examples N(f): <code>score(c) = Σ<sub>j∈N(f), y<sub>j</sub>=c</sub> 1/(d(f, f<sub>j</sub>) + δ)</code>, predict argmax<sub>c</sub>. Leave-one-out accuracy classifies each example using all the others.</p>",
      notes: [
        "k-NN has no training cost; prediction is O(n·D) over n stored examples of dimension D = 32×12 + 32.",
        "Peak normalisation removes loudness; onset alignment removes timing offsets. Without them raw spectrogram distances are dominated by volume and position.",
        "Few examples and raw features generalise poorly across speakers, rooms and microphones.",
        "Better: embeddings from a pretrained audio network (as Teachable Machine does), data augmentation (noise, time shift, SpecAugment).",
        "Production keyword spotting and ASR feed log-mel spectrograms into CNNs or transformers trained on thousands of hours (e.g. Whisper).",
      ],
      code: `import numpy as np
from sklearn.neighbors import KNeighborsClassifier
from sklearn.model_selection import LeaveOneOut, cross_val_score

sr = 16000
def clip(freq, rng):                      # toy sounds: noisy tones
    t = np.arange(int(0.75 * sr)) / sr
    return np.sin(2 * np.pi * freq * t) * np.exp(-3 * t) + 0.3 * rng.standard_normal(t.size)

def features(x, n_fft=2048, hop=1000, n_bands=32):
    frames = np.lib.stride_tricks.sliding_window_view(x, n_fft)[::hop] * np.hanning(n_fft)
    mag = np.abs(np.fft.rfft(frames, axis=1))
    freqs = np.fft.rfftfreq(n_fft, 1 / sr)
    edges = np.geomspace(80, 8000, n_bands + 1)
    bands = np.stack([mag[:, (freqs >= lo) & (freqs < hi)].sum(1) for lo, hi in zip(edges[:-1], edges[1:])], 1)
    return (bands / bands.max()).ravel()

rng = np.random.default_rng(0)
X = [features(clip(f, rng)) for f in [300] * 6 + [1200] * 6]
y = [0] * 6 + [1] * 6
knn = KNeighborsClassifier(n_neighbors=3, metric="cosine", weights="distance")
print("leave-one-out accuracy:", cross_val_score(knn, X, y, cv=LeaveOneOut()).mean())`,
      read: [
        ["Mel scale (Wikipedia)", "https://en.wikipedia.org/wiki/Mel_scale"],
        ["scikit-learn: Nearest Neighbors", "https://scikit-learn.org/stable/modules/neighbors.html"],
        ["Radford et al., Robust Speech Recognition via Large-Scale Weak Supervision (Whisper, 2022)", "https://arxiv.org/abs/2212.04356"],
      ],
    },
  },
  "audio-music": {
    mid: "An <b>n-gram</b> (Markov chain) model over musical tokens such as <code>E4:1</code> (pitch:duration). It counts how often each note follows each context of the last k notes and predicts <code>P(next | last k) = count / total</code>, <b>backing off</b> to shorter contexts when a context was never seen. <b>Temperature</b> reshapes the probabilities: low is repetitive, high is random.",
    pro: {
      math: "<p>Maximum-likelihood estimate with context h = (y<sub>t−k</sub>…y<sub>t−1</sub>): <code>P(y | h) = c(h, y) / Σ<sub>y′</sub> c(h, y′)</code>. If c(h) = 0, back off to the context of length k−1, down to unigram.</p><p>Temperature sampling: <code>p<sub>i</sub><sup>(T)</sup> = p<sub>i</sub><sup>1/T</sup> / Σ<sub>j</sub> p<sub>j</sub><sup>1/T</sup></code>. T → 0 is argmax (greedy), T = 1 is the model as fitted, T → ∞ is uniform.</p>",
      notes: [
        "Training is one counting pass, O(L) over L tokens; the table can grow as |V|<sup>k+1</sup> but is sparse in practice.",
        "Large k memorises: most length-3 contexts appear in one song, so the model replays it verbatim. Small k generalises but loses phrase structure.",
        "Smoothing (add-one, Kneser–Ney) or interpolation gives non-zero probability to unseen continuations instead of hard back-off.",
        "n-grams have no long-range memory: no repeated choruses, no harmony across bars.",
        "MusicGen and MusicLM tokenise raw audio with a neural codec (EnCodec / SoundStream) and train transformers for next-token prediction, conditioned on text.",
      ],
      code: `import random
from collections import Counter, defaultdict

songs = [["C4:1", "C4:1", "G4:1", "G4:1", "A4:1", "A4:1", "G4:2"],
         ["E4:1", "D4:1", "C4:1", "D4:1", "E4:1", "E4:1", "E4:2"]]
K, counts = 2, defaultdict(Counter)
for s in songs:                                       # count every context length 0..K
    for k in range(K + 1):
        for i in range(k, len(s)):
            counts[tuple(s[i - k:i])][s[i]] += 1

def sample(history, T=1.0):
    for k in range(K, -1, -1):                        # back off to shorter contexts
        ctx = tuple(history[len(history) - k:])
        if ctx in counts:
            notes, c = zip(*counts[ctx].items())
            return random.choices(notes, weights=[x ** (1 / T) for x in c])[0]

random.seed(1)
tune = ["C4:1"]
for _ in range(12):
    tune.append(sample(tune, T=0.7))
print(" ".join(tune))`,
      read: [
        ["Markov chain (Wikipedia)", "https://en.wikipedia.org/wiki/Markov_chain"],
        ["Copet et al., Simple and Controllable Music Generation (MusicGen, 2023)", "https://arxiv.org/abs/2306.05284"],
      ],
    },
  },
  "audio-pitch": {
    mid: "Not a learner: classical <b>signal processing</b>. A <b>Hann-windowed FFT</b> shows the spectrum; picking the loudest bin often gives <b>octave errors</b> when an overtone is stronger than the fundamental. <b>Autocorrelation</b> <code>r(τ) = Σ x[n]x[n+τ]</code> finds the repeat period instead, so it works even with the <b>missing fundamental</b>. Pitch is reported in <b>cents</b>: <code>1200·log₂(f/f_ref)</code>.",
    pro: {
      math: "<p>Hann window <code>w[n] = ½ − ½cos(2πn/(N−1))</code>; FFT with N = 4096 at f<sub>s</sub> = 16 kHz gives bin spacing f<sub>s</sub>/N ≈ 3.9 Hz, refined by fitting a parabola to the log magnitudes of the peak bin and its neighbours. Autocorrelation via Wiener–Khinchin: <code>r = IFFT(|FFT(x, 2N)|²)</code> (zero-padded to avoid wrap-around), made unbiased by dividing by N−τ and normalised by r(0); f₀ = f<sub>s</sub>/τ* for the first peak above 85% of the maximum in 60–1100 Hz.</p><p>Harmonic product spectrum: <code>HPS(f) = Π<sub>h=1..5</sub> |X(hf)|</code>, computed as a floored sum of logs. Equal temperament: <code>f = 440 · 2<sup>(m−69)/12</sup></code> for MIDI note m; 100 cents = one semitone.</p>",
      notes: [
        "Radix-2 Cooley–Tukey FFT is O(N log N) vs O(N²) for a naive DFT; FFT-based autocorrelation is O(N log N) too.",
        "Every harmonic of f₀ repeats with period 1/f₀, so the autocorrelation peak stays at the true period even when the fundamental is removed. White noise mainly lowers the peak rather than moving it.",
        "Lag resolution is coarse at high pitch (one sample at 16 kHz ≈ 10 cents at 440 Hz), hence interpolation and harmonic refinement.",
        "Spectrogram: STFT with 1024-sample Hann frames, hop 256, on a log-frequency axis; unvoiced or quiet frames are skipped.",
        "Production trackers: YIN and pYIN (difference function plus probabilistic smoothing), and CREPE (a CNN on raw waveform).",
      ],
      code: `import numpy as np

fs, N = 16000, 4096
t = np.arange(N) / fs
f0 = 220.0
x = sum(a * np.sin(2 * np.pi * h * f0 * t) for h, a in [(2, 1.0), (3, 0.8), (4, 0.5)])  # no fundamental
x = x + 0.2 * np.random.default_rng(0).standard_normal(N)

X = np.abs(np.fft.rfft(x * np.hanning(N)))
peak_f = np.argmax(X) * fs / N                              # loudest bin -> octave error

F = np.fft.rfft(x, 2 * N)
r = np.fft.irfft(np.abs(F) ** 2)[:N] / (N - np.arange(N))   # unbiased autocorrelation
r /= r[0]
lo, hi = int(fs / 1100), int(fs / 60)
seg = r[lo:hi]
cands = [i for i in range(1, len(seg) - 1) if seg[i] > seg[i - 1] and seg[i] >= seg[i + 1]]
best = next(i for i in cands if seg[i] >= 0.85 * seg.max())
ac_f = fs / (best + lo)

cents = lambda f: 1200 * np.log2(f / 440.0)
print(f"peak pick: {peak_f:.1f} Hz, autocorrelation: {ac_f:.1f} Hz ({cents(ac_f):+.0f} cents from A4)")`,
      read: [
        ["Pitch detection algorithm (Wikipedia)", "https://en.wikipedia.org/wiki/Pitch_detection_algorithm"],
        ["Missing fundamental (Wikipedia)", "https://en.wikipedia.org/wiki/Missing_fundamental"],
        ["Kim et al., CREPE: A Convolutional Representation for Pitch Estimation (2018)", "https://arxiv.org/abs/1802.06182"],
      ],
    },
  },
});
