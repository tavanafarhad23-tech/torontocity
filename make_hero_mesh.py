"""Rebuild hero meshes from the original Hunyuan3D shape:
   - relax the hands (fingers curl inward a little and come together)
   - decimate: hero_game.glb (90k faces, richer face/hands) and hero_ped.glb (10k faces)
Run from D:\\Claude\\toronto_game :  python make_hero_mesh.py
"""
import numpy as np, trimesh

m = trimesh.load('model/hero_shape.glb', force='mesh')
b = m.bounds
m.apply_translation([-(b[0][0] + b[1][0]) / 2, -b[0][1], -(b[0][2] + b[1][2]) / 2])
v = m.vertices.copy()

W = np.array([0.53, 0.91]); T = np.array([0.58, 0.76])      # left wrist and fingertip (x,y)
a = (T - W) / np.linalg.norm(T - W)
for s in (1, -1):
    Ws = np.array([s * W[0], W[1]]); As = np.array([s * a[0], a[1]])
    region = (v[:, 1] < 0.95) & (s * v[:, 0] > 0.44)
    idx = np.where(region)[0]
    p = v[idx][:, :2] - Ws
    u = p @ As
    curl = np.clip((u - 0.07) / 0.08, 0, 1) * 0.95                 # radians, grows towards the fingertips
    K = Ws + As * 0.07
    ang = -s * curl                                                # fingertips move towards the body
    rel = v[idx][:, :2] - K
    c, sn = np.cos(ang), np.sin(ang)
    x2 = rel[:, 0] * c - rel[:, 1] * sn
    y2 = rel[:, 0] * sn + rel[:, 1] * c
    new = np.stack([x2, y2], axis=1) + K
    mix = (curl > 0)
    v[idx[mix], 0] = new[mix, 0]; v[idx[mix], 1] = new[mix, 1]
    # bring fingers together (front/back axis)
    zc = v[idx, 2].mean()
    ramp = np.clip((u - 0.03) / 0.06, 0, 1)
    v[idx, 2] = zc + (v[idx, 2] - zc) * (1 - 0.30 * ramp)

m.vertices = v
for name, faces in (('hero_game', 90000), ('hero_ped', 10000)):
    g = m.simplify_quadric_decimation(face_count=faces)
    g.merge_vertices(); g.update_faces(g.nondegenerate_faces()); g.remove_unreferenced_vertices()
    trimesh.repair.fix_normals(g)
    g.export(f'model/{name}.glb')
    print(name, len(g.faces), g.bounds.round(3).tolist())
