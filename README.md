# Toronto City

An early-stage, open-world driving game set in **real Toronto**, running in the browser (Three.js, plain JavaScript, no build step).
The city is generated at load time from **OpenStreetMap** data: roughly 24,000 buildings and 22,000 road segments, from Mirabella / Sunnyside along the lakeshore to Liberty Village, the Exhibition, Harbourfront and the Distillery District.

> Status: prototype by a solo developer. Not released. No downloads or users yet.

![Sunnyside aerial](docs/screenshots/shot_13_sunnyside_aerial.jpg)
![CN Tower at night](docs/screenshots/cn_tower_night_v2.jpg)

## Features
- City builder from OSM: roads with real lane counts and one-ways, sidewalks, kerbs, crosswalks, traffic signals, bridges and the elevated Gardiner on piers, buildings from footprints and `building:part` heights, parks, trees, street furniture, parking lots.
- Landmarks: CN Tower, Rogers Centre, BMO Field, Cinesphere, Princes' Gates and more.
- Driving: slip-based tyre physics, 6-speed automatic gearbox with RPM model, handbrake drifts, nitro, damage and dents, synthesised engine and city sound.
- Traffic: AI cars on the road graph (right-hand traffic, signals, smooth turns), car-to-car collisions, police chase with wanted levels.
- Day/night cycle, rain with wet roads, bloom + ambient occlusion, automatic quality ladder (Low to Ultra) with dynamic resolution.
- Minimap with A* GPS routing, in-game phone app, races with a ghost rival, touch controls for phones.

## Structure
| File | Purpose |
|---|---|
| `toronto.html` | Main game page (whole Toronto strip) |
| `sunnyside.html` | Small Sunnyside crop for faster testing |
| `city.js` | City geometry from OSM data (roads, buildings, signals, trees, bridges) |
| `vehicles.js`, `carphys.js`, `crash.js` | Car models, driving physics, collisions and damage |
| `landmarks.js`, `detail.js` | Landmarks, parking lots, street details |
| `chars.js`, `hero.js`, `mocap.js` | Characters and animation |
| `minimap.js`, `touch.js`, `quality.js`, `post.js` | Map/GPS, touch UI, quality settings, post-processing |
| `osm/*.py` | Scripts that download and prepare the OpenStreetMap data |
| `server.py`, `start_game.bat` | Tiny local dev server (port 8765) |

## Running it
The repository contains the **code and the data pipeline**. Large binary assets (3D models, textures, animations) are **not included** because of their licences and size, so the game will not run from a bare clone yet.

1. Generate map data: run the scripts in `osm/` (they query the OpenStreetMap Overpass API).
2. Provide your own car/character GLB models and textures in `assets/` (see `vehicles.js` and `chars.js` for the expected names).
3. Run `python server.py 8765` and open http://localhost:8765/

A downloadable free web demo with all assets is planned.

## Roadmap
Streaming the city to cut load time, per-car handling profiles, better AI right-of-way, missions and jobs, daily challenges with leaderboards, desktop build.

## Credits
See [CREDITS.md](CREDITS.md). Map data © OpenStreetMap contributors (ODbL).

## Licence
Code: MIT (see [LICENSE](LICENSE)). Third-party assets keep their own licences.
