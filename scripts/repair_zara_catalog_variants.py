#!/usr/bin/env python3
"""Stage a Zara catalog repair using saved detail rows and verified source photos."""
import argparse
from collections import Counter, defaultdict
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

from repair_catalog_images import usable


def reference_code(value):
    match = re.match(r"^C?(\d{11})\d{2,3}-", str(value or ""))
    return match[1] if match else None


def asset_code(url):
    parsed = urlsplit(url or "")
    if parsed.scheme != "https" or parsed.netloc != "static.zara.net":
        return None
    filename = parsed.path.rsplit("/", 1)[-1]
    match = re.fullmatch(r"(\d{11})(?:\d{3})?-[\w-]+\.jpe?g", filename, re.I)
    return match[1] if match else None


def variant_images(row, color, checks):
    """Prefer a single source image reference. SKU references can differ from the PDP style."""
    own_reference = reference_code(color.get("reference"))
    sku_codes = defaultdict(Counter)
    for variant in row.get("variants", []):
        code = reference_code(variant.get("reference"))
        if code:
            sku_codes[str(variant.get("color_id"))][code] += 1
    color_id = str(color["id"])
    allowed = set(sku_codes[color_id])
    if own_reference:
        allowed.add(own_reference)
    for other in row["colors"]:
        other_id = str(other["id"])
        if other_id != color_id:
            allowed -= set(sku_codes[other_id]) | {reference_code(other.get("reference"))}

    groups = defaultdict(list)
    for url in row["images"]:
        code = asset_code(url)
        if code in allowed and usable(checks.get(url, {})) and url not in groups[code]:
            groups[code].append(url)

    primary = str(row["product_id"]) == str(color["product_id"])
    main = row.get("main_image")
    selected_ref = asset_code(main)
    if primary and selected_ref in groups:
        return groups[selected_ref]
    if groups:
        ranks = {code: (sku_codes[color_id][code], code == own_reference) for code in groups}
        best = max(ranks.values())
        winners = [code for code, rank in ranks.items() if rank == best]
        if len(winners) == 1:
            return groups[winners[0]]
    return []


def apply_variant(item, row, color, images, checks, is_new):
    item = deepcopy(item)
    catalog = item["catalog"]
    catalog.pop("colorFamilyId", None)
    catalog.pop("currentColorHex", None)
    catalog["currentColor"] = color["name"]
    if re.fullmatch(r"#[\da-fA-F]{6}", color.get("hex") or ""):
        catalog["currentColorHex"] = color["hex"]
    catalog["heroImageQuality"] = {key: checks[images[0]][key] for key in ("width", "height")}
    item.update(image=images[0], originalImageUrl=images[0])
    item["enrichedData"] = {**item["enrichedData"], "images": images}
    item["enrichedData"].pop("colors", None)

    if is_new:
        # Zara exposes this color's product ID inside the verified style response.
        # Its US PDP uses the same verified style path with v1 selecting that ID.
        selected_url = urlsplit(item["url"])
        product_id = str(color["product_id"])
        url = urlunsplit(selected_url._replace(query=urlencode({"v1": product_id})))
        identifier = hashlib.sha256(f"zara:US:{product_id}".encode()).hexdigest()[:24]
        price = float(color["price"])
        item.update(id=f"apify_{identifier}", productId=product_id, url=url,
                    price=f"{price:.2f}", priceNumeric=price, description=None)
        catalog.update(descriptionSource="not_provided", trendSignals=[], trendSources=[])
    return item


def repair(products, source_rows, checks):
    rows = {str(row["product_id"]): row for row in source_rows
            if row.get("_store") == "zara" and row.get("source") == "detail"}
    repaired = {}
    family_options = defaultdict(list)
    candidates = {}
    stats = Counter()

    for item in products:
        if item["catalog"]["retailer"] != "zara":
            continue
        row = rows.get(str(item.get("productId")))
        if not row:
            raise ValueError(f"No Zara detail evidence for {item['id']}")
        source_url = row.get("sourceEvidence", {}).get("url")
        parsed = urlsplit(item["url"])
        if (source_url != item["url"] or row["name"] != item["title"]
                or parsed.netloc != "www.zara.com"
                or not re.fullmatch(r"/us/en/[\w-]+-p" + re.escape(row["seo_product_id"]) + r"\.html", parsed.path)
                or parse_qs(parsed.query).get("v1") != [str(row["product_id"])]):
            raise ValueError(f"Zara source URL or style identity mismatch for {item['id']}")
        selected_colors = [color for color in row["colors"] if color["product_id"] == row["product_id"]]
        if len(selected_colors) != 1 or not selected_colors[0].get("name"):
            raise ValueError(f"Ambiguous selected Zara color for {item['id']}")

        selected = selected_colors[0]
        images = variant_images(row, selected, checks)
        if not images:
            raise ValueError(f"No verified selected photo for {item['id']}")
        corrected = apply_variant(item, row, selected, images, checks, is_new=False)
        repaired[item["id"]] = corrected
        stats["existingGalleriesReduced"] += len(images) < len(item["enrichedData"]["images"])
        group = (row["seo_product_id"], item["catalog"]["country"], item["catalog"]["department"])
        family_options[group].append(corrected)

        for color in row["colors"]:
            if color == selected or not str(color.get("product_id", "")).isdigit() or not color.get("name"):
                continue
            price = color.get("price")
            if not isinstance(price, (int, float)) or not 0 < price < 100000:
                continue
            variant = variant_images(row, color, checks)
            if not variant:
                continue
            alternate = apply_variant(item, row, color, variant, checks, is_new=True)
            prior = candidates.get(alternate["id"])
            if prior and (prior[0] != group or prior[1]["url"] != alternate["url"]):
                raise ValueError(f"Conflicting Zara variant evidence for {alternate['id']}")
            if not prior or len(variant) > len(prior[1]["enrichedData"]["images"]):
                candidates[alternate["id"]] = (group, alternate)

    new = []
    for identifier, (group, item) in candidates.items():
        if identifier not in repaired:
            family_options[group].append(item)
            new.append(item)
    for group, items in family_options.items():
        if len({item["catalog"]["currentColor"].casefold() for item in items}) < 2:
            continue
        # Every option must be explicitly listed on the same Zara style.
        family = "color_" + hashlib.sha256("|".join(("zara", *group)).encode()).hexdigest()[:24]
        stats["linkedStyles"] += 1
        for item in items:
            item["catalog"]["colorFamilyId"] = family
            stats["linkedOffers"] += 1

    result = [repaired.get(item["id"], item) for item in products] + new
    if len({item["id"] for item in result}) != len(result):
        raise ValueError("Duplicate product IDs")
    stats.update(originalZaraOffers=len(repaired), addedColorOffers=len(new))
    return result, dict(stats)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, required=True)
    parser.add_argument("--base-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    products = json.loads((args.base_dir / "prepared-products.json").read_text())
    source = json.loads((args.source_dir / "source-rows.json").read_text())
    checks = json.loads((args.source_dir / "photo-checks.json").read_text())
    repaired, report = repair(products, source, checks)
    args.output_dir.mkdir(exist_ok=True, parents=True)
    (args.output_dir / "products.json").write_text(json.dumps(repaired))
    (args.output_dir / "repair-report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report))


if __name__ == "__main__":
    main()
