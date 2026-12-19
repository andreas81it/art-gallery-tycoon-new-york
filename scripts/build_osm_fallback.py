import json
import math
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

QUERY = '''[out:json][timeout:120];(
  way["highway"~"^(motorway|trunk|primary|secondary)$"](40.65,-74.05,40.85,-73.85);
  way["natural"="water"](40.65,-74.05,40.85,-73.85);
  way["waterway"="riverbank"](40.65,-74.05,40.85,-73.85);
);out tags geom;'''
ENDPOINT = 'https://overpass.openstreetmap.fr/api/interpreter'


def distance(point, start, end):
    x, y = point
    x1, y1 = start
    x2, y2 = end
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return math.hypot(x - x1, y - y1)
    ratio = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - (x1 + ratio * dx), y - (y1 + ratio * dy))


def simplify(points, tolerance):
    if len(points) <= 2:
        return points
    maximum = 0
    index = 0
    for current_index in range(1, len(points) - 1):
        current = distance(points[current_index], points[0], points[-1])
        if current > maximum:
            maximum = current
            index = current_index
    if maximum > tolerance:
        left = simplify(points[:index + 1], tolerance)
        right = simplify(points[index:], tolerance)
        return left[:-1] + right
    return [points[0], points[-1]]


def convert(source):
    features = []
    for element in source.get('elements', []):
        if element.get('type') != 'way' or len(element.get('geometry', [])) < 2:
            continue
        tags = element.get('tags', {})
        water = tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank'
        kind = 'water' if water else tags.get('highway', 'road')
        points = [[round(item['lon'], 5), round(item['lat'], 5)] for item in element['geometry']]
        points = simplify(points, 0.0001 if water else 0.00005)
        closed = len(points) >= 4 and points[0] == points[-1]
        geometry = {'type': 'Polygon', 'coordinates': [points]} if water and closed else {'type': 'LineString', 'coordinates': points}
        features.append({'type': 'Feature', 'properties': {'kind': kind}, 'geometry': geometry})
    return {'type': 'FeatureCollection', 'features': features}


def main():
    if len(sys.argv) > 1:
        source = json.loads(Path(sys.argv[1]).read_text())
    else:
        url = f'{ENDPOINT}?{urlencode({"data": QUERY})}'
        request = Request(url, headers={'User-Agent': 'ArtGalleryTycoon/0.1'})
        with urlopen(request, timeout=150) as response:
            source = json.load(response)
    collection = convert(source)
    target = Path(__file__).resolve().parents[1] / 'public' / 'data' / 'nyc-osm-base.geojson'
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(collection, separators=(',', ':')))
    print(f'{len(collection["features"])} features written to {target}')


if __name__ == '__main__':
    main()
