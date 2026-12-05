
const PROJECT_ID = "rb-tech-solution";
const MASTER_ADMIN_UID = "J13WbOAxtNWe3u7lQN4pSXLUMjI3";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";

function json(data, status = 200, origin = null) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };

  if (origin) {
    Object.assign(headers, corsHeaders(origin));
  }

  return new Response(JSON.stringify(data), {
    status,
    headers
  });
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

function pemToBytes(pem) {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");

  const binary = atob(clean);

  return Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );
}

async function getAccessToken(account) {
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
    throw new Error("Service authentication failed");
  }

  return result.access_token;
}

async function firestoreRequest(path, token) {
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error("Firestore request failed");
  }

  return data;
}

function getString(fields, key) {
  return fields?.[key]?.stringValue || "";
}

function getBoolean(fields, key) {
  return fields?.[key]?.booleanValue === true;
}

// Verify Firebase ID token using Firebase Auth
async function verifyAdminToken(idToken, apiKey) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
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

  const data = await response.json();

  if (!response.ok || !data.users?.length) {
    throw new Error("Invalid login token");
  }

  return data.users[0];
}

// Check Master Admin permission in Firestore
async function verifyMasterAdmin(uid, token) {
  if (uid !== MASTER_ADMIN_UID) {
    throw new Error("Not authorized");
  }

  const admin = await firestoreRequest(
    `admin/${encodeURIComponent(uid)}`,
    token
  );

  const fields = admin.fields || {};

  const active = getBoolean(fields, "Active");
  const role = getString(fields, "Role");

  if (!active || role !== "MasterAdmin") {
    throw new Error("Master Admin permission denied");
  }

  return true;
}

// Update Firebase Authentication password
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
        password
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || "Password update failed"
    );
  }

  return data;
}

function isAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin");

  if (!origin || !env.MASTER_ADMIN_ORIGIN) {
    return null;
  }

  try {
    const parsed = new URL(origin);

    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== origin ||
      origin !== env.MASTER_ADMIN_ORIGIN
    ) {
      return null;
    }

    return origin;
  } catch {
    return null;
  }
}

export async function onRequestOptions({ request, env }) {
  const origin = isAllowedOrigin(request, env);

  if (!origin) {
    return json({ error: "Origin not authorized" }, 403);
  }

  return new Response(null, {
    status: 204,
    headers: corsHeaders(origin)
  });
}

export async function onRequestPost({ request, env }) {
  const origin = isAllowedOrigin(request, env);

  if (!origin) {
    return json({ error: "Origin not authorized" }, 403);
  }

  try {
    // Required environment variables
    if (
      !env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      !env.FIREBASE_WEB_API_KEY
    ) {
      throw new Error("Server configuration missing");
    }

    // Require Firebase login token
    const authorization =
      request.headers.get("Authorization") || "";

    if (!authorization.startsWith("Bearer ")) {
      return json(
        { error: "Please login as Master Admin" },
        401,
        origin
      );
    }

    const idToken = authorization.slice(7).trim();

    if (!idToken) {
      return json(
        { error: "Authentication token missing" },
        401,
        origin
      );
    }

    // Verify Firebase login
    const loggedInUser = await verifyAdminToken(
      idToken,
      env.FIREBASE_WEB_API_KEY
    );

    const adminUid = loggedInUser.localId;

    // Service account authentication
    const account = JSON.parse(
      env.FIREBASE_SERVICE_ACCOUNT_JSON
    );

    const accessToken = await getAccessToken(account);

    // Only Master Admin can continue
    await verifyMasterAdmin(adminUid, accessToken);

    // Read request
    const body = await request.json();

    const customerId = String(
      body.customerId || ""
    ).trim();

    const newPassword = String(
      body.newPassword || ""
    );

    if (
      !customerId ||
      customerId.length > 150
    ) {
      return json(
        { error: "Invalid customer ID" },
        400,
        origin
      );
    }

    if (
      newPassword.length < 8 ||
      newPassword.length > 128
    ) {
      return json(
        { error: "Password must be 8 to 128 characters" },
        400,
        origin
      );
    }

    // Get selected customer
    const customer = await firestoreRequest(
      `customers/${encodeURIComponent(customerId)}`,
      accessToken
    );

    const customerFields = customer.fields || {};

    const customerUid =
      getString(customerFields, "uid") ||
      getString(customerFields, "customerUid");

    if (!customerUid) {
      return json(
        { error: "Customer account UID not found" },
        404,
        origin
      );
    }

    if (customerUid === MASTER_ADMIN_UID) {
      return json(
        { error: "Master Admin password cannot be changed here" },
        403,
        origin
      );
    }

    // Update Firebase Auth password
    await updateCustomerPassword(
      customerUid,
      newPassword,
      accessToken
    );

    return json(
      {
        success: true,
        message: "Customer password updated successfully"
      },
      200,
      origin
    );

  } catch (error) {
    // Do not expose internal server details
    console.error("Customer password update failed:", error.message);

    return json(
      {
        error: "Unable to update customer password. Check permissions and customer account."
      },
      400,
      origin
    );
  }
}

