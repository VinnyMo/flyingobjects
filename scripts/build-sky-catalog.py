"""Build bundled catalogs from HYG v4.0 CSV.gz and Natural Earth 110m places GeoJSON."""
import csv
import gzip
import json
import math
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = root / "src/catalog"


def write(name, data):
    (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


with gzip.open(sys.argv[1], "rt") as stream:
    stars = [[round(float(s["ra"]) * 15, 5), round(float(s["dec"]), 5), float(s["mag"]), s["proper"]]
             for s in csv.DictReader(stream) if s["id"] != "0" and float(s["mag"]) <= 3.5]
write("stars.json", sorted(stars, key=lambda s: s[2]))
cities = [p["properties"] for p in json.loads(Path(sys.argv[2]).read_text())["features"]]
write("cities.json", [[p["name"], round(p["latitude"], 4), round(p["longitude"], 4)]
                      for p in sorted(cities, key=lambda p: -p["pop_max"])])

# Recover the finite boundaries between the library's piecewise-constant B1875 regions.
source = (root / "node_modules/astronomy-engine/astronomy.js").read_text()
def table(name):
    return source.split("const " + name + " = [", 1)[1].split("];", 1)[0]

names = re.findall(r"\['(\w+)', '([^']+)'\]", table("ConstelNames"))
rows = [json.loads("[" + row + "]") for row in re.findall(r"\[([^\]]+)\]", table("ConstelBounds"))]
assert len(names) == 88 and len(rows) == 357
xs = sorted({n for _, left, right, _ in rows for n in (left, right)})
ys = sorted({dec for *_, dec in rows} | {2160})
grid = [[next(i for i, left, right, bottom in rows if left <= x < right and bottom <= y)
         for x in xs[:-1]] for y in ys[:-1]]
edges = []
def runs(values, coords, fixed, vertical):
    start = None
    for j, value in enumerate([*values, False]):
        if value and start is None:
            start = coords[j]
        elif not value and start is not None:
            a, b = start/24, coords[j]/24
            edges.append([fixed/24, a, fixed/24, b] if vertical else [a, fixed/24, b, fixed/24])
            start = None

for i, x in enumerate(xs[:-1]):
    runs([row[i] != row[i-1] for row in grid], ys, x, True)
for j in range(1, len(grid)):
    runs([a != b for a, b in zip(grid[j-1], grid[j])], xs, ys[j], False)

# Pick a label inside each region, close to its area-weighted spherical center.
cells = [[] for _ in names]
for j, row in enumerate(grid):
    for i, region in enumerate(row):
        a = math.radians((xs[i]+xs[i+1])/48)
        d = math.radians((ys[j]+ys[j+1])/48)
        vec = (math.cos(d)*math.cos(a), math.cos(d)*math.sin(a), math.sin(d))
        cells[region].append((a,d,vec,(xs[i+1]-xs[i])*(ys[j+1]-ys[j])*math.cos(d)))
labels = []
for (symbol, name), points in zip(names, cells):
    mean = [sum(v[k]*weight for _,_,v,weight in points) for k in range(3)]
    a,d,*_ = max(points, key=lambda p: sum(u*v for u,v in zip(p[2],mean)))
    labels.append(["Antlia" if symbol == "Ant" else name, round(math.degrees(a),5), round(math.degrees(d),5)])
write("regions.json", {"edges":[[round(x,6) for x in e] for e in edges],"labels":labels})
