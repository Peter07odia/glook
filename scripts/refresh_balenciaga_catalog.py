#!/usr/bin/env python3
"""Fresh pagination, full second size-selector traversal, then snapshot comparison."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
from catalog_integrations import save,now


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,required=True)
    args=p.parse_args();root=args.root.resolve();repo=Path(__file__).resolve().parents[1]
    subprocess.run([sys.executable,str(repo/'scripts/discover_balenciaga_catalog.py'),
        '--root',str(root),'--fresh'],cwd=repo,check=True)
    subprocess.run([sys.executable,str(repo/'scripts/collect_balenciaga_catalog.py'),
        '--root',str(root),'--run-id','pass2'],cwd=repo,check=True)
    comparisons=[]
    for market in ['US','CA']:
        base=root/'balenciaga'/market
        old=json.loads((base/'pass1/products.json').read_text())
        new=json.loads((base/'pass2/products.json').read_text())
        a={p['id']:p for p in old};b={p['id']:p for p in new}
        def signature(p):
            return json.dumps(dict(price=p['price'],variants=p['variants'],title=p['title']),sort_keys=True)
        comparisons.append(dict(market=market,added=sorted(b.keys()-a.keys()),
            removed=sorted(a.keys()-b.keys()),changed=sorted(k for k in a.keys()&b.keys()
            if signature(a[k])!=signature(b[k]))))
    save(root/'balenciaga/refresh-comparison.json',dict(checkedAt=now(),comparisons=comparisons,
        sameSessionOnly=True,multiDayReliabilityProven=False,published=False))


if __name__=='__main__':
    main()
