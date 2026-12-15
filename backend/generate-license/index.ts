import jwt from 'jsonwebtoken';

/**
 * SERVERLESS FUNCTION: Generate License Key
 * 
 * This function should be deployed to a secure environment (Vercel, Supabase, Cloudflare, etc.).
 * It accepts a RevenueCat App User ID, verifies they bought the Pro tier, and signs a JWT.
 * 
 * ENVIRONMENT VARIABLES REQUIRED:
 * - REVENUECAT_SECRET_KEY: Your RevenueCat Secret API Key (starts with sk_)
 * - JWT_PRIVATE_KEY: A secure random string you invent (e.g. "my-super-secret-password-123")
 */

export default async function handler(req: any, res: any) {
  // 1. Only accept POST requests
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { appUserId } = req.body;
  
  if (!appUserId) {
    return res.status(400).json({ error: 'Missing appUserId' });
  }

  const REVENUECAT_SECRET = process.env.REVENUECAT_SECRET_KEY;
  const JWT_SECRET = process.env.JWT_PRIVATE_KEY;

  if (!REVENUECAT_SECRET || !JWT_SECRET) {
    return res.status(500).json({ error: 'Server configuration error' });
  }

  try {
    // 2. Ask RevenueCat if this user actually paid
    const rcResponse = await fetch(`https://api.revenuecat.com/v1/subscribers/${appUserId}`, {
      headers: {
        'Authorization': `Bearer ${REVENUECAT_SECRET}`,
        'Content-Type': 'application/json'
      }
    });

    if (!rcResponse.ok) {
      return res.status(500).json({ error: 'Failed to contact billing server' });
    }

    const data = await rcResponse.json();
    const entitlements = data?.subscriber?.entitlements;

    // 3. Check if they own the "pro_lifetime" entitlement
    if (entitlements && entitlements['pro_lifetime']) {
      
      // 4. They paid! Cryptographically sign a License Key (JWT)
      const licenseKey = jwt.sign(
        { 
          type: "lifetime_pro",
          userId: appUserId, 
        }, 
        JWT_SECRET,
        // No expiration date because it's a lifetime license!
      );

      return res.status(200).json({ licenseKey });
    } else {
      return res.status(403).json({ error: 'User does not have an active Pro license.' });
    }

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
