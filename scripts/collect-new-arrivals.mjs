#!/usr/bin/env node
// One-off, server-side collection. Never import this script into the mobile app.
import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import normalizer from './lib/new-arrivals-normalizer.cjs';
import apifyCredentials from './lib/apify-key-pool.cjs';
dotenv.config({ path: '.env', quiet: true });
const { normalizeNewArrival, buildCatalogStreams } = normalizer;
const folder = path.resolve('output/new-arrivals-release-2026-11-14');
await fs.mkdir(folder, { recursive: true });
let token;
const ledgerPath = path.join(folder, 'ledger.json');
const budget = 3.8; // Leave headroom inside the user's authorized $4 for reads/overhead.
const delay = ms => new Promise(r => setTimeout(r, ms));
async function api(endpoint, options = {}) {
  const response = await fetch(`https://api.apify.com/v2/${endpoint}`, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(45000) });
  const body = await response.json();
  if (!response.ok) throw new Error(`Apify HTTP ${response.status}: ${body.error?.type || 'request_failed'}`);
  return body.data ?? body;
}
async function readJson(file, fallback) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; } }
const writeJson = (file, value) => fs.writeFile(file, JSON.stringify(value, null, 2), { mode: 0o600 });
let ledger = await readJson(ledgerPath, { version: 1, budgetUsd: budget, runs: [] });
const fn = 'stealth_mode~fashionnova-product-search-scraper';
const hm = 'rl1987~h-and-m-api-scraper';
const jobs = [];
for (const country of ['US','CA']) for (const department of ['women','men']) {
  const count = country === 'US' ? 200 : 100;
  const sourceUrl = `https://www.fashionnova.com/${country === 'CA' ? 'en-ca/' : ''}collections/${department === 'men' ? 'mens-new-arrivals' : 'new'}?division=${department === 'men' ? 'men' : 'women'}&page=1`;
  jobs.push({ key: `fn2-${country}-${department}`, retailer: 'fashionnova', country, department, adultCollection: true, sourceUrl, actor: fn, cap: country === 'US' ? 0.85 : 0.45, input: { urls:[sourceUrl], max_items_per_url:count, ignore_url_failures:false } });
}
for (const country of ['US','CA']) for (const department of ['men','women']) {
  jobs.push({ key:`hm-${country}-${department}`, retailer:'hm', country, department, adultCollection:false, actor:hm, cap:country === 'US' ? 0.36 : 0.14, input:{ searchQueries:[department === 'men' ? 'jacket' : 'dress'], locale:country === 'US' ? 'en_us' : 'en_ca', market:country === 'US' ? 'hm-us' : 'hm-ca', pdpLang:'en', maxItemsPerQuery:40, fetchProductDetails:country === 'US', proxyConfiguration:{useApifyProxy:false} } });
}
for (const country of ['CA','US']) for (const department of ['men','women']) jobs.push({key:`ssense-${country}-${department}`,retailer:'ssense',country,department,adultCollection:true,sourceUrl:`https://www.ssense.com/en-${country.toLowerCase()}/${department}`,actor:'rl1987~ssense-api-scraper',cap:0.36,input:{gender:department,countryCode:country,languageCode:'en',sort:'LATEST_ARRIVALS',includeDetails:true,maxItems:30,proxyConfiguration:{useApifyProxy:true}}});
for (const department of ['men','women']) jobs.push({key:`asos-US-${department}`,retailer:'asos',country:'US',department,adultCollection:true,sourceUrl:`https://www.asos.com/us/${department}/new-in/cat/?cid=${department==='men'?'27110':'27108'}`,actor:'epctex~asos-scraper',cap:0.55,input:{startUrls:[`https://www.asos.com/us/${department}/new-in/cat/?cid=${department==='men'?'27110':'27108'}`],maxItems:200,endPage:5,proxy:{useApifyProxy:true}}});

if (process.argv.includes('--collect')) {
  let selectedCredential;
  for (const job of jobs) {
    let entry=ledger.runs.find(r=>r.key===job.key);
    if (entry?.complete) continue;
    if (entry && !entry.runId) throw new Error(`Unconfirmed start for ${job.key}; recover its run ID before restarting`);
    const spent=ledger.runs.reduce((n,r)=>n+(r.complete ? r.chargeUsd : r.cap),0);
    if (!entry && spent+job.cap>budget) { console.log(JSON.stringify({skipped:job.key,reason:'budget_cap',spent})); continue; }
    selectedCredential = await apifyCredentials.selectApifyCredentials({
      minimumCreditUsd: job.cap + 0.001,
      credentialRef: entry?.credentialRef,
      runId: entry?.runId,
    });
    token = selectedCredential.token;
    if (entry && !entry.credentialRef) { entry.credentialRef=selectedCredential.credentialRef; await writeJson(ledgerPath,ledger); }
    console.log(JSON.stringify({job:job.key,apifyKeyIndex:selectedCredential.keyIndex}));
    if (!entry) {
      entry={key:job.key,cap:job.cap,startedAt:new Date().toISOString(),input:job.input,credentialRef:selectedCredential.credentialRef};ledger.runs.push(entry);await writeJson(ledgerPath,ledger);
      const run=await api(`acts/${job.actor}/runs?maxTotalChargeUsd=${job.cap}&timeout=180&restartOnError=false`,{method:'POST',body:JSON.stringify(job.input)});
      entry.runId=run.id;entry.datasetId=run.defaultDatasetId;await writeJson(ledgerPath,ledger);
      if (run.options?.maxTotalChargeUsd!==job.cap) {await api(`actor-runs/${run.id}/abort`,{method:'POST'});throw new Error('Server did not honor the spending cap');}
    }
    let run;
    do {await delay(4000);run=await api(`actor-runs/${entry.runId}`);} while(['READY','RUNNING','TIMING-OUT','ABORTING'].includes(run.status));
    await delay(11000);run=await api(`actor-runs/${entry.runId}`);
    const items=await api(`datasets/${run.defaultDatasetId}/items?format=json&clean=true&limit=500`);
    await writeJson(path.join(folder,`${job.key}-raw.json`),items);
    entry.complete=true;entry.status=run.status;entry.chargeUsd=run.usageTotalUsd ?? job.cap;entry.count=items.length;await writeJson(ledgerPath,ledger);
    console.log(JSON.stringify({key:job.key,status:entry.status,products:items.length,chargeUsd:entry.chargeUsd,totalUsd:ledger.runs.reduce((n,r)=>n+(r.chargeUsd??r.cap),0)}));
  }
  if (selectedCredential) { const limits=await api('users/me/limits');ledger.accountUsageAfterUsd=limits.current.monthlyUsageUsd;ledger.accountUsageAfterCredentialRef=selectedCredential.credentialRef;await writeJson(ledgerPath,ledger); }
}

const collectedAt=new Date().toISOString();
const products=[]; const counts=[];
// Shared article IDs permit source descriptions/classification to travel with
// the same garment. Never copy another country's price, currency or stock.
const hmFacts = new Map();
for (const department of ['men','women']) for (const raw of await readJson(path.join(folder,`hm-US-${department}-raw.json`),[])) {
  if(raw.productId && raw.description) hmFacts.set(String(raw.productId),{description:raw.description,supercategories:raw.supercategories,mainCategory:raw.mainCategory});
}
for (const job of jobs) {
  const items=await readJson(path.join(folder,`${job.key}-raw.json`),[]);
  const normalized=items.map(raw=>normalizeNewArrival(job.retailer==='hm' && job.country==='CA' && hmFacts.has(String(raw.productId)) ? {...raw,...hmFacts.get(String(raw.productId))} : raw,{...job,collectedAt})).filter(Boolean);
  products.push(...normalized);counts.push({job:job.key,raw:items.length,accepted:normalized.length});
}
await writeJson(path.join(folder,'products.json'),products);
const streams=buildCatalogStreams(products);
const manifest={version:1,snapshot:collectedAt.replace(/[^0-9]/g,''),collectedAt,streams:{}};
for(const [key,stream] of Object.entries(streams)) manifest.streams[key]={count:stream.products.length,pages:stream.pages.length};
await writeJson(path.join(folder,'manifest.json'),manifest);
console.log(JSON.stringify({accepted:products.length,counts,streams:manifest.streams,charges:ledger.runs.reduce((n,r)=>n+(r.chargeUsd??r.cap),0)}));

if(process.argv.includes('--publish')) {
  if(!products.length || !streams['US:men'].products.length || !streams['US:women'].products.length) throw new Error('Refusing to publish an empty or one-department catalog');
  const client=createClient(process.env.EXPO_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const bucket='discover-catalog';
  const existing=await client.storage.getBucket(bucket);
  if(existing.error) {const made=await client.storage.createBucket(bucket,{public:true,allowedMimeTypes:['application/json'],fileSizeLimit:5000000});if(made.error)throw made.error;}
  const upload=async(file,data,cacheControl)=>{const result=await client.storage.from(bucket).upload(file,JSON.stringify(data),{contentType:'application/json',cacheControl,upsert:true});if(result.error)throw result.error;};
  for(const [key,stream] of Object.entries(streams)) for(let page=0;page<stream.pages.length;page++) await upload(`new-arrivals/${manifest.snapshot}/${key.replace(':','-')}/${page+1}.json`,{version:1,items:stream.pages[page]},'31536000');
  // Publish the pointer only after all immutable pages are present.
  await upload('new-arrivals/manifest.json',manifest,'60');
  console.log(JSON.stringify({published:true,url:client.storage.from(bucket).getPublicUrl('new-arrivals/manifest.json').data.publicUrl}));
}
