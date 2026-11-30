
const PROJECT_ID = "rb-tech-solution";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/datastore";

// Admin pages ko subscription expiry se exempt rakhein
function isAdminPath(path) {
  const allowed = [
    "/customer-admin",
    "/customer-admin.html",
    "/customer-dashboard",
    "/customer-dashboard.html",
    "/master-admin",
    "/master-admin.html",
    "/admin",
    "/admin.html",
    "/login",
    "/login.html"
  ];

  return allowed.includes(path);
}

// Static assets aur APIs ko allow karein
function isAssetOrApi(path) {
  if (path.startsWith("/api/")) return true;

  return /\.(css|js|png|jpg|jpeg|webp|svg|ico|woff|woff2|ttf|eot|map)$/i.test(path);
}

function base64UrlBytes(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlJson(value) {
  return base64UrlBytes(
    new TextEncoder().encode(JSON.stringify(value))
  );
}

// Private key ko PKCS8 bytes mein convert karein
function pemToBytes(pem) {
  if (typeof pem !== "string" || !pem.trim()) {
    throw new Error("Service account private_key is missing");
  }

  const normalized = pem.replace(/\\n/g, "\n");

  const clean = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/[\r\n\s]/g, "");

  return Uint8Array.from(
    atob(clean),
    c => c.charCodeAt(0)
  );
}

// Firebase OAuth access token
async function getAccessToken(account) {
  if (
    account.type !== "service_account" ||
    !account.client_email ||
    !account.private_key ||
    !account.private_key_id
  ) {
    throw new Error("Invalid Firebase service account JSON fields");
  }

  const now = Math.floor(Date.now() / 1000);

  const header = {
    alg: "RS256",
    typ: "JWT",
    kid: account.private_key_id
  };

  const payload = {
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600
  };

  const unsigned =
    base64UrlJson(header) + "." +
    base64UrlJson(payload);

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBytes(account.private_key),
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );

  const assertion =
    unsigned + "." +
    base64UrlBytes(new Uint8Array(signature));

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      grant_type:
        "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });

  const result = await response.json();

  if (!response.ok || !result.access_token) {
    console.error("Firebase Auth Error:", {
      status: response.status,
      error: result.error,
      description: result.error_description
    });

    throw new Error(
      `Firebase authentication failed: HTTP ${response.status}`
    );
  }

  return result.access_token;
}

// Firestore document fetch
async function getDocument(path, token) {
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const errorText = await response.text();

    console.error("Firestore Error:", {
      status: response.status,
      path,
      response: errorText.slice(0, 1000)
    });

    throw new Error(
      `Firestore request failed: HTTP ${response.status}`
    );
  }

  return response.json();
}

// Blocked page
function blockedPage(message) {
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>Website Temporarily Unavailable | Intello Electric</title>
<style>
*{box-sizing:border-box}
body{
  margin:0;
  min-height:100vh;
  display:flex;
  align-items:center;
  justify-content:center;
  padding:20px;
  background:#071b2b;
  color:#fff;
  font-family:Arial,sans-serif;
  text-align:center
}
.card{
  max-width:480px;
  width:100%;
  padding:40px 25px;
  background:#102b40;
  border-radius:16px;
  box-shadow:0 12px 40px #0005
}
h1{font-size:26px;margin:0 0 15px}
p{color:#c9d8e3;line-height:1.7}
.brand{color:#20c878;font-weight:bold;margin-bottom:22px}
</style>
</head>
<body>
<div class="card">
  <div class="brand">INTELLO ELECTRIC</div>
  <h1>Website Temporarily Unavailable</h1>
  <p>${message}</p>
  <p>Please contact the website administrator for renewal assistance.</p>
</div>
</body>
</html>`, {
    status: 403,
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Cache-Control": "no-store, no-cache, must-revalidate"
    }
  });
}

// Main middleware
export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.toLowerCase();

  // Admin aur API routes accessible rahenge
  if (isAdminPath(path) || isAssetOrApi(path)) {
    return context.next();
  }

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^www\./, "");

  try {
    if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON secret missing");
    }

    let account;

    try {
      account = JSON.parse(
        env.FIREBASE_SERVICE_ACCOUNT_JSON
      );
    } catch {
      throw new Error("Firebase service account secret is not valid JSON");
    }

    const token = await getAccessToken(account);

    // Domain mapping
    const website = await getDocument(
      `publicWebsites/${encodeURIComponent(hostname)}`,
      token
    );

    // Unmapped hosts ko existing behavior ke saath allow karein
    if (!website) {
      console.log("No website mapping found:", hostname);
      return context.next();
    }

    const websiteFields = website.fields || {};

    const mappedDomain =
      websiteFields.domain?.stringValue?.toLowerCase();

    if (
      websiteFields.active?.booleanValue !== true ||
      websiteFields.domainVerified?.booleanValue !== true ||
      mappedDomain !== hostname
    ) {
      console.error("Website mapping inactive or invalid:", hostname);

      return blockedPage(
        "This website is currently inactive or its domain is not verified."
      );
    }

    const customerId =
      websiteFields.customerId?.stringValue;

    if (!customerId) {
      throw new Error("Customer ID missing in website mapping");
    }

    // Customer subscription
    const customer = await getDocument(
      `customers/${encodeURIComponent(customerId)}`,
      token
    );

    if (!customer) {
      return blockedPage(
        "Website subscription information is unavailable."
      );
    }

    const customerFields = customer.fields || {};

    const status =
      customerFields.status?.stringValue?.toLowerCase();

    const expiry =
      customerFields.subscriptionExpiry?.timestampValue;

    const expiryTime = expiry
      ? Date.parse(expiry)
      : NaN;

    if (
      status !== "active" ||
      !Number.isFinite(expiryTime) ||
      expiryTime <= Date.now()
    ) {
      console.log("Subscription inactive or expired:", {
        customerId,
        status,
        expiry
      });

      return blockedPage(
        "This website's subscription has expired. Please contact the administrator to renew the subscription."
      );
    }

    // Active subscription: public website allowed
    console.log("Website subscription verified:", hostname);

    return context.next();

  } catch (error) {
    console.error("Website subscription verification failed:", {
      message: error?.message,
      stack: error?.stack
    });

    return blockedPage(
      "We are temporarily unable to verify this website. Please contact the administrator."
    );
  }
}

