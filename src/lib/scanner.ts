import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';
import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';

/**
 * Checks for camera permissions, requests them if necessary, 
 * and opens the barcode scanner to scan a QR code.
 * 
 * @returns The scanned string value, or null if cancelled/failed.
 */
export async function scanProQrCode(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    toast.error("Native scanner is only available on mobile devices.");
    return null;
  }

  try {
    // Check and request permissions
    const { camera } = await BarcodeScanner.requestPermissions();
    if (camera !== 'granted' && camera !== 'limited') {
      toast.error("Camera permission is required to scan QR codes. Please allow camera access in settings.");
      return null;
    }

    // Install the Google Barcode Scanner module if missing (Android only)
    try {
      await BarcodeScanner.installGoogleBarcodeScannerModule();
    } catch (moduleErr) {
      console.warn("Google Barcode Scanner module check warning:", moduleErr);
    }

    // Start the scan
    const { barcodes } = await BarcodeScanner.scan({
      formats: [BarcodeFormat.QrCode],
    });

    if (barcodes && barcodes.length > 0) {
      return barcodes[0].rawValue ?? null;
    }
    
    return null;
  } catch (error: any) {
    console.error("Barcode scan failed:", error);
    const msg = error?.message || String(error);
    if (msg.includes('canceled') || msg.includes('cancelled') || error?.code === 'CANCELED') {
      return null;
    }
    toast.error("Failed to open camera scanner: " + msg);
    return null;
  }
}
