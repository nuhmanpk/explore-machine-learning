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
  const base = () => location.href.split(/[?#]/)[0];
  const shareUrl = (token) => `${base()}#${token}`;
  const doneCount = (it) => it.ids.filter((id) => progress.isDone(id)).length;

  // ---- drawing ----
  function wrapFit(ctx, text, maxW, size, weight, family) {
    let s = size;
    ctx.font = `${weight} ${s}px ${family}`;
    while (ctx.measureText(text).width > maxW && s > 28) { s -= 2; ctx.font = `${weight} ${s}px ${family}`; }
    return s;
  }
  function drawCertificate(canvas, data, it, code, verified) {
    const W = 1600, H = 1130, ctx = canvas.getContext("2d");
    canvas.width = W; canvas.height = H;
    const col = it ? it.color : "#5b5fe0", head = "Fredoka, Nunito, sans-serif", body = "Nunito, system-ui, sans-serif";
    ctx.fillStyle = "#fffaf0"; ctx.fillRect(0, 0, W, H);
    // soft colour blobs in the corners
    for (const [x, y, r] of [[0, 0, 360], [W, H, 360], [W, 0, 200], [0, H, 200]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col + "55"); g.addColorStop(1, col + "00");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.strokeStyle = col; ctx.lineWidth = 14; ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.lineWidth = 3; ctx.strokeRect(66, 66, W - 132, H - 132);
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    // brand
    ctx.fillStyle = "#1d2030"; ctx.font = `700 40px ${head}`; ctx.fillText("Explore ML", W / 2, 170);
    ctx.fillStyle = col; ctx.font = `700 78px ${head}`; ctx.fillText("Certificate of Completion", W / 2, 285);
    ctx.fillStyle = "#6b6f85"; ctx.font = `600 34px ${body}`; ctx.fillText("This certifies that", W / 2, 375);
    // name
    ctx.fillStyle = "#1d2030";
    const ns = wrapFit(ctx, data.name, W - 340, 124, 700, head);
    ctx.font = `700 ${ns}px ${head}`; ctx.fillText(data.name, W / 2, 520);
    ctx.strokeStyle = col + "99"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(W / 2 - 440, 552); ctx.lineTo(W / 2 + 440, 552); ctx.stroke();
    // what
    ctx.fillStyle = "#6b6f85"; ctx.font = `600 34px ${body}`;
    ctx.fillText(it ? "has completed" : "has completed a section that is no longer available", W / 2, 625);
    if (it) {
      ctx.fillStyle = col; ctx.font = `700 30px ${body}`; ctx.fillText(it.kicker.toUpperCase(), W / 2, 690);
      ctx.fillStyle = "#1d2030";
      const ts = wrapFit(ctx, it.title, W - 300, 80, 700, head);
      ctx.font = `700 ${ts}px ${head}`; ctx.fillText(it.title, W / 2, 780);
      ctx.fillStyle = "#6b6f85"; ctx.font = `700 32px ${body}`;
      ctx.fillText(`${it.ids.length} hands-on lesson${it.ids.length === 1 ? "" : "s"}  ·  ${LVL[data.level]}`, W / 2, 845);
    }
    // footer
    ctx.fillStyle = "#1d2030"; ctx.font = `700 32px ${body}`; ctx.fillText(fmtDate(data.date), W / 2 - 330, 965);
    ctx.fillStyle = "#6b6f85"; ctx.font = `600 24px ${body}`; ctx.fillText("Date", W / 2 - 330, 1000);
    ctx.fillStyle = "#1d2030"; ctx.font = `700 32px ${body}`; ctx.fillText(verified ? code : "unverified", W / 2 + 330, 965);
    ctx.fillStyle = "#6b6f85"; ctx.font = `600 24px ${body}`; ctx.fillText("Certificate ID", W / 2 + 330, 1000);
    // seal
    ctx.beginPath(); ctx.arc(W / 2, 950, 62, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = "#fffaf0"; ctx.beginPath(); ctx.arc(W / 2, 950, 50, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fffaf0"; ctx.font = `700 54px ${head}`; ctx.fillText("ML", W / 2, 970);
    ctx.fillStyle = "#9094a8"; ctx.font = `600 22px ${body}`;
    ctx.fillText("nuhmanpk.github.io/explore-machine-learning", W / 2, 1040);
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
    drawCertificate(cv, d, it, r.code, r.ok);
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

  function route() {
    const hash = location.hash.slice(1), q = new URLSearchParams(location.search).get("claim");
    if (hash && hash.includes(".")) return showCertificate(hash);
    if (q) { const [k, id] = q.split(":"); return showClaim(k, id || ""); }
    showList();
  }
  window.addEventListener("hashchange", route);
  route();
})();
