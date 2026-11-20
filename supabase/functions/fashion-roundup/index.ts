import { createClient } from 'npm:@supabase/supabase-js@2';

const expoBase = 'https://exp.host/--/api/v2/push';
const expoHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };
const staleToken = 'DeviceNotRegistered';

type ExpoResult = { status: 'ok' | 'error'; id?: string; details?: { error?: string } };
type Delivery = {
  delivery_id: number;
  device_id: string;
  expo_token: string;
  article_slug: string;
  article_title: string;
  article_count: number;
};

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const secret = Deno.env.get('FASHION_ROUNDUP_SECRET');
  if (!secret || request.headers.get('x-fashion-roundup-secret') !== secret) {
    return new Response(null, { status: 401 });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const finish = async (id: number, deviceId: string, result: ExpoResult) => {
      if (result.details?.error === staleToken) {
        const { error } = await db.from('user_push_tokens').update({ enabled: false }).eq('id', deviceId);
        if (error) throw error;
      }
      const { error } = await db.from('fashion_roundup_deliveries')
        .update({ completed_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    };

    const now = Date.now();
    const { data: pending, error: readError } = await db.from('fashion_roundup_deliveries')
      .select('id, device_id, ticket_id, claimed_at')
      .not('ticket_id', 'is', null).is('completed_at', null)
      .lt('claimed_at', new Date(now - 15 * 60_000).toISOString())
      .order('claimed_at').limit(300);
    if (readError) throw readError;
    if (pending.length) {
      const response = await fetch(`${expoBase}/getReceipts`, {
        method: 'POST', headers: expoHeaders, signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({ ids: pending.map(delivery => delivery.ticket_id) }),
      });
      if (!response.ok) throw new Error(`Expo receipts HTTP ${response.status}`);
      const { data: receipts } = await response.json() as { data: Record<string, ExpoResult> };
      for (const delivery of pending) {
        const receipt = receipts?.[delivery.ticket_id];
        if (receipt || now - Date.parse(delivery.claimed_at) > 24 * 60 * 60_000) {
          await finish(delivery.id, delivery.device_id, receipt ?? { status: 'error' });
        }
      }
    }

    const { data, error } = await db.rpc('claim_fashion_roundup');
    if (error) throw error;
    const deliveries = data as Delivery[];
    if (!deliveries.length) return Response.json({ submitted: 0 });

    const response = await fetch(`${expoBase}/send`, {
      method: 'POST', headers: expoHeaders, signal: AbortSignal.timeout(12_000),
      body: JSON.stringify(deliveries.map(delivery => ({
        to: delivery.expo_token,
        title: 'Your Glook fashion roundup',
        body: delivery.article_count > 1
          ? `${delivery.article_title} and ${delivery.article_count - 1} more`
          : delivery.article_title,
        data: { fashionArticleSlug: delivery.article_slug },
      }))),
    });

    // Leave an ambiguous transport failure claimed. Resending could deliver a duplicate.
    if (!response.ok) throw new Error(`Expo send HTTP ${response.status}`);
    const { data: tickets } = await response.json() as { data: ExpoResult[] };
    if (!Array.isArray(tickets) || tickets.length !== deliveries.length) {
      throw new Error('Expo ticket count mismatch');
    }

    let submitted = 0;
    for (const [index, ticket] of tickets.entries()) {
      const delivery = deliveries[index];
      if (ticket.status === 'ok' && ticket.id) {
        const { error: saveError } = await db.from('fashion_roundup_deliveries')
          .update({ ticket_id: ticket.id }).eq('id', delivery.delivery_id);
        if (saveError) throw saveError;
        submitted += 1;
      } else {
        await finish(delivery.delivery_id, delivery.device_id, ticket);
      }
    }
    return Response.json({ submitted });
  } catch (error) {
    console.error('Fashion roundup failed', error instanceof Error ? error.message : error);
    return Response.json({ error: 'Fashion roundup failed' }, { status: 502 });
  }
});
