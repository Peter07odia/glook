#!/usr/bin/env python3
"""Run long local catalog queues with a persistent status page and process record.

This is a local validation job, not a deployment or an unattended refresh schedule.
"""
import argparse
import datetime
import html
import json
import os
from pathlib import Path
import subprocess
import sys
import time

from catalog_integrations import save, now

REPO = Path(__file__).resolve().parents[1]


def read(path, fallback=None):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, ValueError):
        return fallback


def render(root, run_id):
    bulk = read(root/'bulk-report.json', {})
    rows = []
    for store in ['meshki','ohpolly']:
        for market in ['US','CA']:
            candidates = [r for r in bulk.get('reports',[]) if r['store']==store and r.get('market')==market]
            if not candidates:
                continue
            r = candidates[-1]
            state = 'Full bulk traversal and sampled cross-checks passed' if r.get('complete') and r.get('crossChecksPassed') else 'Validation hold'
            rows.append(dict(store=store,market=market,state=state,products=r.get('adultClothingCount'),
                variants=r.get('variantCount'),reason=r.get('error') or 'Long-term reliability and independent color-family completeness remain unproven'))
    for store in ['plt','boohoo','gap','prada','miumiu','houseofcb']:
        r = read(root/store/'US'/run_id/'report.json', {})
        rows.append(dict(store=store,market='US',state=r.get('state','waiting'),
            products=r.get('adultClothing'),processed=r.get('processed'),queued=r.get('queued'),
            variants=r.get('variantCount'),reason=f"Failures: {r.get('failures',0)}; variants with unknown stock: {r.get('unknownStockVariants',0)}"))
    for market in ['US','CA']:
        run = 'pass2' if (root/'balenciaga'/market/'pass2').exists() else 'pass1'
        r = read(root/'balenciaga'/market/run/'report.json', {})
        # The Balenciaga worker writes per-product checkpoints before its final report.
        records = root/'balenciaga'/market/run/'products'
        processed = len(list(records.glob('*.json'))) if records.exists() else 0
        clean = bool(r) and not r.get('failures') and not r.get('missingColorGroups') and not r.get('missingDescriptions') and r.get('allSizeStockReported')
        rows.append(dict(store='balenciaga',market=market,state=(run+' traversal and size checks passed' if clean else 'traversed with validation holds') if r else run+' running or pending',
            products=r.get('productsCollected'),processed=processed,variants=r.get('variants'),
            reason=f"Failed products: {len(r.get('failures',[]))}; unresolved color groups: {len(r.get('missingColorGroups',[]))}; missing descriptions: {r.get('missingDescriptions','unknown')}. Multi-day reliability unproven."))
    job = read(root/'job.json', {})
    save(root/'status.json', dict(updatedAt=now(),job=job,stores=rows,
        validationComplete=False,published=False,apifySpendUSD=0))
    body = ''
    for r in rows:
        progress = '' if r.get('queued') is None else f"{r.get('processed',0)} / {r['queued']} URLs processed"
        body += '<tr><td>'+html.escape(r['store'])+'<br>'+html.escape(r['market'])+'</td><td>'+html.escape(r['state'])+'<br><small>'+html.escape(progress)+'</small></td><td>'+str(r.get('products') if r.get('products') is not None else '—')+'</td><td>'+str(r.get('variants') if r.get('variants') is not None else '—')+'</td><td>'+html.escape(r['reason'])+'</td></tr>'
    page = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="30"><title>Glook · Full catalog validation</title><style>body{margin:0;background:#f7f5ef;color:#242923;font:16px system-ui}main{max-width:1280px;margin:auto;padding:40px 24px}h1{font:46px Georgia}p{line-height:1.7}table{width:100%;border-collapse:collapse;background:white}td,th{padding:18px;text-align:left;border-bottom:1px solid #ddd}small{color:#62665f}a{color:inherit}.scroll{overflow-x:auto}</style><main><small>GLOOK / CATALOG VALIDATION / LOCAL JOB</small><h1>Full runs, explicit checks.</h1><p>This page reloads every 30 seconds. URL counts include non-clothing and historical entries until product details are classified. Running does not mean validated or production ready.</p><p><b>Scope:</b> adult clothing; US offers, plus explicit Canada checks where supported. Unknown size stock remains unknown. No paid APIs or publishing.</p><div class="scroll"><table><thead><tr><th>Store / market</th><th>Status</th><th>Clothing entries</th><th>Variants</th><th>Validation limits</th></tr></thead><tbody>'''+body+'''</tbody></table></div><p>Same-session repeated refreshes can test traversal consistency. Multi-day reliability, all color families and market availability need separate evidence. No catalog is marked production-ready solely from a product sample.</p><p><a href="status.json">Status data</a> · <a href="bulk-report.json">Bulk and repeat-pass evidence</a> · <a href="job.json">Local process record</a></p><p>Apify spend: $0. No live app changes. This local process requires the computer to remain running; sleep pauses progress.</p></main></html>'''
    (root/'index.html').write_text(page)


def main():
    raise SystemExit('Stopped at the user\'s request: size/stock validation is retired. Do not restart this supervisor. Product requirements are photos, price and shopping link; see docs/DIRECT_CATALOG_VALIDATION.md.')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=REPO/'output/catalog-integration-2026-11-15')
    parser.add_argument('--run-id',default='initial-full')
    parser.add_argument('--detach',action='store_true')
    parser.add_argument('--render-only',action='store_true')
    args = parser.parse_args()
    root = args.root.resolve()
    root.mkdir(parents=True,exist_ok=True)
    if args.render_only:
        render(root,args.run_id)
        return
    if args.detach:
        existing = read(root/'job.json', {})
        if existing.get('supervisorPID'):
            try:
                os.kill(existing['supervisorPID'],0)
            except ProcessLookupError:
                pass
            else:
                raise SystemExit('A recorded supervisor is still alive; refusing duplicate catalog work')
        with (root/'supervisor.log').open('a') as log:
            proc = subprocess.Popen([sys.executable,__file__,'--root',str(root),'--run-id',args.run_id],
                cwd=REPO,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
        print(json.dumps(dict(supervisorPID=proc.pid,statusPage=str(root/'index.html'))))
        return
    with (root/'product-queues.log').open('a') as log:
        proc = subprocess.Popen([sys.executable,str(REPO/'scripts/collect_storefront_catalogs.py'),
            '--root',str(root),'--run-id',args.run_id,'--workers-per-store','2'],
            cwd=REPO,stdout=log,stderr=subprocess.STDOUT)
    balenciaga = None
    if not (root/'balenciaga/refresh-comparison.json').exists():
        with (root/'balenciaga-refresh.log').open('a') as log:
            balenciaga = subprocess.Popen([sys.executable,str(REPO/'scripts/refresh_balenciaga_catalog.py'),
                '--root',str(root)],cwd=REPO,stdout=log,stderr=subprocess.STDOUT)
    record = dict(startedAt=now(),supervisorPID=os.getpid(),workerPID=proc.pid,
        balenciagaWorkerPID=balenciaga.pid if balenciaga else None,
        run=args.run_id,state='running',apifySpendUSD=0,published=False)
    save(root/'job.json',record)
    while proc.poll() is None or balenciaga is not None and balenciaga.poll() is None:
        render(root,args.run_id)
        time.sleep(20)
    clean_exit = proc.returncode==0 and (balenciaga is None or balenciaga.returncode==0)
    record.update(state='finished' if clean_exit else 'worker-error',
        exitCode=proc.returncode,balenciagaExitCode=balenciaga.returncode if balenciaga else None,
        finishedAt=now(),validationComplete=False)
    save(root/'job.json',record)
    render(root,args.run_id)


if __name__ == '__main__':
    main()
