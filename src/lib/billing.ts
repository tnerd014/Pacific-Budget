import { Purchases, LOG_LEVEL } from '@revenuecat/purchases-capacitor';
import { Capacitor } from '@capacitor/core';

// These keys will come from your RevenueCat dashboard later
const REVENUECAT_API_KEY_ANDROID = (import.meta.env.VITE_REVENUECAT_ANDROID_KEY as string) || '';
const REVENUECAT_API_KEY_IOS = (import.meta.env.VITE_REVENUECAT_IOS_KEY as string) || '';

export const ENTITLEMENT_ID = "pro_lifetime";

export interface ProStatus {
  isPro: boolean;
  licenseKey: string | null;
}

export async function initializeBilling() {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await Purchases.setLogLevel({ level: LOG_LEVEL.DEBUG });

    let apiKey = '';
    if (Capacitor.getPlatform() === 'android') {
      apiKey = REVENUECAT_API_KEY_ANDROID;
    } else if (Capacitor.getPlatform() === 'ios') {
      apiKey = REVENUECAT_API_KEY_IOS;
    }

    if (apiKey) {
      await Purchases.configure({ apiKey });
      console.log("RevenueCat configured successfully.");
    } else {
      console.warn("RevenueCat API Key not found in environment variables.");
    }
  } catch (error) {
    console.error("Failed to configure RevenueCat:", error);
  }
}

async function requestLicenseKey(appUserId: string | null | undefined): Promise<string | null> {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  if (!supabaseUrl || !appUserId) return null;

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/verify-pro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appUserId }),
    });
    const data = (await response.json().catch(() => null)) as { licenseKey?: unknown } | null;
    return response.ok && typeof data?.licenseKey === 'string' ? data.licenseKey : null;
  } catch (error) {
    console.warn("Unable to retrieve the cross-device Pro license yet.", error);
    return null;
  }
}

export async function getProPrice(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;

  try {
    const offerings = await Purchases.getOfferings();
    const packageToShow = offerings.current?.lifetime || offerings.current?.availablePackages[0];
    return packageToShow?.product.priceString ?? null;
  } catch (error) {
    console.warn("Unable to load the localized Pro price.", error);
    return null;
  }
}

export async function purchaseProTier(): Promise<ProStatus> {
  if (!Capacitor.isNativePlatform()) {
    console.warn("In-App Purchases are only available on native devices.");
    // For local desktop testing, we can simulate a successful purchase
    // return true; 
    throw new Error("Purchases are not supported in the web browser.");
  }

  try {
    // We fetch the offerings from RevenueCat
    const offerings = await Purchases.getOfferings();
    
    if (offerings.current && offerings.current.availablePackages.length > 0) {
      // Grab the Lifetime package ($24.99 Lifetime Pro) or fallback to first available package
      const packageToBuy = offerings.current.lifetime || offerings.current.availablePackages[0];
      
      // Trigger the native Apple/Google payment sheet
      const purchaseResult = await Purchases.purchasePackage({ aPackage: packageToBuy });
      
      // Check if the purchase granted the Pro entitlement
      if (typeof purchaseResult.customerInfo.entitlements.active[ENTITLEMENT_ID] !== "undefined") {
        const licenseKey = await requestLicenseKey(purchaseResult.customerInfo.originalAppUserId);
        // RevenueCat is the source of truth for the purchase. The signed key is
        // retrieved when possible so the same purchase can unlock another device.
        return { isPro: true, licenseKey };
      }
    }
    return { isPro: false, licenseKey: null };
  } catch (error: any) {
    if (!error.userCancelled) {
      console.error("Purchase failed:", error);
      throw error;
    }
    return { isPro: false, licenseKey: null };
  }
}

export async function checkProStatus(): Promise<ProStatus> {
  if (!Capacitor.isNativePlatform()) return { isPro: false, licenseKey: null };
  
  try {
    const customerInfo = await Purchases.getCustomerInfo();
    const isPro = typeof customerInfo.customerInfo.entitlements.active[ENTITLEMENT_ID] !== "undefined";
    const licenseKey = isPro
      ? await requestLicenseKey(customerInfo.customerInfo.originalAppUserId)
      : null;
    return { isPro, licenseKey };
  } catch (error) {
    console.error("Failed to check Pro status:", error);
    return { isPro: false, licenseKey: null };
  }
}

export async function restorePurchases(): Promise<ProStatus> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("Restoring App Store purchases is only supported on mobile devices.");
  }

  try {
    const customerInfo = await Purchases.restorePurchases();
    const isPro = typeof customerInfo.customerInfo.entitlements.active[ENTITLEMENT_ID] !== "undefined";
    const licenseKey = isPro
      ? await requestLicenseKey(customerInfo.customerInfo.originalAppUserId)
      : null;
    return { isPro, licenseKey };
  } catch (error) {
    console.error("Failed to restore purchases:", error);
    throw error;
  }
}

