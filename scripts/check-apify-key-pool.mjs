// Read-only balance/selection diagnostic. Never starts an Actor.
import dotenv from 'dotenv';
import apifyCredentials from './lib/apify-key-pool.cjs';
dotenv.config({path:'.env',quiet:true});
try {
  const selected=await apifyCredentials.selectApifyCredentials({minimumCreditUsd:0.081});
  console.log(JSON.stringify({readOnly:true,actorsStarted:0,mode:process.env.APIFY_KEY_INDEX||'auto',configuredKeys:selected.keyCount,selectedKey:selected.keyIndex,remainingUsd:selected.remainingUsd,checks:selected.checks}));
} catch(error) {
  console.error(JSON.stringify({readOnly:true,actorsStarted:0,error:error.message,checks:error.checks}));
  process.exitCode=1;
}
