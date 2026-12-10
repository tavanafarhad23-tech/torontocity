"""Crop corridor_local.json to a small test area (a handful of streets) -> sunnyside_small.json"""
import json, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
R_KEEP = float(sys.argv[1]) if len(sys.argv) > 1 else 230      # keep objects having a point inside this radius (m)
R_CLIP = R_KEEP + 70                                              # clip road polylines beyond this
d = json.load(open(os.path.join(HERE, 'corridor_local.json'), encoding='utf8'))
dist = lambda p: math.hypot(p[0], p[1])
inside = lambda pts, r: any(dist(p) <= r for p in pts)

def clip(pts, r):
    out = [p for p in pts if dist(p) <= r]
    return out if len(out) >= 2 else []

res = {'center': d['center'], 'R': R_KEEP}
res['roads'] = []
for w in d['roads']:
    if w['t'] in ('footway', 'steps', 'service', 'track', 'pedestrian', 'corridor', 'path', 'cycleway') and not inside(w['p'], R_KEEP): continue
    if not inside(w['p'], R_KEEP): continue
    # split the way into pieces that stay inside the clip radius
    piece = []
    for p in w['p']:
        if dist(p) <= R_CLIP: piece.append(p)
        else:
            if len(piece) >= 2: res['roads'].append({**w, 'p': piece})
            piece = []
    if len(piece) >= 2: res['roads'].append({**w, 'p': piece})
res['rails'] = [{**w, 'p': clip(w['p'], R_CLIP)} for w in d['rails'] if inside(w['p'], R_KEEP) and len(clip(w['p'], R_CLIP)) >= 2]
res['buildings'] = [b for b in d['buildings'] if inside(b['p'], R_KEEP)]
res['parks'] = [b for b in d['parks'] if inside(b['p'], R_KEEP)]
res['water'] = [b for b in d['water'] if inside(b['p'], R_KEEP + 60)]
res['trees'] = [p for p in d['trees'] if dist(p) <= R_KEEP]
res['signals'] = [p for p in d['signals'] if dist(p) <= R_KEEP]
res['lamps'] = [p for p in d['lamps'] if dist(p) <= R_KEEP]
res['coast'] = []
json.dump(res, open(os.path.join(HERE, 'sunnyside_small.json'), 'w'), separators=(',', ':'))
names = sorted({w['n'] for w in res['roads'] if w['n']})
print({k: len(v) for k, v in res.items() if isinstance(v, list)})
print('streets:', names)
