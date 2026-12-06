
const PROJECT_ID = "rb-tech-solution";
const MASTER_ADMIN_UID = "J13WbOAxtNWe3u7lQN4pSXLUMjI3";

const FIREBASE_API_KEY_NAME = "FIREBASE_API_KEY";
const SERVICE_ACCOUNT_NAME = "FIREBASE_SERVICE_ACCOUNT_JSON";

// ------------------------------
// RESPONSE
// ------------------------------

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers
    }
  });
}

// ------------------------------
// CORS
// ------------------------------

function isAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin");

  if (!origin || !env.MASTER_ADMIN_ORIGIN) {
    return null;
  }

  try {
    const actual = new URL(origin);

    const allowed = env.MASTER_ADMIN_ORIGIN
      .split(",")
      .map(value => new URL(value.trim()).origin);

    if (
      actual.protocol !== "https:" ||
      !allowed.includes(actual.origin)
    ) {
      return null;
    }

    return actual.origin;
  } catch {
    return null;
  }
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

export async function onRequestOptions({ request, env }) {
  const origin = isAllowedOrigin(request, env);

  if (!origin) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: corsHeaders(origin)
  });
}

// ------------------------------
// BASE64 URL
// ------------------------------

function base64url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function bytesToBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

// ------------------------------
// SERVICE ACCOUNT TOKEN
// ------------------------------

async function getAccessToken(env) {
  const raw = env[SERVICE_ACCOUNT_NAME];

  if (!raw) {
    throw new Error("Firebase service account secret missing");
  }

  const serviceAccount = JSON.parse(raw);

  const now = Math.floor(Date.now() / 1000);

  const header = base64url(JSON.stringify({
    alg: "RS256",
    typ: "JWT"
  }));

  const claim = base64url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));

  const unsigned = `${header}.${claim}`;

  const pem = serviceAccount.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");

  const binary = atob(pem);

  const keyBytes = Uint8Array.from(
    binary,
    char => char.charCodeAt(0)
  );

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes.buffer,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(unsigned)
  );

  const jwt = `${unsigned}.${bytesToBase64Url(new Uint8Array(signature))}`;

  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt
      })
    }
  );

  const result = await response.json();

  if (!response.ok || !result.access_token) {
    throw new Error(
      result.error_description || "Google access token failed"
    );
  }

  return result.access_token;
}

// ------------------------------
// FIRESTORE DOCUMENT
// ------------------------------

function decodeFirestoreValue(value) {
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("nullValue" in value) return null;

  if ("mapValue" in value) {
    return decodeFirestoreFields(value.mapValue.fields || {});
  }

  if ("arrayValue" in value) {
    return (value.arrayValue.values || [])
      .map(decodeFirestoreValue);
  }

  return null;
}

function decodeFirestoreFields(fields) {
  const result = {};

  for (const [key, value] of Object.entries(fields || {})) {
    result[key] = decodeFirestoreValue(value);
  }

  return result;
}

async function getFirestoreDocument(collection, documentId, token) {
  const url =
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}` +
    `/databases/(default)/documents/${collection}/${encodeURIComponent(documentId)}`;

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (response.status === 404) {
    return null;
  }

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.error?.message || "Firestore request failed"
    );
  }

  return decodeFirestoreFields(result.fields || {});
}

// ------------------------------
// VERIFY MASTER ADMIN TOKEN
// ------------------------------

async function verifyMasterAdmin(idToken, env) {
  const apiKey = env[FIREBASE_API_KEY_NAME];

  if (!apiKey) {
    throw new Error("FIREBASE_API_KEY secret missing");
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        idToken
      })
    }
  );

  const result = await response.json();

  if (!response.ok || !result.users?.length) {
    throw new Error("Invalid or expired login session");
  }

  const user = result.users[0];

  if (user.localId !== MASTER_ADMIN_UID) {
    throw new Error("Master Admin access denied");
  }

  return user.localId;
}

// ------------------------------
// UPDATE CUSTOMER PASSWORD
// ------------------------------

async function updateCustomerPassword(uid, password, token) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        localId: uid,
        password,
        returnSecureToken: false
      })
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.error?.message || "Firebase password update failed"
    );
  }

  return true;
}

// ------------------------------
// POST HANDLER
// ------------------------------

export async function onRequestPost({ request, env }) {
  const origin = isAllowedOrigin(request, env);

  if (!origin) {
    return json(
      { success: false, error: "Origin not authorized" },
      403
    );
  }

  const headers = corsHeaders(origin);

  try {
    const authorization = request.headers.get("Authorization") || "";

    if (!authorization.startsWith("Bearer ")) {
      return json(
        { success: false, error: "Authentication required" },
        401,
        headers
      );
    }

    const idToken = authorization.slice(7);

    const body = await request.json();

    const customerId = String(body.customerId || "").trim();
    const newPassword = String(body.newPassword || "");

    if (!customerId || !newPassword) {
      return json(
        { success: false, error: "Customer ID and password required" },
        400,
        headers
      );
    }

    if (newPassword.length < 8) {
      return json(
        { success: false, error: "Password must be at least 8 characters" },
        400,
        headers
      );
    }

    if (newPassword.length > 128) {
      return json(
        { success: false, error: "Password is too long" },
        400,
        headers
      );
    }

    // Verify Master Admin identity
    const masterUid = await verifyMasterAdmin(idToken, env);

    // Get Google service account access token
    const accessToken = await getAccessToken(env);

    // Verify Master Admin Firestore record
    const admin = await getFirestoreDocument(
      "admin",
      masterUid,
      accessToken
    );

    if (
      !admin ||
      admin.Active !== true ||
      admin.Role !== "MasterAdmin"
    ) {
      return json(
        { success: false, error: "Master Admin permission denied" },
        403,
        headers
      );
    }

    // Find customer
    const customer = await getFirestoreDocument(
      "customers",
      customerId,
      accessToken
    );

    if (!customer) {
      return json(
        { success: false, error: "Customer not found" },
        404,
        headers
      );
    }

    const customerUid =
      customer.customerUid ||
      customer.uid ||
      customer.authUid;

    if (!customerUid) {
      return json(
        {
          success: false,
          error: "Customer Firebase Auth UID not found in customer record"
        },
        400,
        headers
      );
    }

    // Update Firebase Authentication password
    await updateCustomerPassword(
      customerUid,
      newPassword,
      accessToken
    );

    return json({
      success: true,
      message: "Customer password updated successfully"
    }, 200, headers);

  } catch (error) {
    return json({
      success: false,
      error: error.message || "Password update failed"
    }, 500, headers);
  }
}
