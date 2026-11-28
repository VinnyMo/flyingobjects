"""Build the licensed GeoNames town gazetteer and Stellarium/HYG star figures."""
import argparse
import csv
import gzip
import io
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("cities1000_zip")
parser.add_argument("stellarium_modern_json")
parser.add_argument("hyg_csv_gz")
args = parser.parse_args()

with zipfile.ZipFile(args.cities1000_zip) as archive:
    # Bucket by latitude so the browser can query only nearby rows.
    towns = []
    for line in io.TextIOWrapper(archive.open("cities1000.txt"), encoding="utf-8"):
        row = line.rstrip("\n").split("\t")
        towns.append((float(row[4]), float(row[5]), row[1]))
    towns.sort()
    data = "".join(f"{lat:.4f}\t{lon:.4f}\t{name}\n" for lat, lon, name in towns)
    (ROOT / "public/towns-v1.tsv.gz").write_bytes(gzip.compress(data.encode(), mtime=0))
with gzip.open(args.hyg_csv_gz, "rt", encoding="utf-8") as src:
    stars = {int(row["hip"]): [round(float(row["ra"])*15, 5), round(float(row["dec"]), 5)]
             for row in csv.DictReader(src) if row["hip"]}
figures = []
for region in json.loads(Path(args.stellarium_modern_json).read_text())["constellations"]:
    for line in region["lines"]:
        segment = []
        for hip in line:
            if hip in stars:
                segment.append(stars[hip])
            else:
                print(f"{region['id']}: missing HIP {hip}")
                if len(segment) >= 2:
                    figures.append(segment)
                segment = []
        if len(segment) >= 2:
            figures.append(segment)
(ROOT / "src/catalog/figures.json").write_text(json.dumps(figures, separators=(",", ":")) + "\n")
print(f"{len(towns)} towns and {len(figures)} star paths")
