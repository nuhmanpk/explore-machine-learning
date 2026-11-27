// certificate.html: three views, picked from the address.
//   #<payload>.<checksum>  -> draw that certificate (verify the checksum first)
//   ?claim=<kind>:<id>     -> check you finished it, ask for a name, make the link
//   (nothing)              -> "My certificates": everything finished on this device
(function () {
  const { icon, store, progress, toast, confetti } = ML;
  const app = document.getElementById("app");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const LVL = { beginner: "Beginner level", intermediate: "Intermediate level", advanced: "Advanced level" };
  const fmtDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  const dir = () => location.href.split(/[?#]/)[0].replace(/[^/]*$/, "");
  const shareUrl = (token) => `${dir()}certificate.html#${token}`;
  const verifyUrl = (token) => `${dir()}verify.html#${token}`;   // what the QR code opens
  const doneCount = (it) => it.ids.filter((id) => progress.isDone(id)).length;

  // ---- drawing ----
  // A plain, standard layout (like most online-course certificates): white page, dark text,
  // one brand colour, everything left-aligned, QR code to verify in the corner.
  const C_INK = "#111827", C_MUTED = "#6b7280", C_LINE = "#e5e7eb", C_BRAND = "#5b5fe0";
  const SANS = '"Helvetica Neue", Helvetica, Arial, system-ui, sans-serif';
  // Break text into at most maxLines lines that fit maxW, shrinking the font if needed.
  function fitLines(ctx, text, maxW, size, minSize, weight, maxLines) {
    for (let s = size; s >= minSize; s -= 2) {
      ctx.font = `${weight} ${s}px ${SANS}`;
      const words = text.split(/\s+/), lines = [];
      let cur = "";
      for (const w of words) {
        const t = cur ? cur + " " + w : w;
        if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
      }
      lines.push(cur);
      if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) return { size: s, lines };
    }
    ctx.font = `${weight} ${minSize}px ${SANS}`;
    return { size: minSize, lines: [text] };
  }
  function drawQR(ctx, x, y, size, text) {
    const q = window.QR && QR.make(text);
    if (!q) return false;
    const cell = size / q.size;
    ctx.fillStyle = C_INK;
    for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.get(c, r)) ctx.fillRect(Math.floor(x + c * cell), Math.floor(y + r * cell), Math.ceil(cell), Math.ceil(cell));
    return true;
  }

  async function drawCertificate(canvas, data, it, code, verified, url) {
    const W = 1600, H = 920, ctx = canvas.getContext("2d");
    canvas.width = W; canvas.height = H;
    const L = 130, R = W - 130;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = C_LINE; ctx.lineWidth = 2; ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.fillStyle = C_BRAND; ctx.fillRect(40, 40, W - 80, 10);
    ctx.textBaseline = "alphabetic";

    // logo (top left), certificate number + link (top right)
    ctx.fillStyle = C_BRAND; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(L, 100, 52, 52, 12) : ctx.rect(L, 100, 52, 52); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = `700 22px ${SANS}`; ctx.textAlign = "center"; ctx.fillText("ML", L + 26, 134);
    ctx.textAlign = "left"; ctx.fillStyle = C_INK; ctx.font = `700 28px ${SANS}`; ctx.fillText("Explore ML", L + 68, 135);
    ctx.textAlign = "right"; ctx.font = `400 19px ${SANS}`; ctx.fillStyle = C_MUTED;
    ctx.fillText(`Certificate no: ${verified ? code : "unverified"}`, R, 120);
    ctx.fillText("nuhmanpk.github.io/explore-machine-learning", R, 148);

    // what was completed
    ctx.textAlign = "left";
    ctx.fillStyle = C_MUTED; ctx.font = `700 20px ${SANS}`; ctx.fillText("CERTIFICATE OF COMPLETION", L, 232);
    const title = it ? it.title : "A section that is no longer available";
    const t = fitLines(ctx, title, R - L, 68, 44, 700, 2);
    ctx.fillStyle = C_INK; ctx.font = `700 ${t.size}px ${SANS}`;
    let y = 232 + t.size * 1.1;
    t.lines.forEach((ln, i) => ctx.fillText(ln, L, y + i * t.size * 1.12));
    y += (t.lines.length - 1) * t.size * 1.12 + 44;
    if (it) {
      ctx.fillStyle = C_MUTED; ctx.font = `400 24px ${SANS}`;
      ctx.fillText(data.kind === "a" ? `All ${CATALOG.length} chapters of the Explore ML course` : `${it.kicker} · Explore ML course`, L, y);
    }

    // who
    y += 76;
    ctx.fillStyle = C_MUTED; ctx.font = `400 22px ${SANS}`; ctx.fillText("Awarded to", L, y);
    const n = fitLines(ctx, data.name, R - L - 260, 66, 40, 700, 1);
    y += n.size + 8;
    ctx.fillStyle = C_INK; ctx.font = `700 ${n.size}px ${SANS}`; ctx.fillText(data.name, L, y);
    y += 30;
    ctx.strokeStyle = C_LINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R - 230, y); ctx.stroke();

    // facts in columns
    y += 44;
    const mins = it && it.minutes ? (it.minutes >= 90 ? `About ${Math.round(it.minutes / 60)} hours` : `About ${it.minutes} minutes`) : "";
    const facts = [["Date", fmtDate(data.date)], ...(it ? [["Lessons", String(it.ids.length)], ["Length", mins], ["Level", LVL[data.level].replace(" level", "")]] : [])].filter(([, v]) => v);
    const colW = (R - 230 - L) / 4;
    facts.forEach(([k, v], i) => {
      ctx.fillStyle = C_MUTED; ctx.font = `700 17px ${SANS}`; ctx.fillText(k.toUpperCase(), L + i * colW, y);
      ctx.fillStyle = C_INK; ctx.font = `400 25px ${SANS}`; ctx.fillText(v, L + i * colW, y + 36);
    });

    // what it covered
    if (it) {
      y += 96;
      const names = data.kind === "a" ? CATALOG.map((c) => c.name) : it.ids.map((id) => { const f = window.findDemo && findDemo(id); return f ? f.demo.name : null; }).filter(Boolean);
      ctx.fillStyle = C_MUTED; ctx.font = `700 17px ${SANS}`; ctx.fillText(data.kind === "a" ? "CHAPTERS COMPLETED" : "LESSONS COMPLETED", L, y);
      ctx.fillStyle = C_INK; ctx.font = `400 21px ${SANS}`;
      const maxW = R - 230 - L, lines = [];
      let cur = "", used = 0;
      for (let i = 0; i < names.length; i++) {
        const t2 = cur ? `${cur}  ·  ${names[i]}` : names[i];
        if (ctx.measureText(t2).width <= maxW) { cur = t2; used = i + 1; continue; }
        if (lines.length === 2) break;
        lines.push(cur); cur = names[i]; used = i + 1;
      }
      if (lines.length < 3 && cur) lines.push(cur);
      const left = names.length - used;
      if (left > 0) {
        const more = `  ·  and ${left} more`;
        let last = lines[lines.length - 1];
        while (last.includes("  ·  ") && ctx.measureText(last + more).width > maxW) { last = last.slice(0, last.lastIndexOf("  ·  ")); }
        const dropped = (lines[lines.length - 1].split("  ·  ").length - last.split("  ·  ").length);
        lines[lines.length - 1] = `${last}  ·  and ${left + dropped} more`;
      }
      lines.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, L, y + 34 + i * 32));
    }

    // QR (right, next to the name and facts)
    const qs = 170, qx = R - qs, qy = 470;
    if (url && drawQR(ctx, qx, qy, qs, url)) { ctx.textAlign = "center"; ctx.fillStyle = C_MUTED; ctx.font = `400 17px ${SANS}`; ctx.fillText("Scan to verify", qx + qs / 2, qy + qs + 30); }

    // footer note
    ctx.textAlign = "left"; ctx.fillStyle = C_MUTED; ctx.font = `400 16px ${SANS}`;
    ctx.fillText("This certificate shows the learner finished every lesson in this section on Explore ML. It is not an accredited qualification.", L, H - 72);
  }
  const fontsReady = () => (document.fonts && document.fonts.load ? Promise.all([document.fonts.load("700 40px Fredoka"), document.fonts.load("700 30px Nunito")]).catch(() => {}) : Promise.resolve());

  // ---- views ----
  async function showCertificate(token) {
    const r = CERT.decode(token);
    if (!r.data) {
      app.innerHTML = `<section class="hero"><h1>Hmm, this isn't a <span class="em">certificate</span></h1><p class="hero-sub">${esc(r.reason)}</p><a class="btn primary" href="certificate.html">${icon("trophy")} See my certificates</a></section>`;
      ML.hydrateIcons(app); return;
    }
    const d = r.data;
    if (d.kind === "p") await new Promise((res) => (window.PLANS ? res() : setTimeout(res, 0)));
    const it = CERT.item(d.kind, d.id);
    document.title = `${d.name}: ${it ? it.title : "Certificate"} · Explore ML`;
    const url = shareUrl(token);
    app.innerHTML = `<canvas class="cert-canvas" id="cv" role="img" aria-label="Certificate of completion: ${esc(d.name)} completed ${it ? esc(it.title) : "a section"} on ${esc(fmtDate(d.date))}."></canvas>
      <div class="cert-status ${r.ok ? "ok" : "bad"}" role="status">${icon(r.ok ? "check" : "x")}<span>${r.ok
        ? "Checksum matches: this link has not been changed since it was made."
        : esc(r.reason)}</span></div>
      <div class="cert-actions">
        <button class="btn primary" id="copy">${icon("check")} Copy link</button>
        <button class="btn" id="share" hidden>${icon("upload")} Share</button>
        <button class="btn" id="png">${icon("image")} Download picture</button>
        <button class="btn" id="print">${icon("book")} Print or save as PDF</button>
        <a class="btn ghost" href="index.html">${icon("play")} Start learning</a>
      </div>
      <div class="cert-link"><input type="text" readonly id="url" value="${esc(url)}" aria-label="Link to this certificate"></div>
      <p class="cert-note">The name is stored in the link after the <b>#</b>, so it is never sent to any server, and anyone with the link can see it. The checksum catches edits and typos, but there is no server to prove the learner really finished: it is a friendly certificate, not an official qualification.</p>`;
    ML.hydrateIcons(app);
    const cv = document.getElementById("cv");
    await fontsReady();
    await drawCertificate(cv, d, it, r.code, r.ok, verifyUrl(token));
    const urlEl = document.getElementById("url");
    urlEl.addEventListener("focus", () => urlEl.select());
    document.getElementById("copy").addEventListener("click", () => {
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast("Link copied. Paste it anywhere to share."), () => { urlEl.select(); toast("Press Ctrl+C (or Cmd+C) to copy."); });
    });
    if (navigator.share) {
      const sb = document.getElementById("share"); sb.hidden = false;
      sb.addEventListener("click", () => navigator.share({ title: "My Explore ML certificate", text: `${d.name} completed ${it ? it.title : "a section"} on Explore ML!`, url }).catch(() => {}));
    }
    document.getElementById("png").addEventListener("click", () => {
      cv.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `explore-ml-certificate-${(it ? it.title : "section").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    });
    document.getElementById("print").addEventListener("click", () => window.print());
    if (r.ok && sessionStorage.getItem("cert-fresh") === token) { try { sessionStorage.removeItem("cert-fresh"); } catch (e) {} confetti(90); }
  }

  function showClaim(kind, id) {
    const it = CERT.item(kind, id === "all" ? "" : id);
    if (!it) { app.innerHTML = `<section class="hero"><h1>That section <span class="em">isn't here</span></h1><a class="btn primary" href="certificate.html">${icon("trophy")} See my certificates</a></section>`; ML.hydrateIcons(app); return; }
    const done = doneCount(it), all = done === it.ids.length;
    const saved = (store.get("certs", {}) || {})[`${kind}:${id}`];
    if (!all) {
      const next = it.ids.find((x) => !progress.isDone(x));
      app.innerHTML = `<section class="hero"><span class="kicker">${icon("trophy")} ${esc(it.kicker)}</span><h1>Almost there!</h1>
        <p class="hero-sub">Finish every lesson in <b>${esc(it.title)}</b> to earn this certificate. Lessons you finish on this device count.</p>
        ${progress.bar(`Progress in ${it.title}`, done, it.ids.length)}
        <p><a class="btn primary" href="demos/${next}.html">${icon("play")} Carry on</a></p></section>`;
      ML.hydrateIcons(app); return;
    }
    app.innerHTML = `<section class="hero"><span class="kicker">${icon("trophy")} ${esc(it.kicker)}</span><h1>You did it! <span class="em">Get your certificate</span></h1>
      <p class="hero-sub">You finished all ${it.ids.length} lessons in <b>${esc(it.title)}</b>. Type the name you want on the certificate.</p></section>
      <form class="cert-form card" id="f">
        <label for="nm">Name on the certificate</label>
        <input type="text" id="nm" maxlength="40" autocomplete="name" placeholder="Your name" value="${esc(store.get("name", "") || "")}" required>
        <p class="cert-note">Use a first name or nickname if you like. The name goes into the link you share, so only type what you are happy for others to see.</p>
        <div class="btn-row"><button class="btn primary" type="submit">${icon("trophy")} Make my certificate</button>${saved ? `<a class="btn ghost" href="certificate.html#${esc(saved)}">View my last one</a>` : ""}</div>
      </form>`;
    ML.hydrateIcons(app);
    const nm = document.getElementById("nm"); nm.focus();
    document.getElementById("f").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = CERT.cleanName(nm.value);
      if (!name) { nm.focus(); return; }
      store.set("name", name);
      const token = CERT.encode({ name, kind, id: id === "all" ? "" : id, level: ML.level });
      const certs = store.get("certs", {}) || {}; certs[`${kind}:${id}`] = token; store.set("certs", certs);
      try { sessionStorage.setItem("cert-fresh", token); } catch (err) {}
      history.replaceState(null, "", `certificate.html#${token}`);
      showCertificate(token);
      window.scrollTo(0, 0);
    });
  }

  function showList() {
    const C = CATALOG, P = window.PLANS;
    const rows = [];
    const a = CERT.item("a", ""); rows.push(["a", "all", a]);
    C.forEach((t) => rows.push(["c", t.id, CERT.item("c", t.id)]));
    if (P) [...P.paths, ...P.roles].forEach((p) => rows.push(["p", p.id, CERT.item("p", p.id)]));
    const saved = store.get("certs", {}) || {};
    const earned = rows.filter(([, , it]) => it && doneCount(it) === it.ids.length);
    const inprog = rows.filter(([k, , it]) => it && k !== "a" && doneCount(it) > 0 && doneCount(it) < it.ids.length).sort((x, y) => doneCount(y[2]) / y[2].ids.length - doneCount(x[2]) / x[2].ids.length).slice(0, 4);
    const li = ([k, id, it]) => { const sv = saved[`${k}:${id}`]; const done = doneCount(it); const all = done === it.ids.length;
      return `<li><span><small>${esc(it.kicker)}</small><b>${esc(it.title)}</b>${all ? "" : `<small>${done} of ${it.ids.length} lessons done</small>`}</span>
        ${all ? `<a class="btn ${sv ? "" : "primary"} small" href="${sv ? "certificate.html#" + esc(sv) : CERT.claimUrl(k, id)}">${icon("trophy")} ${sv ? "View certificate" : "Get certificate"}</a>` : `<a class="btn ghost small" href="${CERT.claimUrl(k, id)}">See progress</a>`}</li>`; };
    app.innerHTML = `<section class="hero"><span class="kicker">${icon("trophy")} Certificates</span><h1>My <span class="em">certificates</span></h1>
      <p class="hero-sub">Finish a whole chapter, a learning path or the entire course and you can make a certificate with your name, plus a link to share it.</p></section>
      ${earned.length ? `<h2 class="section-title">${icon("check")} Ready to claim</h2><ul class="cert-list">${earned.map(li).join("")}</ul>` : `<div class="card"><p>No certificates yet. Finish every lesson in a chapter and it shows up here.</p><a class="btn primary" href="index.html#course">${icon("map")} Pick a chapter</a></div>`}
      ${inprog.length ? `<h2 class="section-title">${icon("flag")} Closest to done</h2><ul class="cert-list">${inprog.map(li).join("")}</ul>` : ""}`;
    ML.hydrateIcons(app);
  }

  // verify.html#<token>: what a QR scan opens. A clear valid / not valid answer, then the details.
  async function showVerify(token) {
    const r = CERT.decode(token), d = r.data;
    if (d && d.kind === "p") await new Promise((res) => (window.PLANS ? res() : setTimeout(res, 0)));
    const it = d ? CERT.item(d.kind, d.id) : null;
    const ok = r.ok && !!it;
    const why = !token ? "No certificate was given. Scan the QR code on a certificate, or open its link."
      : !r.ok ? r.reason
      : "The link is genuine, but the section it was awarded for no longer exists on the site.";
    document.title = `${ok ? "Valid" : "Not valid"}: certificate check · Explore ML`;
    const names = it ? (d.kind === "a" ? CATALOG.map((c) => c.name) : it.ids.map((id) => { const f = findDemo(id); return f ? f.demo.name : null; }).filter(Boolean)) : [];
    const mins = it && it.minutes ? (it.minutes >= 90 ? `About ${Math.round(it.minutes / 60)} hours` : `About ${it.minutes} minutes`) : "";
    const row = (k, v) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`;
    app.innerHTML = `<div class="vf">
      <div class="vf-status ${ok ? "ok" : "bad"}" role="status">
        <span class="vf-ic">${icon(ok ? "check" : "x")}</span>
        <div><h1>${ok ? "Valid certificate" : "Not a valid certificate"}</h1>
        <p>${ok ? `Issued by Explore ML to <b>${esc(d.name)}</b>. The details below match the certificate exactly.` : esc(why)}</p></div>
      </div>
      ${d && !ok ? `<p class="vf-claim">${icon("x")} What this link claims. <b>None of it is confirmed.</b></p>` : ""}
      ${d ? `<table class="vf-table${ok ? "" : " untrusted"}"><tbody>
        ${row("Awarded to", esc(d.name))}
        ${row("For completing", it ? `${esc(it.title)}<small>${esc(it.kicker)} · Explore ML course</small>` : "Unknown section")}
        ${row("Date issued", esc(fmtDate(d.date)))}
        ${it ? row("Course work", `${it.ids.length} lesson${it.ids.length === 1 ? "" : "s"}${mins ? `<small>${mins} of hands-on lessons</small>` : ""}`) : ""}
        ${row("Level", esc(LVL[d.level]))}
        ${row("Certificate no", r.ok ? esc(r.code) : `<span style="color:var(--bad)">Does not match</span>`)}
        ${names.length ? row(d.kind === "a" ? "Chapters covered" : "Lessons covered", `<ul class="vf-lessons">${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`) : ""}
      </tbody></table>` : ""}
      <div class="cert-actions">
        ${ok ? `<a class="btn primary" href="certificate.html#${esc(token)}">${icon("trophy")} View the certificate</a>` : ""}
        <a class="btn ${ok ? "" : "primary"}" href="index.html">${icon("play")} Learn ML for free</a>
      </div>
      <p class="cert-note"><b>What "valid" means:</b> the certificate's details have not been changed since Explore ML made it. Explore ML has no accounts or servers, so it cannot confirm who did the lessons. It is a friendly certificate, not an accredited qualification.</p>
    </div>`;
    ML.hydrateIcons(app);
  }

  function route() {
    if (document.body.dataset.page === "verify") return showVerify(location.hash.slice(1));
    const hash = location.hash.slice(1), q = new URLSearchParams(location.search).get("claim");
    if (hash && hash.includes(".")) return showCertificate(hash);
    if (q) { const [k, id] = q.split(":"); return showClaim(k, id || ""); }
    showList();
  }
  window.addEventListener("hashchange", route);
  route();
})();
