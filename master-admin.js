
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
  createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc,
  getDoc,
  collection,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// ========================================
// CONFIGURATION
// ========================================

const MASTER_ADMIN_UID = "J13WbOAxtNWe3u7lQN4pSXLUMjI3";
const FIREBASE_PROJECT_ID = "rb-tech-solution";
const UPI_ID = "9353689775@upi";

const PASSWORD_RESET_API =
  "https://rb-tech-tenant-api.ajayhasda623.workers.dev/admin/update-customer-password";

let isMasterAdminVerified = false;
let subscriptionRequestsContainer = null;
let selectedPasswordCustomerId = null;
let customerAuth = null;

// ========================================
// DOM ELEMENTS
// ========================================

const $ = id => document.getElementById(id);

const loginSection = $("loginSection");
const dashboardSection = $("dashboardSection");

const masterLoginForm = $("masterLoginForm");
const masterEmail = $("masterEmail");
const masterPassword = $("masterPassword");
const masterLoginBtn = $("masterLoginBtn");
const loginMessage = $("loginMessage");

const logoutBtn = $("masterLogoutBtn");

const customerForm = $("customerForm");
const customerTableBody = $("customerTableBody");

const customerMessage = $("customerMessage");
const websiteManagementMessage = $("websiteManagementMessage");
const editCustomerMessage = $("editCustomerMessage");

const createCustomerBtn = $("createCustomerBtn");

const websiteManagementForm = $("websiteManagementForm");
const websiteCustomerSelect = $("websiteCustomerSelect");
const customDomainInput = $("customDomain");
const websiteLogoInput = $("websiteLogo");
const websiteActiveInput = $("websiteActive");
const domainVerificationStatus = $("domainVerificationStatus");
const saveWebsiteSettingsBtn = $("saveWebsiteSettingsBtn");

const editCustomerSection = $("editCustomerSection");
const editCustomerForm = $("editCustomerForm");
const editCustomerId = $("editCustomerId");
const editBusinessName = $("editBusinessName");
const editOwnerName = $("editOwnerName");
const editCustomerEmail = $("editCustomerEmail");
const editCustomerUid = $("editCustomerUid");
const editCustomerPhone = $("editCustomerPhone");
const editCustomerWhatsApp = $("editCustomerWhatsApp");
const editCustomerSlug = $("editCustomerSlug");
const editCustomDomain = $("editCustomDomain");
const editSubscriptionPlan = $("editSubscriptionPlan");
const editSubscriptionAmount = $("editSubscriptionAmount");
const editSubscriptionStart = $("editSubscriptionStart");
const editSubscriptionExpiry = $("editSubscriptionExpiry");
const editCustomerStatus = $("editCustomerStatus");
const editCustomerAddress = $("editCustomerAddress");

const saveCustomerEditBtn = $("saveCustomerEditBtn");
const cancelCustomerEditBtn = $("cancelCustomerEditBtn");

// Password modal
const passwordModal = $("customerPasswordModal");
const passwordForm = $("customerPasswordForm");
const resetNewPassword = $("resetNewPassword");
const resetConfirmPassword = $("resetConfirmPassword");
const resetCustomerInfo = $("resetCustomerInfo");
const passwordMessage = $("customerPasswordMessage");
const savePasswordBtn = $("saveCustomerPasswordBtn");
const cancelPasswordBtn = $("cancelCustomerPasswordBtn");

// ========================================
// GENERAL HELPERS
// ========================================

function showMessage(message, color = "#dc3545") {
  const element = $("dashboardMessage");
  if (!element) {
    console.log(message);
    return;
  }

  element.textContent = message;
  element.style.color = color;
}

function showLoginMessage(message, color = "#dc3545") {
  if (!loginMessage) return;
  loginMessage.textContent = message;
  loginMessage.style.color = color;
}

function showCustomerMessage(message, color = "#dc3545") {
  if (!customerMessage) return;
  customerMessage.textContent = message;
  customerMessage.style.color = color;
}

function showWebsiteMessage(message, color = "#dc3545") {
  if (!websiteManagementMessage) return;
  websiteManagementMessage.textContent = message;
  websiteManagementMessage.style.color = color;
}

function showEditMessage(message, color = "#dc3545") {
  if (!editCustomerMessage) return;
  editCustomerMessage.textContent = message;
  editCustomerMessage.style.color = color;
}

function setDashboardEnabled(enabled) {
  if (!dashboardSection) return;

  dashboardSection.querySelectorAll(
    "input, select, textarea, button"
  ).forEach(element => {
    if (element.id === "masterLogoutBtn") return;
    element.disabled = !enabled;
  });
}

function setStat(id, value) {
  const element = $(id);
  if (element) element.textContent = String(value ?? 0);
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

function getDate(value) {
  if (!value) return null;

  if (value instanceof Date) return value;

  if (value.toDate) return value.toDate();

  if (typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }

  return null;
}

function formatDate(value) {
  const date = getDate(value);
  if (!date) return "—";

  return date.toLocaleDateString("en-IN");
}

function formatDateTime(value) {
  const date = getDate(value);
  if (!date) return "—";

  return date.toLocaleString("en-IN");
}

function getTodayInputDate() {
  const date = new Date();
  const offset = date.getTimezoneOffset();

  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function normalizeSlug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizeDomain(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
}

function isValidDomain(domain) {
  if (!domain || domain.length > 253) return false;

  return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain);
}

function isValidLogoURL(value) {
  if (!value) return true;

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

// ========================================
// SUBSCRIPTION HELPERS
// ========================================

const SUBSCRIPTION_PLANS = {
  monthly: "1 Month",
  "3months": "3 Months",
  "6months": "6 Months",
  yearly: "1 Year",
  "3years": "3 Years"
};

function normalizePlan(plan) {
  const value = String(plan || "").trim().toLowerCase();

  return Object.prototype.hasOwnProperty.call(
    SUBSCRIPTION_PLANS,
    value
  ) ? value : null;
}

function getPlanLabel(plan) {
  return SUBSCRIPTION_PLANS[normalizePlan(plan)] || "Unknown";
}

function calculateExpiry(startDate, plan) {
  const date = new Date(startDate);
  const normalized = normalizePlan(plan);

  if (!normalized) {
    throw new Error("Invalid subscription plan.");
  }

  if (normalized === "monthly") {
    date.setMonth(date.getMonth() + 1);
  }

  if (normalized === "3months") {
    date.setMonth(date.getMonth() + 3);
  }

  if (normalized === "6months") {
    date.setMonth(date.getMonth() + 6);
  }

  if (normalized === "yearly") {
    date.setFullYear(date.getFullYear() + 1);
  }

  if (normalized === "3years") {
    date.setFullYear(date.getFullYear() + 3);
  }

  return date;
}

function getCustomerStatus(expiry) {
  const date = getDate(expiry);

  if (!date) return "Expired";

  return date.getTime() >= Date.now() ? "Active" : "Expired";
}

// ========================================
// MASTER ADMIN VERIFICATION
// ========================================

async function checkMasterAdmin(user) {
  if (!user) {
    throw new Error("Please login first.");
  }

  if (user.uid !== MASTER_ADMIN_UID) {
    throw new Error("This account is not authorized as Master Admin.");
  }

  const projectId = auth.app.options.projectId;

  if (projectId !== FIREBASE_PROJECT_ID) {
    throw new Error("Firebase project mismatch.");
  }

  const adminRef = doc(db, "admin", user.uid);
  const adminSnap = await getDoc(adminRef);

  if (!adminSnap.exists()) {
    throw new Error("Master Admin record not found.");
  }

  const adminData = adminSnap.data();

  if (adminData.Active !== true) {
    throw new Error("Master Admin account is inactive.");
  }

  if (adminData.Role !== "MasterAdmin") {
    throw new Error("Master Admin permission denied.");
  }

  return true;
}

// ========================================
// SECONDARY FIREBASE AUTH
// ========================================

function initializeCustomerAuth() {
  const existing = getApps().find(
    app => app.name === "customer-account-creator"
  );

  const app = existing || initializeApp(
    auth.app.options,
    "customer-account-creator"
  );

  customerAuth = getAuth(app);
}

// ========================================
// CUSTOMER LIST
// ========================================

async function loadCustomers() {
  const snapshot = await getDocs(
    collection(db, "customers")
  );

  const customers = snapshot.docs.map(item => ({
    id: item.id,
    ...item.data()
  }));

  let active = 0;
  let expired = 0;

  customers.forEach(customer => {
    const status = getCustomerStatus(
      customer.subscriptionExpiry
    );

    if (status === "Active") active++;
    else expired++;
  });

  setStat("totalCustomers", customers.length);
  setStat("activeCustomers", active);
  setStat("expiredCustomers", expired);

  if (!customerTableBody) return;

  if (!customers.length) {
    customerTableBody.innerHTML =
      '<tr><td colspan="12">No customers found.</td></tr>';
    return;
  }

  customerTableBody.innerHTML = customers.map(customer => {
    const status = getCustomerStatus(
      customer.subscriptionExpiry
    );

    const statusClass =
      status === "Active" ? "active" : "expired";

    return `
      <tr>
        <td>${escapeHTML(customer.businessName || "—")}</td>
        <td>${escapeHTML(customer.ownerName || "—")}</td>
        <td>${escapeHTML(customer.email || "—")}</td>
        <td>${escapeHTML(customer.uid || "—")}</td>
        <td>${escapeHTML(customer.slug || customer.id)}</td>
        <td>${escapeHTML(customer.customDomain || "—")}</td>
        <td>${escapeHTML(getPlanLabel(customer.plan))}</td>
        <td>${escapeHTML(formatDate(customer.subscriptionStart))}</td>
        <td>${escapeHTML(formatDate(customer.subscriptionExpiry))}</td>
        <td>
          <span class="status ${statusClass}">
            ${status}
          </span>
        </td>
        <td>${escapeHTML(customer.id)}</td>
        <td>
          <button class="btn btn-small"
            data-action="view"
            data-id="${escapeHTML(customer.id)}">
            View
          </button>

          <button class="btn btn-secondary btn-small"
            data-action="edit"
            data-id="${escapeHTML(customer.id)}">
            Edit
          </button>

          <button class="btn btn-warning btn-small"
            data-action="reset"
            data-id="${escapeHTML(customer.id)}">
            Password
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

if (customerTableBody) {
  customerTableBody.addEventListener("click", async event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    if (!isMasterAdminVerified) {
      showMessage("Master Admin verification required.");
      return;
    }

    const customerId = button.dataset.id;
    const action = button.dataset.action;

    try {
      if (action === "view") {
        await openViewCustomer(customerId);
      }

      if (action === "edit") {
        await openEditCustomer(customerId);
      }

      if (action === "reset") {
        await openCustomerPasswordReset(customerId);
      }
    } catch (error) {
      console.error(error);
      alert(error.message);
    }
  });
}

// ========================================
// VIEW CUSTOMER
// ========================================

async function openViewCustomer(customerId) {
  const snapshot = await getDoc(
    doc(db, "customers", customerId)
  );

  if (!snapshot.exists()) {
    throw new Error("Customer not found.");
  }

  const customer = snapshot.data();

  alert(
    "CUSTOMER DETAILS\n\n" +
    "Business: " + (customer.businessName || "—") +
    "\nOwner: " + (customer.ownerName || "—") +
    "\nEmail: " + (customer.email || "—") +
    "\nPhone: " + (customer.phone || "—") +
    "\nWhatsApp: " + (customer.whatsapp || "—") +
    "\nUID: " + (customer.uid || "—") +
    "\nCustomer ID: " + customerId +
    "\nWebsite: " + (customer.customDomain || "—") +
    "\nPlan: " + getPlanLabel(customer.plan) +
    "\nExpiry: " + formatDate(customer.subscriptionExpiry) +
    "\nStatus: " + getCustomerStatus(customer.subscriptionExpiry)
  );
}

// ========================================
// CREATE CUSTOMER
// ========================================

if (customerForm) {
  customerForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!isMasterAdminVerified || !auth.currentUser) {
      showCustomerMessage("Master Admin verification required.");
      return;
    }

    const businessName = $("businessName")?.value.trim();
    const ownerName = $("ownerName")?.value.trim();
    const email = $("customerEmail")?.value.trim().toLowerCase();
    const password = $("customerPassword")?.value;
    const phone = $("customerPhone")?.value.trim();
    const whatsapp = $("customerWhatsApp")?.value.trim();
    const slug = normalizeSlug($("customerSlug")?.value);
    const plan = normalizePlan($("subscriptionPlan")?.value);
    const amount = Number($("subscriptionAmount")?.value);
    const startValue = $("subscriptionStart")?.value;
    const status = $("customerStatus")?.value;
    const address = $("customerAddress")?.value.trim();

    if (!businessName || !ownerName || !email || !phone || !slug) {
      showCustomerMessage("Please complete all required fields.");
      return;
    }

    if (password.length < 6) {
      showCustomerMessage("Password must contain at least 6 characters.");
      return;
    }

    if (!plan || !Number.isFinite(amount) || amount < 0) {
      showCustomerMessage("Invalid subscription plan or amount.");
      return;
    }

    if (!startValue) {
      showCustomerMessage("Please select subscription start date.");
      return;
    }

    createCustomerBtn.disabled = true;
    createCustomerBtn.textContent = "Creating...";

    let createdUser = null;

    try {
      await checkMasterAdmin(auth.currentUser);

      const customerRef = doc(db, "customers", slug);
      const existingCustomer = await getDoc(customerRef);

      if (existingCustomer.exists()) {
        throw new Error("This customer slug already exists.");
      }

      initializeCustomerAuth();

      const credential = await createUserWithEmailAndPassword(
        customerAuth,
        email,
        password
      );

      createdUser = credential.user;

      const startDate = new Date(startValue + "T00:00:00");
      const expiry = calculateExpiry(startDate, plan);

      await setDoc(customerRef, {
        uid: createdUser.uid,
        businessName,
        ownerName,
        email,
        phone,
        whatsapp,
        slug,
        plan,
        subscriptionAmount: amount,
        subscriptionStart: Timestamp.fromDate(startDate),
        subscriptionExpiry: Timestamp.fromDate(expiry),
        status: status === "Expired" ? "expired" : "active",
        address,
        customDomain: "",
        websiteLogo: "",
        websiteActive: false,
        domainVerified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      customerForm.reset();

      const startInput = $("subscriptionStart");
      if (startInput) startInput.value = getTodayInputDate();

      showCustomerMessage(
        "Customer account created successfully.",
        "#087f3c"
      );

      await loadCustomers();
      await loadWebsiteCustomerOptions();

    } catch (error) {
      console.error("Customer creation error:", error);

      showCustomerMessage(
        "Customer creation failed: " + error.message
      );

      // If Auth account was created but Firestore profile failed,
      // do not silently delete the Auth account.
    } finally {
      createCustomerBtn.disabled = false;
      createCustomerBtn.textContent = "Create Customer Account";
    }
  });
}

// ========================================
// EDIT CUSTOMER
// ========================================

async function openEditCustomer(customerId) {
  const snapshot = await getDoc(
    doc(db, "customers", customerId)
  );

  if (!snapshot.exists()) {
    throw new Error("Customer not found.");
  }

  const customer = snapshot.data();

  editCustomerId.value = customerId;
  editBusinessName.value = customer.businessName || "";
  editOwnerName.value = customer.ownerName || "";
  editCustomerEmail.value = customer.email || "";
  editCustomerUid.value = customer.uid || "";
  editCustomerPhone.value = customer.phone || "";
  editCustomerWhatsApp.value = customer.whatsapp || "";
  editCustomerSlug.value = customer.slug || customerId;
  editCustomDomain.value = customer.customDomain || "";
  editSubscriptionPlan.value = normalizePlan(customer.plan) || "monthly";
  editSubscriptionAmount.value = customer.subscriptionAmount ?? 0;
  editSubscriptionStart.value =
    getDate(customer.subscriptionStart)?.toISOString().slice(0, 10) || "";
  editSubscriptionExpiry.value =
    getDate(customer.subscriptionExpiry)?.toISOString().slice(0, 10) || "";
  editCustomerStatus.value =
    getCustomerStatus(customer.subscriptionExpiry);
  editCustomerAddress.value = customer.address || "";

  editCustomerSection.classList.remove("hidden");
  editCustomerSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

if (editCustomerForm) {
  editCustomerForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!isMasterAdminVerified) {
      showEditMessage("Master Admin verification required.");
      return;
    }

    saveCustomerEditBtn.disabled = true;

    try {
      await checkMasterAdmin(auth.currentUser);

      const customerId = editCustomerId.value;
      const plan = normalizePlan(editSubscriptionPlan.value);

      if (!plan) throw new Error("Invalid subscription plan.");

      const amount = Number(editSubscriptionAmount.value);

      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error("Invalid subscription amount.");
      }

      const start = new Date(
        editSubscriptionStart.value + "T00:00:00"
      );

      const expiry = new Date(
        editSubscriptionExpiry.value + "T00:00:00"
      );

      if (
        !editSubscriptionStart.value ||
        !editSubscriptionExpiry.value ||
        Number.isNaN(start.getTime()) ||
        Number.isNaN(expiry.getTime())
      ) {
        throw new Error("Invalid subscription dates.");
      }

      if (expiry <= start) {
        throw new Error("Expiry date must be after start date.");
      }

      const domain = normalizeDomain(editCustomDomain.value);

      if (domain && !isValidDomain(domain)) {
        throw new Error("Invalid custom domain.");
      }

      const customersSnapshot = await getDocs(
        collection(db, "customers")
      );

      for (const item of customersSnapshot.docs) {
        if (item.id === customerId) continue;

        if (
          normalizeDomain(item.data().customDomain) === domain &&
          domain
        ) {
          throw new Error("Domain already assigned to another customer.");
        }
      }

      const customerRef = doc(db, "customers", customerId);
      const customerSnap = await getDoc(customerRef);

      if (!customerSnap.exists()) {
        throw new Error("Customer record not found.");
      }

      const oldCustomer = customerSnap.data();
      const oldDomain = normalizeDomain(oldCustomer.customDomain);

      const batch = writeBatch(db);

      batch.update(customerRef, {
        businessName: editBusinessName.value.trim(),
        ownerName: editOwnerName.value.trim(),
        phone: editCustomerPhone.value.trim(),
        whatsapp: editCustomerWhatsApp.value.trim(),
        customDomain: domain,
        plan,
        subscriptionAmount: amount,
        subscriptionStart: Timestamp.fromDate(start),
        subscriptionExpiry: Timestamp.fromDate(expiry),
        status: editCustomerStatus.value.toLowerCase(),
        address: editCustomerAddress.value.trim(),
        updatedAt: serverTimestamp()
      });

      if (oldDomain && oldDomain !== domain) {
        batch.delete(doc(db, "publicWebsites", oldDomain));
      }

      if (domain) {
        batch.set(
          doc(db, "publicWebsites", domain),
          {
            customerId,
            active: false,
            domainVerified: false,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      }

      await batch.commit();

      showEditMessage("Customer updated successfully.", "#087f3c");

      await loadCustomers();

    } catch (error) {
      console.error("Customer edit error:", error);
      showEditMessage(error.message);
    } finally {
      saveCustomerEditBtn.disabled = false;
    }
  });
}

if (cancelCustomerEditBtn) {
  cancelCustomerEditBtn.addEventListener("click", () => {
    editCustomerSection.classList.add("hidden");
    showEditMessage("");
  });
}

// ========================================
// LOAD ENQUIRIES
// ========================================

async function loadEnquiries() {
  const snapshot = await getDocs(
    collection(db, "enquiries")
  );

  setStat("totalEnquiries", snapshot.size);
}

// ========================================
// WEBSITE CUSTOMER OPTIONS
// ========================================

async function loadWebsiteCustomerOptions() {
  if (!websiteCustomerSelect) return;

  websiteCustomerSelect.innerHTML =
    '<option value="">Loading customers...</option>';

  const snapshot = await getDocs(
    collection(db, "customers")
  );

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
// LOAD WEBSITE SETTINGS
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
    const snapshot = await getDoc(
      doc(db, "customers", customerId)
    );

    if (!snapshot.exists()) {
      throw new Error("Customer record not found.");
    }

    const customer = snapshot.data();

    customDomainInput.value = customer.customDomain || "";
    websiteLogoInput.value = customer.websiteLogo || "";
    websiteActiveInput.checked = customer.websiteActive === true;

    domainVerificationStatus.value =
      customer.domainVerified === true ? "true" : "false";

    showWebsiteMessage("");

  } catch (error) {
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

if (websiteManagementForm) {
  websiteManagementForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!isMasterAdminVerified || !auth.currentUser) {
      showWebsiteMessage("Master Admin verification required.");
      return;
    }

    const customerId = websiteCustomerSelect.value;
    const domain = normalizeDomain(customDomainInput.value);
    const logo = websiteLogoInput.value.trim();
    const active = websiteActiveInput.checked;

    if (!customerId) {
      showWebsiteMessage("Please select a customer.");
      return;
    }

    if (domain && !isValidDomain(domain)) {
      showWebsiteMessage("Please enter a valid domain.");
      return;
    }

    if (!isValidLogoURL(logo)) {
      showWebsiteMessage("Logo URL must be HTTPS.");
      return;
    }

    saveWebsiteSettingsBtn.disabled = true;

    try {
      await checkMasterAdmin(auth.currentUser);

      const customersSnapshot = await getDocs(
        collection(db, "customers")
      );

      for (const item of customersSnapshot.docs) {
        if (item.id === customerId) continue;

        const otherDomain = normalizeDomain(
          item.data().customDomain
        );

        if (domain && otherDomain === domain) {
          throw new Error("Domain already assigned to another customer.");
        }
      }

      const customerRef = doc(db, "customers", customerId);
      const customerSnap = await getDoc(customerRef);

      if (!customerSnap.exists()) {
        throw new Error("Customer record not found.");
      }

      const oldCustomer = customerSnap.data();
      const oldDomain = normalizeDomain(oldCustomer.customDomain);

      const verified =
        Boolean(domain) &&
        domain === oldDomain &&
        oldCustomer.domainVerified === true;

      const batch = writeBatch(db);

      batch.update(customerRef, {
        customDomain: domain,
        websiteLogo: logo,
        websiteActive: active,
        updatedAt: serverTimestamp(),
        ...(oldDomain !== domain
          ? {
              domainVerified: false,
              domainVerifiedAt: null
            }
          : {})
      });

      if (oldDomain && oldDomain !== domain) {
        batch.delete(doc(db, "publicWebsites", oldDomain));
      }

      if (domain) {
        batch.set(
          doc(db, "publicWebsites", domain),
          {
            customerId,
            active: active && verified,
            domainVerified: verified,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      }

      await batch.commit();

      domainVerificationStatus.value =
        verified ? "true" : "false";

      showWebsiteMessage(
        "Website settings saved successfully.",
        "#087f3c"
      );

      await loadCustomers();

    } catch (error) {
      console.error(error);
      showWebsiteMessage("Save failed: " + error.message);
    } finally {
      saveWebsiteSettingsBtn.disabled = false;
    }
  });
}

// ========================================
// SUBSCRIPTION REQUEST PANEL
// ========================================

function createSubscriptionPanel() {
  subscriptionRequestsContainer = $("subscriptionRequestsList");

  if (!subscriptionRequestsContainer) {
    throw new Error("Subscription requests list not found.");
  }

  const refreshButton = $("refreshSubscriptionRequests");

  if (refreshButton && refreshButton.dataset.bound !== "true") {
    refreshButton.dataset.bound = "true";

    refreshButton.addEventListener("click", async () => {
      if (isMasterAdminVerified) {
        await loadSubscriptionRequests();
      }
    });
  }

  if (subscriptionRequestsContainer.dataset.bound !== "true") {
    subscriptionRequestsContainer.dataset.bound = "true";

    subscriptionRequestsContainer.addEventListener(
      "click",
      async event => {
        const button = event.target.closest("[data-request-action]");
        if (!button) return;

        if (!isMasterAdminVerified) return;

        const id = button.dataset.requestId;

        if (button.dataset.requestAction === "approve") {
          await approveSubscriptionRequest(id, button);
        }

        if (button.dataset.requestAction === "reject") {
          await rejectSubscriptionRequest(id, button);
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

  subscriptionRequestsContainer.innerHTML =
    "<p>Loading subscription requests...</p>";

  try {
    const snapshot = await getDocs(
      collection(db, "subscriptionRequests")
    );

    const requests = snapshot.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    requests.sort((a, b) =>
      (getDate(b.createdAt)?.getTime() || 0) -
      (getDate(a.createdAt)?.getTime() || 0)
    );

    setStat(
      "totalSubscriptionRequests",
      requests.length
    );

    setStat(
      "pendingSubscriptionRequests",
      requests.filter(r => r.status === "pending").length
    );

    setStat(
      "approvedSubscriptionRequests",
      requests.filter(r => r.status === "approved").length
    );

    if (!requests.length) {
      subscriptionRequestsContainer.textContent =
        "No subscription renewal requests found.";
      return;
    }

    subscriptionRequestsContainer.innerHTML =
      requests.map(request => {
        const status = String(
          request.status || "pending"
        ).toLowerCase();

        const actions = status === "pending"
          ? `
            <div class="form-actions">
              <button class="btn"
                data-request-action="approve"
                data-request-id="${escapeHTML(request.id)}">
                Approve Payment
              </button>

              <button class="btn btn-danger"
                data-request-action="reject"
                data-request-id="${escapeHTML(request.id)}">
                Reject
              </button>
            </div>
          `
          : `<strong>${escapeHTML(status.toUpperCase())}</strong>`;

        return `
          <article class="panel">
            <h3>${escapeHTML(request.businessName || "Customer")}</h3>

            <p>Customer ID: ${escapeHTML(request.customerId || "—")}</p>
            <p>Customer UID: ${escapeHTML(request.customerUid || "—")}</p>
            <p>Plan: ${escapeHTML(getPlanLabel(request.plan))}</p>
            <p>Amount: ₹${escapeHTML(request.amount ?? "—")}</p>
            <p>UTR: ${escapeHTML(request.utr || "Not provided")}</p>
            <p>UPI ID: ${escapeHTML(request.upiId || "—")}</p>
            <p>Request Date: ${escapeHTML(formatDateTime(request.createdAt))}</p>
            ${actions}
          </article>
        `;
      }).join("");

  } catch (error) {
    console.error(error);

    subscriptionRequestsContainer.textContent =
      "Unable to load requests: " + error.message;
  }
}

// ========================================
// APPROVE SUBSCRIPTION
// ========================================

async function approveSubscriptionRequest(requestId, button) {
  if (!confirm(
    "Have you verified this UTR/payment in your bank or UPI app?"
  )) return;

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
      throw new Error("Request not found.");
    }

    const request = requestSnap.data();

    if (request.status !== "pending") {
      throw new Error("Request already reviewed.");
    }

    if (!request.customerId || !request.customerUid) {
      throw new Error("Customer information missing.");
    }

    if (!request.utr || String(request.utr).trim().length < 6) {
      throw new Error("Valid UTR is required.");
    }

    if (request.upiId !== UPI_ID) {
      throw new Error("UPI ID does not match.");
    }

    const customerRef = doc(
      db,
      "customers",
      request.customerId
    );

    const customerSnap = await getDoc(customerRef);

    if (!customerSnap.exists()) {
      throw new Error("Customer not found.");
    }

    const customer = customerSnap.data();

    if (customer.uid !== request.customerUid) {
      throw new Error("Customer UID mismatch.");
    }

    const plan = normalizePlan(request.plan);

    if (
      !plan ||
      plan !== normalizePlan(customer.plan) ||
      Number(request.amount) !== Number(customer.subscriptionAmount)
    ) {
      throw new Error("Payment amount or plan mismatch.");
    }

    const now = new Date();
    const oldExpiry = getDate(customer.subscriptionExpiry);

    const extensionStart =
      oldExpiry && oldExpiry > now ? oldExpiry : now;

    const newExpiry = calculateExpiry(
      extensionStart,
      plan
    );

    const batch = writeBatch(db);

    batch.update(customerRef, {
      subscriptionStart: Timestamp.fromDate(extensionStart),
      subscriptionExpiry: Timestamp.fromDate(newExpiry),
      plan,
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
      "Payment approved successfully.\nNew expiry: " +
      formatDate(newExpiry)
    );

    await loadSubscriptionRequests();
    await loadCustomers();

  } catch (error) {
    console.error(error);
    alert("Approval failed: " + error.message);

    button.disabled = false;
    button.textContent = "Approve Payment";
  }
}

// ========================================
// REJECT SUBSCRIPTION
// ========================================

async function rejectSubscriptionRequest(requestId, button) {
  if (!confirm("Are you sure you want to reject this request?")) {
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

    const snapshot = await getDoc(requestRef);

    if (!snapshot.exists()) {
      throw new Error("Request not found.");
    }

    if (snapshot.data().status !== "pending") {
      throw new Error("Request already reviewed.");
    }

    await updateDoc(requestRef, {
      status: "rejected",
      reviewedAt: serverTimestamp(),
      reviewedBy: auth.currentUser.uid
    });

    await loadSubscriptionRequests();

  } catch (error) {
    console.error(error);
    alert("Rejection failed: " + error.message);

    button.disabled = false;
    button.textContent = "Reject";
  }
}

// ========================================
// PASSWORD RESET
// ========================================

function setupPasswordToggle(buttonId, input) {
  const button = $(buttonId);

  if (!button || !input) return;

  button.addEventListener("click", () => {
    const showing = input.type === "password";

    input.type = showing ? "text" : "password";
    button.textContent = showing ? "Hide" : "Show";
  });
}

setupPasswordToggle("toggleNewPassword", resetNewPassword);
setupPasswordToggle("toggleConfirmPassword", resetConfirmPassword);

async function openCustomerPasswordReset(customerId) {
  if (!auth.currentUser || !isMasterAdminVerified) {
    throw new Error("Master Admin verification required.");
  }

  const snapshot = await getDoc(
    doc(db, "customers", customerId)
  );

  if (!snapshot.exists()) {
    throw new Error("Customer not found.");
  }

  const customer = snapshot.data();

  if (!customer.uid) {
    throw new Error("Customer Firebase UID missing.");
  }

  selectedPasswordCustomerId = customerId;

  resetCustomerInfo.textContent =
    `${customer.businessName || "Customer"} | ${customer.email || ""}`;

  passwordForm.reset();
  passwordMessage.textContent = "";

  passwordModal.hidden = false;
}

function closeCustomerPasswordReset() {
  if (savePasswordBtn?.disabled) return;

  passwordModal.hidden = true;
  passwordForm.reset();
  passwordMessage.textContent = "";
  selectedPasswordCustomerId = null;
}

if (cancelPasswordBtn) {
  cancelPasswordBtn.addEventListener(
    "click",
    closeCustomerPasswordReset
  );
}

if (passwordForm) {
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
        "Passwords do not match.";
      return;
    }

    if (!auth.currentUser || !isMasterAdminVerified) {
      passwordMessage.textContent =
        "Master Admin session expired.";
      return;
    }

    savePasswordBtn.disabled = true;
    savePasswordBtn.textContent = "Updating...";

    try {
      await checkMasterAdmin(auth.currentUser);

      const token = await auth.currentUser.getIdToken(true);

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
      console.error(error);
      passwordMessage.textContent = error.message;
    } finally {
      savePasswordBtn.disabled = false;
      savePasswordBtn.textContent = "Save Password";
    }
  });
}

// ========================================
// DASHBOARD LOAD
// ========================================

async function loadDashboard() {
  showMessage("Loading dashboard...", "#64748b");

  const errors = [];

  const tasks = [
    ["Customers", loadCustomers],
    ["Website options", loadWebsiteCustomerOptions],
    ["Enquiries", loadEnquiries],
    ["Subscription requests", async () => {
      createSubscriptionPanel();
      await loadSubscriptionRequests();
    }]
  ];

  for (const [name, task] of tasks) {
    try {
      await task();
    } catch (error) {
      console.error(name, error);
      errors.push(name + ": " + error.message);
    }
  }

  if (errors.length) {
    showMessage(errors.join(" | "));
    return;
  }

  showMessage(
    "Master Admin verified. Dashboard loaded successfully.",
    "#087f3c"
  );
}

// ========================================
// LOGIN
// ========================================

if (masterLoginForm) {
  masterLoginForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!masterEmail.value.trim() || !masterPassword.value) {
      showLoginMessage("Enter email and password.");
      return;
    }

    masterLoginBtn.disabled = true;
    masterLoginBtn.textContent = "Checking...";

    try {
      await authReady;

      await signInWithEmailAndPassword(
        auth,
        masterEmail.value.trim(),
        masterPassword.value
      );

    } catch (error) {
      console.error(error);
      showLoginMessage(error.message);

    } finally {
      masterLoginBtn.disabled = false;
      masterLoginBtn.textContent = "Login";
    }
  });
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
      dashboardSection?.classList.add("hidden");
      loginSection?.classList.remove("hidden");

      showMessage("");
      showLoginMessage("");

      if (masterPassword) masterPassword.value = "";

      return;
    }

    showLoginMessage("Checking Master Admin permission...", "#64748b");

    try {
      await checkMasterAdmin(user);

      if (auth.currentUser?.uid !== user.uid) return;

      isMasterAdminVerified = true;

      loginSection?.classList.add("hidden");
      dashboardSection?.classList.remove("hidden");

      setDashboardEnabled(true);

      const startInput = $("subscriptionStart");

      if (startInput && !startInput.value) {
        startInput.value = getTodayInputDate();
      }

      await loadDashboard();

      console.log("Master Admin access granted.");

    } catch (error) {
      console.error("Master Admin error:", error);

      isMasterAdminVerified = false;
      setDashboardEnabled(false);

      dashboardSection?.classList.add("hidden");
      loginSection?.classList.remove("hidden");

      showLoginMessage(error.message);

      if (auth.currentUser?.uid === user.uid) {
        await signOut(auth);
      }
    }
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
      console.error(error);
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
  showLoginMessage(
    "Unable to initialize: " + error.message
  );
});
