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

interface EdgeFunctionErrorResponse {
  error?: string;
  message?: string;
  details?: string;
  code?: string | number;
  status?: number;
}

async function parseEdgeFunctionError(error: unknown): Promise<string> {
  const defaultMessage = 'Unable to create payment sheet';

  if (!error || typeof error !== 'object') {
    return defaultMessage;
  }

  const invokeError = error as {
    message?: string;
    context?: {
      status?: number;
      text?: () => Promise<string>;
    };
  };

  let parsedBody: EdgeFunctionErrorResponse | null = null;
  let rawBody: string | null = null;

  if (invokeError.context?.text) {
    try {
      rawBody = await invokeError.context.text();
      parsedBody = JSON.parse(rawBody) as EdgeFunctionErrorResponse;
    } catch {
      // Ignore parse errors and fall back to the standard invoke error message.
    }
  }

  const rawBodyMessage = parsedBody?.error || parsedBody?.message;
  const rawBodyDetails = parsedBody?.details;
  const bodyMessage = typeof rawBodyMessage === 'string' ? rawBodyMessage : null;
  const bodyDetails = typeof rawBodyDetails === 'string' ? rawBodyDetails : null;
  const statusCode = parsedBody?.status ?? invokeError.context?.status;

  const normalizedDetails = (bodyDetails || '').toLowerCase();
  if (normalizedDetails.includes('expired api key')) {
    return 'Payments are temporarily unavailable. Stripe is not configured correctly on the server.';
  }

  if (normalizedDetails.includes('not valid json')) {
    return 'Payment request payload could not be parsed by the server.';
  }

  if (statusCode === 401) {
    return 'Your session expired. Please sign in again and retry payment.';
  }

  if (bodyMessage && bodyDetails) {
    return `${bodyMessage}: ${bodyDetails}`;
  }

  if (bodyMessage) {
    return bodyMessage;
  }

  if (rawBody) {
    return rawBody;
  }

  return invokeError.message || defaultMessage;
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

  const payload = {
    amount: amountInCents,
    currency,
    customerId,
    customerEmail,
    metadata,
  };

  const { data, error } = await supabase.functions.invoke<PaymentSheetResponse>(
    'create-payment-sheet',
    {
      // Send a serialized payload because this deployed function parses the body manually.
      body: JSON.stringify(payload),
      headers: {
        'Content-Type': 'application/json',
      },
    },
  );

  if (error) {
    const parsedMessage = await parseEdgeFunctionError(error);
    console.error('❌ Failed to create payment sheet params', {
      invokeError: error,
      parsedMessage,
    });
    throw new Error(parsedMessage);
  }

  if (!data?.paymentIntentClientSecret || !data?.ephemeralKeySecret) {
    throw new Error('Stripe response missing required fields');
  }

  return data;
}
