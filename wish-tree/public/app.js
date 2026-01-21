// public/app.js
const TALISMAN_LIMIT = 20;

const el = (id) => document.getElementById(id);
const talismansEl = el("talismans");
const treeCountEl = el("treeCount");
const branchesSvg = el("branches");

const wishModal = el("wishModal");
const listModal = el("listModal");
const createModal = el("createModal");
const adminModal = el("adminModal");

const w_actor = el("w_actor");
const w_text = el("w_text");
const w_from = el("w_from");
const w_date = el("w_date");

const openListBtn = el("openListBtn");
const openCreateBtn = el("openCreateBtn");
const openAdminBtn = el("openAdminBtn");

const nextRandomBtn = el("nextRandomBtn");

const wishListEl = el("wishList");
const refreshBtn = el("refreshBtn");
const searchInput = el("searchInput");
const sortSelect = el("sortSelect");

const sendWishBtn = el("sendWishBtn");
const sendStatus = el("sendStatus");
const inActor = el("inActor");
const inText = el("inText");
const inFrom = el("inFrom");

const adminTokenInput = el("adminToken");
const loadPendingBtn = el("loadPendingBtn");
const pendingList = el("pendingList");

// Portal + sound
const portal = el("portal");
const enterBtn = el("enterBtn");
const toggleSoundBtn = el("toggleSoundBtn");

let ambientOn = false;
let audioCtx = null;
let ambientNodes = null;

// ---- State
let wishes = []; // approved wishes
let currentWish = null;

// ---- Modal helpers
function openModal(modal) {
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
}
function closeModal(modal) {
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}
document.addEventListener("click", (e) => {
  const close = e.target?.dataset?.close;
  if (!close) return;
  const m = e.target.closest(".modal");
  if (m) closeModal(m);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    [wishModal, listModal, createModal, adminModal].forEach(closeModal);
  }
});

// Buttons
openListBtn.addEventListener("click", async () => {
  await loadWishes();
  renderList();
  openModal(listModal);
});
openCreateBtn.addEventListener("click", () => openModal(createModal));
openAdminBtn.addEventListener("click", () => openModal(adminModal));
refreshBtn.addEventListener("click", async () => {
  await loadWishes();
  renderTree();
  renderList();
});

nextRandomBtn.addEventListener("click", () => {
  if (!wishes.length) return;
  const w = wishes[Math.floor(Math.random() * wishes.length)];
  showWish(w);
});

// Portal enter
enterBtn.addEventListener("click", async () => {
  portal.classList.add("hide");
  // 첫 터치/клик — идеально для запуска аудио
  if (ambientOn) {
    try { await ensureAmbient(); } catch {}
  }
});
toggleSoundBtn.addEventListener("click", async () => {
  ambientOn = !ambientOn;
  toggleSoundBtn.textContent = `Звук: ${ambientOn ? "вкл" : "выкл"}`;
  if (ambientOn) {
    try { await ensureAmbient(); } catch {}
  } else {
    stopAmbient();
  }
});

// ---- API
async function loadWishes() {
  const res = await fetch(`/api/wishes?limit=500&offset=0`);
  const data = await res.json();
  wishes = Array.isArray(data.items) ? data.items : [];
  return wishes;
}

async function submitWish(payload) {
  const res = await fetch(`/api/wishes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Ошибка отправки");
  return data;
}

async function loadPending(adminToken) {
  const res = await fetch(`/api/admin/pending`, {
    headers: { "x-admin-token": adminToken },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Ошибка загрузки pending");
  return data.items || [];
}

async function approveWish(id, adminToken) {
  const res = await fetch(`/api/admin/approve/${id}`, {
    method: "POST",
    headers: { "x-admin-token": adminToken },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Ошибка approve");
  return data;
}

async function rejectWish(id, adminToken) {
  const res = await fetch(`/api/admin/reject/${id}`, {
    method: "POST",
    headers: { "x-admin-token": adminToken },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Ошибка reject");
  return data;
}

// ---- UI: Wish display
function formatDate(s) {
  try {
    const d = new Date(s + "Z");
    return d.toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return s;
  }
}

function showWish(w) {
  currentWish = w;
  w_actor.textContent = w.actor_to;
  w_text.textContent = w.wish_text;
  w_from.textContent = w.from_name;
  w_date.textContent = formatDate(w.approved_at || w.created_at);

  // scroll glyph
  const scrollGlyph = el("scrollGlyph");
  if (scrollGlyph) scrollGlyph.textContent = makeGlyph(w.id);

  // little extra: tiny chime (optional)
  if (ambientOn) playChime();

  openModal(wishModal);
}

function makeGlyph(seed) {
  const runes = ["ᚠ","ᚢ","ᚦ","ᚨ","ᚱ","ᚲ","ᛃ","ᛇ","ᛈ","ᛉ","ᛋ","ᛏ","ᛗ","ᛚ","ᛜ"];
  const a = runes[(seed * 3) % runes.length];
  const b = runes[(seed * 7 + 2) % runes.length];
  return `${a}${b} T-${String(seed).padStart(3,"0")}`;
}

// ---- “Branches” layout (adaptive)
// We generate a handful of branch curves, then place talismans along them.
const BRANCHES = [
  // each branch is: [x0,y0, cx1,cy1, cx2,cy2, x1,y1] in viewBox 0..100
  [50,58, 44,48, 34,40, 24,34],
  [50,60, 56,48, 68,40, 78,34],
  [50,52, 45,44, 38,36, 32,30],
  [50,52, 56,44, 64,36, 70,30],
  [50,44, 48,38, 44,30, 40,24],
  [50,44, 52,38, 58,30, 62,24],
  [50,64, 40,58, 32,52, 26,48],
  [50,66, 60,58, 68,52, 74,48],
];

// Draw branches into SVG (glow + stroke)
function drawBranches() {
  if (!branchesSvg) return;
  branchesSvg.innerHTML = "";

  for (const b of BRANCHES) {
    const d = `M ${b[0]} ${b[1]} C ${b[2]} ${b[3]}, ${b[4]} ${b[5]}, ${b[6]} ${b[7]}`;

    const glow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    glow.setAttribute("d", d);
    glow.setAttribute("class", "branchGlow");

    const stroke = document.createElementNS("http://www.w3.org/2000/svg", "path");
    stroke.setAttribute("d", d);
    stroke.setAttribute("class", "branchStroke");

    branchesSvg.appendChild(glow);
    branchesSvg.appendChild(stroke);
  }
}

// Evaluate cubic Bézier at t
function bezierPoint(b, t) {
  const [x0,y0, cx1,cy1, cx2,cy2, x1,y1] = b;
  const u = 1 - t;
  const tt = t*t, uu = u*u;
  const uuu = uu*u, ttt = tt*t;

  const x = uuu*x0 + 3*uu*t*cx1 + 3*u*tt*cx2 + ttt*x1;
  const y = uuu*y0 + 3*uu*t*cy1 + 3*u*tt*cy2 + ttt*y1;
  return [x,y];
}

// Get point + simple normal offset for natural spacing
function bezierTangent(b, t) {
  const [x0,y0, cx1,cy1, cx2,cy2, x1,y1] = b;
  // derivative:
  const dx =
    3*(1-t)*(1-t)*(cx1 - x0) +
    6*(1-t)*t*(cx2 - cx1) +
    3*t*t*(x1 - cx2);
  const dy =
    3*(1-t)*(1-t)*(cy1 - y0) +
    6*(1-t)*t*(cy2 - cy1) +
    3*t*t*(y1 - cy2);
  return [dx,dy];
}

// ---- Tree render (talismans placed along branches)
function renderTree() {
  drawBranches();

  const treeTalismans = wishes.slice(0, TALISMAN_LIMIT);
  treeCountEl.textContent = String(treeTalismans.length);
  talismansEl.innerHTML = "";

  if (treeTalismans.length === 0) {
    // “ghost” hooks: place 6 placeholders along mid branches
    for (let i = 0; i < 6; i++) {
      const b = BRANCHES[i % BRANCHES.length];
      const t = 0.55 + (i*0.05);
      const [x,y] = bezierPoint(b, t);
      addTalisman({ id: 0, actor_to:"", wish_text:"", from_name:"" }, x, y, true);
    }
    return;
  }

  // distribute talismans across branches
  let idx = 0;
  const perBranch = Math.ceil(treeTalismans.length / BRANCHES.length);

  for (let bi = 0; bi < BRANCHES.length && idx < treeTalismans.length; bi++) {
    const b = BRANCHES[bi];

    for (let k = 0; k < perBranch && idx < treeTalismans.length; k++) {
      const w = treeTalismans[idx++];

      // t range per branch: avoid trunk area by starting at 0.25
      const t = 0.28 + (k + 1) * (0.62 / (perBranch + 1));

      let [x,y] = bezierPoint(b, t);

      // offset a little perpendicular for organic look
      const [dx,dy] = bezierTangent(b, t);
      const len = Math.hypot(dx,dy) || 1;
      const nx = (-dy/len);
      const ny = (dx/len);

      const wiggle = ((w.id % 7) - 3) * 0.35; // deterministic tiny randomness
      x += nx * wiggle;
      y += ny * wiggle;

      addTalisman(w, x, y, false);
    }
  }
}

function addTalisman(w, xPercent, yPercent, isGhost) {
  const div = document.createElement("div");
  div.className = "talisman";
  div.style.left = `${xPercent}%`;
  div.style.top = `${yPercent}%`;

  // subtle float with per-item timing
  const t = 3.6 + ((w.id || 1) % 5) * 0.35;
  const d = ((w.id || 1) % 12) * 0.08;
  div.style.animation = `floaty ${t}s ease-in-out ${d}s infinite`;

  div.innerHTML = `
    <div class="notePaper">
      <div class="noteGlyph">${isGhost ? "..." : makeGlyph(w.id)}</div>
    </div>
  `;

  if (isGhost) {
    div.style.opacity = ".45";
    div.addEventListener("click", () => openModal(createModal));
  } else {
    div.addEventListener("click", () => showWish(w));
  }
  talismansEl.appendChild(div);
}

// add keyframes dynamically (for float)
const style = document.createElement("style");
style.textContent = `
@keyframes floaty {
  0%,100%{ transform: translate(-50%, -50%) rotate(-1deg); }
  50%{ transform: translate(-50%, -54%) rotate(1deg); }
}`;
document.head.appendChild(style);

// ---- List render
function renderList() {
  const q = (searchInput.value || "").trim().toLowerCase();
  const sort = sortSelect.value;

  let items = [...wishes];

  if (q) {
    items = items.filter(w =>
      (w.actor_to || "").toLowerCase().includes(q) ||
      (w.wish_text || "").toLowerCase().includes(q) ||
      (w.from_name || "").toLowerCase().includes(q)
    );
  }

  items.sort((a,b) => {
    const da = new Date((a.approved_at || a.created_at) + "Z").getTime();
    const db = new Date((b.approved_at || b.created_at) + "Z").getTime();
    return sort === "old" ? da - db : db - da;
  });

  wishListEl.innerHTML = "";

  for (const w of items) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="meta">
        <div class="to">${escapeHtml(w.actor_to)}</div>
        <div class="from">от ${escapeHtml(w.from_name)} · ${escapeHtml(formatDate(w.approved_at || w.created_at))}</div>
      </div>
      <div class="preview">${escapeHtml(w.wish_text)}</div>
      <div class="badge">${makeGlyph(w.id)}</div>
    `;
    div.addEventListener("click", () => showWish(w));
    wishListEl.appendChild(div);
  }

  if (!items.length) {
    const empty = document.createElement("div");
    empty.style.padding = "14px";
    empty.style.color = "rgba(169,199,255,.92)";
    empty.textContent = "Пока нет одобренных пожеланий — можешь оставить первое 🙂";
    wishListEl.appendChild(empty);
  }
}

searchInput.addEventListener("input", renderList);
sortSelect.addEventListener("change", renderList);

// ---- Create wish
sendWishBtn.addEventListener("click", async () => {
  sendStatus.textContent = "";
  const payload = {
    actor_to: inActor.value,
    wish_text: inText.value,
    from_name: inFrom.value,
  };

  try {
    sendWishBtn.disabled = true;
    sendStatus.textContent = "Отправляю на проверку…";
    await submitWish(payload);

    sendStatus.textContent = "✅ Отправлено! После одобрения появится на сайте.";
    inActor.value = "";
    inText.value = "";
    inFrom.value = "";
  } catch (e) {
    sendStatus.textContent = "❌ " + (e?.message || "Ошибка");
  } finally {
    sendWishBtn.disabled = false;
  }
});

// ---- Admin
loadPendingBtn.addEventListener("click", async () => {
  const token = adminTokenInput.value.trim();
  if (!token) {
    pendingList.innerHTML = `<div style="padding:14px;color:rgba(169,199,255,.92)">Вставь ADMIN_TOKEN (пароль владельца).</div>`;
    return;
  }

  try {
    pendingList.innerHTML = `<div style="padding:14px;color:rgba(169,199,255,.92)">Загружаю…</div>`;
    const items = await loadPending(token);
    renderPending(items, token);
  } catch (e) {
    pendingList.innerHTML = `<div style="padding:14px;color:#ffb7c8">❌ ${escapeHtml(e?.message || "Ошибка")}</div>`;
  }
});

function renderPending(items, token) {
  pendingList.innerHTML = "";

  if (!items.length) {
    pendingList.innerHTML = `<div style="padding:14px;color:rgba(169,199,255,.92)">Нет pending — всё чисто ✨</div>`;
    return;
  }

  for (const w of items) {
    const card = document.createElement("div");
    card.className = "pCard";
    card.innerHTML = `
      <div class="pTop">
        <div>
          <div class="t">${escapeHtml(w.actor_to)} <span style="opacity:.7;font-weight:700">· ${makeGlyph(w.id)}</span></div>
          <div class="d">от ${escapeHtml(w.from_name)} · ${escapeHtml(formatDate(w.created_at))}</div>
        </div>
      </div>
      <div class="pText">${escapeHtml(w.wish_text)}</div>
      <div class="pActions">
        <button class="btn" data-a="approve">Одобрить</button>
        <button class="btn ghost" data-a="reject">Отклонить</button>
        <button class="btn ghost" data-a="preview">Предпросмотр</button>
      </div>
    `;

    card.querySelector('[data-a="approve"]').addEventListener("click", async () => {
      try {
        await approveWish(w.id, token);
        card.remove();
        await loadWishes(); renderTree();
      } catch(e){ alert(e?.message || "Ошибка approve"); }
    });

    card.querySelector('[data-a="reject"]').addEventListener("click", async () => {
      try {
        await rejectWish(w.id, token);
        card.remove();
      } catch(e){ alert(e?.message || "Ошибка reject"); }
    });

    card.querySelector('[data-a="preview"]').addEventListener("click", () => {
      showWish({ ...w, approved_at: w.created_at });
    });

    pendingList.appendChild(card);
  }
}

// ---- Parallax
const stage = el("stage");
const tree = el("tree");
stage.addEventListener("mousemove", (e) => {
  const r = tree.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width - 0.5;
  const py = (e.clientY - r.top) / r.height - 0.5;
  tree.style.transform = `translateZ(0) rotateX(${(-py*2).toFixed(2)}deg) rotateY(${(px*2).toFixed(2)}deg)`;
});
stage.addEventListener("mouseleave", () => {
  tree.style.transform = `translateZ(0) rotateX(0deg) rotateY(0deg)`;
});

// ---- FX canvas: particles + mist
const canvas = document.getElementById("fx");
const ctx = canvas.getContext("2d");
let W, H, DPR;
let particles = [];
let mist = [];
let starFlashes = [];
let lastFlashAt = 0;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.width = Math.floor(window.innerWidth * DPR);
  H = canvas.height = Math.floor(window.innerHeight * DPR);
  canvas.style.width = window.innerWidth + "px";
  canvas.style.height = window.innerHeight + "px";

  particles = Array.from({ length: Math.floor((window.innerWidth * window.innerHeight) / 30000) + 60 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: (Math.random() * 1.8 + 0.6) * DPR,
    vx: (Math.random() * 0.25 + 0.05) * DPR,
    vy: (Math.random() * 0.2 + 0.03) * DPR,
    a: Math.random() * 0.35 + 0.10
  }));

  mist = Array.from({ length: 6 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: (Math.random() * 260 + 200) * DPR,
    vx: (Math.random() * 0.10 + 0.03) * DPR,
    vy: (Math.random() * 0.06 + 0.02) * DPR,
    a: Math.random() * 0.07 + 0.04
  }));

   starFlashes = Array.from({ length: 18 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: (Math.random() * 2.4 + 1.2) * DPR,
    life: 0, // 0 = спит
    max: 0, // длительность
    intensity: 0, // яркость
  }));
}
window.addEventListener("resize", resize);
resize();

function draw() {
  ctx.clearRect(0,0,W,H);

  // mist
  for (const m of mist) {
    m.x += m.vx; m.y += m.vy;
    if (m.x - m.r > W) m.x = -m.r;
    if (m.y - m.r > H) m.y = -m.r;

    const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
    g.addColorStop(0, `rgba(104,225,255,${m.a})`);
    g.addColorStop(0.45, `rgba(42,107,255,${m.a*0.65})`);
    g.addColorStop(1, `rgba(0,0,0,0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI*2);
    ctx.fill();
  }

  // particles
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy;
    if (p.x > W) p.x = -5;
    if (p.y > H) p.y = -5;

    ctx.globalAlpha = p.a;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
    ctx.fillStyle = "rgba(234,243,255,1)";
    ctx.fill();
  }
  ctx.globalAlpha = 1;
// --- rare star flashes (редкие вспышки)
  // средняя частота: 1 вспышка примерно раз в 3–7 секунд
  const now = performance.now();
  const cooldown = 2800 + Math.random() * 4200;

  if (now - lastFlashAt > cooldown) {
    lastFlashAt = now;

    // выбираем 1-2 вспышки
    const count = Math.random() < 0.28 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const s = starFlashes[Math.floor(Math.random() * starFlashes.length)];
      s.x = Math.random() * W;
      s.y = Math.random() * H * 0.65; // чаще сверху, как “небо”
      s.r = (Math.random() * 2.8 + 1.1) * DPR;
      s.life = 0;
      s.max = 180 + Math.random() * 260; // 0.18–0.44 сек
      s.intensity = 0.45 + Math.random() * 0.55;
    }
  }

  for (const s of starFlashes) {
    if (s.max <= 0) continue;

    s.life += 16.67; // приблизительно кадр
    const t = Math.min(s.life / s.max, 1);

    // быстро вспыхивает и быстро гаснет (колокол)
    const bell = Math.sin(Math.PI * t);
    const a = s.intensity * bell;

    if (a > 0.001) {
      // 1) точка
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(234,243,255,1)";
      ctx.fill();

      // 2) крестообразный блеск
      ctx.globalAlpha = a * 0.65;
      ctx.lineWidth = 1 * DPR;
      ctx.strokeStyle = "rgba(104,225,255,1)";
      ctx.beginPath();
      ctx.moveTo(s.x - s.r * 3.6, s.y);
      ctx.lineTo(s.x + s.r * 3.6, s.y);
      ctx.moveTo(s.x, s.y - s.r * 3.6);
      ctx.lineTo(s.x, s.y + s.r * 3.6);
      ctx.stroke();

      // 3) лёгкий ореол
      ctx.globalAlpha = a * 0.25;
      const g2 = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 14);
      g2.addColorStop(0, "rgba(104,225,255,1)");
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // конец вспышки
    if (t >= 1) {
      s.max = 0;
      s.life = 0;
    }
  }
  ctx.globalAlpha = 1;

  requestAnimationFrame(draw);
}
draw();

// ---- Ambient sound (WebAudio, no external files)
async function ensureAmbient() {
  if (audioCtx) return;

  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") await audioCtx.resume();

  const master = audioCtx.createGain();
  master.gain.value = 0.18;
  master.connect(audioCtx.destination);

  // noise + lowpass for “wind”
  const noise = audioCtx.createBufferSource();
  const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
  noise.buffer = buffer;
  noise.loop = true;

  const lp = audioCtx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 520;

  const windGain = audioCtx.createGain();
  windGain.gain.value = 0.20;

  noise.connect(lp);
  lp.connect(windGain);
  windGain.connect(master);

  // soft drone (two sines)
  const osc1 = audioCtx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.value = 110;

  const osc2 = audioCtx.createOscillator();
  osc2.type = "sine";
  osc2.frequency.value = 220;

  const droneGain = audioCtx.createGain();
  droneGain.gain.value = 0.08;
  osc1.connect(droneGain);
  osc2.connect(droneGain);
  droneGain.connect(master);

  // gentle LFO to move filter
  const lfo = audioCtx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 0.06;

  const lfoGain = audioCtx.createGain();
  lfoGain.gain.value = 180;
  lfo.connect(lfoGain);
  lfoGain.connect(lp.frequency);

  // start
  noise.start();
  osc1.start();
  osc2.start();
  lfo.start();

  ambientNodes = { master, noise, lp, windGain, osc1, osc2, droneGain, lfo, lfoGain };
}

function stopAmbient() {
  if (!audioCtx || !ambientNodes) return;
  try {
    ambientNodes.master.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
    setTimeout(() => {
      try { ambientNodes.noise.stop(); } catch {}
      try { ambientNodes.osc1.stop(); } catch {}
      try { ambientNodes.osc2.stop(); } catch {}
      try { ambientNodes.lfo.stop(); } catch {}
      audioCtx.close();
      audioCtx = null;
      ambientNodes = null;
    }, 220);
  } catch {}
}

function playChime() {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;

  const o = audioCtx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(880, now);
  o.frequency.exponentialRampToValueAtTime(660, now + 0.18);

  const g = audioCtx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.07, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

  const bp = audioCtx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 900;
  bp.Q.value = 6;

  o.connect(bp);
  bp.connect(g);
  g.connect(audioCtx.destination);

  o.start(now);
  o.stop(now + 0.28);
}

// ---- Init
(async function init() {
  await loadWishes();
  renderTree();
})();

// ---- utils
function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

