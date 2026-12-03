/* Movie Night - White Christmas: the two of us strolling hand in hand down a snowy path between white
 * flocked Christmas trees (gold, champagne, pearl and silver ornaments, fairy lights), with our pup
 * trotting alongside on his lead, and our footprints in the snow behind us.
 *   Art.xmasWalk('wide' | 'tall')  -> '<svg ...>'   (1600 x 1000 for laptops, 800 x 1500 for phones)
 * fun.js paints it once into a picture behind the app (a still image: smooth to scroll over).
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
  // While a scene is being painted for the twinkling version, each light's glow goes into one of three
  // layers that fade in and out at different speeds (the picture itself keeps a small bulb).
  let twinkle = null, twinkleN = 0;
  const TW = ['#fff3c9', '#ffd98a', '#ffe1d6'];
  function light(x, y, r) {
    const bulb = `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.4)}" fill="#fffbe9"/>`;
    if (twinkle) {
      const k = twinkleN++ % 3;
      twinkle[k].push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.6)}" fill="url(#tw${k})"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.55)}" fill="#fffdf2"/>`);
      return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.4)}" fill="url(#xrGlow)" opacity=".45"/>${bulb}`;
    }
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.4)}" fill="url(#xrGlow)"/>${bulb}`;
  }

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


  /** A Santa hat that sits on a head: brim centred at (cx, by), w wide; the tip flops to one side (dir 1 / -1). */
  let hatN = 0;
  function santa(cx, by, w, dir = 1, lift = 0.16) {
    // Flopping left: draw the right-flopping hat and mirror it.
    if (dir < 0) return `<g transform="translate(${f(2 * cx)} 0) scale(-1 1)">${santa(cx, by, w, 1, lift)}</g>`;
    const id = `xwHat${++hatN}`, l = cx - w / 2, r = cx + w / 2, top = by - w * 0.62;
    const tipX = cx + dir * w * 0.78, tipY = by - w * 0.12;
    const cap = `M${f(l + w * 0.02)} ${f(by)} C${f(l - w * 0.02)} ${f(by - w * 0.5)} ${f(cx - w * 0.2)} ${f(top)} ${f(cx + dir * w * 0.08)} ${f(top)}
      C${f(cx + dir * w * 0.42)} ${f(top)} ${f(cx + dir * w * 0.62)} ${f(by - w * 0.48)} ${f(tipX)} ${f(tipY)}
      C${f(cx + dir * w * 0.6)} ${f(by - w * 0.3)} ${f(cx + dir * w * 0.42)} ${f(by - w * 0.16)} ${f(r - w * 0.02)} ${f(by)} Z`;
    const brim = (n) => Array.from({ length: n }, (_, k) => {
      const t = k / (n - 1), x = l + t * w, y = by - Math.sin(t * Math.PI) * w * lift;
      return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(w * 0.1)}" fill="${k % 2 ? '#fffaf1' : '#f3ece0'}"/>`;
    }).join('');
    return `<defs><radialGradient id="${id}" cx="35%" cy="25%" r="85%"><stop offset="0" stop-color="#f05a60"/><stop offset=".6" stop-color="#d6363f"/><stop offset="1" stop-color="#9e1f2a"/></radialGradient></defs>
      <path d="${cap}" fill="url(#${id})"/>
      <path d="M${f(cx - w * 0.22)} ${f(top + w * 0.14)} Q${f(cx + dir * w * 0.2)} ${f(top + w * 0.02)} ${f(cx + dir * w * 0.5)} ${f(by - w * 0.36)}" stroke="#ff8a8f" stroke-width="${f(w * 0.04)}" fill="none" opacity=".55" stroke-linecap="round"/>
      <path d="M${f(l)} ${f(by)} Q${f(cx)} ${f(by - w * lift * 2)} ${f(r)} ${f(by)}" stroke="#fffaf1" stroke-width="${f(w * 0.2)}" fill="none" stroke-linecap="round"/>${brim(9)}
      <circle cx="${f(tipX)}" cy="${f(tipY)}" r="${f(w * 0.12)}" fill="#fffaf1"/><circle cx="${f(tipX - w * 0.03)}" cy="${f(tipY - w * 0.03)}" r="${f(w * 0.05)}" fill="#fff"/>`;
  }
  const shade = (id, a, b, c) => `<radialGradient id="${id}" cx="35%" cy="20%" r="95%"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
  const mitten = (x, y, fill) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="9" ry="10" fill="${fill}" stroke="#c9a24f" stroke-width="1.2"/><path d="M${f(x - 8)} ${f(y - 5)} h16" stroke="#c9a24f" stroke-width="2.4"/>`;
  const boot = (x, y, w, fill, up) => `<path d="M${f(x)} ${f(y)} h${w} v${up ? 9 : 12} q0 6 -6 6 h-${w + 4} q-6 0 -5 -6 Z" fill="${fill}"/><path d="M${f(x - 1)} ${f(y + 1)} h${w + 2}" stroke="#f6efe3" stroke-width="4"/>`;

  /** Him, walking (drawn in the 120-wide character box; head centred at 60,54). Returns { back, front }. */
  function walkingHim() {
    const coat = 'xwHimCoat';
    const defs = `<defs>${shade(coat, '#e2c49a', '#b98d5f', '#8d6640')}</defs>`;
    const legs = `<path d="M44 200 L40 262" stroke="#3d4250" stroke-width="17" stroke-linecap="round"/><path d="M74 200 L80 254" stroke="#353a47" stroke-width="17" stroke-linecap="round"/>
      ${boot(30, 260, 22, '#6d4a32', false)}${boot(72, 250, 20, '#5e3f2a', true)}`;
    const body = `<path d="M18 120 Q22 100 60 98 Q98 100 102 120 L108 210 Q60 220 12 210 Z" fill="url(#${coat})" stroke="#8d6640" stroke-width="1.4"/>
      <path d="M60 104 V214" stroke="#8d6640" stroke-width="1.6"/><circle cx="66" cy="140" r="3" fill="#e8c36a"/><circle cx="66" cy="165" r="3" fill="#e8c36a"/><circle cx="66" cy="190" r="3" fill="#e8c36a"/>
      <path d="M28 196 Q30 150 40 124" stroke="#f0dcbc" stroke-width="2.4" fill="none" opacity=".6"/>
      <rect x="51" y="86" width="18" height="18" rx="6" fill="#5e3826"/>
      <path d="M36 102 Q60 118 84 102 Q86 92 60 94 Q34 92 36 102 Z" fill="#fbf6ec" stroke="#e4d6bd" stroke-width="1.4"/>
      <path d="M66 108 L70 150 L60 152 L58 110 Z" fill="#fbf6ec" stroke="#e4d6bd" stroke-width="1.4"/><path d="M60 146 l2 6 M64 146 l2 6 M68 146 l1 5" stroke="#e4d6bd" stroke-width="1.4"/>
      <path d="M22 118 Q12 150 14 196" stroke="url(#${coat})" stroke-width="20" fill="none" stroke-linecap="round"/>${mitten(14, 200, '#fbf6ec')}`;
    const head = Art.him({ face: 'smile', body: false }) + santa(60, 30, 86, -1, 0.12); // brim over his forehead, hugging the head
    return { back: defs + legs + body + head, arm: `<path d="M98 118 Q118 140 128 176" stroke="url(#${coat})" stroke-width="20" fill="none" stroke-linecap="round"/>` };
  }
  /** Her, walking (her box is placed 136 units to his right, so our hands meet at x 128). */
  function walkingHer() {
    const coat = 'xwHerCoat';
    const defs = `<defs>${shade(coat, '#ffffff', '#f7f2ea', '#dcd2c4')}<radialGradient id="xwHair" cx="38%" cy="28%" r="80%"><stop offset="0" stop-color="#d26a42"/><stop offset=".6" stop-color="#9a432b"/><stop offset="1" stop-color="#6a2817"/></radialGradient></defs>`;
    // long curls down her back, and over her shoulders in front of the coat
    const hairBack = `<path d="M18 64 Q4 120 14 178 Q30 190 60 186 Q90 190 106 178 Q116 120 102 64 Z" fill="url(#xwHair)"/>`;
    const hairFront = `<path d="M20 100 Q12 136 22 168 Q28 174 36 166 Q28 134 34 106 Z M100 100 Q108 136 98 168 Q92 174 84 166 Q92 134 86 106 Z" fill="url(#xwHair)"/>
      <path d="M22 110 Q18 136 26 162 M98 110 Q102 136 94 162" stroke="#ec9468" stroke-width="1.6" fill="none" opacity=".8" stroke-linecap="round"/>`;
    const legs = `<path d="M46 214 L44 262" stroke="#5a4a48" stroke-width="13" stroke-linecap="round"/><path d="M72 214 L78 254" stroke="#4e403e" stroke-width="13" stroke-linecap="round"/>
      ${boot(34, 258, 18, '#c9a27a', false)}${boot(72, 248, 17, '#b8916a', true)}`;
    const body = `<path d="M24 120 Q28 102 60 100 Q92 102 96 120 L112 222 Q60 234 8 222 Z" fill="url(#${coat})" stroke="#d8cdbd" stroke-width="1.4"/>
      <path d="M8 222 Q60 234 112 222 L111 214 Q60 226 9 214 Z" fill="#ffffff" stroke="#e7dfd3"/>
      <path d="M60 108 V226" stroke="#e3d9cb" stroke-width="1.4"/><circle cx="54" cy="140" r="3.2" fill="#e8c36a"/><circle cx="54" cy="165" r="3.2" fill="#e8c36a"/>
      <path d="M28 120 Q30 160 36 206" stroke="#fff" stroke-width="3" fill="none" opacity=".8"/>
      <path d="M34 104 Q60 124 86 104 Q88 94 60 96 Q32 94 34 104 Z" fill="#fff" stroke="#e7dfd3" stroke-width="1.6"/>
      ${[0, 1, 2, 3, 4, 5, 6].map((k) => `<circle cx="${36 + k * 8}" cy="${103 + Math.sin(k) * 3}" r="6" fill="#ffffff" stroke="#eee7dc"/>`).join('')}
      <path d="M98 120 Q108 150 106 196" stroke="url(#${coat})" stroke-width="18" fill="none" stroke-linecap="round"/>${mitten(106, 200, '#f0c9c4')}`;
    const head = Art.her({ face: 'smile', body: false, bowOn: false }) + santa(60, 34, 82, 1, 0.12);
    return { back: defs + hairBack + legs + body + hairFront + head, arm: `<path d="M24 120 Q4 140 -8 176" stroke="url(#${coat})" stroke-width="18" fill="none" stroke-linecap="round"/>` };
  }
  /** Our pup trotting (the app's pup, with legs mid-step, a Santa hat and a gold lead clip). */
  function walkingPup() {
    return `<path d="M38 96 L32 118 M62 96 L70 116" stroke="#f4e6cf" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="32" cy="120" rx="7" ry="4" fill="#fffaf1"/><ellipse cx="70" cy="118" rx="7" ry="4" fill="#fffaf1"/>
      ${Art.dog({ face: 'smile' })}${santa(50, 26, 50, 1, 0.1)}<circle cx="50" cy="74" r="3.4" fill="#e8c36a"/>`;
  }

  /** The whole scene. */
  function xmasWalk(kind = 'wide', withTwinkle = false) {
    const R = rng(1214);
    twinkle = withTwinkle ? [[], [], []] : null; twinkleN = 0; hatN = 0;
    const wide = kind !== 'tall';
    const W = wide ? 1600 : 800, H = wide ? 1000 : 1500;
    const hz = wide ? 470 : 700;                 // the horizon (end of the path)
    const cx = W / 2;
    const s = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice">`, DEFS,
      `<defs><linearGradient id="xwSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#faf4ea"/><stop offset=".6" stop-color="#f3e7d6"/><stop offset="1" stop-color="#eadbc6"/></linearGradient>
       <radialGradient id="xwWarm" cx=".5" cy="${hz / H}" r=".6"><stop offset="0" stop-color="#ffe6b0" stop-opacity=".75"/><stop offset="1" stop-color="#ffe6b0" stop-opacity="0"/></radialGradient>
       <linearGradient id="xwSnow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f2ef"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
       <linearGradient id="xwPath" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe6da"/><stop offset="1" stop-color="#e6ebf1"/></linearGradient>
       <radialGradient id="xwBokeh" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f3d58e" stop-opacity=".4"/><stop offset=".7" stop-color="#f3d58e" stop-opacity=".18"/><stop offset="1" stop-color="#f3d58e" stop-opacity="0"/></radialGradient>
       <radialGradient id="xwShadow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#8f8a9a" stop-opacity=".35"/><stop offset="1" stop-color="#8f8a9a" stop-opacity="0"/></radialGradient></defs>`];
    s.push(`<rect width="${W}" height="${H}" fill="url(#xwSky)"/><rect width="${W}" height="${H}" fill="url(#xwWarm)"/>`);
    for (let k = 0; k < (wide ? 34 : 30); k++) s.push(`<circle cx="${f(R() * W)}" cy="${f(R() * hz * 1.05)}" r="${f(14 + R() * 50)}" fill="url(#xwBokeh)"/>`);
    // snowy ground and the path winding to the horizon
    s.push(`<path d="M0 ${hz} Q${W * 0.25} ${hz - 18} ${cx} ${hz} T${W} ${hz} V${H} H0 Z" fill="url(#xwSnow)"/>`);
    const pw = wide ? 300 : 230;
    s.push(`<path d="M${cx - 12} ${hz} Q${cx - 40} ${hz + (H - hz) * 0.45} ${cx - pw} ${H} H${cx + pw} Q${cx + 40} ${hz + (H - hz) * 0.45} ${cx + 12} ${hz} Z" fill="url(#xwPath)"/>`);
    // trees lining the path, far to near (far ones softer)
    const rows = wide ? 7 : 6;
    const trees = [];
    for (let i = 0; i < rows; i++) {
      const d = i / (rows - 1);                     // 0 far .. 1 near
      const base = hz + 6 + Math.pow(d, 1.7) * (H - hz) * (wide ? 0.78 : 0.62);
      const h = (wide ? 110 : 140) + Math.pow(d, 1.5) * (wide ? 640 : 760);
      const off = 30 + h * 0.36 + Math.pow(d, 1.3) * (wide ? 420 : 120);
      for (const side of [-1, 1]) trees.push({ x: cx + side * (off + R() * 20), base, h, d });
      if (wide && d > 0.15 && d < 0.8) for (const side of [-1, 1]) trees.push({ x: cx + side * (off + h * 0.75 + 60), base: base - 8, h: h * 0.85, d: d - 0.05 });
    }
    trees.sort((a, b) => a.base - b.base);
    for (const t of trees) {
      const keep = twinkle;
      if (t.d < 0.35) twinkle = null; // far, soft trees: their lights stay in the picture
      const g = tree(R, t.x, t.base, t.h, t.h * 0.6);
      twinkle = keep;
      s.push(`<ellipse cx="${f(t.x)}" cy="${f(t.base + 2)}" rx="${f(t.h * 0.36)}" ry="${f(t.h * 0.05)}" fill="#ffffff"/>`);
      s.push(t.d < 0.35 ? `<g opacity="${f(0.55 + t.d)}" filter="url(#xrBlur)">${g}</g>` : g);
    }
    // gentle snowfall
    for (let k = 0; k < (wide ? 260 : 300); k++) s.push(`<circle cx="${f(R() * W)}" cy="${f(R() * H * 0.92)}" r="${f(1 + R() * 2.8)}" fill="#ffffff" opacity="${f(0.55 + R() * 0.45)}"/>`);

    // us: positions and size
    const sc = wide ? 1.42 : 1.55;
    const feet = wide ? H - 46 : H - 60;
    const himX = cx - (wide ? 230 : 210), top = feet - 276 * sc;
    const herX = himX + 136 * sc;
    const pupX = herX + (wide ? 150 : 128) * sc, pupS = sc * 0.95, pupTop = feet - 122 * pupS;
    // our footprints behind us, back up the path
    for (let k = 1; k < 16; k++) {
      const t = k / 16, y = feet - 30 - t * (feet - hz - 30) * 0.95, sz = 1 - t * 0.85, sway = Math.sin(k * 1.7) * 6 * sz;
      const xs = (x) => cx + (x - cx) * (1 - t * 0.92);
      for (const [x, w] of [[himX + 60 * sc, 9], [herX + 60 * sc, 7.5]]) s.push(`<ellipse cx="${f(xs(x) + sway + (k % 2 ? -8 : 8) * sz)}" cy="${f(y)}" rx="${f(w * sz)}" ry="${f(4 * sz)}" fill="#d7dce5" opacity=".8"/>`);
      if (k % 2) s.push(`<g fill="#d7dce5" opacity=".75">${[[-4, 0], [4, 0], [0, -4]].map(([a, b]) => `<circle cx="${f(xs(pupX + 50 * pupS) + a * sz)}" cy="${f(y + b * sz)}" r="${f(2.6 * sz)}"/>`).join('')}</g>`);
    }
    // soft shadows on the snow
    s.push(`<ellipse cx="${f(himX + 60 * sc)}" cy="${f(feet + 8)}" rx="${f(70 * sc)}" ry="${f(12 * sc)}" fill="url(#xwShadow)"/><ellipse cx="${f(herX + 60 * sc)}" cy="${f(feet + 8)}" rx="${f(70 * sc)}" ry="${f(12 * sc)}" fill="url(#xwShadow)"/><ellipse cx="${f(pupX + 50 * pupS)}" cy="${f(feet + 6)}" rx="${f(48 * pupS)}" ry="${f(9 * pupS)}" fill="url(#xwShadow)"/>`);
    const him = walkingHim(), her = walkingHer();
    s.push(`<g transform="translate(${f(himX)} ${f(top)}) scale(${sc})">${him.back}</g>`);
    s.push(`<g transform="translate(${f(herX)} ${f(top + 4 * sc)}) scale(${sc})">${her.back}</g>`);
    // holding hands (both arms reach in, mittens together, a little heart above)
    s.push(`<g transform="translate(${f(himX)} ${f(top)}) scale(${sc})">${him.arm}</g><g transform="translate(${f(herX)} ${f(top + 4 * sc)}) scale(${sc})">${her.arm}</g>`);
    const hx = himX + 128 * sc, hy = top + 182 * sc;
    s.push(`<g transform="translate(${f(hx)} ${f(hy)}) scale(${sc})">${mitten(-5, 0, '#fbf6ec')}${mitten(5, 2, '#f0c9c4')}</g>`);
    s.push(Art.heart(hx, hy - 40 * sc, 9 * sc, '#e8b4b0'));
    // the pup on his lead (from her outer hand)
    const lx = herX + 106 * sc, ly = top + 4 * sc + 200 * sc, cx2 = pupX + 50 * pupS, cy2 = pupTop + 74 * pupS;
    s.push(`<g transform="translate(${f(pupX)} ${f(pupTop)}) scale(${f(pupS)})">${walkingPup()}</g>`);
    s.push(`<path d="M${f(lx)} ${f(ly)} Q${f((lx + cx2) / 2)} ${f(Math.max(ly, cy2) + 40)} ${f(cx2)} ${f(cy2)}" stroke="#c9a24f" stroke-width="3.5" fill="none" stroke-linecap="round"/>`);
    // a soft light over the top, so cards and words stay easy to read
    s.push(`<rect width="${W}" height="${H}" fill="url(#xrVeil)"/>`);
    s.push('</svg>');
    const base = s.join('');
    if (!twinkle) return base;
    const layers = twinkle.map((ls, k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice"><defs><radialGradient id="tw${k}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${TW[k]}" stop-opacity="1"/><stop offset=".3" stop-color="${TW[k]}" stop-opacity=".55"/><stop offset="1" stop-color="${TW[k]}" stop-opacity="0"/></radialGradient></defs>${ls.join('')}</svg>`);
    twinkle = null;
    return { base, lights: layers };
  }
  window.Art.xmasWalk = xmasWalk;
})();
