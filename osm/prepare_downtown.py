"""Fetch OpenStreetMap tiles for the strip Sunnyside -> BMO Field -> Rogers Centre -> Eaton Centre / Sankofa Square and merge them with corridor_local.json
into city_full.json (same local-metre coordinates: x east, z = -north, origin = Windermere / Sunnyside).
Data (c) OpenStreetMap contributors, ODbL.   Run:  python osm/prepare_downtown.py   (resumable: finished tiles are cached as raw_dt_*.json)"""
import json, math, subprocess, sys, os, time

LAT0, LON0 = 43.63509, -79.46802
HERE = os.path.dirname(os.path.abspath(__file__))
kx = 111320 * math.cos(math.radians(LAT0)); ky = 110540
P = lambda p: [round((p['lon'] - LON0) * kx, 2), round(-(p['lat'] - LAT0) * ky, 2)]

# strip: lon -79.4455 .. -79.3700, lat 43.6290 .. 43.6600, tiles ~1.2 km
LON_EDGES = [-79.4560, -79.4455, -79.4310, -79.4165, -79.4020, -79.3875, -79.3700, -79.3550]
LAT_EDGES = [43.6290, 43.6385, 43.6480, 43.6600]
TILES = [(LAT_EDGES[j], LON_EDGES[i], LAT_EDGES[j + 1], LON_EDGES[i + 1]) for j in range(len(LAT_EDGES) - 1) for i in range(len(LON_EDGES) - 1)]

def overpass(q, out):
    wait = 6
    for attempt in range(8):
        for url in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
            subprocess.run(['curl', '-s', '--max-time', '200', '-A', 'toronto-game-prototype/0.1', '-H', 'Accept: */*',
                            '-o', out, '--data-urlencode', 'data=' + q, url], capture_output=True)
            try:
                j = json.load(open(out, encoding='utf8'))
                if 'elements' in j: return True
            except Exception:
                pass
        print('  busy, waiting', wait, 's', flush=True); time.sleep(wait); wait = min(wait * 2, 60)
    return False

def area(pts):
    return abs(sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))) / 2

def num(x):
    try: return float(str(x).replace('m', '').strip())
    except Exception: return None

out = {'center': [LAT0, LON0], 'roads': [], 'buildings': [], 'rails': [], 'parks': [], 'water': [], 'coast': [], 'trees': [], 'signals': [], 'lamps': []}
seen = set()
for n, (s, w, nn, e) in enumerate(TILES):
    BB = f'({s},{w},{nn},{e})'
    f = os.path.join(HERE, f'raw_dtb_{s}_{w}.json')   # cache keyed by bbox (tile numbers change when columns are added)
    if not os.path.exists(f) or os.path.getsize(f) < 200:
        print('tile', n, BB, flush=True)
        q = (f'[out:json][timeout:180];(way["highway"]{BB};way["building"]{BB};way["building:part"]{BB};way["railway"]{BB};'
             f'way["leisure"~"park|pitch|garden|playground|stadium"]{BB};way["landuse"~"grass|forest|recreation_ground"]{BB};way["natural"~"wood|beach|scrub|water"]{BB};'
             f'way["amenity"="marketplace"]{BB};node["natural"="tree"]{BB};node["highway"="traffic_signals"]{BB};);out geom tags;')
        if not overpass(q, f): print('  FAILED tile', n, flush=True); continue
    for e_ in json.load(open(f, encoding='utf8'))['elements']:
        key = (e_['type'], e_['id'])
        if key in seen: continue
        seen.add(key)
        t = e_.get('tags', {})
        if e_['type'] == 'node':
            pt = [round((e_['lon'] - LON0) * kx, 2), round(-(e_['lat'] - LAT0) * ky, 2)]
            if t.get('natural') == 'tree': out['trees'].append(pt)
            elif t.get('highway') == 'traffic_signals': out['signals'].append(pt)
            continue
        g = e_.get('geometry')
        if not g: continue
        pts = [P(p) for p in g]
        if ('building' in t or 'building:part' in t) and len(pts) > 3:
            pts = pts[:-1] if pts[0] == pts[-1] else pts
            a = area(pts); part = 'building:part' in t
            kind = t.get('building:part') if part else t['building']
            if part and kind == 'yes': kind = t.get('building', 'yes')
            if a < 60 and not part: continue           # sheds etc.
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
        elif t.get('natural') == 'water' and len(pts) > 3:
            out['water'].append({'n': t.get('name', ''), 'p': pts[:-1] if pts[0] == pts[-1] else pts})
        elif len(pts) > 3 and (t.get('leisure') or t.get('landuse') or t.get('natural')):
            out['parks'].append({'k': t.get('leisure') or t.get('landuse') or t.get('natural'), 'p': pts[:-1] if pts[0] == pts[-1] else pts})
print('downtown strip:', {k: (len(v) if isinstance(v, list) else v) for k, v in out.items()}, flush=True)
json.dump(out, open(os.path.join(HERE, 'downtown_local.json'), 'w'), separators=(',', ':'))

# merge with the existing Sunnyside / High Park corridor
base = json.load(open(os.path.join(HERE, 'corridor_local.json'), encoding='utf8'))
for k in ('roads', 'buildings', 'rails', 'parks', 'water', 'coast', 'trees', 'signals', 'lamps'):
    base[k] = base[k] + out[k]
json.dump(base, open(os.path.join(HERE, 'city_full.json'), 'w'), separators=(',', ':'))
print('merged:', {k: (len(v) if isinstance(v, list) else v) for k, v in base.items()}, 'size MB', round(os.path.getsize(os.path.join(HERE, 'city_full.json')) / 1e6, 1), flush=True)
