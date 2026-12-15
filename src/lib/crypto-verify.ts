import { jwtVerify, importSPKI } from 'jose';

// The Public Key that matches the Edge Function's Private Key
const PRO_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE3aooGhp+Rhdj5V64NFjpTWfSstwT
UAVL3Snfs9gpxXl0DB7QJF5X/IKSvjrKIHNllj8WxOj1ivwZm0oDqnHzgg==
-----END PUBLIC KEY-----`;

/**
 * Verifies the signed JWT License Key offline without needing an internet connection.
 * @param token The JWT string retrieved from the .xlsx file
 * @returns true if mathematically valid and signed by our exact private key
 */
export async function verifyProLicense(token: string): Promise<boolean> {
  if (!token) return false;
  
  try {
    const publicKey = await importSPKI(PRO_PUBLIC_KEY, 'ES256');
    
    // Verify the signature. This will throw if the signature is invalid,
    // if the token was tampered with, or if it expired.
    const { payload } = await jwtVerify(token, publicKey, {
      issuer: 'urn:pacific-budget:edge',
    });
    
    // If we reach here, the cryptography is valid!
    return payload.pro === true;
  } catch (error) {
    console.error('Invalid Pro License Key:', error);
    return false;
  }
}
