"""Fetch OpenStreetMap data around a centre and convert it to a compact local-metres JSON for the game.
Data (c) OpenStreetMap contributors, ODbL. Run:  python osm/prepare_osm.py
Local coords: x = east (m), z = -north (m)  -> north is -z, so the camera looks north at yaw 0.
"""
import json, math, subprocess, sys, os, time

LAT0, LON0 = 43.63509, -79.46802           # Windermere Ave / Sunnyside, Toronto
R_MAIN, R_WIDE = 520, 1100                 # metres: roads+buildings, coast+water
HERE = os.path.dirname(os.path.abspath(__file__))

def overpass(q, out):
    wait = 8
    for attempt in range(7):
        for url in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'):
            subprocess.run(['curl', '-s', '--max-time', '150', '-A', 'toronto-game-prototype/0.1', '-H', 'Accept: */*',
                            '-o', out, '--data-urlencode', 'data=' + q, url], capture_output=True)
            try:
                json.load(open(out, encoding='utf8')); print('ok from', url); return
            except Exception:
                pass
        print('busy, waiting', wait, 's'); time.sleep(wait); wait = min(wait * 2, 60)
    sys.exit('overpass failed')

around = lambda r: f'(around:{r},{LAT0},{LON0})'
q_main = f'[out:json][timeout:90];(way["highway"]{around(R_MAIN)};way["building"]{around(R_MAIN)};way["building:part"]{around(R_MAIN)};way["railway"]{around(R_MAIN)};way["leisure"~"park|pitch|garden|playground"]{around(R_MAIN)};way["landuse"~"grass|forest|recreation_ground"]{around(R_MAIN)};way["natural"~"wood|beach|scrub"]{around(R_MAIN)};node["natural"="tree"]{around(R_MAIN)};node["highway"="traffic_signals"]{around(R_MAIN)};node["highway"="street_lamp"]{around(R_MAIN)};);out geom tags;'
q_wide = f'[out:json][timeout:90];(way["natural"~"water|coastline"]{around(R_WIDE)};relation["natural"="water"]{around(R_WIDE)};);out geom tags;'
overpass(q_main, os.path.join(HERE, 'raw_main.json'))
overpass(q_wide, os.path.join(HERE, 'raw_wide.json'))
main = json.load(open(os.path.join(HERE, 'raw_main.json'), encoding='utf8'))['elements']
wide = json.load(open(os.path.join(HERE, 'raw_wide.json'), encoding='utf8'))['elements']

kx = 111320 * math.cos(math.radians(LAT0)); ky = 110540
P = lambda p: [round((p['lon'] - LON0) * kx, 2), round(-(p['lat'] - LAT0) * ky, 2)]

def area(pts):
    return abs(sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))) / 2

out = {'center': [LAT0, LON0], 'roads': [], 'buildings': [], 'rails': [], 'parks': [], 'water': [], 'coast': [], 'trees': [], 'signals': [], 'lamps': []}
for e in main:
    t = e.get('tags', {})
    if e['type'] == 'node':
        pt = [round((e['lon'] - LON0) * kx, 2), round(-(e['lat'] - LAT0) * ky, 2)]
        if t.get('natural') == 'tree': out['trees'].append(pt)
        elif t.get('highway') == 'traffic_signals': out['signals'].append(pt)
        elif t.get('highway') == 'street_lamp': out['lamps'].append(pt)
        continue
    g = e.get('geometry');
    if not g: continue
    pts = [P(p) for p in g]
    if ('building' in t or 'building:part' in t) and len(pts) > 3:
        pts = pts[:-1] if pts[0] == pts[-1] else pts
        a = area(pts); part = 'building:part' in t
        kind = t.get('building:part') if part else t['building']
        if part and kind == 'yes': kind = t.get('building', 'yes')
        def num(x):
            try: return float(str(x).replace('m', '').strip())
            except Exception: return None
        lv = num(t.get('building:levels')); hm = num(t.get('height'))
        if hm is None and lv is not None: hm = lv * 3.3 + 0.8
        mh = num(t.get('min_height'))
        if mh is None and num(t.get('building:min_level')) is not None: mh = num(t.get('building:min_level')) * 3.3
        known = hm is not None
        if hm is None:
            if kind in ('detached', 'house', 'semidetached_house'): hm = 8.5
            elif kind == 'terrace': hm = 9.5
            elif kind in ('garage', 'garages', 'shed', 'roof', 'service', 'carport'): hm = 3.5
            elif kind == 'retail': hm = 8
            elif kind == 'construction': hm = 20
            elif a > 1500: hm = 22
            elif a > 400: hm = 12
            else: hm = 9
        out['buildings'].append({'k': kind, 'h': round(hm, 1), 'mh': round(mh or 0, 1), 'a': round(a), 'p': pts, 'part': part, 'known': known,
                                 'c': t.get('building:colour') or '', 'm': t.get('building:material') or '', 'rs': t.get('roof:shape') or '',
                                 'rc': t.get('roof:colour') or '', 'n': t.get('name', '')})
    elif 'highway' in t:
        out['roads'].append({'t': t['highway'], 'n': t.get('name', ''), 'l': int(t['lanes']) if t.get('lanes', '').isdigit() else None,
                             'o': t.get('oneway') == 'yes', 'br': t.get('bridge') in ('yes', 'viaduct'), 'tn': t.get('tunnel') == 'yes', 'p': pts})
    elif 'railway' in t:
        out['rails'].append({'t': t['railway'], 'p': pts})
    elif len(pts) > 3 and (t.get('leisure') or t.get('landuse') or t.get('natural')):
        out['parks'].append({'k': t.get('leisure') or t.get('landuse') or t.get('natural'), 'p': pts[:-1] if pts[0] == pts[-1] else pts})
for e in wide:
    t = e.get('tags', {})
    if e['type'] == 'way' and e.get('geometry'):
        pts = [P(p) for p in e['geometry']]
        if t.get('natural') == 'coastline': out['coast'].append(pts)
        elif t.get('natural') == 'water' and pts[0] == pts[-1] and len(pts) > 3: out['water'].append({'n': t.get('name', ''), 'p': pts[:-1]})
    elif e['type'] == 'relation':
        for m in e.get('members', []):
            if m.get('role') == 'outer' and m.get('geometry'):
                pts = [P(p) for p in m['geometry']]
                if len(pts) > 3: out['water'].append({'n': 'rel', 'p': pts[:-1] if pts[0] == pts[-1] else pts})
json.dump(out, open(os.path.join(HERE, 'sunnyside_local.json'), 'w'), separators=(',', ':'))
print({k: (len(v) if isinstance(v, list) else v) for k, v in out.items()})
