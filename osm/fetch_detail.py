"""Extra street/park detail around Mirabella / Sunnyside: parking lots, stalls, benches, lamps, bins, fences, playground, picnic tables, toilets. (c) OpenStreetMap contributors, ODbL"""
import json, math, subprocess, os
LAT0, LON0 = 43.63509, -79.46802
kx = 111320 * math.cos(math.radians(LAT0)); ky = 110540
BBS = ['(43.6318,-79.4725,43.6372,-79.4615)','(43.6300,-79.4400,43.6480,-79.3950)','(43.6360,-79.3950,43.6480,-79.3700)','(43.6460,-79.3700,43.6560,-79.3520)']
def query(BB):
    return (f'[out:json][timeout:120];(way["amenity"="parking"]{BB};way["amenity"="parking_space"]{BB};node["amenity"~"bench|waste_basket|drinking_water|toilets|bicycle_parking|shelter"]{BB};'
     f'node["leisure"~"picnic_table|firepit"]{BB};way["leisure"~"playground|pitch|picnic_table"]{BB};way["barrier"~"fence|wall|hedge|bollard"]{BB};node["barrier"="bollard"]{BB};'
     f'node["highway"~"street_lamp|crossing|bus_stop"]{BB};way["highway"~"footway|path|cycleway|steps|pedestrian"]{BB};way["natural"~"beach|sand"]{BB};way["man_made"~"pier|breakwater|groyne"]{BB};way["waterway"="dock"]{BB};);out geom tags;')
here = os.path.dirname(os.path.abspath(__file__)); raw = os.path.join(here, 'raw_detail.json')
import time
els = []
for bi, BB in enumerate(BBS):
    ok = False
    for attempt in range(6):
        for url in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
            subprocess.run(['curl','-s','--max-time','170','-A','toronto-game-prototype/0.1','-o',raw,'--data-urlencode','data='+query(BB),url],capture_output=True)
            try:
                j = json.load(open(raw,encoding='utf8'))
                if 'elements' in j: els += j['elements']; ok = True; break
            except Exception: pass
        if ok: break
        print('busy, retry', bi, flush=True); time.sleep(10 * (attempt + 1))
    print('bbox', bi, 'ok' if ok else 'FAILED', len(els), flush=True)
P = lambda p: [round((p['lon']-LON0)*kx,2), round(-(p['lat']-LAT0)*ky,2)]
out = {'parking':[], 'spaces':[], 'points':[], 'ways':[]}
seen = set()
for e in els:
    if (e['type'], e['id']) in seen: continue
    seen.add((e['type'], e['id']))
    t = e.get('tags',{})
    if e['type']=='node':
        out['points'].append({'k':t.get('amenity') or t.get('leisure') or t.get('barrier') or t.get('highway'),'p':P(e)}); continue
    pts=[P(p) for p in e.get('geometry',[])]
    if len(pts)<2: continue
    if t.get('amenity')=='parking': out['parking'].append({'p':pts,'t':t.get('parking','surface'),'cap':t.get('capacity','')})
    elif t.get('amenity')=='parking_space': out['spaces'].append(pts)
    else: out['ways'].append({'k':t.get('leisure') or t.get('barrier') or t.get('highway') or t.get('natural') or t.get('man_made') or t.get('waterway'),'p':pts})
json.dump(out,open(os.path.join(here,'detail_local.json'),'w'),separators=(',',':'))
print({k:len(v) for k,v in out.items()})
from collections import Counter
print(Counter(p['k'] for p in out['points']), Counter(w['k'] for w in out['ways']))
