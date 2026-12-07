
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
  const safeMessage = String(message)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Subscription Expired | Intello Electric</title>
<meta name="theme-color" content="#071b2b">
<meta name="robots" content="noindex, nofollow">

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  font-family: Arial, Helvetica, sans-serif;
  background:
    radial-gradient(circle at top right, #123d55, transparent 40%),
    linear-gradient(135deg, #061522, #0b2638);
  color: #fff;
}

.container {
  width: 100%;
  max-width: 520px;
  padding: 38px 28px;
  text-align: center;
  background: rgba(255,255,255,0.07);
  border: 1px solid rgba(255,255,255,0.14);
  border-radius: 22px;
  box-shadow: 0 20px 60px rgba(0,0,0,0.35);
  backdrop-filter: blur(12px);
}

.logo {
  max-width: 190px;
  max-height: 75px;
  object-fit: contain;
  margin-bottom: 25px;
}

.warning-icon {
  width: 76px;
  height: 76px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 22px;
  border-radius: 50%;
  background: rgba(255,174,0,0.13);
  border: 1px solid rgba(255,174,0,0.35);
  font-size: 38px;
}

h1 {
  font-size: 27px;
  margin-bottom: 14px;
  color: #ffbd45;
}

.subtitle {
  color: #d0dce5;
  font-size: 15px;
  line-height: 1.7;
  margin-bottom: 25px;
}

.notice {
  padding: 16px;
  margin-bottom: 25px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 12px;
  color: #dce7ee;
  font-size: 14px;
  line-height: 1.7;
}

.contact-title {
  margin-bottom: 15px;
  font-size: 16px;
  color: #fff;
}

.contact-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  padding: 15px;
  margin: 12px 0;
  border-radius: 11px;
  text-decoration: none;
  font-size: 15px;
  font-weight: bold;
  transition: 0.2s ease;
}

.contact-btn:hover {
  transform: translateY(-2px);
  filter: brightness(1.08);
}

.call {
  background: #087fc0;
  color: #fff;
}

.whatsapp {
  background: #16a34a;
  color: #fff;
}

.email {
  background: #fff;
  color: #102638;
}

.footer {
  margin-top: 25px;
  padding-top: 18px;
  border-top: 1px solid rgba(255,255,255,0.12);
  color: #9fb2c0;
  font-size: 12px;
  line-height: 1.8;
}

.footer strong {
  color: #fff;
}

@media (max-width: 480px) {
  .container {
    padding: 30px 20px;
  }

  h1 {
    font-size: 23px;
  }
}
</style>
</head>

<body>
<main class="container">

  <img
    src="/images/products/intello-logo.png"
    alt="Intello Electric"
    class="logo"
    onerror="this.style.display='none'"
  >

  <div class="warning-icon">⚠️</div>

  <h1>Subscription Expired</h1>

  <p class="subtitle">
    Your website subscription has expired.
    Please contact our administrator to renew
    your subscription and continue using the service.
  </p>

  <div class="notice">
    <strong>Website Temporarily Unavailable</strong><br>
    ${safeMessage}
  </div>

  <h3 class="contact-title">
    Contact Administrator for Renewal
  </h3>

  <a class="contact-btn call" href="tel:+919663116089">
    📞 Call Now – 9663116089
  </a>

  <a class="contact-btn call" href="tel:+919353689775">
    📞 Call Now – 9353689775
  </a>

  <a class="contact-btn whatsapp"
     href="https://wa.me/919663116089?text=Hello%2C%20my%20website%20subscription%20has%20expired.%20Please%20help%20me%20renew."
     target="_blank" rel="noopener noreferrer">
    💬 WhatsApp – 9663116089
  </a>

  <a class="contact-btn whatsapp"
     href="https://wa.me/919353689775?text=Hello%2C%20my%20website%20subscription%20has%20expired.%20Please%20help%20me%20renew."
     target="_blank" rel="noopener noreferrer">
    💬 WhatsApp – 9353689775
  </a>

  <a class="contact-btn email"
     href="mailto:ajayhasda623@gmail.com?subject=Subscription%20Renewal%20Request">
    ✉️ Email for Renewal
  </a>

  <div class="footer">
    <strong>Intello Electric</strong><br>
    Phone: +91 96631 16089 / +91 93536 89775<br>
    Email: ajayhasda623@gmail.com<br><br>
    © 2026 Intello Electric. All Rights Reserved.
  </div>

</main>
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
