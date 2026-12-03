/* Movie Night - White Christmas living room: the three of us on the sofa, a white flocked tree with
 * gold ornaments, a white fireplace with stockings, snow outside the window, gold fairy lights.
 * Drawn as one SVG (1600 x 1000, sofa in the middle so phones still see us).
 *   Art.xmasRoom()  -> '<svg ...>'
 */
'use strict';
(function () {
  if (!window.Art) return;
  // Same pattern every time (a seeded random), so the room doesn't rearrange itself.
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const f = (n) => n.toFixed(1);

  const DEFS = `<defs>
    <linearGradient id="xrWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf6ee"/><stop offset="1" stop-color="#efe4d4"/></linearGradient>
    <linearGradient id="xrNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f2742"/><stop offset=".7" stop-color="#3a4668"/><stop offset="1" stop-color="#5b6789"/></linearGradient>
    <linearGradient id="xrFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4d5c0"/><stop offset="1" stop-color="#d6c3a8"/></linearGradient>
    <radialGradient id="xrRug" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fffdf8"/><stop offset=".8" stop-color="#f3ebdf"/><stop offset="1" stop-color="#e6dac8"/></radialGradient>
    <linearGradient id="xrSofa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf7f0"/><stop offset="1" stop-color="#e3d7c5"/></linearGradient>
    <linearGradient id="xrFlock" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f6f7f9"/><stop offset="1" stop-color="#d9dfe7"/></linearGradient>
    <linearGradient id="xrFlockShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcc6d3" stop-opacity="0"/><stop offset="1" stop-color="#94a0b1" stop-opacity=".8"/></linearGradient>
    <radialGradient id="xrGold" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff6d6"/><stop offset=".35" stop-color="#e8c36a"/><stop offset=".8" stop-color="#b8862f"/><stop offset="1" stop-color="#8a5f1c"/></radialGradient>
    <radialGradient id="xrChamp" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fffaf0"/><stop offset=".4" stop-color="#ecd9b4"/><stop offset="1" stop-color="#b99a6a"/></radialGradient>
    <radialGradient id="xrPearl" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#f4f1ee"/><stop offset="1" stop-color="#cfc8c4"/></radialGradient>
    <radialGradient id="xrSilver" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#d9dde3"/><stop offset="1" stop-color="#8f98a4"/></radialGradient>
    <radialGradient id="xrBlush" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff4f2"/><stop offset=".45" stop-color="#f0c9c4"/><stop offset="1" stop-color="#b98a86"/></radialGradient>
    <radialGradient id="xrGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff3c9" stop-opacity=".95"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".45"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
    <radialGradient id="xrFire" cx=".5" cy=".9" r=".9"><stop offset="0" stop-color="#fff2b8"/><stop offset=".3" stop-color="#ffc35a"/><stop offset=".65" stop-color="#ef7b2a"/><stop offset="1" stop-color="#c0461d" stop-opacity="0"/></radialGradient>
    <radialGradient id="xrFireLight" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>
    <linearGradient id="xrStar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1c4"/><stop offset=".5" stop-color="#e6bd5c"/><stop offset="1" stop-color="#a8781f"/></linearGradient>
    <linearGradient id="xrRibbon" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9a24f"/><stop offset=".5" stop-color="#f1dc9c"/><stop offset="1" stop-color="#b8892f"/></linearGradient>
    <linearGradient id="xrCurtain" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".5" stop-color="#f4eee6" stop-opacity=".9"/><stop offset="1" stop-color="#ffffff" stop-opacity=".95"/></linearGradient>
    <linearGradient id="xrVeil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf6ee" stop-opacity=".45"/><stop offset=".45" stop-color="#fbf6ee" stop-opacity=".12"/><stop offset="1" stop-color="#fbf6ee" stop-opacity="0"/></linearGradient>
    <filter id="xrShadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#7a6248" flood-opacity=".25"/></filter>
    <filter id="xrBlur"><feGaussianBlur stdDeviation="3"/></filter>
  </defs>`;
  const ORN = ['xrGold', 'xrGold', 'xrGold', 'xrChamp', 'xrPearl', 'xrPearl', 'xrSilver', 'xrBlush'];

  function star(cx, cy, s, fill = 'url(#xrStar)') {
    const p = [];
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? s * 0.45 : s; p.push(`${f(cx + r * Math.cos(a))},${f(cy + r * Math.sin(a))}`); }
    return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 2.4)}" fill="url(#xrGlow)"/><polygon points="${p.join(' ')}" fill="${fill}" stroke="#fff6d8" stroke-width="${f(s * 0.06)}" stroke-linejoin="round"/>`;
  }
  function bauble(x, y, r, kind) {
    return `<line x1="${f(x)}" y1="${f(y - r * 1.8)}" x2="${f(x)}" y2="${f(y - r)}" stroke="#c9a24f" stroke-width="1.2" opacity=".7"/>
      <rect x="${f(x - r * 0.28)}" y="${f(y - r * 1.18)}" width="${f(r * 0.56)}" height="${f(r * 0.3)}" rx="1.5" fill="#d8b866"/>
      <circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${kind})"/>
      <ellipse cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.38)}" rx="${f(r * 0.28)}" ry="${f(r * 0.18)}" fill="#fff" opacity=".75" transform="rotate(-30 ${f(x - r * 0.35)} ${f(y - r * 0.38)})"/>`;
  }
  function light(x, y, r) { return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.4)}" fill="url(#xrGlow)" class="xr-twinkle"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.4)}" fill="#fffbe9"/>`; }

  /** A white flocked tree. */
  function tree(R, cx, base, h, w) {
    const g = [], top = base - h, hw = (t) => (w / 2) * (0.12 + 0.88 * t), tiers = 7;
    g.push(`<rect x="${f(cx - w * 0.04)}" y="${f(base - h * 0.06)}" width="${f(w * 0.08)}" height="${f(h * 0.08)}" fill="#b9aea5"/>`);
    for (let i = 0; i < tiers; i++) {
      const t0 = (i / tiers) * 0.86, t1 = Math.min(1, ((i + 1) / tiers) * 0.86 + 0.16);
      const y0 = top + t0 * h * 0.92 - (i ? 0 : h * 0.04), y1 = top + t1 * h * 0.92, a = hw(t1), n = Math.max(4, Math.round(4 + i * 1.6));
      let d = `M${f(cx)},${f(y0)} Q${f(cx - a * 0.45)},${f((y0 + y1) / 2)} ${f(cx - a)},${f(y1)}`;
      for (let k = 0; k < n; k++) { const xa = cx - a + (2 * a * k) / n, xb = cx - a + (2 * a * (k + 1)) / n; d += ` Q${f((xa + xb) / 2)},${f(y1 + h * 0.028 * (0.7 + R() * 0.6))} ${f(xb)},${f(y1 + (R() - 0.5) * 5)}`; }
      d += ` Q${f(cx + a * 0.45)},${f((y0 + y1) / 2)} ${f(cx)},${f(y0)}Z`;
      g.push(`<path d="${d}" fill="url(#xrFlock)"/><path d="${d}" fill="url(#xrFlockShade)"/><path d="${d}" fill="none" stroke="#a9b4c2" stroke-width="1.4" opacity=".5"/>`);
      for (let k = 0; k < 10 + a / 9; k++) { const x = cx + (R() * 2 - 1) * a * 0.95, y = y1 + (R() - 0.3) * h * 0.025, ln = h * (0.012 + R() * 0.018); g.push(`<path d="M${f(x)},${f(y - ln)} l${f((R() - 0.5) * ln * 0.8)},${f(ln)}" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>`); }
    }
    for (let k = 0; k < 180; k++) { const t = Math.pow(R(), 0.8), y = top + t * h * 0.9, x = cx + (R() * 2 - 1) * hw(t) * 0.92; g.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.8 + R() * 2)}" fill="${R() < 0.7 ? '#fff' : '#d5dce5'}" opacity=".85"/>`); }
    for (let i = 2; i < tiers; i += 2) { const t = ((i + 0.5) / tiers) * 0.86, y = top + t * h * 0.92, a = hw(t) * 0.92, s = h * 0.05; g.push(`<path d="M${f(cx - a)},${f(y - s * 0.6)} Q${f(cx)},${f(y + s)} ${f(cx + a)},${f(y - s * 0.2)}" fill="none" stroke="url(#xrRibbon)" stroke-width="${f(h * 0.011)}" stroke-linecap="round" opacity=".9"/>`); }
    for (let i = 1; i < tiers; i++) { const t = ((i + 0.15) / tiers) * 0.86, y = top + t * h * 0.92, a = hw(t) * 0.9; for (let k = 0; k < 3 + i; k++) { const u = R() * 2 - 1; g.push(light(cx + u * a, y + (1 - u * u) * h * 0.035, h * 0.014)); } }
    const placed = [];
    for (let k = 0; k < 400 && placed.length < 34; k++) {
      const t = 0.12 + R() * 0.85, y = top + t * h * 0.92 + h * 0.03, x = cx + (R() * 2 - 1) * hw(t) * 0.85, r = (0.016 + R() * 0.013) * h;
      if (placed.some(([px, py, pr]) => (x - px) ** 2 + (y - py) ** 2 < (r + pr) ** 2 * 1.15)) continue;
      placed.push([x, y, r]);
    }
    placed.sort((a, b) => a[1] - b[1]).forEach(([x, y, r]) => g.push(bauble(x, y, r, ORN[Math.floor(R() * ORN.length)])));
    g.push(star(cx, top - h * 0.02, h * 0.06));
    return g.join('');
  }

  function gift(x, y, w, h, box, rib) {
    return `<g filter="url(#xrShadow)"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${box}"/>
      <rect x="${x - 4}" y="${y}" width="${w + 8}" height="${f(h * 0.2)}" rx="3" fill="${box}" stroke="#e3dbd2"/>
      <rect x="${f(x + w / 2 - w * 0.07)}" y="${y}" width="${f(w * 0.14)}" height="${h}" fill="${rib}"/>
      <path d="M${f(x + w / 2)},${y} c${f(-w * 0.25)},${f(-h * 0.35)} ${f(-w * 0.4)},${f(-h * 0.05)} 0,0 c${f(w * 0.25)},${f(-h * 0.35)} ${f(w * 0.4)},${f(-h * 0.05)} 0,0" fill="none" stroke="${rib}" stroke-width="${f(w * 0.06)}"/></g>`;
  }

  /** A string of warm fairy lights hanging in swags between points. */
  function swags(R, pts, sag) {
    let d = '', bulbs = '';
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], mx = (x1 + x2) / 2, my = Math.max(y1, y2) + sag;
      d += `M${x1},${y1} Q${mx},${my} ${x2},${y2} `;
      for (let k = 1; k < 9; k++) { const t = k / 9, x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * mx + t * t * x2, y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * my + t * t * y2; bulbs += light(x, y + 3, 6); }
    }
    return `<path d="${d}" fill="none" stroke="#9a8a6a" stroke-width="1.4" opacity=".6"/>${bulbs}`;
  }

  function xmasRoom(opts = {}) {
    const R = rng(20231214);
    const W = 1600, H = 1000, FLOOR = 760;
    const s = [`<svg class="xmas-room" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">`, DEFS];
    // Walls, panelling, floor
    s.push(`<rect width="${W}" height="${FLOOR}" fill="url(#xrWall)"/>`);
    for (let x = 30; x < W; x += 170) s.push(`<rect x="${x}" y="560" width="140" height="170" rx="4" fill="none" stroke="#e2d4bf" stroke-width="3"/>`);
    s.push(`<rect y="540" width="${W}" height="6" fill="#e7d9c1"/><rect y="${FLOOR - 12}" width="${W}" height="14" fill="#efe5d6"/>`);
    s.push(`<rect y="${FLOOR}" width="${W}" height="${H - FLOOR}" fill="url(#xrFloor)"/>`);
    for (let y = FLOOR + 22; y < H; y += 34) s.push(`<path d="M0 ${y} H${W}" stroke="#cdb99c" stroke-width="1.5" opacity=".5"/>`);
    // The window: a snowy night outside
    const wx = 520, wy = 110, ww = 560, wh = 430;
    s.push(`<path d="M${wx} ${wy + wh} V${wy + 120} Q${wx + ww / 2} ${wy - 70} ${wx + ww} ${wy + 120} V${wy + wh} Z" fill="url(#xrNight)"/>`);
    s.push(`<circle cx="${wx + 420}" cy="${wy + 120}" r="34" fill="#f6f1e2" opacity=".9"/><circle cx="${wx + 420}" cy="${wy + 120}" r="80" fill="#f6f1e2" opacity=".08"/>`);
    // snowy pines and rooftops outside
    let hills = `M${wx} ${wy + wh - 70}`;
    for (let x = wx; x <= wx + ww; x += 40) hills += ` Q${x + 20} ${wy + wh - 100 - R() * 30} ${x + 40} ${wy + wh - 70 - R() * 10}`;
    s.push(`<path d="${hills} V${wy + wh} H${wx} Z" fill="#e9eef6"/>`);
    for (let k = 0; k < 9; k++) {
      const px = wx + 30 + k * 62 + R() * 20, ph = 60 + R() * 70, pb = wy + wh - 60 - R() * 20;
      s.push(`<path d="M${f(px)} ${f(pb - ph)} L${f(px - ph * 0.32)} ${f(pb)} H${f(px + ph * 0.32)} Z" fill="#2c3754" opacity=".75"/><path d="M${f(px)} ${f(pb - ph)} L${f(px - ph * 0.18)} ${f(pb - ph * 0.45)} H${f(px + ph * 0.18)} Z" fill="#f3f6fb"/>`);
      if (R() < 0.4) s.push(`<rect x="${f(px - 3)}" y="${f(pb - ph * 0.35)}" width="6" height="8" fill="#ffd98a" opacity=".8"/>`);
    }
    for (let k = 0; k < 90; k++) s.push(`<circle cx="${f(wx + R() * ww)}" cy="${f(wy + 40 + R() * (wh - 60))}" r="${f(1 + R() * 2.6)}" fill="#fff" opacity="${f(0.5 + R() * 0.5)}" class="${R() < 0.5 ? 'xr-snow' : ''}"/>`);
    // window frame and mullions
    s.push(`<path d="M${wx} ${wy + wh} V${wy + 120} Q${wx + ww / 2} ${wy - 70} ${wx + ww} ${wy + 120} V${wy + wh}" fill="none" stroke="#fffdf8" stroke-width="22"/>`);
    s.push(`<path d="M${wx + ww / 2} ${wy + 25} V${wy + wh} M${wx} ${wy + 260} H${wx + ww}" stroke="#fffdf8" stroke-width="12"/>`);
    s.push(`<rect x="${wx - 30}" y="${wy + wh - 4}" width="${ww + 60}" height="18" rx="4" fill="#fffdf8" filter="url(#xrShadow)"/>`);
    // a white wreath with a gold bow in the window
    s.push(`<g>${Array.from({ length: 22 }, (_, k) => { const a = (k / 22) * Math.PI * 2; return `<circle cx="${f(wx + ww / 2 + Math.cos(a) * 46)}" cy="${f(wy + 150 + Math.sin(a) * 46)}" r="17" fill="${k % 2 ? '#ffffff' : '#eef1f5'}"/>`; }).join('')}
      ${Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * Math.PI * 2 + 0.3; return bauble(wx + ww / 2 + Math.cos(a) * 46, wy + 150 + Math.sin(a) * 46, 6, k % 2 ? 'xrGold' : 'xrPearl'); }).join('')}
      <path d="M${wx + ww / 2} ${wy + 196} l-26 -14 v28 Z M${wx + ww / 2} ${wy + 196} l26 -14 v28 Z" fill="#d4ae5a"/><circle cx="${wx + ww / 2}" cy="${wy + 196}" r="7" fill="#e8c36a"/></g>`);
    // sheer curtains, tied back in gold
    s.push(`<path d="M${wx - 70} 60 H${wx + 40} Q${wx + 30} 300 ${wx + 10} 380 Q${wx + 60} 560 ${wx + 20} ${FLOOR} H${wx - 90} Q${wx - 80} 400 ${wx - 70} 60 Z" fill="url(#xrCurtain)" opacity=".95"/>`);
    s.push(`<path d="M${wx + ww + 70} 60 H${wx + ww - 40} Q${wx + ww - 30} 300 ${wx + ww - 10} 380 Q${wx + ww - 60} 560 ${wx + ww - 20} ${FLOOR} H${wx + ww + 90} Q${wx + ww + 80} 400 ${wx + ww + 70} 60 Z" fill="url(#xrCurtain)" opacity=".95"/>`);
    s.push(`<rect x="${wx - 110}" y="52" width="${ww + 220}" height="10" rx="5" fill="#c9a24f"/><circle cx="${wx - 112}" cy="57" r="11" fill="url(#xrGold)"/><circle cx="${wx + ww + 112}" cy="57" r="11" fill="url(#xrGold)"/>`);
    s.push(`<path d="M${wx - 50} 380 q25 12 50 0 M${wx + ww + 50} 380 q-25 12 -50 0" stroke="url(#xrRibbon)" stroke-width="9" fill="none" stroke-linecap="round"/>`);
    // fairy lights along the top of the room
    s.push(swags(R, [[0, 30], [260, 40], [520, 28], [800, 40], [1080, 28], [1340, 40], [1600, 30]], 46));

    // The fireplace (right)
    const fx = 1220, fw = 330, ftop = 470;
    s.push(`<g filter="url(#xrShadow)"><rect x="${fx}" y="${ftop}" width="${fw}" height="${FLOOR - ftop}" fill="#fbf8f2"/><rect x="${fx - 24}" y="${ftop - 22}" width="${fw + 48}" height="30" rx="4" fill="#fffdf9"/></g>`);
    s.push(`<path d="M${fx + 60} ${FLOOR} V${ftop + 110} Q${fx + fw / 2} ${ftop + 50} ${fx + fw - 60} ${ftop + 110} V${FLOOR} Z" fill="#3b302a"/>`);
    s.push(`<ellipse cx="${fx + fw / 2}" cy="${FLOOR - 40}" rx="230" ry="170" fill="url(#xrFireLight)"/>`);
    s.push(`<g class="xr-flame"><path d="M${fx + fw / 2 - 70} ${FLOOR - 24} Q${fx + fw / 2 - 60} ${FLOOR - 120} ${fx + fw / 2 - 20} ${FLOOR - 150} Q${fx + fw / 2 - 10} ${FLOOR - 90} ${fx + fw / 2 + 10} ${FLOOR - 170} Q${fx + fw / 2 + 50} ${FLOOR - 110} ${fx + fw / 2 + 40} ${FLOOR - 140} Q${fx + fw / 2 + 80} ${FLOOR - 80} ${fx + fw / 2 + 70} ${FLOOR - 24} Z" fill="url(#xrFire)"/></g>`);
    s.push(`<rect x="${fx + fw / 2 - 80}" y="${FLOOR - 30}" width="160" height="16" rx="8" fill="#6d4a32"/><rect x="${fx + fw / 2 - 60}" y="${FLOOR - 42}" width="120" height="14" rx="7" fill="#7d573b" transform="rotate(-6 ${fx + fw / 2} ${FLOOR - 35})"/>`);
    // mantel garland, candles and stockings
    let garland = '';
    for (let x = fx - 20; x <= fx + fw + 20; x += 14) garland += `<circle cx="${x}" cy="${f(ftop - 26 + Math.sin(x / 9) * 3)}" r="13" fill="${x % 28 ? '#ffffff' : '#e9edf2'}"/>`;
    s.push(garland);
    for (let k = 0; k < 9; k++) s.push(bauble(fx - 6 + k * 41, ftop - 14 + (k % 2) * 6, 7, ORN[k % ORN.length]));
    for (const [cx, ch] of [[fx + 20, 70], [fx + 48, 50], [fx + fw - 30, 60]]) {
      s.push(`<rect x="${cx - 9}" y="${ftop - 36 - ch}" width="18" height="${ch}" rx="3" fill="#fffaf0" stroke="#eadcc4"/><ellipse cx="${cx}" cy="${ftop - 46 - ch}" rx="5" ry="10" fill="#ffd27a" class="xr-candle"/><circle cx="${cx}" cy="${ftop - 46 - ch}" r="26" fill="url(#xrGlow)"/>`);
    }
    for (const [k, mark] of [[0, '♥'], [1, '♥'], [2, '🐾']]) {
      const sx = fx + 50 + k * 100, sy = ftop + 10;
      s.push(`<g transform="rotate(${k === 1 ? -3 : 4} ${sx} ${sy})"><path d="M${sx - 22} ${sy + 22} V${sy + 80} Q${sx - 22} ${sy + 104} ${sx} ${sy + 106} H${sx + 30} Q${sx + 46} ${sy + 104} ${sx + 40} ${sy + 88} Q${sx + 30} ${sy + 78} ${sx + 16} ${sy + 80} V${sy + 22} Z" fill="#ffffff" stroke="#e5dccd" stroke-width="2"/>
        <rect x="${sx - 28}" y="${sy}" width="50" height="26" rx="8" fill="#e8c36a"/><text x="${sx - 3}" y="${sy + 70}" font-size="20" text-anchor="middle" fill="#c9a24f">${mark}</text></g>`);
    }

    // The tree (left) with gifts
    s.push(tree(R, 210, FLOOR + 40, 640, 380));
    s.push(gift(70, FLOOR - 10, 80, 64, '#fffdf9', '#d4ae5a') + gift(165, FLOOR + 6, 62, 48, '#efe3cf', '#ffffff') + gift(240, FLOOR - 4, 70, 58, '#ffffff', '#e2bdb6') + gift(320, FLOOR + 12, 50, 40, '#f2e6d3', '#d4ae5a'));

    // The rug
    s.push(`<ellipse cx="800" cy="${FLOOR + 130}" rx="560" ry="110" fill="url(#xrRug)"/>`);
    // The sofa, and us on it
    const sx = 430, sw = 740, sy = 470;
    s.push(`<g filter="url(#xrShadow)"><rect x="${sx}" y="${sy}" width="${sw}" height="240" rx="60" fill="url(#xrSofa)"/></g>`);
    s.push(`<path d="M${sx + 30} ${sy + 40} Q${sx + sw / 2} ${sy + 10} ${sx + sw - 30} ${sy + 40}" stroke="#e7dccb" stroke-width="3" fill="none"/>`);
    // pillows behind us
    s.push(`<rect x="${sx + 40}" y="${sy + 60}" width="120" height="110" rx="26" fill="#e6c77d" transform="rotate(-8 ${sx + 100} ${sy + 115})"/><rect x="${sx + sw - 160}" y="${sy + 60}" width="120" height="110" rx="26" fill="#fffdf8" stroke="#eadcc4" stroke-width="3" transform="rotate(8 ${sx + sw - 100} ${sy + 115})"/>`);
    s.push(`<path d="M${sx + sw - 140} ${sy + 80} l80 70 M${sx + sw - 60} ${sy + 80} l-80 70" stroke="#efe3cf" stroke-width="6" transform="rotate(8 ${sx + sw - 100} ${sy + 115})"/>`);
    // the three of us (in Santa hats), from the app's own drawing
    const face = opts.face || 'smile';
    const us = Art.couple(face, ['santa']).replace('<svg class="couple"', `<svg class="xr-us" x="${sx + 115}" y="${sy - 105}" width="510" height="347"`);
    s.push(us);
    // a white cable-knit blanket over our laps, with gold stripes
    const bt = sy + 232; // top of the blanket
    s.push(`<g filter="url(#xrShadow)"><path d="M${sx + 70} ${bt + 26} Q${sx + 120} ${bt - 8} ${sx + 250} ${bt} Q${sx + 370} ${bt - 10} ${sx + 500} ${bt} Q${sx + 630} ${bt - 8} ${sx + 680} ${bt + 26} L${sx + 700} ${sy + 310} H${sx + 50} Z" fill="#fffdf8"/></g>`);
    for (let k = 0; k < 9; k++) s.push(`<path d="M${sx + 110 + k * 64} ${bt + 8} q-8 14 0 28 q8 14 0 28" stroke="#eee5d6" stroke-width="7" fill="none"/>`);
    s.push(`<path d="M${sx + 60} ${bt + 48} Q${sx + sw / 2 - 20} ${bt + 38} ${sx + 690} ${bt + 48}" stroke="#d9b866" stroke-width="6" fill="none"/>`);
    // sofa arms and seat front
    s.push(`<rect x="${sx - 40}" y="${sy + 110}" width="110" height="200" rx="50" fill="url(#xrSofa)" filter="url(#xrShadow)"/><rect x="${sx + sw - 70}" y="${sy + 110}" width="110" height="200" rx="50" fill="url(#xrSofa)" filter="url(#xrShadow)"/>`);
    s.push(`<rect x="${sx + 20}" y="${sy + 280}" width="${sw - 40}" height="40" rx="16" fill="#ece2d3"/>`);
    for (const lx of [sx + 10, sx + sw - 30]) s.push(`<rect x="${lx}" y="${sy + 316}" width="20" height="22" rx="4" fill="#c9a24f"/>`);
    // coffee table with hot chocolate and popcorn
    s.push(`<g filter="url(#xrShadow)"><rect x="640" y="${FLOOR + 90}" width="320" height="22" rx="10" fill="#fffdf9"/><rect x="660" y="${FLOOR + 110}" width="14" height="50" fill="#c9a24f"/><rect x="926" y="${FLOOR + 110}" width="14" height="50" fill="#c9a24f"/></g>`);
    s.push(`<g><rect x="690" y="${FLOOR + 46}" width="40" height="46" rx="8" fill="#ffffff" stroke="#e3d6c2" stroke-width="2"/><path d="M730 ${FLOOR + 58} q18 0 18 14 q0 14 -18 14" stroke="#e3d6c2" stroke-width="5" fill="none"/><ellipse cx="710" cy="${FLOOR + 48}" rx="18" ry="6" fill="#8a5a3c"/><circle cx="702" cy="${FLOOR + 44}" r="6" fill="#fff"/><circle cx="714" cy="${FLOOR + 42}" r="6" fill="#fff"/>
      <rect x="760" y="${FLOOR + 50}" width="38" height="42" rx="8" fill="#f2e3c4" stroke="#e3d6c2" stroke-width="2"/><ellipse cx="779" cy="${FLOOR + 52}" rx="17" ry="5" fill="#8a5a3c"/>
      <path d="M840 ${FLOOR + 92} l-12 -46 h104 l-12 46 Z" fill="#ffffff" stroke="#e3d6c2" stroke-width="2"/><path d="M836 ${FLOOR + 60} h96" stroke="#d4ae5a" stroke-width="6"/>
      ${Array.from({ length: 14 }, (_, k) => `<circle cx="${f(838 + (k % 7) * 15 + (k > 6 ? 7 : 0))}" cy="${f(FLOOR + 44 - (k > 6 ? 10 : 0) - R() * 4)}" r="9" fill="#fff6e0" stroke="#efdcae" stroke-width="1.5"/>`).join('')}</g>`);
    // steam from the mugs
    s.push(`<path class="xr-steam" d="M705 ${FLOOR + 30} q-8 -14 0 -26 q8 -12 0 -24 M778 ${FLOOR + 34} q-8 -14 0 -26 q8 -12 0 -24" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>`);
    // soft light over the top, so cards and words stay easy to read
    s.push(`<rect width="${W}" height="${H}" fill="url(#xrVeil)"/>`);
    s.push('</svg>');
    return s.join('');
  }
  window.Art.xmasRoom = xmasRoom;
})();
