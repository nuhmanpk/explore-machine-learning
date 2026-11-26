// Shared bits for the Live AI Lab camera lessons (live-scavenger, live-depth).
// Needs ../js/common.js (ML) and js/vlm-shared.js (VLM.lib, VLM.tracker) loaded first.
//
//   LiveVision.camera(video, opts)      -> { start(), stop(), flip(), active(), facing(), mirrored() }
//   LiveVision.camErrorText(err)        -> kid-friendly reason the camera did not start
//   LiveVision.loadPipeline(task, id, o) -> Promise<{ pipe, device, dtype }> (WebGPU first, WASM fallback)
//   LiveVision.grab(src, canvas, w, h, mirror) -> draws a video/image into canvas with "cover" fit
//   LiveVision.Meter()                  -> { tick(ms), fps, ms } live speed meter (no DOM, node-testable)
(function (root) {
  // ---------- speed meter: exponential moving averages of latency and frame rate ----------
  function Meter(alpha = 0.2) {
    let last = 0;
    const m = {
      fps: 0,
      ms: 0,
      n: 0,
      tick(latencyMs, now) {
        const t = now == null ? Date.now() : now;
        m.ms = m.n ? m.ms + alpha * (latencyMs - m.ms) : latencyMs;
        if (last) {
          const dt = t - last;
          if (dt > 0) { const f = 1000 / dt; m.fps = m.n > 1 ? m.fps + alpha * (f - m.fps) : f; }
        }
        last = t;
        m.n++;
        return m;
      },
      reset() { last = 0; m.fps = 0; m.ms = 0; m.n = 0; },
    };
    return m;
  }

  // ---------- camera ----------
  function camErrorText(err) {
    const name = (err && err.name) || "";
    if (root.isSecureContext === false) return "Cameras only work on secure (https) pages. Open this lesson from the https site.";
    if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError")
      return "The camera was blocked. Click the camera or lock icon next to the web address, choose “Allow”, then press Start camera again. (Or use a photo instead.)";
    if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError")
      return "I couldn't find a camera on this device. You can use a photo instead.";
    if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError")
      return "Another app is using the camera right now. Close it (video calls too!) and try again.";
    if (name === "NoMediaDevices") return "This browser can't share a camera with web pages. Try Chrome, Edge, Firefox or Safari, or use a photo.";
    return "The camera didn't start. Try again, or use a photo instead.";
  }

  function camera(video, opts = {}) {
    let stream = null;
    let facing = opts.facing || "user";
    async function start() {
      if (stream) return { ok: true };
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const e = new Error("no media devices"); e.name = "NoMediaDevices";
        return { ok: false, msg: camErrorText(e), err: e };
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: opts.width || 640 }, height: { ideal: opts.height || 480 }, facingMode: facing },
          audio: false,
        });
      } catch (err) {
        stream = null;
        return { ok: false, msg: camErrorText(err), err };
      }
      video.srcObject = stream;
      video.muted = true;
      video.setAttribute("playsinline", "");
      await video.play().catch(() => {});
      // Wait for real frame size (some browsers report 0×0 for a moment).
      for (let i = 0; i < 40 && !video.videoWidth; i++) await new Promise((r) => setTimeout(r, 50));
      return { ok: true };
    }
    function stop() {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null;
      try { video.pause(); } catch (e) {}
      video.srcObject = null;
    }
    async function flip() {
      facing = facing === "user" ? "environment" : "user";
      if (!stream) return { ok: true };
      stop();
      return start();
    }
    // Always let go of the camera when the page goes away.
    root.addEventListener("pagehide", stop);
    return {
      start, stop, flip,
      active: () => !!stream,
      facing: () => facing,
      mirrored: () => facing === "user",
    };
  }

  // Draw a video / image / canvas into `canvas` (w×h pixels), cropping to fill ("cover").
  function grab(src, canvas, w, h, mirror) {
    const sw = src.videoWidth || src.naturalWidth || src.width;
    const sh = src.videoHeight || src.naturalHeight || src.height;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!sw || !sh) return ctx;
    const s = Math.max(w / sw, h / sh), dw = sw * s, dh = sh * s;
    ctx.save();
    if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    return ctx;
  }

  // ---------- model loading ----------
  // Tries WebGPU (fast, on the graphics chip) and falls back to WebAssembly (works everywhere).
  // o: { webgpuDtype, wasmDtype, needF16 (webgpu dtype needs shader-f16), onProgress(frac, bytes), onStage(msg), warm(pipe) }
  async function hasWebGPU(needF16) {
    try {
      if (!navigator.gpu) return false;
      const a = await navigator.gpu.requestAdapter();
      if (!a) return false;
      return needF16 ? a.features.has("shader-f16") : true;
    } catch (e) { return false; }
  }

  async function loadPipeline(task, model, o = {}) {
    const m = await VLM.lib();
    const track = VLM.tracker(o.onProgress);
    const tries = [];
    if (o.webgpuDtype && (await hasWebGPU(o.needF16))) tries.push({ device: "webgpu", dtype: o.webgpuDtype });
    tries.push({ device: "wasm", dtype: o.wasmDtype || "fp32" });
    let lastErr = null;
    for (const t of tries) {
      let pipe = null;
      try {
        if (o.onStage) o.onStage(t.device === "webgpu" ? "Loading onto your graphics chip (WebGPU)…" : "Loading (WebAssembly)…");
        pipe = await m.pipeline(task, model, { device: t.device, dtype: t.dtype, progress_callback: track });
        if (o.warm) { if (o.onStage) o.onStage("Warming up…"); await o.warm(pipe); }
        return { pipe, device: t.device, dtype: t.dtype, lib: m };
      } catch (err) {
        console.warn(`[live] ${t.device} failed`, err);
        lastErr = err;
        try { if (pipe && pipe.dispose) await pipe.dispose(); } catch (e) {}
      }
    }
    throw lastErr || new Error("could not load " + model);
  }

  const api = { Meter, camera, camErrorText, grab, loadPipeline, hasWebGPU };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LiveVision = api;
})(typeof window !== "undefined" ? window : globalThis);
