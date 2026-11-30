
import { auth, db, authReady } from "./firebase.js";

import {
  initializeApp,
  getApps
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";

import {
  getAuth,
  onAuthStateChanged,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  deleteUser
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc,
  getDoc,
  collection,
  getDocs,
  query,
  where,
  setDoc,
  updateDoc,
  serverTimestamp,
  Timestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// ========================================
// CONFIGURATION
// ========================================

const UPI_ID = "9353689775@upi";
const MASTER_ADMIN_UID = "J13WbOAxtNWe3u7lQN4pSXLUMjI3";
const FIREBASE_PROJECT_ID = "rb-tech-solution";
const CUSTOMER_AUTH_APP_NAME = "customer-account-creator";

let isMasterAdminVerified = false;
let subscriptionRequestsContainer = null;

// Secondary Firebase Auth.
// Customer account creation will not log out Master Admin.
const existingSecondaryApp = getApps().find(
  app => app.name === CUSTOMER_AUTH_APP_NAME
);

const customerAuthApp = existingSecondaryApp ||
  initializeApp(auth.app.options, CUSTOMER_AUTH_APP_NAME);

const customerAuth = getAuth(customerAuthApp);

// ========================================
// HTML ELEMENTS
// ========================================

const logoutBtn = document.getElementById("masterLogoutBtn");

const customerForm = document.getElementById("customerForm");
const customerTableBody = document.getElementById("customerTableBody");
const createCustomerBtn = document.getElementById("createCustomerBtn");
const customerMessage = document.getElementById("customerMessage");

const loginSection = document.getElementById("loginSection");
const dashboardSection = document.getElementById("dashboardSection");

const masterLoginForm = document.getElementById("masterLoginForm");
const masterEmail = document.getElementById("masterEmail");
const masterPassword = document.getElementById("masterPassword");
const masterLoginBtn = document.getElementById("masterLoginBtn");
const loginMessage = document.getElementById("loginMessage");

// Website Management
const websiteManagementForm =
  document.getElementById("websiteManagementForm");

const websiteCustomerSelect =
  document.getElementById("websiteCustomerSelect");

const customDomainInput =
  document.getElementById("customDomain");

const websiteLogoInput =
  document.getElementById("websiteLogo");

const websiteActiveInput =
  document.getElementById("websiteActive");

const domainVerificationStatus =
  document.getElementById("domainVerificationStatus");

const saveWebsiteSettingsBtn =
  document.getElementById("saveWebsiteSettingsBtn");

const websiteManagementMessage =
  document.getElementById("websiteManagementMessage");

// Edit Customer
const editCustomerSection =
  document.getElementById("editCustomerSection");

const editCustomerForm =
  document.getElementById("editCustomerForm");

const editCustomerMessage =
  document.getElementById("editCustomerMessage");

const cancelCustomerEditBtn =
  document.getElementById("cancelCustomerEditBtn");

// ========================================
// GENERAL HELPERS
// ========================================

function showMessage(message, color = "#b91c1c") {
  if (!customerMessage) return;

  customerMessage.textContent = message;
  customerMessage.style.color = color;
}

function showLoginMessage(message, color = "#b91c1c") {
  if (!loginMessage) return;

  loginMessage.textContent = message;
  loginMessage.style.color = color;
}

function showWebsiteMessage(message, color = "#b91c1c") {
  if (!websiteManagementMessage) return;

  websiteManagementMessage.textContent = message;
  websiteManagementMessage.style.color = color;
}

function showEditMessage(message, color = "#b91c1c") {
  if (!editCustomerMessage) return;

  editCustomerMessage.textContent = message;
  editCustomerMessage.style.color = color;
}

function setDashboardEnabled(enabled) {
  [
    customerForm,
    websiteManagementForm,
    editCustomerForm
  ].forEach(form => {
    if (!form) return;

    form.querySelectorAll("input, select, textarea, button")
      .forEach(element => {
        element.disabled = !enabled;
      });
  });

  const refreshButton = document.getElementById(
    "refreshSubscriptionRequests"
  );

  if (refreshButton) {
    refreshButton.disabled = !enabled;
  }
}

function setStat(id, value) {
  const element = document.getElementById(id);

  if (element) {
    element.textContent = String(value);
  }
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function getValue(id) {
  return String(document.getElementById(id)?.value ?? "").trim();
}

function getDate(value) {
  if (!value) return null;

  if (typeof value.toDate === "function") {
    return value.toDate();
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  const date = getDate(value);

  if (!date) return "Not set";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function formatDateTime(value) {
  const date = getDate(value);

  if (!date) return "Not available";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function dateToInput(value) {
  const date = getDate(value);

  if (!date) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getTodayInputDate() {
  return dateToInput(new Date());
}

function normalizeSlug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function normalizeDomain(value) {
  return String(value || "").trim().toLowerCase();
}

function isValidDomain(domain) {
  if (!domain) return true;

  if (
    domain.includes("://") ||
    domain.includes("/") ||
    domain.includes(":") ||
    domain.includes(" ")
  ) {
    return false;
  }

  return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain);
}

function isValidLogoURL(url) {
  if (!url) return true;

  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// ========================================
// SUBSCRIPTION PLANS
// ========================================

const PLAN_MONTHS = {
  monthly: 1,
  "3months": 3,
  "6months": 6,
  yearly: 12,
  "3years": 36
};

function normalizePlan(plan) {
  const value = String(plan || "").toLowerCase().trim();

  // Support old customer records.
  if (value === "1month") return "monthly";
  if (value === "1year") return "yearly";

  return Object.prototype.hasOwnProperty.call(PLAN_MONTHS, value)
    ? value
    : "";
}

function getPlanLabel(plan) {
  const normalized = normalizePlan(plan);

  const labels = {
    monthly: "1 Month",
    "3months": "3 Months",
    "6months": "6 Months",
    yearly: "1 Year",
    "3years": "3 Years"
  };

  return labels[normalized] || String(plan || "—");
}

function calculateExpiry(startDate, plan) {
  const monthsToAdd = PLAN_MONTHS[normalizePlan(plan)];

  if (!monthsToAdd) {
    throw new Error("Invalid subscription plan.");
  }

  const expiry = new Date(startDate);

  if (Number.isNaN(expiry.getTime())) {
    throw new Error("Invalid subscription start date.");
  }

  const originalDay = expiry.getDate();

  const targetMonthIndex =
    expiry.getMonth() + monthsToAdd;

  const targetYear =
    expiry.getFullYear() +
    Math.floor(targetMonthIndex / 12);

  const targetMonth = targetMonthIndex % 12;

  const lastDay = new Date(
    targetYear,
    targetMonth + 1,
    0
  ).getDate();

  expiry.setDate(1);
  expiry.setFullYear(targetYear, targetMonth, 1);
  expiry.setDate(Math.min(originalDay, lastDay));

  return expiry;
}

function getCustomerStatus(customer) {
  const expiry = getDate(customer.subscriptionExpiry);
  const status = String(customer.status || "").toLowerCase();

  if (status !== "active") {
    return status === "expired" ? "Expired" : "Inactive";
  }

  if (expiry && expiry <= new Date()) {
    return "Expired";
  }

  return "Active";
}

// ========================================
// MASTER ADMIN VERIFICATION
// ========================================

async function checkMasterAdmin(user) {
  if (!user?.uid) {
    throw new Error("Please login with your Master Admin account.");
  }

  if (user.uid !== MASTER_ADMIN_UID) {
    throw new Error(
      "Login UID mismatch. Please use the correct Master Admin account."
    );
  }

  if (db.app.options.projectId !== FIREBASE_PROJECT_ID) {
    throw new Error("Wrong Firebase project connected.");
  }

  const adminRef = doc(db, "admin", MASTER_ADMIN_UID);
  const adminSnap = await getDoc(adminRef);

  if (!adminSnap.exists()) {
    throw new Error("Master Admin document not found.");
  }

  const adminData = adminSnap.data();

  if (adminData.Active !== true) {
    throw new Error(
      "Admin account is inactive. Active must be Boolean true."
    );
  }

  if (adminData.Role !== "MasterAdmin") {
    throw new Error(
      'Firestore Role must be exactly "MasterAdmin".'
    );
  }

  return true;
}

// ========================================
// LOAD CUSTOMERS
// ========================================

async function loadCustomers() {
  if (!customerTableBody) return;

  customerTableBody.innerHTML =
    '<tr><td colspan="12">Loading customers...</td></tr>';

  const snapshot = await getDocs(collection(db, "customers"));

  let total = 0;
  let active = 0;
  let expired = 0;

  const rows = [];

  snapshot.forEach(item => {
    const customer = item.data();
    const customerId = item.id;

    total++;

    const statusText = getCustomerStatus(customer);

    if (statusText === "Active") active++;
    if (statusText === "Expired") expired++;

    const statusClass = statusText.toLowerCase();

    rows.push(`
      <tr>
        <td>${escapeHTML(customer.businessName || "Unnamed Business")}</td>
        <td>${escapeHTML(customer.ownerName || "—")}</td>
        <td>${escapeHTML(customer.email || "—")}</td>
        <td style="min-width:150px;word-break:break-all;">
          ${escapeHTML(customer.uid || "—")}
        </td>
        <td>${escapeHTML(customer.slug || customerId)}</td>
        <td>${escapeHTML(customer.customDomain || "—")}</td>
        <td>${escapeHTML(getPlanLabel(customer.plan))}</td>
        <td>${escapeHTML(formatDate(customer.subscriptionStart))}</td>
        <td>${escapeHTML(formatDate(customer.subscriptionExpiry))}</td>
        <td>
          <span class="status ${statusClass}">
            ${escapeHTML(statusText)}
          </span>
        </td>
        <td>${escapeHTML(customerId)}</td>
        <td style="min-width:170px;">
          <button
  type="button"
  class="btn btn-small btn-view"
  data-customer-action="view"
  data-customer-id="${escapeHTML(customerId)}"
>
  <i class="fa-solid fa-eye"></i> View
</button>

          <button
            type="button"
            class="btn btn-small btn-warning"
            data-customer-action="reset"
            data-customer-id="${escapeHTML(customerId)}"
          >Password Reset</button>
        </td>
      </tr>
    `);
  });

  setStat("totalCustomers", total);
  setStat("activeCustomers", active);
  setStat("expiredCustomers", expired);

  customerTableBody.innerHTML = rows.length
    ? rows.join("")
    : '<tr><td colspan="12">No customer records found.</td></tr>';
}
// ========================================
// OPEN CUSTOMER PASSWORD RESET MODAL
// ========================================

async function resetCustomerPassword(customerId, button) {
  if (!customerId) return;

  const modal = document.getElementById("passwordResetModal");
  const customerInput = document.getElementById("resetCustomerId");
  const newPassword = document.getElementById("resetNewPassword");
  const confirmPassword = document.getElementById("resetConfirmPassword");
  const message = document.getElementById("passwordResetMessage");

  if (!modal || !customerInput || !newPassword || !confirmPassword) {
    showMessage("Password Reset modal HTML nahi mila. Modal ke IDs check karein.");
    return;
  }

  customerInput.value = customerId;
  newPassword.value = "";
  confirmPassword.value = "";

  if (message) message.textContent = "";

  modal.style.display = "flex";
}
// ========================================
// CUSTOMER TABLE ACTIONS
// ========================================

if (customerTableBody) {
  customerTableBody.addEventListener("click", async event => {
    const button = event.target.closest("[data-customer-action]");

    if (!button) return;

    if (!isMasterAdminVerified) {
      showMessage("Master Admin verification is required.");
      return;
    }

    const customerId = button.dataset.customerId;
    const action = button.dataset.customerAction;

    if (!customerId) return;

    if (action === "view") {
  await openViewCustomer(customerId);
}

if (action === "edit") {
  await openEditCustomer(customerId);
}
    if (action === "reset") {
      await resetCustomerPassword(customerId, button);
    }
  });
}

// ========================================
// CUSTOMER VIEW MODAL
// ========================================

function createCustomerViewModal() {
  if (document.getElementById("customerViewModal")) return;

  const style = document.createElement("style");

  style.textContent = `
    #customerViewModal {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background: rgba(5, 15, 30, .72);
      backdrop-filter: blur(5px);
    }

    #customerViewModal.show {
      display: flex;
    }

    .customer-view-card {
      width: 100%;
      max-width: 760px;
      max-height: 90vh;
      overflow-y: auto;
      background: #fff;
      border-radius: 18px;
      box-shadow: 0 25px 70px rgba(0,0,0,.25);
      animation: customerModalIn .2s ease;
    }

    @keyframes customerModalIn {
      from { opacity: 0; transform: translateY(15px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .customer-view-header {
      padding: 23px;
      color: white;
      background: linear-gradient(135deg,#075b30,#08a045);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .customer-view-header h2 {
      margin: 0;
      font-size: 21px;
    }

    .customer-view-close {
      border: 0;
      background: rgba(255,255,255,.18);
      color: white;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      cursor: pointer;
      font-size: 20px;
    }

    .customer-view-body {
      padding: 23px;
    }

    .customer-view-section {
      margin-bottom: 22px;
    }

    .customer-view-section h3 {
      font-size: 15px;
      color: #075b30;
      padding-bottom: 10px;
      margin: 0 0 13px;
      border-bottom: 1px solid #e5e7eb;
    }

    .customer-view-grid {
      display: grid;
      grid-template-columns: repeat(2,minmax(0,1fr));
      gap: 12px;
    }

    .customer-view-field {
      padding: 13px;
      border: 1px solid #e5e7eb;
      background: #f8fafc;
      border-radius: 10px;
      min-width: 0;
    }

    .customer-view-field small {
      display: block;
      color: #64748b;
      margin-bottom: 6px;
      font-size: 11px;
    }

    .customer-view-field strong {
      display: block;
      color: #172033;
      font-size: 13px;
      overflow-wrap: anywhere;
    }

    .customer-view-footer {
      display: flex;
      justify-content: flex-end;
      padding: 15px 23px;
      border-top: 1px solid #e5e7eb;
    }

    .customer-view-footer button {
      padding: 10px 22px;
      border: 0;
      border-radius: 8px;
      color: white;
      background: #075b30;
      cursor: pointer;
    }

    .btn-view {
      background: #075b30 !important;
      color: white !important;
      margin-right: 5px;
    }

    @media(max-width:550px) {
      .customer-view-grid {
        grid-template-columns: 1fr;
      }

      .customer-view-card {
        max-height: 94vh;
      }

      .customer-view-body {
        padding: 15px;
      }
    }
  `;

  document.head.appendChild(style);

  const modal = document.createElement("div");
  modal.id = "customerViewModal";

  modal.innerHTML = `
    <div class="customer-view-card">
      <div class="customer-view-header">
        <div>
          <h2 id="viewCustomerTitle">Customer Details</h2>
          <small>Complete customer information</small>
        </div>
        <button type="button"
          class="customer-view-close"
          id="closeCustomerView">×</button>
      </div>

      <div class="customer-view-body" id="customerViewBody">
        Loading...
      </div>

      <div class="customer-view-footer">
        <button type="button" id="closeCustomerViewBottom">
          Close
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeModal = () => modal.classList.remove("show");

  document.getElementById("closeCustomerView")
    .addEventListener("click", closeModal);

  document.getElementById("closeCustomerViewBottom")
    .addEventListener("click", closeModal);

  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeModal();
  });
}

function customerDetail(label, value) {
  return `
    <div class="customer-view-field">
      <small>${escapeHTML(label)}</small>
      <strong>${escapeHTML(value || "Not provided")}</strong>
    </div>
  `;
}

async function openViewCustomer(customerId) {
  if (!isMasterAdminVerified || !auth.currentUser) {
    showMessage("Master Admin verification is required.");
    return;
  }

  try {
    await checkMasterAdmin(auth.currentUser);

    createCustomerViewModal();

    const modal = document.getElementById("customerViewModal");
    const body = document.getElementById("customerViewBody");

    modal.classList.add("show");
    body.textContent = "Loading customer details...";

    const customerRef = doc(db, "customers", customerId);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer record not found.");
    }

    const customer = customerSnap.data();

    document.getElementById("viewCustomerTitle").textContent =
      customer.businessName || "Customer Details";

    const status = getCustomerStatus(customer);

    body.innerHTML = `
      <div class="customer-view-section">
        <h3>Business Information</h3>
        <div class="customer-view-grid">
          ${customerDetail("Business Name", customer.businessName)}
          ${customerDetail("Owner Name", customer.ownerName)}
          ${customerDetail("Customer ID", customerId)}
          ${customerDetail("Website Slug", customer.slug || customerId)}
          ${customerDetail("Phone", customer.phone)}
          ${customerDetail("WhatsApp", customer.whatsapp)}
          ${customerDetail("Email / Login ID", customer.email)}
          ${customerDetail("Customer UID", customer.uid)}
          ${customerDetail("Address", customer.address)}
        </div>
      </div>

      <div class="customer-view-section">
        <h3>Website Information</h3>
        <div class="customer-view-grid">
          ${customerDetail("Custom Domain", customer.customDomain)}
          ${customerDetail("Website Logo", customer.websiteLogo)}
          ${customerDetail("Website Status",
            customer.websiteActive === false ? "Disabled" : "Enabled")}
          ${customerDetail("Domain Verification",
            customer.domainVerified === true ? "Verified" : "Pending")}
        </div>
      </div>

      <div class="customer-view-section">
        <h3>Subscription Information</h3>
        <div class="customer-view-grid">
          ${customerDetail("Subscription Plan", getPlanLabel(customer.plan))}
          ${customerDetail("Subscription Amount",
            customer.subscriptionAmount != null
              ? "₹" + customer.subscriptionAmount
              : "Not set")}
          ${customerDetail("Start Date",
            formatDate(customer.subscriptionStart))}
          ${customerDetail("Expiry Date",
            formatDate(customer.subscriptionExpiry))}
          ${customerDetail("Current Status", status)}
        </div>
      </div>

      <div class="customer-view-section">
        <h3>Account Security</h3>
        <div class="customer-view-grid">
          ${customerDetail("Login Email", customer.email)}
          ${customerDetail("Password",
            "Hidden — Firebase securely manages passwords")}
          ${customerDetail("Account Created",
            formatDateTime(customer.createdAt))}
          ${customerDetail("Last Updated",
            formatDateTime(customer.updatedAt))}
        </div>
      </div>
    `;

  } catch (error) {
    console.error("View customer error:", error);
    showMessage("Unable to view customer: " + error.message);
  }
}

// ========================================
// CREATE CUSTOMER AUTH ACCOUNT + PROFILE
// ========================================

async function createCustomer(event) {
  event.preventDefault();

  if (!isMasterAdminVerified || !auth.currentUser) {
    showMessage("Master Admin verification is required.");
    return;
  }

  const businessName = getValue("businessName");
  const ownerName = getValue("ownerName");
  const email = getValue("customerEmail").toLowerCase();
  const password = getValue("customerPassword");
  const phone = getValue("customerPhone");
  const whatsapp = getValue("customerWhatsApp");
  const slug = normalizeSlug(getValue("customerSlug"));
  const plan = normalizePlan(getValue("subscriptionPlan"));
  const amount = Number(getValue("subscriptionAmount"));
  const startValue = getValue("subscriptionStart");
  const status = getValue("customerStatus").toLowerCase();
  const address = getValue("customerAddress");

  if (
    !businessName ||
    !ownerName ||
    !email ||
    !password ||
    !phone ||
    !slug ||
    !startValue
  ) {
    showMessage("Please fill all required fields.");
    return;
  }

  if (password.length < 6) {
    showMessage("Password must contain at least 6 characters.");
    return;
  }

  if (!/^[a-z0-9-]+$/.test(slug)) {
    showMessage(
      "Website Slug: use only lowercase letters, numbers and hyphens."
    );
    return;
  }

  if (!plan) {
    showMessage("Please select a valid subscription plan.");
    return;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    showMessage("Please enter a valid subscription amount.");
    return;
  }

  if (!["active", "expired"].includes(status)) {
    showMessage("Invalid customer status.");
    return;
  }

  const startDate = new Date(`${startValue}T00:00:00`);

  if (Number.isNaN(startDate.getTime())) {
    showMessage("Please enter a valid subscription start date.");
    return;
  }

  const expiryDate = calculateExpiry(startDate, plan);

  if (createCustomerBtn) {
    createCustomerBtn.disabled = true;
    createCustomerBtn.textContent = "Creating Account...";
  }

  let createdCustomerUser = null;

  try {
    await checkMasterAdmin(auth.currentUser);

    const customerRef = doc(db, "customers", slug);
    const existingCustomer = await getDoc(customerRef);

    if (existingCustomer.exists()) {
      throw new Error("This Customer Website Slug already exists.");
    }

    // Check duplicate email in customer profiles.
    const emailQuery = query(
      collection(db, "customers"),
      where("email", "==", email)
    );

    const emailSnapshot = await getDocs(emailQuery);

    if (!emailSnapshot.empty) {
      throw new Error("This email is already linked to a customer.");
    }

    // Create Auth account using secondary Auth.
    // Primary Master Admin session remains unchanged.
    const credential = await createUserWithEmailAndPassword(
      customerAuth,
      email,
      password
    );

    createdCustomerUser = credential.user;

    const customerUid = createdCustomerUser.uid;

    const customerData = {
      businessName,
      ownerName,
      email,
      phone,
      uid: customerUid,
      slug,
      plan,
      subscriptionAmount: amount,
      subscriptionStart: Timestamp.fromDate(startDate),
      subscriptionExpiry: Timestamp.fromDate(expiryDate),
      status,
      whatsapp,
      address,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(customerRef, customerData);

    showMessage(
      "Customer account created successfully. Customer ID: " + slug,
      "#087f3c"
    );

    customerForm.reset();

    const startInput = document.getElementById("subscriptionStart");

    if (startInput) {
      startInput.value = getTodayInputDate();
    }

    await loadCustomers();
    await loadWebsiteCustomerOptions();

    // Secondary account remains signed in only in the secondary Auth instance.
    // It does not replace the primary Master Admin session.

  } catch (error) {
    console.error("Create customer error:", error);

    // If Auth creation succeeded but Firestore profile failed,
    // attempt to remove the newly created Auth account.
    if (createdCustomerUser) {
      try {
        await deleteUser(createdCustomerUser);
      } catch (cleanupError) {
        console.error(
          "Customer Auth cleanup failed:",
          cleanupError
        );

        showMessage(
          "Profile creation failed. Auth account cleanup also failed. " +
          "Please check Firebase Authentication before retrying. " +
          error.message
        );

        return;
      }
    }

    if (error.code === "auth/email-already-in-use") {
      showMessage("This email already has a Firebase Authentication account.");
    } else if (error.code === "auth/weak-password") {
      showMessage("Please use a stronger password.");
    } else if (error.code === "auth/operation-not-allowed") {
      showMessage(
        "Email/Password sign-in is not enabled in Firebase Authentication."
      );
    } else if (error.code === "permission-denied") {
      showMessage(
        "Permission denied. Please check Firestore Security Rules."
      );
    } else {
      showMessage("Customer creation failed: " + error.message);
    }

  } finally {
    if (createCustomerBtn) {
      createCustomerBtn.disabled = false;
      createCustomerBtn.textContent = "Create Customer Account";
    }
  }
}

if (customerForm) {
  customerForm.addEventListener("submit", createCustomer);
}

// ========================================
// EDIT CUSTOMER
// ========================================

async function openEditCustomer(customerId) {
  try {
    await checkMasterAdmin(auth.currentUser);

    const customerRef = doc(db, "customers", customerId);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer record not found.");
    }

    const customer = customerSnap.data();

    document.getElementById("editCustomerId").value = customerId;
    document.getElementById("editBusinessName").value =
      customer.businessName || "";

    document.getElementById("editOwnerName").value =
      customer.ownerName || "";

    document.getElementById("editCustomerEmail").value =
      customer.email || "";

    document.getElementById("editCustomerUid").value =
      customer.uid || "";

    document.getElementById("editCustomerPhone").value =
      customer.phone || "";

    document.getElementById("editCustomerWhatsApp").value =
      customer.whatsapp || "";

    document.getElementById("editCustomerSlug").value =
      customer.slug || customerId;

    document.getElementById("editCustomDomain").value =
      customer.customDomain || "";

    document.getElementById("editSubscriptionPlan").value =
      normalizePlan(customer.plan) || "monthly";

    document.getElementById("editSubscriptionAmount").value =
      customer.subscriptionAmount ?? "";

    document.getElementById("editSubscriptionStart").value =
      dateToInput(customer.subscriptionStart);

    document.getElementById("editSubscriptionExpiry").value =
      dateToInput(customer.subscriptionExpiry);

    document.getElementById("editCustomerStatus").value =
      getCustomerStatus(customer);

    document.getElementById("editCustomerAddress").value =
      customer.address || "";

    showEditMessage("");

    editCustomerSection.classList.remove("hidden");

    editCustomerSection.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    console.error("Open customer edit error:", error);
    showMessage("Unable to open customer: " + error.message);
  }
}

async function saveCustomerEdit(event) {
  event.preventDefault();

  if (!isMasterAdminVerified || !auth.currentUser) {
    showEditMessage("Master Admin verification is required.");
    return;
  }

  const customerId = getValue("editCustomerId");

  const businessName = getValue("editBusinessName");
  const ownerName = getValue("editOwnerName");
  const phone = getValue("editCustomerPhone");
  const whatsapp = getValue("editCustomerWhatsApp");
  const domain = normalizeDomain(getValue("editCustomDomain"));
  const plan = normalizePlan(getValue("editSubscriptionPlan"));
  const amount = Number(getValue("editSubscriptionAmount"));
  const startValue = getValue("editSubscriptionStart");
  const expiryValue = getValue("editSubscriptionExpiry");
  const status = getValue("editCustomerStatus").toLowerCase();
  const address = getValue("editCustomerAddress");

  if (!customerId || !businessName || !ownerName || !phone) {
    showEditMessage("Please fill all required fields.");
    return;
  }

  if (!plan) {
    showEditMessage("Please select a valid subscription plan.");
    return;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    showEditMessage("Please enter a valid subscription amount.");
    return;
  }

  if (!["active", "expired"].includes(status)) {
    showEditMessage("Invalid customer status.");
    return;
  }

  if (!isValidDomain(domain)) {
    showEditMessage("Please enter a valid domain, e.g. example.com");
    return;
  }

  const startDate = new Date(`${startValue}T00:00:00`);
  const expiryDate = new Date(`${expiryValue}T00:00:00`);

  if (
    !startValue ||
    !expiryValue ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(expiryDate.getTime()) ||
    expiryDate <= startDate
  ) {
    showEditMessage("Please enter valid start and expiry dates.");
    return;
  }

  const saveButton = document.getElementById("saveCustomerEditBtn");

  if (saveButton) {
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";
  }

  try {
    await checkMasterAdmin(auth.currentUser);

    const customerRef = doc(db, "customers", customerId);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer record not found.");
    }

    const oldCustomer = customerSnap.data();
    const oldDomain = normalizeDomain(oldCustomer.customDomain);

    // Prevent assigning the same domain to multiple customers.
    const customersSnapshot = await getDocs(
      collection(db, "customers")
    );

    for (const item of customersSnapshot.docs) {
      if (item.id === customerId) continue;

      const existingDomain = normalizeDomain(
        item.data().customDomain
      );

      if (domain && existingDomain === domain) {
        throw new Error(
          "This domain is already assigned to another customer."
        );
      }
    }

    const domainChanged = oldDomain !== domain;

    const batch = writeBatch(db);

    const updateData = {
      businessName,
      ownerName,
      phone,
      whatsapp,
      plan,
      subscriptionAmount: amount,
      subscriptionStart: Timestamp.fromDate(startDate),
      subscriptionExpiry: Timestamp.fromDate(expiryDate),
      status,
      address,
      updatedAt: serverTimestamp()
    };

    if (domainChanged) {
      updateData.customDomain = domain;
      updateData.domainVerified = false;
      updateData.domainVerifiedAt = null;
    }

    batch.update(customerRef, updateData);

    // Preserve publicWebsites routing.
    if (domainChanged && oldDomain) {
      batch.delete(doc(db, "publicWebsites", oldDomain));
    }

    if (domain) {
      const publicWebsiteRef = doc(
        db,
        "publicWebsites",
        domain
      );

      const domainVerified = domainChanged
        ? false
        : oldCustomer.domainVerified === true;

      const websiteActive = oldCustomer.websiteActive !== false;

      batch.set(publicWebsiteRef, {
        customerId,
        active: websiteActive && domainVerified,
        domainVerified,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    await batch.commit();

    showEditMessage(
      "Customer details updated successfully.",
      "#087f3c"
    );

    await loadCustomers();
    await loadWebsiteCustomerOptions();

    if (websiteCustomerSelect) {
      websiteCustomerSelect.value = customerId;
      await loadSelectedWebsiteSettings();
    }

  } catch (error) {
    console.error("Customer edit error:", error);
    showEditMessage("Update failed: " + error.message);

  } finally {
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = "Save Changes";
    }
  }
}

if (editCustomerForm) {
  editCustomerForm.addEventListener("submit", saveCustomerEdit);
}

if (cancelCustomerEditBtn) {
  cancelCustomerEditBtn.addEventListener("click", () => {
    editCustomerSection.classList.add("hidden");
    showEditMessage("");
  });
}

// ========================================
// CUSTOMER PASSWORD RESET
// ========================================

async function resetCustomerPassword(customerId, button) {
  if (!isMasterAdminVerified || !auth.currentUser) {
    showMessage("Master Admin verification is required.");
    return;
  }

  if (!confirm(
    "Send a password reset email to this customer?"
  )) {
    return;
  }

  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = "Sending...";

  try {
    await checkMasterAdmin(auth.currentUser);

    const customerRef = doc(db, "customers", customerId);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer record not found.");
    }

    const email = String(
      customerSnap.data().email || ""
    ).trim();

    if (!email) {
      throw new Error("Customer email is missing.");
    }

    // Sends reset email without changing Master Admin session.
    await sendPasswordResetEmail(auth, email);

    alert(
      "Password reset email sent successfully to:\n" + email
    );

  } catch (error) {
    console.error("Password reset error:", error);

    alert("Password reset failed: " + error.message);

  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

// ========================================
// LOAD ENQUIRIES
// ========================================

async function loadEnquiries() {
  const snapshot = await getDocs(collection(db, "enquiries"));
  setStat("totalEnquiries", snapshot.size);
}

// ========================================
// WEBSITE CUSTOMER OPTIONS
// ========================================

async function loadWebsiteCustomerOptions() {
  if (!websiteCustomerSelect) return;

  websiteCustomerSelect.innerHTML =
    '<option value="">Loading customers...</option>';

  const snapshot = await getDocs(collection(db, "customers"));

  websiteCustomerSelect.innerHTML =
    '<option value="">Select Customer</option>';

  snapshot.forEach(item => {
    const customer = item.data();
    const option = document.createElement("option");

    option.value = item.id;
    option.textContent =
      `${customer.businessName || "Unnamed Business"} (${item.id})`;

    websiteCustomerSelect.appendChild(option);
  });
}

// ========================================
// LOAD SELECTED WEBSITE SETTINGS
// ========================================

async function loadSelectedWebsiteSettings() {
  const customerId = websiteCustomerSelect?.value;

  if (!customerId) {
    if (customDomainInput) customDomainInput.value = "";
    if (websiteLogoInput) websiteLogoInput.value = "";
    if (websiteActiveInput) websiteActiveInput.checked = false;

    if (domainVerificationStatus) {
      domainVerificationStatus.value = "false";
    }

    return;
  }

  try {
    const customerRef = doc(db, "customers", customerId);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer record not found.");
    }

    const customer = customerSnap.data();

    if (customDomainInput) {
      customDomainInput.value = customer.customDomain || "";
    }

    if (websiteLogoInput) {
      websiteLogoInput.value = customer.websiteLogo || "";
    }

    if (websiteActiveInput) {
      websiteActiveInput.checked =
        customer.websiteActive !== false;
    }

    if (domainVerificationStatus) {
      domainVerificationStatus.value =
        customer.domainVerified === true ? "true" : "false";
    }

    showWebsiteMessage("");

  } catch (error) {
    console.error("Website settings loading error:", error);
    showWebsiteMessage(error.message);
  }
}

if (websiteCustomerSelect) {
  websiteCustomerSelect.addEventListener(
    "change",
    loadSelectedWebsiteSettings
  );
}

// ========================================
// SAVE WEBSITE SETTINGS
// ========================================

async function saveWebsiteSettings(event) {
  event.preventDefault();

  if (!isMasterAdminVerified || !auth.currentUser) {
    showWebsiteMessage("Master Admin verification is required.");
    return;
  }

  const customerId = websiteCustomerSelect?.value;
  const domain = normalizeDomain(customDomainInput?.value);
  const logo = String(websiteLogoInput?.value || "").trim();
  const websiteActive = websiteActiveInput?.checked === true;

  if (!customerId) {
    showWebsiteMessage("Please select a customer.");
    return;
  }

  if (!isValidDomain(domain)) {
    showWebsiteMessage(
      "Please enter a valid domain, e.g. example.com"
    );
    return;
  }

  if (!isValidLogoURL(logo)) {
    showWebsiteMessage(
      "Logo URL must be a valid HTTPS URL."
    );
    return;
  }

  if (saveWebsiteSettingsBtn) {
    saveWebsiteSettingsBtn.disabled = true;
    saveWebsiteSettingsBtn.textContent = "Saving...";
  }

  try {
    await checkMasterAdmin(auth.currentUser);

    const customersSnapshot = await getDocs(
      collection(db, "customers")
    );

    for (const item of customersSnapshot.docs) {
      if (item.id === customerId) continue;

      const existingDomain = normalizeDomain(
        item.data().customDomain
      );

      if (domain && existingDomain === domain) {
        throw new Error(
          "This domain is already assigned to another customer."
        );
      }
    }

    const customerRef = doc(db, "customers", customerId);
    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer record not found.");
    }

    const oldCustomer = customerSnap.data();
    const oldDomain = normalizeDomain(oldCustomer.customDomain);

    const domainVerified =
      Boolean(domain) &&
      oldDomain === domain &&
      oldCustomer.domainVerified === true;

    const updateData = {
      customDomain: domain,
      websiteLogo: logo,
      websiteActive,
      updatedAt: serverTimestamp()
    };

    if (oldDomain !== domain) {
      updateData.domainVerified = false;
      updateData.domainVerifiedAt = null;
    }

    const batch = writeBatch(db);

    batch.update(customerRef, updateData);

    if (oldDomain && oldDomain !== domain) {
      batch.delete(doc(db, "publicWebsites", oldDomain));
    }

    if (domain) {
      const publicWebsiteRef = doc(
        db,
        "publicWebsites",
        domain
      );

      batch.set(publicWebsiteRef, {
        customerId,
        active: websiteActive && domainVerified,
        domainVerified,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    await batch.commit();

    if (domainVerificationStatus) {
      domainVerificationStatus.value =
        domainVerified ? "true" : "false";
    }

    showWebsiteMessage(
      "Website settings saved successfully for " + customerId,
      "#087f3c"
    );

    await loadCustomers();

  } catch (error) {
    console.error("Website settings save error:", error);
    showWebsiteMessage("Save failed: " + error.message);

  } finally {
    if (saveWebsiteSettingsBtn) {
      saveWebsiteSettingsBtn.disabled = false;
      saveWebsiteSettingsBtn.textContent = "Save Website Settings";
    }
  }
}

if (websiteManagementForm) {
  websiteManagementForm.addEventListener(
    "submit",
    saveWebsiteSettings
  );
}

// ========================================
// SUBSCRIPTION REQUEST PANEL
// ========================================

function createSubscriptionPanel() {
  const panel = document.getElementById(
    "subscriptionRequestsPanel"
  );

  if (!panel) {
    throw new Error(
      "Subscription Requests panel not found in HTML."
    );
  }

  subscriptionRequestsContainer =
    document.getElementById("subscriptionRequestsList");

  const refreshButton = document.getElementById(
    "refreshSubscriptionRequests"
  );

  if (
    refreshButton &&
    refreshButton.dataset.bound !== "true"
  ) {
    refreshButton.dataset.bound = "true";

    refreshButton.addEventListener("click", async () => {
      if (isMasterAdminVerified) {
        await loadSubscriptionRequests();
      }
    });
  }

  if (
    subscriptionRequestsContainer &&
    subscriptionRequestsContainer.dataset.bound !== "true"
  ) {
    subscriptionRequestsContainer.dataset.bound = "true";

    subscriptionRequestsContainer.addEventListener(
      "click",
      async event => {
        const button = event.target.closest(
          "[data-request-action]"
        );

        if (!button) return;

        if (!isMasterAdminVerified) {
          showMessage("Master Admin verification is required.");
          return;
        }

        const action = button.dataset.requestAction;
        const requestId = button.dataset.requestId;

        if (!requestId) return;

        if (action === "approve") {
          await approveSubscriptionRequest(requestId, button);
        }

        if (action === "reject") {
          await rejectSubscriptionRequest(requestId, button);
        }
      }
    );
  }
}

// ========================================
// LOAD SUBSCRIPTION REQUESTS
// ========================================

async function loadSubscriptionRequests() {
  if (!subscriptionRequestsContainer) {
    createSubscriptionPanel();
  }

  if (!subscriptionRequestsContainer) return;

  subscriptionRequestsContainer.innerHTML =
    '<p style="color:#64748b;">Loading subscription requests...</p>';

  try {
    const snapshot = await getDocs(
      collection(db, "subscriptionRequests")
    );

    const requests = snapshot.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    requests.sort((a, b) => {
      const dateA = getDate(a.createdAt)?.getTime() || 0;
      const dateB = getDate(b.createdAt)?.getTime() || 0;

      return dateB - dateA;
    });

    const pendingCount = requests.filter(
      item => item.status === "pending"
    ).length;

    const approvedCount = requests.filter(
      item => item.status === "approved"
    ).length;

    setStat("totalSubscriptionRequests", requests.length);
    setStat("pendingSubscriptionRequests", pendingCount);
    setStat("approvedSubscriptionRequests", approvedCount);

    if (!requests.length) {
      subscriptionRequestsContainer.innerHTML = `
        <div style="
          padding:20px;
          text-align:center;
          background:#f8fafc;
          border-radius:10px;
          color:#64748b;
        ">
          No subscription renewal requests found.
        </div>
      `;
      return;
    }

    subscriptionRequestsContainer.innerHTML = requests.map(request => {
      const status = String(
        request.status || "pending"
      ).toLowerCase();

      const statusColor =
        status === "approved" ? "#15803d" :
        status === "rejected" ? "#b91c1c" :
        "#c2410c";

      const statusBackground =
        status === "approved" ? "#dcfce7" :
        status === "rejected" ? "#fee2e2" :
        "#ffedd5";

      const actions = status === "pending"
        ? `
          <div style="display:flex;flex-wrap:wrap;gap:9px;margin-top:15px;">
            <button
              type="button"
              data-request-action="approve"
              data-request-id="${escapeHTML(request.id)}"
              style="padding:10px 17px;border:0;border-radius:7px;background:#15803d;color:white;cursor:pointer;"
            >Approve Payment</button>

            <button
              type="button"
              data-request-action="reject"
              data-request-id="${escapeHTML(request.id)}"
              style="padding:10px 17px;border:0;border-radius:7px;background:#b91c1c;color:white;cursor:pointer;"
            >Reject</button>
          </div>
        `
        : `
          <p style="margin:14px 0 0;color:${statusColor};font-weight:bold;">
            ${escapeHTML(status.toUpperCase())}
            ${request.reviewedAt
              ? " · Reviewed: " + escapeHTML(formatDateTime(request.reviewedAt))
              : ""}
          </p>
        `;

      return `
        <article style="
          padding:17px;
          margin-bottom:13px;
          border:1px solid #e2e8f0;
          border-radius:11px;
          background:white;
        ">
          <div style="
            display:flex;
            justify-content:space-between;
            align-items:center;
            flex-wrap:wrap;
            gap:10px;
          ">
            <h3 style="margin:0;font-size:18px;">
              ${escapeHTML(request.businessName || "Customer")}
            </h3>

            <span style="
              padding:6px 11px;
              border-radius:20px;
              background:${statusBackground};
              color:${statusColor};
              font-size:12px;
              font-weight:bold;
            ">
              ${escapeHTML(status.toUpperCase())}
            </span>
          </div>

          <div style="
            display:grid;
            grid-template-columns:repeat(auto-fit,minmax(180px,1fr));
            gap:12px;
            margin-top:15px;
          ">
            <div><small>Customer ID</small><div>${escapeHTML(request.customerId || "—")}</div></div>
            <div><small>Customer UID</small><div style="word-break:break-all;">${escapeHTML(request.customerUid || "—")}</div></div>
            <div><small>Plan</small><div>${escapeHTML(getPlanLabel(request.plan))}</div></div>
            <div><small>Payment Amount</small><div style="font-weight:bold;">₹${escapeHTML(request.amount ?? "—")}</div></div>
            <div><small>Payment Method</small><div>${escapeHTML(request.paymentMethod || "UPI")}</div></div>
            <div><small>UPI ID</small><div>${escapeHTML(request.upiId || UPI_ID)}</div></div>
            <div><small>UTR / Transaction Reference</small><div style="font-weight:bold;word-break:break-all;color:#075b30;">${escapeHTML(request.utr || "Not provided")}</div></div>
            <div><small>Request Date</small><div>${escapeHTML(formatDateTime(request.createdAt))}</div></div>
          </div>

          ${actions}
        </article>
      `;
    }).join("");

  } catch (error) {
    console.error("Subscription request loading error:", error);

    subscriptionRequestsContainer.innerHTML = `
      <div style="
        padding:15px;
        background:#fee2e2;
        color:#991b1b;
        border-radius:9px;
      ">
        Unable to load subscription requests:
        ${escapeHTML(error.message)}
      </div>
    `;
  }
}

// ========================================
// APPROVE SUBSCRIPTION REQUEST
// ========================================

async function approveSubscriptionRequest(requestId, button) {
  const confirmed = confirm(
    "Have you verified this UTR/payment in your UPI or bank app?\n\n" +
    "Only approve after confirming that payment was received."
  );

  if (!confirmed) return;

  button.disabled = true;
  button.textContent = "Approving...";

  try {
    await checkMasterAdmin(auth.currentUser);

    const requestRef = doc(
      db,
      "subscriptionRequests",
      requestId
    );

    const requestSnap = await getDoc(requestRef);

    if (!requestSnap.exists()) {
      throw new Error("Subscription request not found.");
    }

    const request = requestSnap.data();

    if (request.status !== "pending") {
      throw new Error("This request has already been reviewed.");
    }

    if (!request.customerId || !request.customerUid) {
      throw new Error("Customer information is missing.");
    }

    const customerRef = doc(
      db,
      "customers",
      request.customerId
    );

    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer profile not found.");
    }

    const customer = customerSnap.data();

    if (customer.uid !== request.customerUid) {
      throw new Error("Customer UID does not match.");
    }

    const customerPlan = normalizePlan(customer.plan);
    const requestPlan = normalizePlan(request.plan);

    if (!customerPlan || !requestPlan) {
      throw new Error("Invalid subscription plan.");
    }

    if (
      Number(customer.subscriptionAmount) !== Number(request.amount) ||
      customerPlan !== requestPlan
    ) {
      throw new Error(
        "Request amount or plan does not match the customer plan."
      );
    }

    if (!request.utr || String(request.utr).trim().length < 6) {
      throw new Error("Valid UTR/reference is missing.");
    }

    if (request.upiId !== UPI_ID) {
      throw new Error(
        "UPI ID does not match the configured payment ID."
      );
    }

    const now = new Date();
    const oldExpiry = getDate(customer.subscriptionExpiry);

    const extensionStart =
      oldExpiry && oldExpiry > now ? oldExpiry : now;

    const newExpiry = calculateExpiry(
      extensionStart,
      customerPlan
    );

    const batch = writeBatch(db);

    batch.update(customerRef, {
      subscriptionStart: Timestamp.fromDate(extensionStart),
      subscriptionExpiry: Timestamp.fromDate(newExpiry),
      plan: customerPlan,
      status: "active",
      updatedAt: serverTimestamp()
    });

    batch.update(requestRef, {
      status: "approved",
      reviewedAt: serverTimestamp(),
      reviewedBy: auth.currentUser.uid
    });

    await batch.commit();

    alert(
      "Payment approved successfully!\n\n" +
      "Customer: " + (customer.businessName || request.businessName) +
      "\nNew Expiry: " + formatDate(newExpiry)
    );

    showMessage(
      "Subscription approved. New expiry: " + formatDate(newExpiry),
      "#087f3c"
    );

    await loadSubscriptionRequests();
    await loadCustomers();

  } catch (error) {
    console.error("Subscription approval error:", error);

    showMessage("Approval failed: " + error.message);

    button.disabled = false;
    button.textContent = "Approve Payment";
  }
}

// ========================================
// REJECT SUBSCRIPTION REQUEST
// ========================================

async function rejectSubscriptionRequest(requestId, button) {
  if (!confirm("Are you sure you want to reject this payment request?")) {
    return;
  }

  button.disabled = true;
  button.textContent = "Rejecting...";

  try {
    await checkMasterAdmin(auth.currentUser);

    const requestRef = doc(
      db,
      "subscriptionRequests",
      requestId
    );

    const requestSnap = await getDoc(requestRef);

    if (!requestSnap.exists()) {
      throw new Error("Subscription request not found.");
    }

    if (requestSnap.data().status !== "pending") {
      throw new Error("This request has already been reviewed.");
    }

    const batch = writeBatch(db);

    batch.update(requestRef, {
      status: "rejected",
      reviewedAt: serverTimestamp(),
      reviewedBy: auth.currentUser.uid
    });

    await batch.commit();

    showMessage(
      "Subscription request rejected.",
      "#087f3c"
    );

    await loadSubscriptionRequests();

  } catch (error) {
    console.error("Subscription rejection error:", error);

    showMessage("Rejection failed: " + error.message);

    button.disabled = false;
    button.textContent = "Reject";
  }
}

// ========================================
// LOAD DASHBOARD
// ========================================

async function loadDashboard() {
  showMessage("Loading dashboard data...", "#64748b");

  const errors = [];

  try {
    await loadCustomers();
  } catch (error) {
    console.error("Customer loading error:", error);
    errors.push("Customers: " + error.message);

    if (customerTableBody) {
      customerTableBody.innerHTML = `
        <tr>
          <td colspan="12">
            Unable to load customers: ${escapeHTML(error.message)}
          </td>
        </tr>
      `;
    }
  }

  try {
    await loadWebsiteCustomerOptions();
  } catch (error) {
    console.error("Website management loading error:", error);
    errors.push("Website Management: " + error.message);
  }

  try {
    await loadEnquiries();
  } catch (error) {
    console.error("Enquiry loading error:", error);
    errors.push("Enquiries: " + error.message);
  }

  try {
    createSubscriptionPanel();
    await loadSubscriptionRequests();
  } catch (error) {
    console.error("Subscription requests error:", error);
    errors.push("Subscription requests: " + error.message);
  }

  if (errors.length) {
    showMessage(errors.join(" | "));
    return;
  }

  showMessage(
    "Master Admin verified. Dashboard data loaded successfully.",
    "#087f3c"
  );
}

// ========================================
// MASTER ADMIN LOGIN
// ========================================

if (masterLoginForm) {
  masterLoginForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!masterEmail?.value.trim() || !masterPassword?.value) {
      showLoginMessage(
        "Please enter your email and password."
      );
      return;
    }

    if (masterLoginBtn) {
      masterLoginBtn.disabled = true;
      masterLoginBtn.textContent = "Checking...";
    }

    showLoginMessage(
      "Verifying Master Admin...",
      "#64748b"
    );

    try {
      await authReady;

      await signInWithEmailAndPassword(
        auth,
        masterEmail.value.trim(),
        masterPassword.value
      );

      // Auth state listener will verify Master Admin.

    } catch (error) {
      console.error("Master Admin login error:", error);
      showLoginMessage(error.message);

    } finally {
      if (masterLoginBtn) {
        masterLoginBtn.disabled = false;
        masterLoginBtn.textContent = "Login";
      }
    }
  });
} else {
  console.error(
    "Master Admin login form not found. Check masterLoginForm ID."
  );
}

// ========================================
// AUTH STATE
// ========================================

async function initializeMasterAdmin() {
  await authReady;

  onAuthStateChanged(auth, async user => {
    isMasterAdminVerified = false;
    setDashboardEnabled(false);

    if (!user) {
      if (dashboardSection) {
        dashboardSection.classList.add("hidden");
      }

      if (loginSection) {
        loginSection.classList.remove("hidden");
      }

      showMessage("");
      showLoginMessage("");

      if (masterPassword) {
        masterPassword.value = "";
      }

      return;
    }

    showLoginMessage(
      "Checking Master Admin permission...",
      "#64748b"
    );

    try {
      await checkMasterAdmin(user);

      if (auth.currentUser?.uid !== user.uid) return;

      isMasterAdminVerified = true;

      if (loginSection) {
        loginSection.classList.add("hidden");
      }

      if (dashboardSection) {
        dashboardSection.classList.remove("hidden");
      }

      setDashboardEnabled(true);

      const startInput = document.getElementById(
        "subscriptionStart"
      );

      if (startInput && !startInput.value) {
        startInput.value = getTodayInputDate();
      }

      await loadDashboard();

      console.log("Master Admin access granted.");

    } catch (error) {
      console.error("Master Admin error:", error);

      isMasterAdminVerified = false;
      setDashboardEnabled(false);

      if (dashboardSection) {
        dashboardSection.classList.add("hidden");
      }

      if (loginSection) {
        loginSection.classList.remove("hidden");
      }

      showLoginMessage(error.message);

      if (auth.currentUser?.uid === user.uid) {
        await signOut(auth);
      }
    }

  }, error => {
    console.error("Authentication error:", error);

    if (dashboardSection) {
      dashboardSection.classList.add("hidden");
    }

    if (loginSection) {
      loginSection.classList.remove("hidden");
    }

    showLoginMessage(error.message);
  });
}

// ========================================
// LOGOUT
// ========================================

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    try {
      logoutBtn.disabled = true;
      logoutBtn.textContent = "Logging out...";

      await signOut(auth);

      window.location.replace("./master-admin.html");

    } catch (error) {
      console.error("Logout error:", error);

      showMessage("Logout failed: " + error.message);

      logoutBtn.disabled = false;
      logoutBtn.textContent = "Logout";
    }
  });
}

// ========================================
// START APPLICATION
// ========================================

setDashboardEnabled(false);

initializeMasterAdmin().catch(error => {
  console.error("Initialization error:", error);

  setDashboardEnabled(false);
  showLoginMessage("Unable to initialize: " + error.message);
});

// ============================================
// CUSTOMER PASSWORD RESET
// ============================================

const PASSWORD_RESET_API =
  "https://rb-tech-tenant-api.ajayhasda623.workers.dev/admin/update-customer-password";

const passwordModal =
  document.getElementById("customerPasswordModal");

const passwordForm =
  document.getElementById("customerPasswordForm");

const resetNewPassword =
  document.getElementById("resetNewPassword");

const resetConfirmPassword =
  document.getElementById("resetConfirmPassword");

const resetCustomerInfo =
  document.getElementById("resetCustomerInfo");

const passwordMessage =
  document.getElementById("customerPasswordMessage");

const savePasswordBtn =
  document.getElementById("saveCustomerPasswordBtn");

const cancelPasswordBtn =
  document.getElementById("cancelCustomerPasswordBtn");

let selectedPasswordCustomerId = null;

// Show / Hide password

function setupPasswordToggle(buttonId, input) {
  const button = document.getElementById(buttonId);

  if (!button || !input) return;

  button.addEventListener("click", () => {
    const showing = input.type === "password";

    input.type = showing ? "text" : "password";
    button.textContent = showing ? "Hide" : "Show";

    button.setAttribute(
      "aria-label",
      showing ? "Hide password" : "Show password"
    );
  });
}

setupPasswordToggle("toggleNewPassword", resetNewPassword);
setupPasswordToggle("toggleConfirmPassword", resetConfirmPassword);

// Open modal

function openCustomerPasswordReset(customerId) {
  const customer = customers.find(
    item => item.id === customerId
  );

  if (!customer) {
    alert("Customer record not found.");
    return;
  }

  if (!customer.uid) {
    alert("Customer Firebase UID is missing.");
    return;
  }

  selectedPasswordCustomerId = customerId;

  resetCustomerInfo.textContent =
    `${customer.name || customer.businessName || "Customer"} (${customer.email || ""})`;

  passwordForm.reset();
  passwordMessage.textContent = "";

  resetNewPassword.type = "password";
  resetConfirmPassword.type = "password";

  document.getElementById("toggleNewPassword").textContent = "Show";
  document.getElementById("toggleConfirmPassword").textContent = "Show";

  passwordModal.hidden = false;
  resetNewPassword.focus();
}

// Close modal

function closeCustomerPasswordReset() {
  if (savePasswordBtn.disabled) return;

  passwordModal.hidden = true;
  passwordForm.reset();
  passwordMessage.textContent = "";
  selectedPasswordCustomerId = null;
}

cancelPasswordBtn.addEventListener(
  "click",
  closeCustomerPasswordReset
);

// Save new password

passwordForm.addEventListener("submit", async event => {
  event.preventDefault();

  const newPassword = resetNewPassword.value;
  const confirmPassword = resetConfirmPassword.value;

  if (!selectedPasswordCustomerId) {
    passwordMessage.textContent = "Please select a customer.";
    return;
  }

  if (newPassword.length < 6 || newPassword.length > 128) {
    passwordMessage.textContent =
      "Password must be between 6 and 128 characters.";
    return;
  }

  if (newPassword !== confirmPassword) {
    passwordMessage.textContent =
      "New Password and Confirm Password do not match.";
    return;
  }

  const currentUser = auth.currentUser;

  if (!currentUser) {
    passwordMessage.textContent =
      "Master Admin login session expired. Please login again.";
    return;
  }

  savePasswordBtn.disabled = true;
  savePasswordBtn.textContent = "Updating...";
  passwordMessage.textContent = "Updating customer password...";

  try {
    const token = await currentUser.getIdToken(true);

    const response = await fetch(PASSWORD_RESET_API, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        customerId: selectedPasswordCustomerId,
        newPassword
      })
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
        result.message || "Password update failed."
      );
    }

    passwordMessage.textContent =
      "Customer password updated successfully.";

    passwordForm.reset();

    setTimeout(() => {
      passwordModal.hidden = true;
      selectedPasswordCustomerId = null;
      passwordMessage.textContent = "";
    }, 1500);

  } catch (error) {
    passwordMessage.textContent =
      error.message || "Unable to update password.";

  } finally {
    savePasswordBtn.disabled = false;
    savePasswordBtn.textContent = "Save Password";
  }
});
