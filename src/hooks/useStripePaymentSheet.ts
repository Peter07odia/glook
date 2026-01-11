import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import Constants from 'expo-constants';

import {
  createPaymentSheet,
  type CreatePaymentSheetParams,
} from '@/services/payments/stripePaymentSheetService';

const extra = Constants.expoConfig?.extra ?? {};
const defaultMerchantName = 'Colors of Life';
const merchantCountryCode =
  extra.stripeMerchantCountryCode || process.env.EXPO_PUBLIC_STRIPE_MERCHANT_COUNTRY_CODE || 'US';
const urlScheme =
  extra.stripeUrlScheme || extra.appScheme || process.env.EXPO_PUBLIC_APP_SCHEME || 'colorsoflife';

export interface InitializePaymentSheetOptions extends CreatePaymentSheetParams {
  merchantDisplayName?: string;
  showErrorAlerts?: boolean;
}

export interface PaymentSheetController {
  initializePaymentSheet: (options: InitializePaymentSheetOptions) => Promise<boolean>;
  presentPaymentSheet: () => Promise<boolean>;
  loading: boolean;
  ready: boolean;
}

export function useStripePaymentSheet(): PaymentSheetController {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);

  const initializePaymentSheet = useCallback<PaymentSheetController['initializePaymentSheet']>(
    async ({
      merchantDisplayName = defaultMerchantName,
      showErrorAlerts = true,
      customerEmail,
      ...params
    }) => {
      setLoading(true);
      try {
        const sheetParams = await createPaymentSheet({
          ...params,
          customerEmail,
        });

        const { error } = await initPaymentSheet({
          customerId: sheetParams.customerId,
          customerEphemeralKeySecret: sheetParams.ephemeralKeySecret,
          paymentIntentClientSecret: sheetParams.paymentIntentClientSecret,
          merchantDisplayName,
          defaultBillingDetails: customerEmail ? { email: customerEmail } : undefined,
          allowsDelayedPaymentMethods: true,
          returnURL: `${urlScheme}://stripe-redirect`,
          applePay: {
            merchantCountryCode,
          },
        });

        if (error) {
          throw new Error(error.message);
        }

        readyRef.current = true;
        setReady(true);
        return true;
      } catch (error) {
        readyRef.current = false;
        setReady(false);

        if (error instanceof Error) {
          console.error('❌ PaymentSheet initialization failed:', error.message);
          if (showErrorAlerts) {
            Alert.alert('Payment Initialisation Failed', error.message);
          }
        }

        return false;
      } finally {
        setLoading(false);
      }
    },
    [initPaymentSheet],
  );

  const launchPaymentSheet = useCallback(async (): Promise<boolean> => {
    if (!readyRef.current) {
      Alert.alert('Payment Not Ready', 'Please wait for the payment sheet to finish loading.');
      return false;
    }

    setLoading(true);
    try {
      const { error } = await presentPaymentSheet();

      if (error) {
        if (error.code !== 'Canceled') {
          Alert.alert('Payment Failed', error.message);
        }
        return false;
      }

      return true;
    } finally {
      setLoading(false);
    }
  }, [presentPaymentSheet, ready]);

  return {
    initializePaymentSheet,
    presentPaymentSheet: launchPaymentSheet,
    loading,
    ready,
  };
}
