import csv
import hashlib
import json
import random
import re
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'public' / 'museum'
CSV_URL = 'https://media.githubusercontent.com/media/metmuseum/openaccess/master/MetObjects.csv'
API = 'https://collectionapi.metmuseum.org/public/collection/v1/objects'
USER_AGENT = 'ArtGalleryTycoon/0.1 (local educational game; Met Open Access asset collection)'
GROUPS = {
    'photograph': 60,
    'sculpture': 60,
    'painting': 50,
    'print': 30,
    'drawing': 20,
    'design': 20,
}


def download_file(url, target):
    request = Request(url, headers={'User-Agent': USER_AGENT})
    with urlopen(request, timeout=90) as response:
        content = response.read()
        content_type = response.headers.get('Content-Type', '')
    target.write_bytes(content)
    return content_type, len(content)


def groups(row):
    department = row['Department'].lower()
    classification = row['Classification'].lower()
    name = row['Object Name'].lower()
    medium = row['Medium'].lower()
    result = []
    if row['Is Public Domain'] != 'True':
        return result
    if department == 'photographs' or 'photographs' in classification:
        result.append('photograph')
    sculpture_name = any(value in name for value in ['sculpture', 'statue', 'statuette', 'bust', 'relief', 'figure'])
    if 'sculpture' in classification or (sculpture_name and 'prints' not in classification and 'drawings' not in department):
        result.append('sculpture')
    if ('paintings' in classification or name == 'painting') and 'prints' not in classification:
        result.append('painting')
    if ('prints' in classification or name == 'print') and any(value in medium for value in ['etching', 'engraving', 'lithograph', 'woodcut', 'screenprint', 'serigraph', 'drypoint', 'aquatint']):
        result.append('print')
    if ('drawing' in name or 'watercolor' in name or ('watercolor' in medium and 'prints' not in classification)) and name != 'print':
        result.append('drawing')
    design_name = any(value in name for value in ['vase', 'bowl', 'plate', 'ewer', 'pitcher', 'mug', 'chair', 'table', 'textile', 'panel', 'necklace', 'brooch', 'ring', 'beaker', 'cup', 'teapot', 'glass'])
    if design_name and ('decorative arts' in department or any(value in classification for value in ['ceramics', 'glass', 'textiles', 'furniture', 'metalwork', 'jewelry'])):
        result.append('design')
    return result


def sample(csv_path):
    randoms = {group: random.Random(f'met-{group}-2026') for group in GROUPS}
    counts = {group: 0 for group in GROUPS}
    samples = {group: [] for group in GROUPS}
    with csv_path.open(encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            for group in groups(row):
                counts[group] += 1
                capacity = GROUPS[group] * 5
                current = samples[group]
                if len(current) < capacity:
                    current.append(row)
                else:
                    index = randoms[group].randint(0, counts[group] - 1)
                    if index < capacity:
                        current[index] = row
    return samples, counts


def candidates(rows, target):
    rows = sorted(rows, key=lambda row: hashlib.sha256(row['Object ID'].encode()).hexdigest())
    selected = []
    artists = {}
    for row in rows:
        artist = row['Artist Display Name'] or 'Unknown'
        if artists.get(artist, 0) >= 2:
            continue
        artists[artist] = artists.get(artist, 0) + 1
        selected.append(row)
        if len(selected) >= target * 2:
            break
    return selected


def integer(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def optional_integer(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def record(row, detail, group):
    object_id = int(row['Object ID'])
    image = detail.get('primaryImageSmall') or detail.get('primaryImage')
    relative = f'assets/met-{object_id}.jpg'
    target = TARGET / relative
    content_type, size = download_file(image, target)
    if not content_type.startswith('image/') or size < 10000:
        raise RuntimeError(f'Invalid image for Met {object_id}: {content_type}, {size}')
    artist = row['Artist Display Name'] or detail.get('artistDisplayName') or 'Artista non documentato'
    biography = row['Artist Display Bio'] or detail.get('artistDisplayBio') or 'Attribuzione non documentata nel record museale'
    return {
        'id': object_id,
        'group': group,
        'title': row['Title'] or detail.get('title') or f'Opera {object_id}',
        'asset': relative,
        'source': detail.get('objectURL') or f'https://www.metmuseum.org/art/collection/search/{object_id}',
        'imageSource': image,
        'license': 'Public domain / Met Open Access (CC0)',
        'artistId': row['Constituent ID'] or f'unknown-{object_id}',
        'artistName': artist,
        'artistDisplay': biography,
        'birthYear': integer(row['Artist Begin Date']),
        'deathYear': optional_integer(row['Artist End Date']),
        'nationality': row['Artist Nationality'] or row['Culture'] or row['Country'] or 'Non documentata',
        'year': integer(row['Object Begin Date'] or detail.get('objectBeginDate')),
        'dateLabel': row['Object Date'] or detail.get('objectDate') or 'Data non documentata',
        'medium': row['Medium'] or detail.get('medium') or 'Non documentata',
        'classification': row['Classification'] or row['Object Name'] or 'Non documentata',
        'artworkType': row['Object Name'] or 'Non documentato',
        'department': row['Department'] or detail.get('department') or 'The Metropolitan Museum of Art',
        'dimensions': row['Dimensions'] or detail.get('dimensions') or 'Dimensioni non documentate',
        'creditLine': row['Credit Line'] or detail.get('creditLine') or 'The Metropolitan Museum of Art',
        'provenance': row['Credit Line'] or 'Record museale The Metropolitan Museum of Art',
        'terms': [value.strip() for value in row['Tags'].split('|') if value.strip()],
        'style': row['Period'] or row['Classification'] or 'Non specificato nel record museale',
    }


def write_attribution(collection):
    lines = [
        '# Museum asset attribution',
        '',
        'Source: The Metropolitan Museum of Art Open Access. Every record was filtered with `Is Public Domain=True` in the official CSV and verified again through the object API. Images are local copies of the museum `primaryImageSmall` assets. Met Open Access policy: https://www.metmuseum.org/about-the-met/policies-and-documents/open-access. Economic values, availability, owners and market behavior in the game are simulated and are not museum appraisals or statements.',
        '',
    ]
    for item in collection:
        lines.extend([
            f'## Met {item["id"]} — {item["title"]}',
            '',
            f'- Artist: {item["artistName"]}',
            f'- Artist metadata: {item["artistDisplay"].strip() or "Not documented in the museum record"}',
            f'- Nationality / culture: {item["nationality"].strip() or "Not documented"}',
            f'- Birth / death years: {item["birthYear"] or "Not documented"} / {item["deathYear"] or "Not documented"}',
            f'- Date: {item["dateLabel"]}',
            f'- Medium: {item["medium"]}',
            f'- Artwork: {item["source"]}',
            f'- Image: {item["imageSource"]}',
            f'- Local file: `public/museum/{item["asset"]}`',
            f'- License: {item["license"]}',
            '',
        ])
    normalized = [re.sub(r'\s+', ' ', line).strip() for line in lines]
    (TARGET / 'ATTRIBUTION.md').write_text('\n'.join(normalized).rstrip() + '\n')


def main():
    csv_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/tmp/MetObjects.csv')
    if not csv_path.exists():
        print(f'Downloading {CSV_URL}')
        content_type, _ = download_file(CSV_URL, csv_path)
        print(content_type)
    TARGET.mkdir(parents=True, exist_ok=True)
    (TARGET / 'assets').mkdir(parents=True, exist_ok=True)
    samples, counts = sample(csv_path)
    print('Candidate counts:', counts)
    collection = []
    for group, target in GROUPS.items():
        selected = candidates(samples[group], target)
        completed = 0
        for row in selected:
            if completed >= target:
                break
            object_id = int(row['Object ID'])
            try:
                request = Request(f'{API}/{object_id}', headers={'User-Agent': USER_AGENT, 'Accept': 'application/json'})
                with urlopen(request, timeout=45) as response:
                    detail = json.load(response)
                if not detail.get('isPublicDomain') or not (detail.get('primaryImageSmall') or detail.get('primaryImage')):
                    continue
                item = record(row, detail, group)
                collection.append(item)
                completed += 1
                print(f'{group} {completed}/{target}: Met {object_id} — {item["title"][:75]}')
                time.sleep(0.08)
            except Exception as error:
                print(f'Skip Met {object_id}: {error}')
        if completed < target:
            raise RuntimeError(f'{group}: downloaded {completed}, expected {target}')
    (TARGET / 'collection.json').write_text(json.dumps(collection, ensure_ascii=False, indent=2) + '\n')
    write_attribution(collection)
    print(f'{len(collection)} records written to {TARGET}')


if __name__ == '__main__':
    main()
