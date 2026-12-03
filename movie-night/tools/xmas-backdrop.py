"""White Christmas backdrop for Movie Night: flocked white trees with gold, champagne, pearl,
silver and blush ornaments, warm fairy lights, a gold star, golden bokeh and snow.
Writes a wide (laptop) and a tall (phone) version."""
import math, random, sys

def defs():
    return """<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
 <stop offset="0" stop-color="#faf4ea"/><stop offset=".55" stop-color="#f3e7d6"/><stop offset="1" stop-color="#eadbc6"/></linearGradient>
<radialGradient id="warm" cx=".5" cy=".85" r=".7"><stop offset="0" stop-color="#ffe9bf" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9bf" stop-opacity="0"/></radialGradient>
<linearGradient id="flock" x1="0" y1="0" x2="1" y2="0">
 <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f7f8fa"/><stop offset="1" stop-color="#dfe4eb"/></linearGradient>
<linearGradient id="flockShade" x1="0" y1="0" x2="0" y2="1">
 <stop offset="0" stop-color="#c3ccd8" stop-opacity="0"/><stop offset=".6" stop-color="#bcc6d3" stop-opacity=".25"/><stop offset="1" stop-color="#97a3b3" stop-opacity=".85"/></linearGradient>
<radialGradient id="gold" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff6d6"/><stop offset=".35" stop-color="#e8c36a"/><stop offset=".8" stop-color="#b8862f"/><stop offset="1" stop-color="#8a5f1c"/></radialGradient>
<radialGradient id="champ" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fffaf0"/><stop offset=".4" stop-color="#ecd9b4"/><stop offset="1" stop-color="#b99a6a"/></radialGradient>
<radialGradient id="pearl" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#f4f1ee"/><stop offset="1" stop-color="#cfc8c4"/></radialGradient>
<radialGradient id="silver" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#d9dde3"/><stop offset="1" stop-color="#8f98a4"/></radialGradient>
<radialGradient id="blush" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff4f2"/><stop offset=".45" stop-color="#f0c9c4"/><stop offset="1" stop-color="#b98a86"/></radialGradient>
<radialGradient id="rose" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff0e8"/><stop offset=".45" stop-color="#e6b9a0"/><stop offset="1" stop-color="#a8775c"/></radialGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff3c9" stop-opacity=".95"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".45"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
<radialGradient id="bokeh" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f3d58e" stop-opacity=".35"/><stop offset=".7" stop-color="#f3d58e" stop-opacity=".18"/><stop offset="1" stop-color="#f3d58e" stop-opacity="0"/></radialGradient>
<radialGradient id="bokehW" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffffff" stop-opacity=".8"/><stop offset=".7" stop-color="#ffffff" stop-opacity=".35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
<linearGradient id="starG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1c4"/><stop offset=".5" stop-color="#e6bd5c"/><stop offset="1" stop-color="#a8781f"/></linearGradient>
<linearGradient id="snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6ebf1"/></linearGradient>
<linearGradient id="ribbon" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9a24f"/><stop offset=".5" stop-color="#f1dc9c"/><stop offset="1" stop-color="#b8892f"/></linearGradient>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
<filter id="far" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.2"/></filter>
<filter id="blurBig" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#8a7563" flood-opacity=".22"/></filter>
</defs>"""

ORN = ['gold', 'gold', 'gold', 'champ', 'champ', 'pearl', 'pearl', 'silver', 'blush', 'rose']

def tree(rng, cx, base, h, w, detail=1.0, filt=None, opacity=1.0, lights=True):
    out = []
    g = []
    tiers = 7
    top = base - h
    # half-width at height fraction t (0 top .. 1 bottom)
    hw = lambda t: (w / 2) * (0.12 + 0.88 * t)
    # trunk
    tw = w * 0.07
    g.append(f'<rect x="{cx - tw/2:.1f}" y="{base - h*0.08:.1f}" width="{tw:.1f}" height="{h*0.1:.1f}" fill="#b9aea5"/>')
    shapes = []
    for i in range(tiers):
        t0 = i / tiers * 0.86
        t1 = min(1.0, (i + 1) / tiers * 0.86 + 0.16)
        y0 = top + t0 * h * 0.92 + (0 if i == 0 else 0)
        y1 = top + t1 * h * 0.92
        a = hw(t1)
        # scalloped, drooping bottom edge
        n = max(4, int(4 + i * 1.6))
        pts = [f'M{cx:.1f},{y0 - (h*0.04 if i == 0 else 0):.1f}']
        pts.append(f'Q{cx - a*0.45:.1f},{(y0 + y1)/2:.1f} {cx - a:.1f},{y1 + rng.uniform(-3,3):.1f}')
        for k in range(n):
            xa = cx - a + (2 * a) * k / n
            xb = cx - a + (2 * a) * (k + 1) / n
            droop = h * 0.028 * rng.uniform(0.7, 1.3)
            pts.append(f'Q{(xa + xb)/2:.1f},{y1 + droop:.1f} {xb:.1f},{y1 + rng.uniform(-3, 3):.1f}')
        pts.append(f'Q{cx + a*0.45:.1f},{(y0 + y1)/2:.1f} {cx:.1f},{y0 - (h*0.04 if i == 0 else 0):.1f}Z')
        d = ' '.join(pts)
        shapes.append((d, y0, y1, a))
    for (d, y0, y1, a) in shapes:
        g.append(f'<path d="{d}" fill="url(#flock)"/>')
        g.append(f'<path d="{d}" fill="url(#flockShade)"/>')
        g.append(f'<path d="{d}" fill="none" stroke="#a9b4c2" stroke-width="{max(1, h*0.0025):.1f}" opacity=".55"/>')
        # needle tips along the drooping edge
        for _ in range(int(14 * detail + a / 8)):
            xx = cx + rng.uniform(-1, 1) * a * 0.96
            yy = y1 + rng.uniform(-h*0.01, h*0.022)
            ln = h * rng.uniform(0.012, 0.03)
            g.append(f'<path d="M{xx:.1f},{yy - ln:.1f} l{rng.uniform(-ln*.4, ln*.4):.1f},{ln:.1f}" stroke="#ffffff" stroke-width="{max(1.2, h*0.004):.1f}" stroke-linecap="round" opacity=".9"/>')
    # flocking texture
    for _ in range(int(220 * detail)):
        t = rng.random() ** 0.8
        y = top + t * h * 0.9
        x = cx + rng.uniform(-1, 1) * hw(t) * 0.92
        r = rng.uniform(0.8, 2.6) * (h / 700)
        col = '#ffffff' if rng.random() < 0.7 else '#d5dce5'
        g.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{col}" opacity="{rng.uniform(.5,.95):.2f}"/>')
    # champagne ribbon swags
    for i in range(2, tiers, 2):
        t = (i + 0.5) / tiers * 0.86
        y = top + t * h * 0.92
        a = hw(t) * 0.92
        sag = h * 0.05
        g.append(f'<path d="M{cx - a:.1f},{y - sag*0.6:.1f} Q{cx:.1f},{y + sag:.1f} {cx + a:.1f},{y - sag*0.2:.1f}" fill="none" stroke="url(#ribbon)" stroke-width="{max(2, h*0.012):.1f}" stroke-linecap="round" opacity=".9"/>')
    # fairy lights along curves
    if lights:
        for i in range(1, tiers):
            t = (i + 0.15) / tiers * 0.86
            y = top + t * h * 0.92
            a = hw(t) * 0.9
            for k in range(int(3 + i * 1.1)):
                u = rng.uniform(-1, 1)
                x = cx + u * a
                yy = y + (1 - u * u) * h * 0.035 + rng.uniform(-4, 4)
                rr = max(5, h * 0.016)
                g.append(f'<circle cx="{x:.1f}" cy="{yy:.1f}" r="{rr*2.2:.1f}" fill="url(#glow)"/>')
                g.append(f'<circle cx="{x:.1f}" cy="{yy:.1f}" r="{rr*0.35:.1f}" fill="#fffbe9"/>')
    # ornaments
    count = int((16 + h / 30) * detail)
    placed = []
    for _ in range(count * 4):
        if len(placed) >= count: break
        t = rng.uniform(0.12, 0.97)
        y = top + t * h * 0.92 + h * 0.03
        x = cx + rng.uniform(-1, 1) * hw(t) * 0.85
        r = rng.uniform(0.016, 0.029) * h
        if any((x - px) ** 2 + (y - py) ** 2 < (r + pr) ** 2 * 1.1 for px, py, pr in placed): continue
        placed.append((x, y, r))
    for x, y, r in sorted(placed, key=lambda p: p[1]):
        kind = rng.choice(ORN)
        g.append(f'<line x1="{x:.1f}" y1="{y - r*1.9:.1f}" x2="{x:.1f}" y2="{y - r:.1f}" stroke="#c9a24f" stroke-width="{max(1,r*0.08):.1f}" opacity=".7"/>')
        g.append(f'<rect x="{x - r*0.28:.1f}" y="{y - r*1.18:.1f}" width="{r*0.56:.1f}" height="{r*0.3:.1f}" rx="{r*0.08:.1f}" fill="#d8b866"/>')
        g.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="url(#{kind})"/>')
        g.append(f'<ellipse cx="{x - r*0.35:.1f}" cy="{y - r*0.38:.1f}" rx="{r*0.28:.1f}" ry="{r*0.18:.1f}" fill="#fff" opacity=".75" transform="rotate(-30 {x - r*0.35:.1f} {y - r*0.38:.1f})"/>')
        if kind in ('gold', 'champ') and rng.random() < 0.35:  # a glitter band
            g.append(f'<path d="M{x - r*0.95:.1f},{y + r*0.15:.1f} Q{x:.1f},{y + r*0.45:.1f} {x + r*0.95:.1f},{y + r*0.15:.1f}" fill="none" stroke="#fff7dc" stroke-width="{r*0.16:.1f}" opacity=".7"/>')
    # star
    s = h * 0.075
    sy = top - h * 0.02
    pts = []
    for k in range(10):
        ang = -math.pi / 2 + k * math.pi / 5
        rr = s if k % 2 == 0 else s * 0.45
        pts.append(f'{cx + rr*math.cos(ang):.1f},{sy + rr*math.sin(ang):.1f}')
    g.append(f'<circle cx="{cx:.1f}" cy="{sy:.1f}" r="{s*2.6:.1f}" fill="url(#glow)"/>')
    g.append(f'<polygon points="{" ".join(pts)}" fill="url(#starG)" stroke="#fff6d8" stroke-width="{s*0.05:.1f}" stroke-linejoin="round"/>')
    attrs = f' filter="url(#{filt})"' if filt else ''
    out.append(f'<g opacity="{opacity}"{attrs}>' + ''.join(g) + '</g>')
    return ''.join(out)

def gift(x, y, w, h, box, ribbon):
    return (f'<g filter="url(#shadow)"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="{box}"/>'
            f'<rect x="{x - 4}" y="{y}" width="{w + 8}" height="{h*0.18:.1f}" rx="3" fill="{box}" stroke="#e3dbd2"/>'
            f'<rect x="{x + w/2 - w*0.07:.1f}" y="{y}" width="{w*0.14:.1f}" height="{h}" fill="{ribbon}"/>'
            f'<path d="M{x + w/2:.1f},{y} c{-w*0.25:.1f},{-h*0.35:.1f} {-w*0.4:.1f},{-h*0.05:.1f} 0,0 c{w*0.25:.1f},{-h*0.35:.1f} {w*0.4:.1f},{-h*0.05:.1f} 0,0" fill="none" stroke="{ribbon}" stroke-width="{w*0.06:.1f}"/></g>')

def scene(W, H, layout, seed):
    rng = random.Random(seed)
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMax slice">', defs()]
    s.append(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
    s.append(f'<rect width="{W}" height="{H}" fill="url(#warm)"/>')
    # bokeh in the air
    for _ in range(int(W * H / 40000)):
        x, y, r = rng.uniform(0, W), rng.uniform(0, H * 0.8), rng.uniform(14, 60)
        s.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}" fill="url(#{"bokeh" if rng.random() < .7 else "bokehW"})"/>')
    ground = H * layout['ground']
    for (cx, h, w, filt, op, det) in layout['trees']:
        s.append(tree(rng, cx * W, ground + h * H * 0.02, h * H, w * H, det, filt, op, lights=True))
    # snowy ground
    s.append(f'<path d="M0,{ground:.0f} C{W*0.2:.0f},{ground - 30:.0f} {W*0.35:.0f},{ground + 20:.0f} {W*0.55:.0f},{ground - 10:.0f} S{W*0.85:.0f},{ground - 35:.0f} {W},{ground - 5:.0f} V{H} H0Z" fill="url(#snow)"/>')
    for (gx, gw, gh, box, rib) in layout['gifts']:
        s.append(gift(gx * W, ground + 8 - gh, gw, gh, box, rib))
    # sparkle on the snow
    for _ in range(int(W / 6)):
        x, y = rng.uniform(0, W), rng.uniform(ground + 10, H)
        s.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{rng.uniform(.8, 2.2):.1f}" fill="#ffffff" opacity="{rng.uniform(.5, 1):.2f}"/>')
    # a soft veil over the middle so cards and text stay easy to read
    s.append(f'<radialGradient id="veil" cx=".5" cy=".38" r=".55"><stop offset="0" stop-color="#fdfbf7" stop-opacity="{layout["veil"]}"/><stop offset="1" stop-color="#fdfbf7" stop-opacity="0"/></radialGradient>')
    s.append(f'<rect width="{W}" height="{H}" fill="url(#veil)"/>')
    s.append('</svg>')
    return '\n'.join(s)

WIDE = {
    'ground': 0.9, 'veil': 0.55,
    # (centre x, height, width (fraction of H), filter, opacity, detail)
    'trees': [
        (0.36, 0.36, 0.22, 'far', 0.55, 0.6), (0.62, 0.4, 0.24, 'far', 0.55, 0.6), (0.5, 0.3, 0.18, 'far', 0.45, 0.5),
        (0.27, 0.55, 0.33, None, 0.85, 0.8), (0.76, 0.6, 0.36, None, 0.85, 0.8),
        (0.09, 0.8, 0.48, None, 1, 1.1), (0.92, 0.74, 0.45, None, 1, 1.1),
    ],
    'gifts': [(0.03, 70, 52, '#fffdf9', '#d4ae5a'), (0.13, 54, 40, '#efe3cf', '#ffffff'), (0.155, 46, 64, '#ffffff', '#e2bdb6'),
              (0.86, 64, 50, '#ffffff', '#cfa24a'), (0.955, 50, 38, '#f2e6d3', '#ffffff')],
}
TALL = {
    'ground': 0.93, 'veil': 0.6,
    'trees': [
        (0.5, 0.3, 0.2, 'far', 0.5, 0.5), (0.2, 0.36, 0.22, 'far', 0.6, 0.6), (0.82, 0.34, 0.21, 'far', 0.6, 0.6),
        (0.14, 0.56, 0.36, None, 1, 1.0), (0.89, 0.5, 0.33, None, 1, 1.0),
    ],
    'gifts': [(0.18, 60, 46, '#fffdf9', '#d4ae5a'), (0.27, 46, 36, '#efe3cf', '#ffffff'), (0.72, 56, 44, '#ffffff', '#e2bdb6'), (0.8, 44, 34, '#f2e6d3', '#d4ae5a')],
}
out = sys.argv[1]
open(f'{out}/xmas-wide.svg', 'w').write(scene(1600, 1000, WIDE, 7))
open(f'{out}/xmas-tall.svg', 'w').write(scene(800, 1500, TALL, 11))
