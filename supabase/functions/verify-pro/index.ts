import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { importPKCS8, SignJWT } from "npm:jose@6.2.8";

const REVENUECAT_API_KEY =
  Deno.env.get("REVENUECAT_SECRET_KEY") ?? Deno.env.get("REVENUECAT_API_KEY");
const JWT_PRIVATE_KEY =
  Deno.env.get("PRO_PRIVATE_KEY") ?? Deno.env.get("JWT_PRIVATE_KEY");

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json().catch(() => null);
    const appUserId = typeof body?.appUserId === "string" ? body.appUserId.trim() : "";

    if (!appUserId || appUserId.length > 255) {
      return new Response(JSON.stringify({ error: "appUserId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!REVENUECAT_API_KEY || !JWT_PRIVATE_KEY) {
      console.error("Missing environment variables");
      return new Response(JSON.stringify({ error: "Server configuration error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Call RevenueCat API
    const rcResponse = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${REVENUECAT_API_KEY}`,
        'Content-Type': 'application/json',
      }
    });

    if (!rcResponse.ok) {
      const errorText = await rcResponse.text();
      console.error("RevenueCat Error:", errorText);
      return new Response(JSON.stringify({ error: "Failed to verify with RevenueCat" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const rcData = await rcResponse.json();
    const entitlements = rcData.subscriber?.entitlements || {};
    
    // Check if they have the pro_lifetime entitlement
    // Some entitlements might not have an expires_date if they are lifetime
    const entitlement = entitlements['pro_lifetime'];
    const expiresAt = entitlement?.expires_date ? Date.parse(entitlement.expires_date) : null;
    const hasPro = entitlement !== undefined && (!expiresAt || expiresAt > Date.now());

    if (!hasPro) {
      return new Response(JSON.stringify({ error: "No active Pro entitlement found" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Generate JWT using ECDSA (ES256)
    const privateKey = await importPKCS8(JWT_PRIVATE_KEY, "ES256");
    
    const jwt = await new SignJWT({ 
      pro: true, 
      appUserId: appUserId 
    })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuedAt()
      .setIssuer("urn:pacific-budget:edge")
      // We don't set an expiration because it's a lifetime license
      .sign(privateKey);

    return new Response(JSON.stringify({ success: true, licenseKey: jwt }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("verify-pro failed", error);
    return new Response(JSON.stringify({ error: "Unable to verify the Pro purchase" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
