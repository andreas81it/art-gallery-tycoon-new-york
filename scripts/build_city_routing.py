import json
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'public' / 'data' / 'city'
DISTRICT_IDS = ('soho', 'tribeca')
BOUNDARY_LAT = 40.7185


def build():
    districts = {
        district_id: json.loads((TARGET / f'{district_id}.json').read_text())
        for district_id in DISTRICT_IDS
    }
    projection = districts['soho']['projection']
    roads = {}
    memberships = {}
    geographic = {}
    shared_road_ids = None

    for district_id in DISTRICT_IDS:
        data = districts[district_id]
        road_ids = {int(road['id']) for road in data['roads']}
        shared_road_ids = road_ids if shared_road_ids is None else shared_road_ids & road_ids
        for road in data['roads']:
            identifier = int(road['id'])
            current = roads.get(identifier)
            if current is None or len(road['nodes']) > len(current['nodes']):
                roads[identifier] = road
            for node_id in road['nodes']:
                memberships.setdefault(int(node_id), set()).add(district_id)
        for node in data['nodes']:
            identifier = int(node[0])
            if identifier in memberships:
                geographic[identifier] = (float(node[3]), float(node[4]))

    for district_id in DISTRICT_IDS:
        for node in districts[district_id]['nodes']:
            identifier = int(node[0])
            if identifier in memberships:
                geographic[identifier] = (float(node[3]), float(node[4]))

    missing = sorted(set(memberships) - set(geographic))
    if missing:
        raise RuntimeError(f'Missing geographic coordinates for {len(missing)} road nodes')

    nodes = []
    node_districts = {}
    for identifier in sorted(memberships):
        lon, lat = geographic[identifier]
        x = round((lon - projection['referenceLon']) * projection['metersPerDegreeLon'], 2)
        z = round((projection['referenceLat'] - lat) * projection['metersPerDegreeLat'], 2)
        nodes.append([identifier, x, z, round(lon, 6), round(lat, 6)])
        districts_here = memberships[identifier]
        if len(districts_here) == 1:
            node_districts[str(identifier)] = next(iter(districts_here))
        else:
            node_districts[str(identifier)] = 'soho' if lat >= BOUNDARY_LAT else 'tribeca'

    output_roads = [roads[identifier] for identifier in sorted(roads)]
    shared_nodes = sum(1 for districts_here in memberships.values() if len(districts_here) > 1)
    generated_at = datetime.now(timezone.utc).isoformat()
    timestamps = [data['source'].get('osmTimestamp') for data in districts.values()]
    result = {
        'version': 1,
        'districtIds': list(DISTRICT_IDS),
        'bounds': [
            min(data['bounds'][0] for data in districts.values()),
            min(data['bounds'][1] for data in districts.values()),
            max(data['bounds'][2] for data in districts.values()),
            max(data['bounds'][3] for data in districts.values()),
        ],
        'projection': projection,
        'nodeDistricts': node_districts,
        'source': {
            'name': 'OpenStreetMap',
            'copyright': '© OpenStreetMap contributors',
            'license': 'ODbL 1.0',
            'service': 'Local district derivatives',
            'osmTimestamp': max(timestamp for timestamp in timestamps if timestamp),
            'generatedAt': generated_at,
            'query': 'Derived offline from public/data/city/soho.json and tribeca.json; no network request or runtime routing service.',
        },
        'counts': {
            'nodes': len(nodes),
            'roads': len(output_roads),
            'sharedNodes': shared_nodes,
            'sharedRoads': len(shared_road_ids or set()),
        },
        'nodes': nodes,
        'roads': output_roads,
    }
    target = TARGET / 'routing.json'
    target.write_text(json.dumps(result, separators=(',', ':'), ensure_ascii=False))
    print(f"{result['counts']} → {target.stat().st_size} bytes")


if __name__ == '__main__':
    build()
