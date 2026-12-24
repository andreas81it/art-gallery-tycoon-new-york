import argparse
import json
import math
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'public' / 'data' / 'city'
DEFAULT_ENDPOINT = 'https://overpass-api.de/api/interpreter'
OSM_API_ENDPOINT = 'https://api.openstreetmap.org/api/0.6/map'
DEFAULT_CACHE = Path('/tmp/art-gallery-tycoon-city-raw')
GREENWICH_TILE_BOUNDS = [40.7280, -74.0110, 40.7410, -73.9900]
GREENWICH_TILE_LAT = 0.004
GREENWICH_TILE_LON = 0.008

DISTRICTS = [
    {
        'id': 'chelsea',
        'name': 'Chelsea',
        'bounds': [40.7395, -74.0075, 40.7565, -73.9900],
        'center': [-74.0014, 40.7465],
    },
    {
        'id': 'greenwich',
        'name': 'Greenwich Village',
        'bounds': [40.7295, -74.0110, 40.7395, -73.9900],
        'center': [-74.0030, 40.7345],
    },
    {
        'id': 'soho',
        'name': 'SoHo',
        'bounds': [40.7185, -74.0095, 40.7295, -73.9965],
        'center': [-74.0030, 40.7233],
    },
    {
        'id': 'tribeca',
        'name': 'Tribeca',
        'bounds': [40.7075, -74.0165, 40.7185, -73.9965],
        'center': [-74.0086, 40.7163],
    },
]

HIGHWAYS = (
    'motorway|trunk|primary|secondary|tertiary|residential|unclassified|'
    'living_street|pedestrian|service|motorway_link|trunk_link|primary_link|'
    'secondary_link|tertiary_link'
)
ROAD_HIGHWAYS = set(HIGHWAYS.split('|'))
AREA_LANDUSES = {'grass', 'forest', 'recreation_ground'}
AREA_LEISURE = {'park', 'pitch', 'golf_course'}


def query_for(bounds):
    south, west, north, east = bounds
    bbox = f'({south},{west},{north},{east})'
    return f'''[out:json][timeout:240];
(
  way["highway"~"^({HIGHWAYS})$"]{bbox};
  way["building"]{bbox};
  way["natural"="water"]{bbox};
  way["waterway"="riverbank"]{bbox};
  way["leisure"~"^(park|pitch|golf_course)$"]{bbox};
  way["landuse"~"^(grass|forest|recreation_ground)$"]{bbox};
  node["tourism"~"^(museum|gallery|attraction|artwork)$"]{bbox};
  node["amenity"~"^(arts_centre|theatre)$"]{bbox};
  node["shop"~"^(art|gallery)$"]{bbox};
  way["tourism"~"^(museum|gallery|attraction)$"]{bbox};
  way["amenity"~"^(arts_centre|theatre)$"]{bbox};
  way["shop"~"^(art|gallery)$"]{bbox};
);
out body;
>;
out skel qt;'''


def number(value, default=None):
    if value is None:
        return default
    match = re.search(r'-?\d+(?:\.\d+)?', str(value).replace(',', '.'))
    return float(match.group(0)) if match else default


def stable_unit(identifier):
    return ((int(identifier) * 2654435761) % 100000) / 100000


def building_height(tags, identifier):
    explicit = number(tags.get('height'))
    if explicit is not None and 2.5 <= explicit <= 400:
        return round(explicit, 1)
    levels = number(tags.get('building:levels'))
    if levels is not None and 1 <= levels <= 120:
        return round(min(320, levels * 3.25 + 1.2), 1)
    kind = tags.get('building', 'yes')
    defaults = {
        'warehouse': 9.5,
        'industrial': 11.0,
        'retail': 8.5,
        'commercial': 17.0,
        'residential': 15.0,
        'apartments': 19.0,
        'office': 25.0,
        'hotel': 24.0,
        'civic': 14.0,
        'church': 18.0,
        'school': 13.0,
        'university': 18.0,
    }
    base = defaults.get(kind, 12.0)
    return round(base + stable_unit(identifier) * 12.0, 1)


def oneway_value(tags):
    value = tags.get('oneway', '').lower()
    if value in ('-1', 'reverse'):
        return -1
    if value in ('yes', 'true', '1'):
        return 1
    if tags.get('junction') == 'roundabout':
        return 1
    return 0


def inside(bounds, lon, lat, margin=0.0):
    south, west, north, east = bounds
    return south - margin <= lat <= north + margin and west - margin <= lon <= east + margin


def way_center(way, nodes):
    points = [nodes[node_id] for node_id in way.get('nodes', []) if node_id in nodes]
    if not points:
        return None
    return (
        sum(point['lon'] for point in points) / len(points),
        sum(point['lat'] for point in points) / len(points),
    )


def area_kind(tags):
    if tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank':
        return 'water'
    if tags.get('leisure') == 'park':
        return 'park'
    if tags.get('leisure') in ('pitch', 'golf_course'):
        return 'pitch'
    if tags.get('landuse') in AREA_LANDUSES:
        return 'grass'
    return None


def poi_kind(tags):
    for key in ('tourism', 'amenity', 'shop'):
        if key in tags:
            return f'{key}:{tags[key]}'
    return 'poi'


def is_cultural_poi(tags, element_type):
    tourism = tags.get('tourism')
    amenity = tags.get('amenity')
    shop = tags.get('shop')
    tourism_values = {'museum', 'gallery', 'attraction', 'artwork'} if element_type == 'node' else {'museum', 'gallery', 'attraction'}
    return tourism in tourism_values or amenity in {'arts_centre', 'theatre'} or shop in {'art', 'gallery'}


def convert(source, district, generated_at):
    elements = source.get('elements', [])
    source_metadata = source.get('sourceMetadata')
    nodes = {
        int(element['id']): {'lon': float(element['lon']), 'lat': float(element['lat'])}
        for element in elements
        if element.get('type') == 'node' and 'lon' in element and 'lat' in element
    }
    ways = {
        int(element['id']): element
        for element in elements
        if element.get('type') == 'way'
    }
    reference_lon, reference_lat = district['center']
    meters_lon = 111320 * math.cos(math.radians(reference_lat))
    meters_lat = 110540

    def project(lon, lat):
        return [
            round((lon - reference_lon) * meters_lon, 2),
            round((reference_lat - lat) * meters_lat, 2),
        ]

    bounds = district['bounds']
    roads = []
    buildings = []
    areas = []
    pois = []
    used_nodes = set()

    for element in elements:
        if element.get('type') != 'node':
            continue
        tags = element.get('tags', {})
        name = tags.get('name', tags.get('name:en', ''))
        if not name or not is_cultural_poi(tags, 'node'):
            continue
        identifier = int(element['id'])
        lon = float(element['lon'])
        lat = float(element['lat'])
        if not inside(bounds, lon, lat):
            continue
        x, z = project(lon, lat)
        pois.append({
            'id': f'node/{identifier}',
            'name': name,
            'kind': poi_kind(tags),
            'lon': round(lon, 6),
            'lat': round(lat, 6),
            'x': x,
            'z': z,
            'address': ' '.join(filter(None, [tags.get('addr:housenumber'), tags.get('addr:street')])),
        })
        used_nodes.add(identifier)

    for identifier, way in ways.items():
        tags = way.get('tags', {})
        references = [int(node_id) for node_id in way.get('nodes', []) if int(node_id) in nodes]
        if len(references) < 2:
            continue
        center = way_center(way, nodes)
        if center is None:
            continue
        lon, lat = center
        highway = tags.get('highway')
        if highway in ROAD_HIGHWAYS:
            roads.append({
                'id': identifier,
                'name': tags.get('name', tags.get('name:en', '')),
                'highway': highway,
                'nodes': references,
                'oneway': oneway_value(tags),
                'access': tags.get('access', ''),
                'lanes': max(1, min(8, int(number(tags.get('lanes'), 1) or 1))),
                'maxspeed': number(tags.get('maxspeed')),
                'service': tags.get('service', ''),
                'bridge': tags.get('bridge', ''),
                'tunnel': tags.get('tunnel', ''),
                'layer': int(number(tags.get('layer'), 0) or 0),
            })
            used_nodes.update(references)
            continue
        if 'building' in tags:
            if not inside(bounds, lon, lat, margin=0.0015):
                continue
            buildings.append({
                'id': identifier,
                'nodes': references,
                'kind': tags.get('building', 'yes'),
                'name': tags.get('name', ''),
                'height': building_height(tags, identifier),
                'levels': max(1, min(100, int(number(tags.get('building:levels'), max(1, round(building_height(tags, identifier) / 3.25))) or 1))),
                'roof': tags.get('roof:shape', ''),
                'material': tags.get('building:material', tags.get('facade:material', '')),
                'color': tags.get('building:colour', tags.get('roof:colour', '')),
            })
            used_nodes.update(references)
            continue
        kind = area_kind(tags)
        intersects_district = inside(bounds, lon, lat, margin=0.0015) or any(
            inside(bounds, nodes[node_id]['lon'], nodes[node_id]['lat'], margin=0.0015)
            for node_id in references
        )
        if kind and intersects_district:
            areas.append({
                'id': identifier,
                'kind': kind,
                'name': tags.get('name', ''),
                'nodes': references,
            })
            used_nodes.update(references)
            continue
        name = tags.get('name', tags.get('name:en', ''))
        if not inside(bounds, lon, lat, margin=0.0015):
            continue
        if name and is_cultural_poi(tags, 'way'):
            x, z = project(lon, lat)
            pois.append({
                'id': f'way/{identifier}',
                'name': name,
                'kind': poi_kind(tags),
                'lon': round(lon, 6),
                'lat': round(lat, 6),
                'x': x,
                'z': z,
                'address': ' '.join(filter(None, [tags.get('addr:housenumber'), tags.get('addr:street')])),
            })
            used_nodes.update(references)

    output_nodes = []
    for identifier in sorted(used_nodes):
        node = nodes[identifier]
        x, z = project(node['lon'], node['lat'])
        output_nodes.append([
            identifier,
            x,
            z,
            round(node['lon'], 6),
            round(node['lat'], 6),
        ])

    pois.sort(key=lambda item: (item['name'].lower(), item['id']))
    return {
        'version': 1,
        'id': district['id'],
        'name': district['name'],
        'bounds': bounds,
        'center': district['center'],
        'projection': {
            'referenceLon': reference_lon,
            'referenceLat': reference_lat,
            'metersPerDegreeLon': round(meters_lon, 3),
            'metersPerDegreeLat': meters_lat,
        },
        'source': {
            **(source_metadata or {
                'name': 'OpenStreetMap',
                'copyright': '© OpenStreetMap contributors',
                'license': 'ODbL 1.0',
                'service': 'Overpass API',
                'osmTimestamp': source.get('osm3s', {}).get('timestamp_osm_base'),
                'query': query_for(bounds),
            }),
            'generatedAt': generated_at,
        },
        'counts': {
            'nodes': len(output_nodes),
            'roads': len(roads),
            'buildings': len(buildings),
            'areas': len(areas),
            'pois': len(pois),
        },
        'nodes': output_nodes,
        'roads': roads,
        'buildings': buildings,
        'areas': areas,
        'pois': pois,
    }


def greenwich_tiles():
    south, west, north, east = GREENWICH_TILE_BOUNDS
    tiles = []
    latitude = south
    while latitude < north - 1e-9:
        longitude = west
        tile_north = min(north, latitude + GREENWICH_TILE_LAT)
        while longitude < east - 1e-9:
            tile_east = min(east, longitude + GREENWICH_TILE_LON)
            tiles.append([round(latitude, 7), round(longitude, 7), round(tile_north, 7), round(tile_east, 7)])
            longitude = tile_east
        latitude = tile_north
    return tiles


def tile_path(cache, bounds):
    south, west, north, east = bounds
    name = f'greenwich-{south:.7f}-{west:.7f}-{north:.7f}-{east:.7f}.osm'
    return cache / 'greenwich-tiles' / name


def download_osm_tile(bounds, cache):
    target = tile_path(cache, bounds)
    if target.exists():
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    south, west, north, east = bounds
    query = urlencode({'bbox': f'{west},{south},{east},{north}'})
    request = Request(
        f'{OSM_API_ENDPOINT}?{query}',
        headers={'User-Agent': 'ArtGalleryTycoon/0.2 city-phase7-build'},
        method='GET',
    )
    for attempt, delay in enumerate((0, 5, 15, 30)):
        if delay:
            print(f'Retry OSM tile {bounds} in {delay}s…', flush=True)
            time.sleep(delay)
        try:
            with urlopen(request, timeout=120) as response:
                payload = response.read()
            try:
                root = ET.fromstring(payload)
            except ET.ParseError as error:
                raise RuntimeError(f'OSM API returned invalid XML for {bounds}: {error}') from error
            if root.tag != 'osm':
                raise RuntimeError(f'OSM API returned an unexpected XML root for {bounds}')
            target.write_bytes(payload)
            print(f'Cached OSM tile {bounds}: {len(payload)} bytes', flush=True)
            return target
        except (HTTPError, URLError, TimeoutError) as error:
            if attempt == 3:
                raise RuntimeError(f'OSM API failed for {bounds}: {error}') from error
            print(f'OSM API temporary failure for {bounds}: {error}', flush=True)
    raise RuntimeError('OSM tile retry loop exhausted')


def parse_osm_tile(path):
    root = ET.parse(path).getroot()
    elements = []
    timestamps = []
    for element in root:
        if element.tag not in ('node', 'way') or element.attrib.get('visible') == 'false':
            continue
        identifier = int(element.attrib['id'])
        timestamp = element.attrib.get('timestamp')
        if timestamp:
            timestamps.append(timestamp)
        tags = {
            tag.attrib['k']: tag.attrib.get('v', '')
            for tag in element
            if tag.tag == 'tag' and 'k' in tag.attrib
        }
        if element.tag == 'node':
            elements.append({
                'type': 'node',
                'id': identifier,
                'lon': float(element.attrib['lon']),
                'lat': float(element.attrib['lat']),
                'tags': tags,
            })
        else:
            elements.append({
                'type': 'way',
                'id': identifier,
                'nodes': [int(nd.attrib['ref']) for nd in element if nd.tag == 'nd'],
                'tags': tags,
            })
    return elements, timestamps


def merge_osm_tiles(paths):
    merged = {}
    timestamps = []
    for path in paths:
        elements, tile_timestamps = parse_osm_tile(path)
        timestamps.extend(tile_timestamps)
        for element in elements:
            key = (element['type'], element['id'])
            current = merged.get(key)
            if current is None or (element['type'] == 'way' and len(element['nodes']) > len(current['nodes'])):
                merged[key] = element
    return list(merged.values()), max(timestamps) if timestamps else None


def fetch_osm_api_tiles(district, cache):
    cache.mkdir(parents=True, exist_ok=True)
    merged_target = cache / f'{district["id"]}.json'
    if merged_target.exists():
        print(f'Using cached {district["name"]} OSM derivative source', flush=True)
        return json.loads(merged_target.read_text())
    paths = [download_osm_tile(bounds, cache) for bounds in greenwich_tiles()]
    elements, timestamp = merge_osm_tiles(paths)
    tile_description = '; '.join(','.join(str(value) for value in bounds) for bounds in greenwich_tiles())
    source = {
        'elements': elements,
        'sourceMetadata': {
            'name': 'OpenStreetMap',
            'copyright': '© OpenStreetMap contributors',
            'license': 'ODbL 1.0',
            'service': 'OpenStreetMap API 0.6 map extracts, cached local tiles',
            'osmTimestamp': timestamp,
            'query': f'Limited build-time OSM API map bbox extracts (south,west,north,east): {tile_description}',
        },
    }
    merged_target.write_text(json.dumps(source, separators=(',', ':'), ensure_ascii=False))
    return source


def fetch(district, endpoint, cache):
    if district['id'] == 'greenwich':
        return fetch_osm_api_tiles(district, cache)
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / f'{district["id"]}.json'
    query = query_for(district['bounds'])
    for attempt, delay in enumerate((0, 8, 20, 45)):
        if delay:
            print(f'Retry {attempt} for {district["name"]} in {delay}s…', flush=True)
            time.sleep(delay)
        request = Request(
            endpoint,
            data=urlencode({'data': query}).encode('utf-8'),
            headers={
                'User-Agent': 'ArtGalleryTycoon/0.2 city-phase1-build',
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            method='POST',
        )
        try:
            with urlopen(request, timeout=270) as response:
                payload = response.read()
                content_type = response.headers.get('Content-Type', '')
            if 'json' not in content_type:
                raise RuntimeError(f'Overpass returned {content_type or "an unknown content type"} instead of JSON')
            source = json.loads(payload)
            if source.get('remark'):
                raise RuntimeError(source['remark'])
            target.write_bytes(payload)
            return source
        except HTTPError as error:
            detail = error.read(500).decode('utf-8', 'replace')
            if attempt == 3:
                raise RuntimeError(f'Overpass HTTP {error.code}: {detail}') from error
            print(f'Overpass HTTP {error.code}; backoff scheduled.', flush=True)
    raise RuntimeError('Overpass retry loop exhausted')


def ring_coordinates(references, nodes):
    coordinates = [[nodes[node_id][3], nodes[node_id][4]] for node_id in references if node_id in nodes]
    if len(coordinates) >= 3 and coordinates[0] != coordinates[-1]:
        coordinates.append(coordinates[0])
    return coordinates


def build_overview():
    features = []
    districts = []
    for district in DISTRICTS:
        path = TARGET / f'{district["id"]}.json'
        if not path.exists():
            continue
        data = json.loads(path.read_text())
        districts.append(data)
        nodes = {int(node[0]): node for node in data['nodes']}
        south, west, north, east = data['bounds']
        features.append({
            'type': 'Feature',
            'properties': {'kind': 'district', 'id': data['id'], 'name': data['name']},
            'geometry': {'type': 'Polygon', 'coordinates': [[
                [west, south], [east, south], [east, north], [west, north], [west, south],
            ]]},
        })
        for road in data['roads']:
            coordinates = [[nodes[node_id][3], nodes[node_id][4]] for node_id in road['nodes'] if node_id in nodes]
            if len(coordinates) < 2:
                continue
            features.append({
                'type': 'Feature',
                'properties': {
                    'kind': 'road', 'osmId': road['id'], 'district': data['id'], 'highway': road['highway'],
                    'name': road['name'], 'oneway': road['oneway'],
                },
                'geometry': {'type': 'LineString', 'coordinates': coordinates},
            })
        for building in data['buildings']:
            coordinates = ring_coordinates(building['nodes'], nodes)
            if len(coordinates) < 4:
                continue
            features.append({
                'type': 'Feature',
                'properties': {
                    'kind': 'building', 'osmId': building['id'], 'district': data['id'], 'name': building['name'],
                    'height': building['height'], 'building': building['kind'],
                },
                'geometry': {'type': 'Polygon', 'coordinates': [coordinates]},
            })
        for area in data['areas']:
            coordinates = ring_coordinates(area['nodes'], nodes)
            if len(coordinates) < 4:
                continue
            features.append({
                'type': 'Feature',
                'properties': {'kind': area['kind'], 'osmId': area['id'], 'district': data['id'], 'name': area['name']},
                'geometry': {'type': 'Polygon', 'coordinates': [coordinates]},
            })
        for poi in data['pois']:
            features.append({
                'type': 'Feature',
                'properties': {'kind': 'poi', 'osmId': poi['id'], 'district': data['id'], 'name': poi['name'], 'poiKind': poi['kind']},
                'geometry': {'type': 'Point', 'coordinates': [poi['lon'], poi['lat']]},
            })
    unique_features = []
    seen = set()
    for feature in features:
        properties = feature.get('properties', {})
        kind = properties.get('kind')
        identifier = properties.get('osmId', properties.get('id'))
        key = (kind, identifier)
        if kind != 'district' and key in seen:
            continue
        seen.add(key)
        unique_features.append(feature)
    overview = {
        'type': 'FeatureCollection',
        'attribution': '© OpenStreetMap contributors · ODbL 1.0',
        'features': unique_features,
    }
    target = TARGET / 'overview.geojson'
    target.write_text(json.dumps(overview, separators=(',', ':'), ensure_ascii=False))
    print(f'Overview: {len(unique_features)} features → {target.stat().st_size} bytes', flush=True)


def main():
    parser = argparse.ArgumentParser(description='Build local, routable OSM district derivatives for the Three.js city module.')
    parser.add_argument('--source-dir', type=Path, help='Read raw <district>.json files instead of querying Overpass.')
    parser.add_argument('--cache-dir', type=Path, default=DEFAULT_CACHE, help='Where downloaded raw responses are cached.')
    parser.add_argument('--endpoint', default=DEFAULT_ENDPOINT)
    parser.add_argument('--only', choices=[district['id'] for district in DISTRICTS])
    args = parser.parse_args()

    TARGET.mkdir(parents=True, exist_ok=True)
    generated_at = datetime.now(timezone.utc).isoformat()
    index = []
    selected = [district for district in DISTRICTS if not args.only or district['id'] == args.only]
    for position, district in enumerate(selected):
        if args.source_dir:
            source = json.loads((args.source_dir / f'{district["id"]}.json').read_text())
        else:
            if position > 0:
                time.sleep(3)
            print(f'Fetching {district["name"]}…', flush=True)
            source = fetch(district, args.endpoint, args.cache_dir)
        collection = convert(source, district, generated_at)
        target = TARGET / f'{district["id"]}.json'
        target.write_text(json.dumps(collection, separators=(',', ':'), ensure_ascii=False))
        index.append({
            'id': collection['id'],
            'name': collection['name'],
            'bounds': collection['bounds'],
            'center': collection['center'],
            'counts': collection['counts'],
            'source': collection['source'],
            'url': f'/data/city/{district["id"]}.json',
        })
        print(f'{district["name"]}: {collection["counts"]} → {target.stat().st_size} bytes', flush=True)

    index_target = TARGET / 'index.json'
    if args.only and index_target.exists():
        existing = json.loads(index_target.read_text())
        by_id = {item['id']: item for item in existing.get('districts', [])}
        by_id.update({item['id']: item for item in index})
        index = [by_id[district['id']] for district in DISTRICTS if district['id'] in by_id]
    index_target.write_text(json.dumps({
        'version': 1,
        'generatedAt': generated_at,
        'attribution': '© OpenStreetMap contributors · ODbL 1.0',
        'districts': index,
    }, separators=(',', ':'), ensure_ascii=False))
    build_overview()


if __name__ == '__main__':
    main()
