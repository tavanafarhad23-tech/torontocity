"""Dev server for the game: always fresh files (no cache), '/' opens the main game, '/__stamp' reports the newest file time
so open pages can reload themselves when a file changes.  Run:  python server.py   (port 8765)"""
import http.server, socketserver, os, json, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
MAIN = '/toronto.html'
EXT = ('.html', '.js', '.json', '.png', '.jpg', '.jpeg', '.glb', '.fbx', '.css')
SKIP = {'backups', '.git', 'node_modules', '__pycache__'}

def newest():
    t = 0.0
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in SKIP and d != 'osm']      # osm raw files are big and not used live (the *_local json is read by tools, game reads osm/corridor_local.json below)
        for f in fn:
            if f.lower().endswith(EXT):
                try: t = max(t, os.path.getmtime(os.path.join(dp, f)))
                except OSError: pass
    for f in ('osm/corridor_local.json', 'osm/sunnyside_small.json'):
        try: t = max(t, os.path.getmtime(os.path.join(ROOT, f)))
        except OSError: pass
    return t

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache'); self.send_header('Expires', '0')
        super().end_headers()
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/__stamp':
            b = json.dumps({'t': newest()}).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        if p in ('/', '/index.htm'): self.path = MAIN
        return super().do_GET()
    def do_POST(self):   # teaser frame capture: POST /__frame?n=12  (JPEG body) -> D:/Claude/toronto_teaser/frames/00012.jpg (outside ROOT so the auto-reload stamp is not touched)
        from urllib.parse import urlparse, parse_qs
        u = urlparse(self.path)
        if u.path == '/__frame':
            n = int(parse_qs(u.query).get('n', ['0'])[0]); d = 'D:/Claude/toronto_teaser/frames'; os.makedirs(d, exist_ok=True)
            data = self.rfile.read(int(self.headers.get('Content-Length', 0)))
            open(f'{d}/{n:05d}.jpg', 'wb').write(data)
            self.send_response(200); self.send_header('Content-Length', '2'); self.end_headers(); self.wfile.write(b'ok'); return
        self.send_response(404); self.end_headers()
    def log_message(self, *a): pass

class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True; allow_reuse_address = True

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f'Game: http://localhost:{port}/   (Ctrl+C to stop)')
    S(('0.0.0.0', port), H).serve_forever()
