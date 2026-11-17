"""Read storefront-published product state without executing retailer JavaScript.

Unknown availability stays None. Product-level InStock is never copied to sizes.
"""
import json
import re
from decimal import Decimal
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, parse_qs

from catalog_integrations import text


class Document(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.scripts = []
        self.buttons = []
        self.prefetched = None
        self.current = None
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' or tag == 'pre' and 'data-pdp-prefetched' in attrs:
            self.current = [tag, attrs, '']
        if tag in ('button', 'option', 'li', 'a'):
            href = next((attrs.get(k) for k in ('data-href','data-value','value','href')
                         if 'Product-Variation' in str(attrs.get(k, ''))), None)
            if href:
                attrs['data-href'] = href
                self.buttons.append(attrs)

    def handle_data(self, data):
        if self.current:
            self.current[2] += data

    def handle_endtag(self, tag):
        if self.current and tag == self.current[0]:
            _, attrs, data = self.current
            if tag == 'script':
                self.scripts.append((attrs, data))
            else:
                self.prefetched = json.loads(data.strip())
            self.current = None


def walk(value):
    yield value
    if isinstance(value, dict):
        for v in value.values():
            yield from walk(v)
    elif isinstance(value, list):
        for v in value:
            yield from walk(v)


def nuxt_state(document):
    raw = json.loads(next(s for attrs, s in document.scripts if attrs.get('id') == '__NUXT_DATA__'))
    cache, busy = {}, set()
    def resolve(index):
        if index < 0 or index in busy:
            return None
        if index in cache:
            return cache[index]
        busy.add(index)
        item = raw[index]
        if isinstance(item, dict):
            value = {key: resolve(ref) for key, ref in item.items()}
        elif isinstance(item, list):
            if item and isinstance(item[0], str):
                if item[0] in ('Reactive', 'ShallowReactive', 'Ref', 'ShallowRef'):
                    value = resolve(item[1])
                else:
                    value = {'wrapper': item[0], 'refs': [resolve(i) for i in item[1:] if isinstance(i, int)]}
            else:
                value = [resolve(i) for i in item]
        else:
            value = item
        busy.remove(index)
        cache[index] = value
        return value
    return resolve(0)


def flight_chunks(document):
    stream = ''
    marker = 'self.__next_f.push('
    for _, script in document.scripts:
        index = script.find(marker)
        if index < 0:
            continue
        try:
            value = json.JSONDecoder().raw_decode(script[index+len(marker):])[0]
            if len(value) > 1 and isinstance(value[1], str):
                stream += value[1]
        except (ValueError, IndexError):
            continue
    # Rows are "<id>:<json>\n", except text rows "<id>:T<hex byte length>,<raw text>",
    # which hold long strings (product descriptions) with no newline terminator
    # and may contain newlines themselves, so they are read by byte length.
    data = stream.encode('utf-8')
    row = re.compile(rb'([0-9a-f]+):')
    chunks = {}
    position = 0
    while position < len(data):
        match = row.match(data, position)
        if not match:
            newline = data.find(b'\n', position)
            position = len(data) if newline < 0 else newline + 1
            continue
        key = match[1].decode()
        start = match.end()
        text_row = re.match(rb'T([0-9a-f]+),', data[start:start+20])
        if text_row:
            begin = start + text_row.end()
            end = begin + int(text_row[1], 16)
            chunks[key] = data[begin:end].decode('utf-8', errors='replace')
            position = end
            continue
        newline = data.find(b'\n', start)
        end = len(data) if newline < 0 else newline
        try:
            chunks[key] = json.loads(data[start:end])
        except ValueError:
            pass
        position = end + 1
    return chunks


def resolve_flight(value, chunks, busy=None):
    busy = set() if busy is None else busy
    if isinstance(value, str) and re.match(r'^\$[a-f0-9]+(?::|$)', value):
        parts = value[1:].split(':')
        if value in busy or parts[0] not in chunks:
            return value
        target = chunks[parts[0]]
        try:
            for token in parts[1:]:
                if token == 'props' and isinstance(target, list) and len(target) == 4:
                    target = target[3]
                else:
                    target = target[int(token)] if isinstance(target, list) else target[token]
            return resolve_flight(target, chunks, busy | {value})
        except (KeyError, IndexError, ValueError, TypeError):
            return value
    if isinstance(value, dict):
        return {k: resolve_flight(v, chunks, busy) for k, v in value.items()}
    if isinstance(value, list):
        return [resolve_flight(v, chunks, busy) for v in value]
    return value


def remix_product(document):
    marker = 'window.__remixContext = '
    script = next(s for _, s in document.scripts if marker in s)
    state = json.JSONDecoder().raw_decode(script[script.index(marker)+len(marker):])[0]
    return state['state']['loaderData']['routes/($locale)/product/$slug']['product']


def extract_remix(document, url):
    return normalize_remix_product(remix_product(document), url)


def normalize_remix_product(p, url):
    variants = []
    for raw in p['variants']:
        a = raw['attributes']
        price = raw.get('prices')
        variants.append(dict(id=raw['id'], sku=raw['sku'], size=a.get('size'),
            color=a.get('colourLabel') or a.get('colour'), colorCode=a.get('colour'), available=raw.get('isOnStock'),
            reportedQuantity=raw.get('availableQuantity'),
            attributes=a,
            price=str(Decimal(price['centAmount'])/(Decimal(10)**price['fractionalDigits'])) if price else None,
            currency=price['currencyCode'] if price else None, reportedMarket=price.get('country') if price else None,
            images=[i['desktop']['url'] for i in raw.get('images', []) if i.get('desktop', {}).get('url')]))
    return dict(id=p['id'], title=p['name'], url=url, description=text(p['description']),
        source='remix-product-loader', variants=variants, categories=p.get('categories'),
        colorsReturned=sorted({v['color'] for v in variants if v['color']}),
        allColorFamiliesProven=False)


def extract_gap(document, url):
    chunks = flight_chunks(document)
    p = next(o for chunk in chunks.values() for o in walk(chunk)
             if isinstance(o, dict) and 'styles' in o and 'customer_choices' in o and 'variants' in o)
    p = resolve_flight(p, chunks)
    variants = []
    for fit, group in p['variants'].items():
        for color_id, choice in group['customer_choices'].items():
            color = p['customer_choices'][color_id]['description']
            for sku in choice.get('skus', []):
                variants.append(dict(id=sku['sku_id'], fit=fit, color=color,
                    size=sku.get('size_dimension1'), length=sku.get('size_dimension2'),
                    available=sku.get('isInstock'), backordered=sku.get('isBackOrdered'),
                    stockStatus=sku.get('inventory_status'), price=sku['price']['effective_price'],
                    currency=sku['price']['currency'], reportedQuantity=None))
    images=[]
    for image_id, resolutions in p.get('legacyProductImages', {}).items():
        if not isinstance(resolutions, dict):
            continue
        path=resolutions.get('xlarge') or resolutions.get('large') or resolutions.get('medium')
        if path:
            images.append(dict(id=image_id,colorId=image_id.split('_')[0],url=urljoin(url,path)))
    return dict(id=p['input_id'], title=' / '.join(s['description'] for s in p['styles'].values()),
        url=url, source='flight-product-data', variants=variants,
        styleFacts=p['styles'], colors=p.get('color_variants'), images=images,
        allColorFamiliesProven=False)


def extract_luxury(document, url, store):
    if store == 'prada':
        state = nuxt_state(document)
        p = next(o for o in walk(state) if isinstance(o, dict) and 'colorVariants' in o and 'SKUs' in o)
    else:
        p = document.prefetched
        if not p:
            raise ValueError('Missing prefetched product data')
    return dict(id=p['partNumber'], title=p['name'], url=url,
        source='nuxt-product-state' if store == 'prada' else 'prefetched-product-data',
        variants=[dict(id=s['uniqueID'], available=None, stockReason='SKU inventory not included in published SSR state')
                  for s in (p.get('SKUs') or [])],
        description=text(p.get('longdescription') or p.get('shortDescription')),
        colorVariants=p.get('colorVariants'), sizeCodes=p.get('sizeCodes'),
        priceEntries=p.get('price'), images=p.get('attachments'), allColorFamiliesProven=False)


def extract_houseofcb(document, url):
    chunks = flight_chunks(document)
    p = next(o for c in chunks.values() for o in walk(c) if isinstance(o, dict) and 'rawVariants' in o)
    description = resolve_flight(p.get('description'), chunks)
    sizes = p['sizes']
    if isinstance(sizes, str):
        try:
            sizes = json.loads(sizes)
        except ValueError:
            sizes = [sizes] if sizes.strip() else []
    if isinstance(sizes, dict):
        sizes = list(sizes.values())
    variants = []
    for size in sizes or []:
        if isinstance(size, dict):
            identifier = size.get('variantId') or size.get('variant_id')
            label = size.get('name') or size.get('variant_name')
        else:
            identifier, label = None, str(size)
        variants.append(dict(id=identifier, size=label, available=None,
            stockReason='Only product-level hasStock supplied; individual size stock is unknown'))
    return dict(id=str(p['product_id']), title=p['pageTitle'], url=url,
        source='flight-storefront-display', currency=p['currency'], price=p['rawPriceCurrency'],
        displayedPrice=p['price'], internalBasePrice=p['rawPrice'],
        description=text(description if isinstance(description, str) and not description.startswith('$') else None),
        colors=p.get('colors'), images=p.get('media'),
        variants=variants, allColorFamiliesProven=False)


def extract_balenciaga(document, url):
    ld = []
    for attrs, script in document.scripts:
        if attrs.get('type') == 'application/ld+json':
            try:
                ld.extend(o for o in walk(json.loads(script)) if isinstance(o, dict) and o.get('@type') == 'Product')
            except ValueError:
                pass
    product = ld[0]
    group_match = re.search(r'-([A-Z0-9]{10,})\.html', url)
    group_id = group_match[1] if group_match else product['sku']
    variants = {}
    for attrs in document.buttons:
        href = attrs.get('data-href', '')
        if 'dwvar_'+group_id+'_size=' not in href:
            continue
        selectable = 'unselectable' not in attrs.get('class', '') and 'disabled' not in attrs
        size = attrs.get('data-attr-value') or parse_qs(urlsplit(href).query).get('dwvar_'+group_id+'_size', [None])[0]
        if not size:
            continue
        variants[size] = dict(id=size, size=size,
            color=product.get('color'), available=False if not selectable else None,
            selectable=selectable, variationURL=urljoin(url, href),
            stockReason='Disabled size is unavailable; selectable sizes need variation response confirmation')
    return dict(id=group_id, retailerSKU=product['sku'], title=product['name'], url=url, description=product.get('description'),
        source='product-size-controls', offer=product.get('offers'), variants=list(variants.values()),
        allColorFamiliesProven=False)


def extract(store, source, url):
    document = Document(source)
    if store in ('plt', 'boohoo'):
        result = extract_remix(document, url)
    elif store == 'gap':
        result = extract_gap(document, url)
    elif store in ('prada', 'miumiu'):
        result = extract_luxury(document, url, store)
    elif store == 'houseofcb':
        result = extract_houseofcb(document, url)
    elif store == 'balenciaga':
        result = extract_balenciaga(document, url)
    else:
        raise ValueError('Unsupported retailer')
    result['allReturnedVariantsHaveStock'] = bool(result['variants']) and all(
        isinstance(v.get('available'), bool) for v in result['variants'])
    result['productionReady'] = False
    return result
