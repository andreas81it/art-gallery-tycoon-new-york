import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'public' / 'data' / 'city'
DISTRICT_IDS = ('chelsea', 'greenwich', 'soho', 'tribeca')
BOUNDARIES = (
    ('chelsea', 'greenwich', 40.7395),
    ('greenwich', 'soho', 40.7295),
    ('soho', 'tribeca', 40.7185),
)


def district_for_shared_node(districts_here, latitude):
    for north, south, boundary in BOUNDARIES:
        if north in districts_here and south in districts_here:
            return north if latitude >= boundary else south
    return next(district_id for district_id in DISTRICT_IDS if district_id in districts_here)


def build():
    districts = {
        district_id: json.loads((TARGET / f'{district_id}.json').read_text())
        for district_id in DISTRICT_IDS
    }
    projection = districts['soho']['projection']
    roads = {}
    memberships = {}
    geographic = {}

    for district_id in DISTRICT_IDS:
        data = districts[district_id]
        for road in data['roads']:
            identifier = int(road['id'])
            current = roads.get(identifier)
            if current is None or len(road['nodes']) > len(current['nodes']):
                roads[identifier] = road
            for node_id in road['nodes']:
                memberships.setdefault(int(node_id), set()).add(district_id)
        for node in data['nodes']:
            identifier = int(node[0])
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
        node_districts[str(identifier)] = (
            next(iter(districts_here)) if len(districts_here) == 1
            else district_for_shared_node(districts_here, lat)
        )

    shared_road_pairs = {}
    shared_road_ids = set()
    for left_index, left in enumerate(DISTRICT_IDS):
        left_roads = {int(road['id']) for road in districts[left]['roads']}
        for right in DISTRICT_IDS[left_index + 1:]:
            right_roads = {int(road['id']) for road in districts[right]['roads']}
            shared = left_roads & right_roads
            if shared:
                shared_road_pairs[f'{left}:{right}'] = len(shared)
                shared_road_ids.update(shared)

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
            'osmTimestamp': max((timestamp for timestamp in timestamps if timestamp), default=None),
            'generatedAt': generated_at,
            'query': 'Derived offline from public/data/city/chelsea.json, greenwich.json, soho.json and tribeca.json; no network request or runtime routing service.',
        },
        'counts': {
            'nodes': len(nodes),
            'roads': len(output_roads),
            'sharedNodes': shared_nodes,
            'sharedRoads': len(shared_road_ids),
            'sharedRoadPairs': shared_road_pairs,
        },
        'nodes': nodes,
        'roads': output_roads,
    }
    target = TARGET / 'routing.json'
    target.write_text(json.dumps(result, separators=(',', ':'), ensure_ascii=False))
    print(f"{result['counts']} → {target.stat().st_size} bytes")


if __name__ == '__main__':
    build()
