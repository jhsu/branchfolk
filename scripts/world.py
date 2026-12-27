"""Build the offline atlas from Natural Earth's public domain vector data."""
import json
from urllib.request import urlopen
from pathlib import Path

def features(name):
    url = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_" + name + ".geojson"
    return json.load(urlopen(url))["features"]

with Path("apps/web/world.tsv").open("w") as out:
    for shape in features("110m_land"):
        ring = shape["geometry"]["coordinates"][0]
        if len(ring) > 10:
            print("land", *(f"{x:.1f},{y:.1f}" for x,y in ring), sep="\t", file=out)
    for city in features("10m_populated_places_simple"):
        p = city["properties"]
        print(p["name"], p["adm1name"] or "", p["adm0name"], p["iso_a2"] or "",
              f'{p["longitude"]:.3f}', f'{p["latitude"]:.3f}', sep="\t", file=out)
