#!/usr/bin/env python3
"""Stage a men's expansion without dropping the current catalog or publishing.

Official men's collection membership supplies department and bestseller evidence.
Retain prices/currencies, selected-color galleries and exact product URLs. No
stock/size queries, paid APIs, invented trend scores or automatic publication.
"""
import collections
import concurrent.futures
import hashlib
import html
import json
import re
from pathlib import Path
from urllib.parse import urljoin

import requests

from catalog_background import extract_page
from catalog_release import balance, local_records, normalize
from expand_style_catalog import shopify_product
from repair_catalog_images import check, usable

ROOT = Path('output/mens-catalog-2026-11-15')
BEST = 'https://www.fashionnova.com/collections/mens-best-sellers'
AMIRI_BEST = 'https://amiri.com/collections/mens-best-sellers'


def read(name):
    return json.loads((ROOT / name).read_text())


def save(name, data):
    (ROOT / name).write_text(json.dumps(data, indent=2))


def collection_links(source):
    """Only actual main-grid cards, never related products or navigation."""
    links = []
    for tag in re.findall(r'<a\b[^>]+>', source):
        attrs = dict(re.findall(r'([\w-]+)=["\']([^"\']*)["\']', tag))
        if attrs.get('data-testid') == 'product-card-link':
            url = urljoin('https://www.fashionnova.com', html.unescape(attrs['href']))
            if url.startswith('https://www.fashionnova.com/') and '/products/' in url:
                links.append(url)
    return list(dict.fromkeys(links))


def collect_fashionnova():
    targets = {}
    evidence = []
    for name in ('fashionnova-best', 'fashionnova-best-2', 'fashionnova-best-3', 'fashionnova-new', 'fashionnova-new-2'):
        links = collection_links((ROOT / 'probes' / (name + '.txt')).read_text())
        evidence.append({'probe': name, 'links': links})
        for url in links:
            targets[url] = targets.get(url, False) or '-best' in name
    save('collection-evidence.json', evidence)
    pages = ROOT / 'product-pages'
    pages.mkdir(exist_ok=True)
    failures = []

    def get(pair):
        url, bestseller = pair
        file = pages / (hashlib.sha256(url.encode()).hexdigest()[:24] + '.html')
        try:
            if file.exists():
                source = file.read_text()
            else:
                response = requests.get(url, timeout=(8, 25), headers={'User-Agent': 'GlookCatalogResearch/1.0', 'Accept-Language': 'en-US,en;q=0.8'})
                # Stop the collection on access limits, rather than retrying them.
                if response.status_code in (401, 403, 429):
                    raise PermissionError(f'Access limit HTTP {response.status_code}')
                response.raise_for_status()
                response.encoding = 'utf-8'
                source = response.text
                file.write_text(source)
            row = extract_page(source, url, 'fashionnova', 'men')
            if row and bestseller:
                row.update(tags=['Retailer best sellers'], trendSources=[BEST], sourceCollection=BEST)
            return row
        except PermissionError:
            raise
        except Exception as error:
            failures.append({'url': url, 'error': str(error)[:150]})
            return None

    records = []
    # Small batches bound requests and stop submitting work after access limits.
    pairs = list(targets.items())
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for start in range(0, len(pairs), 12):
            records.extend(p for p in pool.map(get, pairs[start:start + 12]) if p)
            save('fashionnova-products.json', records)
            print(json.dumps({'productPages': min(start + 12, len(pairs)), 'targets': len(pairs), 'collected': len(records)}), flush=True)
    save('collection-failures.json', failures)
    return records


def stage():
    live = read('live-before.json')
    # Full prior products preserve repaired galleries, color links and provenance.
    previous = json.loads(Path('output/for-you-release-2026-11-15/prepared-products.json').read_text())
    previous_manifest = json.loads(Path('output/for-you-release-2026-11-15/manifest.json').read_text())
    if previous_manifest['snapshot'] != live['manifest']['snapshot']:
        raise ValueError('Full prior product snapshot does not match the live manifest')
    proposed = {}
    for store, country, raw, at in local_records():
        item = normalize(store, raw, country, at)
        if item and item['catalog']['department'] == 'men':
            proposed[item['id']] = item
    # Apply the corrected per-department allowance to previously collected men.
    existing = {p['id']: p for p in previous}
    recovered = []
    for country in ('US', 'CA'):
        for kind in ('clothing', 'footwear', 'accessories'):
            recovered.extend(balance([p for p in proposed.values() if p['catalog']['country'] == country and p['catalog']['kind'] == kind]))
    candidates = {p['id']: p for p in recovered if p['id'] not in existing}
    source_records = {'fashionnova': collect_fashionnova(), 'amiri': []}
    for raw in source_records['fashionnova']:
        item = normalize('fashionnova', raw, raw['country'])
        if item:
            candidates[item['id']] = item
    for name, trend in (('amiri-new', None), ('amiri-best', AMIRI_BEST)):
        if read('probes/amiri-currency.json').get('currency') != 'USD':
            raise ValueError('AMIRI storefront currency must be verified before using feed prices')
        for product in read('probes/' + name + '.txt')['products']:
            raw = shopify_product(product, 'amiri', 'https://amiri.com', trend=trend, department='men')
            if not raw:
                continue
            source_records['amiri'].append(raw)
            item = normalize('amiri', raw)
            if item:
                prior = candidates.get(item['id'])
                if prior and prior['catalog']['trendSignals'] and not item['catalog']['trendSignals']:
                    continue
                candidates[item['id']] = item
    save('candidates.json', list(candidates.values()))
    # Verify every newly introduced hero at its actual source dimensions.
    cache = ROOT / 'photo-checks.json'
    checks = read('photo-checks.json') if cache.exists() else {}
    photos = {p['image'] for p in candidates.values()}
    pending = photos - checks.keys()
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for i, (url, result) in enumerate(pool.map(check, sorted(pending))):
            checks[url] = result
            if i % 40 == 0:
                save('photo-checks.json', checks)
                print(json.dumps({'photosChecked': i + 1, 'photosPending': len(pending)}), flush=True)
    save('photo-checks.json', checks)
    accepted = []
    for item in candidates.values():
        quality = checks[item['image']]
        if not usable(quality):
            continue
        item['catalog']['heroImageQuality'] = {k: quality[k] for k in ('width', 'height')}
        accepted.append(item)
    merged = dict(existing)
    department_conflicts = []
    for item in accepted:
        old = merged.get(item['id'])
        if old and old['catalog']['department'] != item['catalog']['department']:
            # A product listed in both departments must not disappear from its
            # published department; the current contract has one department.
            department_conflicts.append(item['id'])
            continue
        if old:
            # A newly verified collection membership must not erase color links.
            item['catalog'] = {**old['catalog'], **item['catalog']}
        merged[item['id']] = item
    for store, records in source_records.items():
        source_records[store] = [raw for raw in records if (item := normalize(store, raw, raw.get('country', 'US'))) and item['id'] not in department_conflicts]
    save('source-records.json', source_records)
    # Seed the publisher's local previous snapshot so its H&M preservation uses
    # these full immutable products, with no unnecessary downloads of old pages.
    save('prepared-products.json', previous)
    save('manifest.json', live['manifest'])
    save('products.json', list(merged.values()))
    report = {'before': len(previous), 'after': len(merged), 'candidates': len(candidates), 'accepted': len(accepted), 'rejectedPhotos': len(candidates) - len(accepted), 'departmentConflictsPreserved': department_conflicts, 'acceptedByBrand': dict(collections.Counter(p['brand'] for p in accepted)), 'published': False}
    save('expansion-report.json', report)
    print(json.dumps(report), flush=True)


if __name__ == '__main__':
    stage()
