import { supabase } from '@/lib/supabase';

export interface PaymentSheetResponse {
  paymentIntentClientSecret: string;
  ephemeralKeySecret: string;
  customerId: string;
  publishableKey: string | null;
  currency: string;
  amount: number;
}

export interface CreatePaymentSheetParams {
  amount: number; // major units (e.g. USD dollars)
  currency?: string;
  customerId?: string;
  customerEmail?: string;
  metadata?: Record<string, string>;
}

export async function createPaymentSheet({
  amount,
  currency = 'usd',
  customerId,
  customerEmail,
  metadata,
}: CreatePaymentSheetParams): Promise<PaymentSheetResponse> {
  const amountInCents = Math.round(amount * 100);

  if (!Number.isFinite(amountInCents) || amountInCents <= 0) {
    throw new Error('Amount must be greater than zero');
  }

  const { data, error } = await supabase.functions.invoke<PaymentSheetResponse>(
    'create-payment-sheet',
    {
      body: {
        amount: amountInCents,
        currency,
        customerId,
        customerEmail,
        metadata,
      },
    },
  );

  if (error) {
    console.error('❌ Failed to create payment sheet params', error);
    throw new Error(error.message || 'Unable to create payment sheet');
  }

  if (!data?.paymentIntentClientSecret || !data?.ephemeralKeySecret) {
    throw new Error('Stripe response missing required fields');
  }

  return data;
}
