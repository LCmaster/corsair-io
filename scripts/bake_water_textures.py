"""
Offline PBR Texture Baker for Corsair Ocean System.
Generates mathematically seamless, toroidal normal, caustic, and foam textures
and saves them directly into client/static/textures/water/.
"""

import os
import math
import numpy as np
from PIL import Image

OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "..", "client", "static", "textures", "water")

def bake_water_normal(size=1024, filename="water_normal.png"):
    print(f"Baking seamless water normal map ({size}x{size})...")
    u = np.linspace(0, 1, size, endpoint=False)
    v = np.linspace(0, 1, size, endpoint=False)
    U, V = np.meshgrid(u, v)

    # Multi-harmonic periodic wave parameters: (kx, ky, amplitude, phase)
    # Integer wave numbers guarantee perfect toroidal seamlessness U=0 == U=1
    harmonics = [
        (1, 2, 0.40, 0.2),
        (3, -1, 0.28, 1.1),
        (-2, 4, 0.22, 2.3),
        (5, 3, 0.16, 0.7),
        (-4, 6, 0.12, 3.1),
        (7, -5, 0.09, 1.8),
        (-8, 9, 0.06, 0.5),
        (11, 7, 0.04, 2.9),
        (13, -11, 0.03, 1.4),
        (-15, 14, 0.02, 3.8),
        (19, 17, 0.015, 0.9),
        (-22, -21, 0.01, 2.1)
    ]

    dh_du = np.zeros((size, size), dtype=np.float32)
    dh_dv = np.zeros((size, size), dtype=np.float32)

    two_pi = 2.0 * np.pi
    for kx, ky, amp, phase in harmonics:
        arg = two_pi * (kx * U + ky * V) + phase
        c = amp * np.cos(arg)
        dh_du += c * (two_pi * kx)
        dh_dv += c * (two_pi * ky)

    # Scale factor for tangent space normal strength
    strength = 0.08
    nx = -dh_du * strength
    ny = -dh_dv * strength
    nz = np.ones((size, size), dtype=np.float32)

    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= length
    ny /= length
    nz /= length

    # Map [-1, 1] to [0, 255]
    r = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    g = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    b = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    a = np.full((size, size), 255, dtype=np.uint8)

    rgba = np.stack([r, g, b, a], axis=-1)
    img = Image.fromarray(rgba, mode="RGBA")
    out_path = os.path.join(OUTPUT_DIR, filename)
    img.save(out_path, format="PNG", optimize=True)
    print(f"Saved: {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def bake_water_caustic(size=512, filename="water_caustic.png"):
    print(f"Baking seamless water caustic texture ({size}x{size})...")
    np.random.seed(42)

    def generate_voronoi_layer(grid_n, power=3.5, contrast=3.2):
        # Grid of jittered seed points with periodic boundary
        jitter = np.random.uniform(0.15, 0.85, (grid_n, grid_n, 2))
        
        # Pixel coordinates mapped to grid units
        u = np.linspace(0, grid_n, size, endpoint=False)
        v = np.linspace(0, grid_n, size, endpoint=False)
        U, V = np.meshgrid(u, v)

        i_base = np.floor(U).astype(int)
        j_base = np.floor(V).astype(int)

        d1 = np.full((size, size), 999.0, dtype=np.float32)
        d2 = np.full((size, size), 999.0, dtype=np.float32)

        # Check 3x3 neighboring cells with toroidal wrap
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                ni = (i_base + di) % grid_n
                nj = (j_base + dj) % grid_n

                pt_x = (i_base + di) + jitter[nj, ni, 0]
                pt_y = (j_base + dj) + jitter[nj, ni, 1]

                dx = pt_x - U
                dy = pt_y - V
                dist = np.sqrt(dx * dx + dy * dy)

                # Update 1st and 2nd closest
                mask1 = dist < d1
                mask2 = (~mask1) & (dist < d2)

                d2 = np.where(mask1, d1, np.where(mask2, dist, d2))
                d1 = np.where(mask1, dist, d1)

        diff = d2 - d1
        # Caustic network: filaments at cell edges where d2 ~ d1 (diff -> 0)
        caustic = np.clip(1.0 - diff * contrast, 0.0, 1.0)
        return np.power(caustic, power)

    # Combine two octaves for broad webs + fine sharp threads
    c1 = generate_voronoi_layer(grid_n=10, power=4.0, contrast=3.5)
    c2 = generate_voronoi_layer(grid_n=20, power=3.2, contrast=3.8)

    caustic_combined = np.clip(c1 * 0.7 + c2 * 0.45, 0.0, 1.0)

    # Bright caustic web with subtle blue-cyan tint
    r = np.clip(caustic_combined * 255.0, 0, 255).astype(np.uint8)
    g = np.clip(caustic_combined * 252.0, 0, 255).astype(np.uint8)
    b = np.clip(caustic_combined * 240.0, 0, 255).astype(np.uint8)
    a = np.clip(caustic_combined * 255.0, 0, 255).astype(np.uint8)

    rgba = np.stack([r, g, b, a], axis=-1)
    img = Image.fromarray(rgba, mode="RGBA")
    out_path = os.path.join(OUTPUT_DIR, filename)
    img.save(out_path, format="PNG", optimize=True)
    print(f"Saved: {out_path} ({os.path.getsize(out_path) // 1024} KB)")


def bake_water_foam(size=512, filename="water_foam.png"):
    print(f"Baking seamless cellular water foam texture ({size}x{size})...")
    np.random.seed(1337)

    grid_n = 16
    jitter = np.random.uniform(0.1, 0.9, (grid_n, grid_n, 2))

    u = np.linspace(0, grid_n, size, endpoint=False)
    v = np.linspace(0, grid_n, size, endpoint=False)
    U, V = np.meshgrid(u, v)

    i_base = np.floor(U).astype(int)
    j_base = np.floor(V).astype(int)

    d1 = np.full((size, size), 999.0, dtype=np.float32)
    d2 = np.full((size, size), 999.0, dtype=np.float32)

    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            ni = (i_base + di) % grid_n
            nj = (j_base + dj) % grid_n

            pt_x = (i_base + di) + jitter[nj, ni, 0]
            pt_y = (j_base + dj) + jitter[nj, ni, 1]

            dx = pt_x - U
            dy = pt_y - V
            dist = np.sqrt(dx * dx + dy * dy)

            mask1 = dist < d1
            mask2 = (~mask1) & (dist < d2)

            d2 = np.where(mask1, d1, np.where(mask2, dist, d2))
            d1 = np.where(mask1, dist, d1)

    # Cellular bubble rims: rim is where d1 is near outer radius or d2 - d1 is small
    edge = d2 - d1
    bubble_rim = np.clip(1.0 - np.abs(d1 - 0.38) * 4.0, 0.0, 1.0)
    inter_cell = np.clip(1.0 - edge * 4.0, 0.0, 1.0)
    foam_pattern = np.clip(bubble_rim * 0.7 + inter_cell * 0.5, 0.0, 1.0)
    foam_pattern = np.power(foam_pattern, 1.8)

    # Crisp white froth with alpha mask
    r = np.full((size, size), 255, dtype=np.uint8)
    g = np.full((size, size), 255, dtype=np.uint8)
    b = np.full((size, size), 255, dtype=np.uint8)
    a = np.clip(foam_pattern * 255.0, 0, 255).astype(np.uint8)

    rgba = np.stack([r, g, b, a], axis=-1)
    img = Image.fromarray(rgba, mode="RGBA")
    out_path = os.path.join(OUTPUT_DIR, filename)
    img.save(out_path, format="PNG", optimize=True)
    print(f"Saved: {out_path} ({os.path.getsize(out_path) // 1024} KB)")


if __name__ == "__main__":
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    bake_water_normal()
    bake_water_caustic()
    bake_water_foam()
    print("All PBR water textures baked successfully!")

