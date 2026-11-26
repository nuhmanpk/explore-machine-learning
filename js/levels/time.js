// Level content for chapter "time": intermediate (mid) and advanced (pro) explanations.
window.LEVELS = window.LEVELS || {};
Object.assign(window.LEVELS, {
  "@time": {
    mid: "<p>A <b>time series</b> is a sequence of measurements in order. Analysis usually separates <b>trend</b>, <b>seasonality</b> and <b>noise</b>, then uses the past to <b>forecast</b> the future or to flag <b>anomalies</b>. Unlike ordinary data, order matters: you must never let the future leak into training.</p>",
    pro: "<p>The classical view is <code>y<sub>t</sub> = T<sub>t</sub> + S<sub>t</sub> + R<sub>t</sub></code> (or multiplicative, handled with logs). The lessons cover linear filters (moving averages, causal vs centred), additive decomposition (STL-style), autoregressive forecasting AR(k) with recursive multi-step prediction and rolling-origin evaluation, and rolling z-score anomaly detection scored by precision and recall. Beyond: ARIMA/SARIMA, exponential smoothing (ETS), state-space models and Kalman filters, gradient-boosted and neural forecasters, and pretrained time-series foundation models.</p>",
  },
  "time-trend": {
    mid: "A <b>moving average</b> replaces each point by the mean of a window of w points: a <b>low-pass filter</b> that cancels noise. Small windows leave noise (<b>variance</b>); big windows smear real changes (<b>bias</b>). <b>Trailing</b> windows use only the past and lag by about <code>(w−1)/2</code> steps; <b>centred</b> windows have no lag but need the future. A <b>least-squares trend line</b> <code>y = a + b·t</code> cannot follow sudden jumps.",
    pro: {
      math: "<p>Trailing moving average: <code>s<sub>t</sub> = (1/w) Σ<sub>j=0</sub><sup>w−1</sup> y<sub>t−j</sub></code>. If y<sub>t</sub> = μ<sub>t</sub> + ε<sub>t</sub> with i.i.d. noise of variance σ², the remaining noise variance is σ²/w while the bias is <code>(1/w)Σ<sub>j</sub> μ<sub>t−j</sub> − μ<sub>t</sub></code>, which grows with w and curvature. The best w balances them (minimum RMSE to the hidden true pattern, \"Off by\").</p><p>OLS trend: <code>b = Σ(t − t̄)(y<sub>t</sub> − ȳ) / Σ(t − t̄)²</code>, <code>a = ȳ − b t̄</code>.</p>",
      notes: [
        "A running sum makes the moving average O(n) regardless of w.",
        "Trailing windows are causal (usable live) but lagged; centred windows are for after-the-fact analysis only.",
        "A single straight line is a strong assumption: it fails at regime changes and level jumps.",
        "Weighted smoothers react better: exponential smoothing <code>s<sub>t</sub> = αy<sub>t</sub> + (1−α)s<sub>t−1</sub></code>, LOESS, Savitzky–Golay.",
        "In practice the true pattern is unknown; choose w by cross-validated forecast error or domain knowledge (e.g. 7 for daily data with weekly cycles).",
      ],
      code: `import numpy as np
import pandas as pd

rng = np.random.default_rng(0)
t = np.arange(200)
truth = 10 + 0.05 * t + 3 * (t > 120)                 # trend with a jump
y = pd.Series(truth + rng.normal(0, 1.5, 200))

for w in (3, 9, 25, 61):
    trailing = y.rolling(w).mean()
    centred = y.rolling(w, center=True).mean()
    rmse = lambda s: np.sqrt(np.nanmean((s - truth) ** 2))
    print(f"w={w:2d} trailing RMSE {rmse(trailing):.2f}  centred RMSE {rmse(centred):.2f}")

b, a = np.polyfit(t, y, 1)
print(f"trend line: y = {a:.2f} + {b:.3f} t")`,
      read: [
        ["Hyndman and Athanasopoulos, Forecasting: Principles and Practice (3rd ed.), ch. 3", "https://otexts.com/fpp3/decomposition.html"],
        ["Moving average (Wikipedia)", "https://en.wikipedia.org/wiki/Moving_average"],
      ],
    },
  },
  "time-season": {
    mid: "<b>Additive decomposition</b> splits a series into <code>trend + season + remainder</code>. The trend is a <b>centred moving average</b> over exactly one period p; the season is the average detrended value at each position in the cycle (e.g. every Monday), centred to sum to zero. Scanning p and measuring <b>seasonal strength</b> finds the true period, like a crude <b>autocorrelation</b> or <b>periodogram</b>.",
    pro: {
      math: "<p>Model: <code>y<sub>t</sub> = T<sub>t</sub> + S<sub>t mod p</sub> + R<sub>t</sub></code>. Trend: centred MA of length p (a 2×p MA when p is even, so it stays centred). Season: <code>S<sub>k</sub> = mean{y<sub>t</sub> − T<sub>t</sub> : t mod p = k} − (1/p)Σ<sub>k′</sub> mean{…}<sub>k′</sub></code>, so Σ<sub>k</sub>S<sub>k</sub> = 0. Remainder R<sub>t</sub> = y<sub>t</sub> − T<sub>t</sub> − S<sub>t mod p</sub>.</p><p>Seasonal strength: <code>F<sub>S</sub> = max(0, 1 − Var(R) / Var(y − T))</code>. It peaks at the true period and its multiples.</p>",
      notes: [
        "Each decomposition is O(n); scanning P candidate periods is O(nP).",
        "Series ends lack a full window; here they are held flat, real tools extrapolate or use LOESS.",
        "Classical decomposition assumes a fixed seasonal shape; STL uses LOESS so the season can evolve slowly and is robust to outliers.",
        "Multiplicative seasonality (swings that grow with the level) becomes additive after taking logs.",
        "Multiple seasonalities (daily + weekly) need MSTL, Fourier terms or TBATS.",
      ],
      code: `import numpy as np
import pandas as pd
from statsmodels.tsa.seasonal import STL, seasonal_decompose

rng = np.random.default_rng(0)
t = np.arange(140)
weekly = np.array([0, 1, 2, 2, 3, 6, 5])
y = pd.Series(20 + 0.1 * t + weekly[t % 7] + rng.normal(0, 0.8, 140))

def strength(p):
    d = seasonal_decompose(y, period=p, model="additive", extrapolate_trend="freq")
    return max(0, 1 - np.var(d.resid) / np.var(d.resid + d.seasonal))

print({p: round(strength(p), 2) for p in range(3, 15)})
res = STL(y, period=7).fit()
print("estimated weekly shape:", np.round(res.seasonal[:7].values, 2))`,
      read: [
        ["statsmodels: STL", "https://www.statsmodels.org/stable/generated/statsmodels.tsa.seasonal.STL.html"],
        ["Hyndman and Athanasopoulos, Forecasting: Principles and Practice (3rd ed.), ch. 3", "https://otexts.com/fpp3/decomposition.html"],
        ["Decomposition of time series (Wikipedia)", "https://en.wikipedia.org/wiki/Decomposition_of_time_series"],
      ],
    },
  },
  "time-forecast": {
    mid: "An <b>autoregressive model AR(k)</b> predicts the next value as a weighted sum of the last k: <code>ŷ<sub>t</sub> = c + a₁y<sub>t−1</sub> + … + a<sub>k</sub>y<sub>t−k</sub></code>, with weights fitted by <b>least squares</b>. Multi-step forecasts are <b>recursive</b>, so errors compound. It must beat the <b>naive</b> and <b>seasonal naive</b> baselines in a <b>rolling-origin backtest</b>, and the split must be by time, never shuffled.",
    pro: {
      math: "<p>AR(k): <code>y<sub>t</sub> = c + Σ<sub>i=1</sub><sup>k</sup> a<sub>i</sub> y<sub>t−i</sub> + ε<sub>t</sub></code>. With lagged design matrix X (rows [1, y<sub>t−1</sub>, …, y<sub>t−k</sub>]) the coefficients solve the ridge-stabilised normal equations <code>(XᵀX + λI)a = Xᵀy</code>, fitted on the first 154 days.</p><p>Recursive forecast: ŷ<sub>t+h</sub> uses ŷ<sub>t+1</sub>…ŷ<sub>t+h−1</sub> as inputs. Baselines: naive <code>ŷ<sub>t+h</sub> = y<sub>t</sub></code>, seasonal naive <code>ŷ<sub>t+h</sub> = y<sub>t+h−7</sub></code> (for h ≤ 7). Backtest: for every origin in the last 42 days, forecast h = 1…14 and average MAE per horizon.</p>",
      notes: [
        "Fitting is O(nk² + k³); forecasting h steps is O(hk).",
        "Stationarity matters: a wandering level breaks a fixed AR recipe, which is why seasonal naive can stay competitive.",
        "Differencing (ARIMA), seasonal terms (SARIMA) and exponential smoothing (ETS) handle trends and seasons explicitly.",
        "Choose k by information criteria (AIC/BIC) or backtest error; inspect the PACF.",
        "Direct multi-horizon models (one model per h) avoid compounding errors at the cost of more models.",
      ],
      code: `import numpy as np
from statsmodels.tsa.ar_model import AutoReg

rng = np.random.default_rng(0)
n = 196
week = np.array([3, 1, 0, 0, 1, 4, 6])
level = np.cumsum(rng.normal(0, 0.3, n))
y = 20 + level + week[np.arange(n) % 7] + rng.normal(0, 1, n)

train_end, H = 154, 14
mae = {"AR(14)": [], "naive": [], "seasonal naive": []}
for origin in range(train_end, n - H):
    past = y[:origin]
    fc = AutoReg(past, lags=14).fit().predict(start=origin, end=origin + H - 1)
    truth = y[origin:origin + H]
    snaive = np.array([past[origin - 7 + (h % 7)] for h in range(H)])
    mae["AR(14)"].append(np.abs(fc - truth).mean())
    mae["naive"].append(np.abs(past[-1] - truth).mean())
    mae["seasonal naive"].append(np.abs(snaive - truth).mean())
print({k: round(float(np.mean(v)), 2) for k, v in mae.items()})`,
      read: [
        ["Hyndman and Athanasopoulos, Forecasting: Principles and Practice (3rd ed.)", "https://otexts.com/fpp3/"],
        ["statsmodels: AutoReg", "https://www.statsmodels.org/stable/generated/statsmodels.tsa.ar_model.AutoReg.html"],
        ["Autoregressive model (Wikipedia)", "https://en.wikipedia.org/wiki/Autoregressive_model"],
      ],
    },
  },
  "time-anomaly": {
    mid: "A <b>rolling z-score</b> detector compares each reading with the mean and standard deviation of the previous w readings: <code>z = (x − μ)/σ</code>, alarm if <code>|z| &gt; threshold</code>. Raising the threshold gives fewer false alarms (<b>precision</b> up) but misses more problems (<b>recall</b> down); <b>F1</b> balances them. Because the baseline adapts, a slow <b>drift</b> can look normal.",
    pro: {
      math: "<p><code>μ<sub>t</sub> = (1/w) Σ<sub>j=1</sub><sup>w</sup> x<sub>t−j</sub></code>, <code>σ<sub>t</sub> = √((1/w) Σ<sub>j=1</sub><sup>w</sup>(x<sub>t−j</sub> − μ<sub>t</sub>)²)</code> (the current point is excluded, so no peeking), <code>z<sub>t</sub> = (x<sub>t</sub> − μ<sub>t</sub>)/σ<sub>t</sub></code>.</p><p>Precision = true alarms / all alarms; recall = events with at least one alarm / all events (13 here: 8 big spikes, 4 subtle, 1 drift); <code>F1 = 2PR/(P + R)</code>. Under Gaussian noise the false-alarm rate is <code>2(1 − Φ(k))</code>: ≈0.3% for k = 3, ≈5% for k = 2.</p>",
      notes: [
        "Rolling sums of x and x² give O(1) updates per reading (watch numerical stability; Welford's method is safer).",
        "Spikes inside the window inflate σ and mask later anomalies; robust baselines (median and MAD) resist this.",
        "Seasonal data needs seasonal baselines (compare with the same hour last week).",
        "Labels are rare in practice, so thresholds are often tuned to a tolerable alarm rate rather than F1.",
        "Learned detectors: isolation forests, one-class SVMs, autoencoder reconstruction error, forecasting residuals.",
      ],
      code: `import numpy as np
import pandas as pd

rng = np.random.default_rng(0)
x = pd.Series(rng.normal(0, 1, 1000))
events = rng.choice(np.arange(60, 1000), 12, replace=False)
x[events[:8]] += 7; x[events[8:]] += 3.5                     # big and subtle spikes

w = 50
mu = x.shift(1).rolling(w).mean()
sd = x.shift(1).rolling(w).std(ddof=0)
z = (x - mu) / sd

for k in (2, 3, 4):
    alarms = set(np.where(z.abs() > k)[0])
    tp = len(alarms & set(events))
    p, r = tp / max(len(alarms), 1), tp / len(events)
    f1 = 2 * p * r / (p + r) if p + r else 0
    print(f"threshold {k}: precision {p:.2f} recall {r:.2f} F1 {f1:.2f}")`,
      read: [
        ["Anomaly detection (Wikipedia)", "https://en.wikipedia.org/wiki/Anomaly_detection"],
        ["scikit-learn: Novelty and Outlier Detection", "https://scikit-learn.org/stable/modules/outlier_detection.html"],
        ["Precision and recall (Wikipedia)", "https://en.wikipedia.org/wiki/Precision_and_recall"],
      ],
    },
  },
});
