
import { db } from "./firebase.js";

import {
  collection,
  getDocs,
  getDoc,
  doc,
  query,
  where
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";


/* =====================================
   MARKETING VIDEO PERFORMANCE OPTIMIZER
===================================== */

function optimizeMarketingVideos() {
  if (!("IntersectionObserver" in window)) return;

  const videoObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const video = entry.target;

        if (entry.isIntersecting) {
          video.preload = "metadata";

          if (video.paused) {
            video.play().catch(() => {});
          }
        } else {
          video.pause();
          video.preload = "none";
        }
      });
    },
    {
      root: null,
      rootMargin: "100px",
      threshold: 0.1
    }
  );

  function observeVideos(root) {
    if (root.matches?.("video")) {
      prepareVideo(root);
    }

    root.querySelectorAll?.("video").forEach(prepareVideo);
  }

  function prepareVideo(video) {
    if (video.dataset.performanceOptimized) return;

    video.dataset.performanceOptimized = "true";
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = "none";

    videoObserver.observe(video);
  }

  observeVideos(document.body);

  const mutationObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) {
          observeVideos(node);
        }
      });
    });
  });

  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true
  });
}

optimizeMarketingVideos();


console.log("Marketing JS Loaded Successfully");

/* =====================================
   CONFIGURATION
===================================== */

const MARKETING_COLLECTION = "marketingItems";

const SECTION_CONFIG = {
  companyNews: { grid: "companyNewsGrid" },
  brochures: { grid: "brochuresGrid" },
  videos: { grid: "videosGrid" },
  gallery: { grid: "galleryGrid" },
  printPress: { grid: "printPressGrid" }
};

const $ = id => document.getElementById(id);

let marketingTenantId = "";
let marketingTenantUid = "";
let marketingWebsiteMode = "blocked";

/* =====================================
   COMMON FUNCTIONS
===================================== */

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function safeURL(value) {
  try {
    if (value === null || value === undefined) return "";

    let raw = String(value).trim();

    if (!raw) return "";

    const markdownMatch = raw.match(
      /\]\(\s*<?(https?:\/\/[^)\s>]+)>?\s*\)/i
    );

    if (markdownMatch) {
      raw = markdownMatch[1];
    }

    raw = raw
      .replace(/^[\s"'`<\[]+/, "")
      .replace(/[\s"'`\]>]+$/, "");

    const url = new URL(raw);

    if (!["https:", "http:"].includes(url.protocol)) {
      return "";
    }

    return url.href;

  } catch {
    return "";
  }
}

function formatDate(value) {
  if (!value) return "";

  const date = value.toDate
    ? value.toDate()
    : new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function getText(item) {
  return item.description || item.content || "";
}

/* =====================================
   IMAGE URL SELECTOR
===================================== */

function getImage(item = {}) {
  const imageFields = [
    item.thumbnailUrl,
    item.mediaUrl,
    item.imageUrl,
    item.image,
    item.photo,
    item.fileUrl,
    item.downloadURL,
    item.downloadUrl,
    item.url
  ];

  for (const value of imageFields) {
    const url = safeURL(value);

    if (url) return url;
  }

  return "";
}

function getVideo(item = {}) {
  return safeURL(
    item.videoUrl ||
    item.mediaUrl ||
    item.fileUrl
  );
}

/* =====================================
   IMAGE FALLBACK
===================================== */

function showUnavailableImage(img) {
  if (
    !img ||
    !img.parentNode ||
    img.dataset.fallbackShown === "true"
  ) return;

  img.dataset.fallbackShown = "true";

  const placeholder = document.createElement("div");

  placeholder.className = "marketing-image-unavailable";
  placeholder.setAttribute("role", "img");
  placeholder.setAttribute(
    "aria-label",
    img.alt || "Image unavailable"
  );

  placeholder.textContent = "Image unavailable";

  placeholder.style.width = img.style.width || "100%";
  placeholder.style.height = img.style.height || "190px";
  placeholder.style.minHeight = "120px";
  placeholder.style.display = "grid";
  placeholder.style.placeItems = "center";
  placeholder.style.boxSizing = "border-box";
  placeholder.style.background = "#f1f5f3";
  placeholder.style.color = "#64748b";
  placeholder.style.fontSize = "14px";
  placeholder.style.textAlign = "center";

  img.replaceWith(placeholder);
}

function attachImageFallback(img) {
  if (!img) return;

  img.addEventListener(
    "error",
    () => showUnavailableImage(img),
    { once: true }
  );

  if (img.complete && img.naturalWidth === 0) {
    showUnavailableImage(img);
  }
}

/* =====================================
   GALLERY DUPLICATE PROTECTION
===================================== */

function getGalleryImageKey(item) {
  const publicId = String(item?.publicId || "").trim();

  if (publicId) {
    return "cloudinary:" + publicId.toLowerCase();
  }

  const image = getImage(item);

  if (!image) return "";

  try {
    const url = new URL(image);

    return (
      url.hostname.toLowerCase() +
      url.pathname.toLowerCase()
    );

  } catch {
    return image.toLowerCase();
  }
}

function getUniqueGalleryItems(items = []) {
  const seen = new Set();
  const unique = [];

  items.forEach(item => {
    const key = getGalleryImageKey(item);

    if (!key || seen.has(key)) return;

    seen.add(key);
    unique.push(item);
  });

  return unique;
}

/* =====================================
   MARKETING VIEWER
===================================== */

function getViewerElements() {
  return {
    viewer: $("marketingViewer"),
    content: $("marketingViewerContent")
  };
}

function openMarketingViewer(html) {
  const { viewer, content } = getViewerElements();

  if (!viewer || !content) {
    console.warn("Marketing viewer elements not found");
    return;
  }

  content.innerHTML = html;

  content.querySelectorAll("img").forEach(attachImageFallback);

  viewer.classList.add("active");
  document.body.style.overflow = "hidden";
}

function closeMarketingViewer() {
  const { viewer, content } = getViewerElements();

  if (!viewer) return;

  viewer.classList.remove("active");

  if (content) {
    content.querySelectorAll("video").forEach(video => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    });

    content.innerHTML = "";
  }

  document.body.style.overflow = "";
}

/* =====================================
   SHOW ARTICLE
===================================== */

function showArticle(item) {
  const title = escapeHTML(item.title || "Untitled");
  const description = escapeHTML(getText(item));
  const date = escapeHTML(formatDate(item.createdAt));
  const image = getImage(item);

  openMarketingViewer(`
    ${
      image
        ? `
          <img
            src="${escapeHTML(image)}"
            alt="${title}"
            style="width:100%;max-height:500px;object-fit:contain">
        `
        : ""
    }

    <h2>${title}</h2>

    ${date ? `<p>${date}</p>` : ""}

    <div style="text-align:left;line-height:1.8;white-space:pre-line">
      ${description}
    </div>
  `);
}

/* =====================================
   SHOW GALLERY IMAGE
===================================== */

function showImage(item) {
  const image = getImage(item);

  if (!image) {
    console.warn("Gallery image URL missing:", item);
    return;
  }

  openMarketingViewer(`
    <img
      src="${escapeHTML(image)}"
      alt="${escapeHTML(item.title || "Gallery image")}"
      style="width:100%;max-height:75vh;object-fit:contain">

    ${
      item.title
        ? `<h2>${escapeHTML(item.title)}</h2>`
        : ""
    }

    ${
      getText(item)
        ? `<p>${escapeHTML(getText(item))}</p>`
        : ""
    }
  `);
}

/* =====================================
   SHOW VIDEO
===================================== */

function showVideo(item) {
  const video = getVideo(item);

  if (!video) return;

  const title = escapeHTML(item.title || "Video");
  const poster = getImage(item);

  openMarketingViewer(`
    <h2>${title}</h2>

    <video
      controls
      autoplay
      playsinline
      ${
        poster
          ? `poster="${escapeHTML(poster)}"`
          : ""
      }
      style="width:100%;max-height:75vh;background:#000">

      <source src="${escapeHTML(video)}">
      Your browser does not support video playback.
    </video>

    ${
      getText(item)
        ? `<p>${escapeHTML(getText(item))}</p>`
        : ""
    }
  `);
}

/* =====================================
   CREATE MARKETING CARD
===================================== */

function createCard(item, type, index) {
  const title = escapeHTML(item.title || "Untitled");
  const description = escapeHTML(getText(item));
  const image = getImage(item);

  const card = document.createElement("article");

  card.className = "marketing-item";
  card.dataset.marketingIndex = index;
  card.dataset.marketingType = type;

  if (item.productSource) {
    card.dataset.productSource = item.productSource;
  }

  let mediaHTML = "";

  if (type === "videos") {
    const videoURL = getVideo(item);

    mediaHTML = videoURL
      ? `
        <video
          src="${escapeHTML(videoURL)}"
          ${
            image
              ? `poster="${escapeHTML(image)}"`
              : ""
          }
          autoplay
          muted
          loop
          playsinline
          webkit-playsinline
          preload="metadata"
          disablepictureinpicture
          style="width:100%;height:190px;object-fit:cover;background:#000">
        </video>
      `
      : `
        <div style="height:190px;display:grid;place-items:center;background:#edf5ee">
          Video unavailable
        </div>
      `;

  } else if (image) {
    mediaHTML = `
      <img
        src="${escapeHTML(image)}"
        alt="${title}"
        loading="lazy"
        style="width:100%;height:190px;object-fit:cover;display:block">
    `;
  }

  let actionHTML = "";

  if (type === "brochures") {
    const fileURL = safeURL(
      item.mediaUrl ||
      item.fileUrl ||
      item.pdfUrl
    );

    actionHTML = fileURL
      ? `
        <a
          href="${escapeHTML(fileURL)}"
          target="_blank"
          rel="noopener">
          View / Download PDF
        </a>
      `
      : "";
  }

  card.innerHTML = `
    ${mediaHTML}

    <div class="marketing-item-body">
      <h3>${title}</h3>

      ${
        type !== "videos" && description
          ? `
            <p>
              ${
                description.length > 160
                  ? description.slice(0, 160) + "..."
                  : description
              }
            </p>
          `
          : ""
      }

      ${actionHTML}
    </div>
  `;

  if (type === "videos") {
    const video = card.querySelector("video");

    if (video) {
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;

      video.play().catch(error => {
        console.log("Video autoplay issue:", error);
      });
    }
  }

  const photo = card.querySelector("img");

  if (photo) {
    photo.style.cursor = "pointer";

    // Gallery has its own failed-image removal handler.
    if (type !== "gallery") {
      attachImageFallback(photo);
    }
  }

  return card;
}

/* =====================================
   GALLERY SLIDER
===================================== */

function renderGallerySlider(grid, items) {
  grid.innerHTML = "";

  const uniqueGallery = getUniqueGalleryItems(items);

  if (!uniqueGallery.length) {
    console.log("No valid Gallery images found");
    return;
  }

  const slider = document.createElement("div");
  slider.className = "marketing-gallery-slider";

  slider.style.position = "relative";
  slider.style.width = "100%";

  const viewport = document.createElement("div");
  viewport.className = "marketing-gallery-viewport";

  viewport.style.width = "100%";
  viewport.style.overflow = "hidden";

  const track = document.createElement("div");
  track.className = "marketing-gallery-track";

  track.style.display = "flex";
  track.style.gap = "20px";
  track.style.width = "100%";
  track.style.transition = "transform 0.6s ease";
  track.style.willChange = "transform";

  viewport.appendChild(track);
  slider.appendChild(viewport);
  grid.appendChild(slider);

  const cards = uniqueGallery.map((item, index) => {
    const card = createCard(item, "gallery", index);

    card.style.boxSizing = "border-box";
    card.style.minWidth = "0";
    card.style.overflow = "hidden";
    card.style.display = "block";
    card.style.visibility = "visible";
    card.style.opacity = "1";
    card.style.background = "#ffffff";
    card.style.minHeight = "230px";

    const photo = card.querySelector("img");

    if (photo) {
      photo.style.width = "100%";
      photo.style.height = "190px";
      photo.style.objectFit = "contain";
      photo.style.display = "block";
      photo.style.visibility = "visible";
      photo.style.opacity = "1";
      photo.style.background = "#f5f5f5";
      photo.style.cursor = "pointer";
      photo.loading = "eager";
    }

    return card;
  });

  let visibleCount = 3;
  let position = 0;
  let timer = null;

  const gap = 20;

  const left = document.createElement("button");
  left.type = "button";
  left.className = "marketing-arrow marketing-left";
  left.textContent = "❮";
  left.setAttribute("aria-label", "Previous photo");

  const right = document.createElement("button");
  right.type = "button";
  right.className = "marketing-arrow marketing-right";
  right.textContent = "❯";
  right.setAttribute("aria-label", "Next photo");

  [left, right].forEach(button => {
    button.style.position = "absolute";
    button.style.top = "50%";
    button.style.transform = "translateY(-50%)";
    button.style.zIndex = "10";
    button.style.width = "42px";
    button.style.height = "42px";
    button.style.border = "none";
    button.style.borderRadius = "50%";
    button.style.background = "#075b30";
    button.style.color = "#fff";
    button.style.fontSize = "22px";
    button.style.cursor = "pointer";
  });

  left.style.left = "10px";
  right.style.right = "10px";

  slider.append(left, right);

  function stopAuto() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function move(direction) {
    if (cards.length <= visibleCount) return;

    position += direction;

    if (position >= cards.length) {
      position = 0;
    }

    if (position < 0) {
      position = cards.length - 1;
    }

    const cardWidth = cards[0].offsetWidth + gap;

    track.style.transform =
      `translate3d(-${position * cardWidth}px,0,0)`;
  }

  function startAuto() {
    stopAuto();

    if (cards.length <= visibleCount) return;

    timer = setInterval(() => move(1), 3000);
  }

  function rebuild() {
    stopAuto();

    if (!cards.length) {
      slider.remove();
      grid.innerHTML = "";
      return;
    }

    const width = viewport.clientWidth;

    if (!width) return;

    if (window.innerWidth <= 480) {
      visibleCount = 1;
    } else if (window.innerWidth <= 768) {
      visibleCount = 2;
    } else {
      visibleCount = 3;
    }

    visibleCount = Math.min(visibleCount, cards.length);
    position = 0;

    track.style.transition = "none";
    track.replaceChildren(...cards);

    const cardWidth =
      (width - gap * (visibleCount - 1)) / visibleCount;

    cards.forEach(card => {
      card.style.flex = `0 0 ${cardWidth}px`;
      card.style.width = `${cardWidth}px`;
    });

    track.style.transform = "translate3d(0,0,0)";

    requestAnimationFrame(() => {
      track.style.transition = "transform 0.6s ease";
    });

    const canMove = cards.length > visibleCount;

    left.style.display = canMove ? "block" : "none";
    right.style.display = canMove ? "block" : "none";

    startAuto();
  }

  // Remove broken gallery image cards completely.
  function removeBrokenGalleryImage(photo, card) {
    if (!card || card.dataset.removing === "true") return;

    card.dataset.removing = "true";

    const index = cards.indexOf(card);

    if (index === -1) return;

    console.error(
      "Gallery image failed:",
      photo.currentSrc || photo.src
    );

    cards.splice(index, 1);
    card.remove();

    if (!cards.length) {
      stopAuto();
      slider.remove();
      grid.innerHTML = "";

      console.warn("All gallery images failed to load.");
      return;
    }

    rebuild();
  }

  cards.forEach(card => {
    const photo = card.querySelector("img");

    if (!photo) return;

    const handleError = () => {
      removeBrokenGalleryImage(photo, card);
    };

    photo.addEventListener("error", handleError, {
      once: true
    });

    if (photo.complete && photo.naturalWidth === 0) {
      queueMicrotask(handleError);
    }
  });

  left.addEventListener("click", () => move(-1));
  right.addEventListener("click", () => move(1));

  slider.addEventListener("mouseenter", stopAuto);
  slider.addEventListener("mouseleave", startAuto);

  track.addEventListener("click", event => {
    if (event.target.closest("a, button")) return;

    const card = event.target.closest(".marketing-item");

    if (!card) return;

    const index = Number(card.dataset.marketingIndex);
    const item = uniqueGallery[index];

    if (item) showImage(item);
  });

  let resizeTimer = null;

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuild, 200);
  });

  requestAnimationFrame(rebuild);

  console.log(
    "Gallery slider initialized:",
    uniqueGallery.length,
    "unique photos"
  );
}

/* =====================================
   OTHER SECTION SLIDER
===================================== */

function renderNormalSlider(grid, type, items) {
  grid.innerHTML = "";

  if (!items.length) return;

  const slider = document.createElement("div");
  slider.className = "marketing-slider";

  const viewport = document.createElement("div");
  viewport.className = "marketing-slider-viewport";

  viewport.style.width = "100%";
  viewport.style.overflow = "hidden";

  const track = document.createElement("div");
  track.className = "marketing-slider-track";

  track.style.display = "flex";
  track.style.width = "max-content";
  track.style.willChange = "transform";

  const group1 = document.createElement("div");
  group1.className = "marketing-slider-group";

  group1.style.display = "flex";
  group1.style.gap = "20px";

  viewport.appendChild(track);
  slider.appendChild(viewport);
  grid.appendChild(slider);

  track.appendChild(group1);

  function fillGroup(group) {
    let index = 0;

    const targetWidth = Math.max(
      viewport.clientWidth + 300,
      900
    );

    while (
      group.scrollWidth < targetWidth ||
      group.children.length === 0
    ) {
      group.appendChild(
        createCard(
          items[index % items.length],
          type,
          index % items.length
        )
      );

      index++;

      if (index > 500) break;
    }
  }

  fillGroup(group1);

  const group2 = group1.cloneNode(true);
  group2.setAttribute("aria-hidden", "true");

  track.appendChild(group2);

  function playAllVideos() {
    track.querySelectorAll("video").forEach(video => {
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;

      video.play().catch(error => {
        console.log("Video autoplay issue:", error);
      });
    });
  }

  const left = document.createElement("button");
  left.className = "marketing-arrow marketing-left";
  left.type = "button";
  left.textContent = "❮";
  left.setAttribute("aria-label", "Previous");

  const right = document.createElement("button");
  right.className = "marketing-arrow marketing-right";
  right.type = "button";
  right.textContent = "❯";
  right.setAttribute("aria-label", "Next");

  slider.append(left, right);

  let position = 0;
  let groupWidth = 0;
  let frameId = null;
  let lastTime = 0;
  let paused = false;

  const speed = 35;

  function measureSlider() {
    groupWidth = group1.getBoundingClientRect().width;

    if (!groupWidth) return;

    position = -groupWidth;

    track.style.transform =
      `translate3d(${position}px,0,0)`;
  }

  function animate(timestamp) {
    if (paused || !groupWidth) {
      frameId = null;
      return;
    }

    if (!lastTime) lastTime = timestamp;

    const elapsed = Math.min(timestamp - lastTime, 50);

    lastTime = timestamp;

    position += speed * elapsed / 1000;

    if (position >= 0) {
      position -= groupWidth;
    }

    track.style.transform =
      `translate3d(${position}px,0,0)`;

    frameId = requestAnimationFrame(animate);
  }

  function startSlider() {
    if (frameId || !groupWidth) return;

    paused = false;
    lastTime = 0;

    frameId = requestAnimationFrame(animate);
  }

  function stopSlider() {
    paused = true;

    if (frameId) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }
  }

  function moveCard(direction) {
    const card = group1.querySelector(".marketing-item");

    if (!card || !groupWidth) return;

    const gap = parseFloat(
      getComputedStyle(group1).columnGap
    ) || 20;

    position += direction * (card.offsetWidth + gap);

    if (position >= 0) position -= groupWidth;
    if (position < -groupWidth) position += groupWidth;

    track.style.transform =
      `translate3d(${position}px,0,0)`;
  }

  left.addEventListener("click", () => moveCard(1));
  right.addEventListener("click", () => moveCard(-1));

  slider.addEventListener("mouseenter", stopSlider);
  slider.addEventListener("mouseleave", startSlider);

  track.addEventListener("click", event => {
    const card = event.target.closest(".marketing-item");

    if (!card) return;

    const clickedImage = event.target.closest("img");

    if (!clickedImage) return;

    const index = Number(card.dataset.marketingIndex);
    const item = items[index];

    if (!item) return;

    if (
      type === "companyNews" ||
      type === "printPress"
    ) {
      showArticle(item);
    }

    if (type === "videos") {
      showVideo(item);
    }
  });

  requestAnimationFrame(() => {
    measureSlider();
    playAllVideos();
    startSlider();
  });

  window.addEventListener("resize", () => {
    stopSlider();
    measureSlider();
    playAllVideos();
    startSlider();
  });
}

/* =====================================
   RENDER MARKETING SECTION
===================================== */

function renderSection(type, items) {
  const config = SECTION_CONFIG[type];

  if (!config) return;

  const grid = $(config.grid);

  if (!grid) {
    console.warn("Section element not found:", config.grid);
    return;
  }

  grid.innerHTML = "";

  const filtered = items
    .filter(item =>
      item.type === type &&
      item.active === true
    )
    .sort((a, b) => {
      const aTime = a.createdAt?.toMillis
        ? a.createdAt.toMillis()
        : new Date(a.createdAt || 0).getTime();

      const bTime = b.createdAt?.toMillis
        ? b.createdAt.toMillis()
        : new Date(b.createdAt || 0).getTime();

      return bTime - aTime;
    });

  if (!filtered.length) {
    console.log("No items for section:", type);
    return;
  }

  if (type === "gallery") {
    renderGallerySlider(grid, filtered);
    return;
  }

  renderNormalSlider(grid, type, filtered);
}

/* =====================================
   HOMEPAGE HERO SLIDER
===================================== */

function renderHeroSlider(items) {
  const slider = $("heroMarketingSlider");

  if (!slider) {
    console.warn("heroMarketingSlider element not found");
    return;
  }

  const mediaItems = items.filter(item => {
    if (item.active !== true) return false;

    if (item.type === "videos") {
      return Boolean(getVideo(item));
    }

    if (
      ["companyNews", "gallery", "printPress"].includes(item.type)
    ) {
      return Boolean(getImage(item));
    }

    return false;
  });

  if (!mediaItems.length) {
    slider.innerHTML = "";
    console.log("No homepage hero media available");
    return;
  }

  slider.innerHTML = "";

  slider.style.position = "relative";
  slider.style.overflow = "hidden";

  let currentIndex = 0;
  let autoSlideTimer = null;

  const slides = [];

  mediaItems.forEach((item, index) => {
    const slide = document.createElement("div");

    slide.className = "hero-marketing-slide";

    slide.style.width = "100%";
    slide.style.height = "100%";
    slide.style.overflow = "hidden";
    slide.style.display = "flex";
    slide.style.alignItems = "center";
    slide.style.justifyContent = "center";

    if (item.type === "videos") {
      const video = document.createElement("video");

      video.src = getVideo(item);
      video.muted = true;
      video.defaultMuted = true;
      video.autoplay = true;
      video.loop = false;
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";

      video.style.width = "100%";
      video.style.height = "100%";
      video.style.maxWidth = "100%";
      video.style.maxHeight = "100%";
      video.style.objectFit = "contain";
      video.style.objectPosition = "center";
      video.style.background = "#000";

      const poster = getImage(item);

      if (poster) video.poster = poster;

      video.addEventListener("error", () => {
        console.error("Hero video loading failed:", item.title);

        if (slides[currentIndex] === slide) {
          clearTimeout(autoSlideTimer);
          autoSlideTimer = setTimeout(nextSlide, 5000);
        }
      });

      video.addEventListener("ended", () => {
        if (slides[currentIndex] === slide) {
          nextSlide();
        }
      });

      slide.appendChild(video);

    } else {
      const img = document.createElement("img");

      img.src = getImage(item);

      img.alt = item.title ||
        (marketingWebsiteMode === "customer"
          ? "Intello Electric"
          : "RB Tech Solution");

      img.loading = "eager";

      img.style.display = "block";
      img.style.width = "100%";
      img.style.height = "100%";
      img.style.maxWidth = "100%";
      img.style.maxHeight = "100%";
      img.style.objectFit = "contain";
      img.style.objectPosition = "center center";
      img.style.flexShrink = "0";

      slide.appendChild(img);
    }

    slider.appendChild(slide);
    slides.push(slide);
  });

  const previous = document.createElement("button");

  previous.type = "button";
  previous.className =
    "hero-marketing-arrow hero-marketing-prev";
  previous.textContent = "‹";
  previous.setAttribute("aria-label", "Previous slide");

  const next = document.createElement("button");

  next.type = "button";
  next.className =
    "hero-marketing-arrow hero-marketing-next";
  next.textContent = "›";
  next.setAttribute("aria-label", "Next slide");

  const dots = document.createElement("div");
  dots.className = "hero-marketing-dots";

  const dotButtons = slides.map((slide, index) => {
    const dot = document.createElement("button");

    dot.type = "button";
    dot.className = "hero-marketing-dot";

    dot.setAttribute(
      "aria-label",
      "Go to slide " + (index + 1)
    );

    dot.addEventListener("click", () => showSlide(index));

    dots.appendChild(dot);

    return dot;
  });

  slider.append(previous, next, dots);

  function showSlide(index) {
    clearTimeout(autoSlideTimer);

    if (!slides.length) {
      currentIndex = 0;
      return;
    }

    currentIndex =
      (index + slides.length) % slides.length;

    slides.forEach((slide, i) => {
      slide.classList.toggle("active", i === currentIndex);

      const video = slide.querySelector("video");

      if (!video) return;

      if (i === currentIndex) {
        video.currentTime = 0;

        video.play().catch(error => {
          console.error("Hero video play issue:", error);
        });

      } else {
        video.pause();
        video.currentTime = 0;
      }
    });

    dotButtons.forEach((dot, i) => {
      dot.classList.toggle("active", i === currentIndex);
    });

    const activeVideo =
      slides[currentIndex].querySelector("video");

    if (!activeVideo && slides.length > 1) {
      autoSlideTimer = setTimeout(nextSlide, 5000);
    }
  }

  function nextSlide() {
    showSlide(currentIndex + 1);
  }

  function previousSlide() {
    showSlide(currentIndex - 1);
  }

  // Remove failed hero image and its navigation dot.
  function removeBrokenHeroSlide(slide) {
    const index = slides.indexOf(slide);

    if (index === -1) return;

    const wasCurrent = index === currentIndex;

    clearTimeout(autoSlideTimer);

    slides.splice(index, 1);
    slide.remove();

    const dot = dotButtons[index];

    if (dot) {
      dot.remove();
      dotButtons.splice(index, 1);
    }

    if (!slides.length) {
      slider.innerHTML = "";
      console.warn("All hero slides failed to load.");
      return;
    }

    if (index < currentIndex) {
      currentIndex--;
    } else if (wasCurrent && currentIndex >= slides.length) {
      currentIndex = 0;
    }

    showSlide(currentIndex);
  }

  slides.forEach(slide => {
    const img = slide.querySelector("img");

    if (!img) return;

    const handleImageError = () => {
      console.error(
        "Hero image failed:",
        img.currentSrc || img.src
      );

      removeBrokenHeroSlide(slide);
    };

    img.addEventListener("error", handleImageError, {
      once: true
    });

    if (img.complete && img.naturalWidth === 0) {
      queueMicrotask(handleImageError);
    }
  });

  previous.addEventListener("click", previousSlide);
  next.addEventListener("click", nextSlide);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(autoSlideTimer);

      const video =
        slides[currentIndex]?.querySelector("video");

      if (video) video.pause();

    } else {
      showSlide(currentIndex);
    }
  });

  showSlide(0);

  console.log(
    "Homepage hero slider initialized:",
    mediaItems.length,
    "items"
  );
}

/* =====================================
   CONVERT OLD RB PRODUCTS TO GALLERY
===================================== */

function convertOldProductToGallery(product) {
  const image = getImage(product);

  if (!image) return null;

  return {
    id: "website-product-" + product.id,

    type: "gallery",
    active: true,

    title:
      product.name ||
      product.productName ||
      product.title ||
      "Security Product",

    description: product.description || "",

    mediaUrl: image,

    publicId: product.publicId || "",

    productSource: "website",
    productId: product.id,

    createdAt: product.createdAt || null
  };
}

/* =====================================
   CONVERT CUSTOMER PRODUCTS TO GALLERY
===================================== */

function convertCustomerProductToGallery(product) {
  const image = getImage(product);

  if (!image) return null;

  return {
    id: "customer-product-" + product.id,

    type: "gallery",
    active: true,

    title:
      product.name ||
      product.productName ||
      product.title ||
      "Product",

    description: product.description || "",

    mediaUrl: image,

    publicId: product.publicId || "",

    productSource: "customer",
    productId: product.id,

    customerId: product.customerId || "",

    createdAt: product.createdAt || null
  };
}

/* =====================================
   RESOLVE CURRENT WEBSITE TENANT
===================================== */

async function resolveMarketingTenant() {
  const hostname = location.hostname
    .toLowerCase()
    .replace(/^www\./, "");

  const pathname = location.pathname.toLowerCase();

  marketingTenantId = "";
  marketingTenantUid = "";
  marketingWebsiteMode = "blocked";

  const isLegacyWebsite =
    hostname === "rb-tech-solution-camera-pluse.pages.dev" ||
    hostname === "rb-tech-solution-camera-pluse-pages.pages.dev" ||
    (
      hostname === "ajayhasdapadmob.github.io" &&
      pathname.startsWith("/rb-tech-solution-camera-pluse/")
    ) ||
    hostname === "localhost" ||
    hostname === "127.0.0.1";

  if (isLegacyWebsite) {
    marketingWebsiteMode = "legacy";
    marketingTenantId = "customer1";

    console.log("Marketing tenant: RB Tech Solution");

    return true;
  }

  try {
    const websiteRef = doc(
      db,
      "publicWebsites",
      hostname
    );

    const websiteSnap = await getDoc(websiteRef);

    if (!websiteSnap.exists()) {
      console.error("Website mapping not found:", hostname);
      return false;
    }

    const websiteData = websiteSnap.data();

    if (websiteData.active !== true) {
      console.error("Website mapping inactive:", hostname);
      return false;
    }

    const mappedDomain = String(
      websiteData.domain || hostname
    )
      .toLowerCase()
      .replace(/^www\./, "");

    if (mappedDomain !== hostname) {
      console.error("Domain mismatch:", hostname);
      return false;
    }

    if (
      typeof websiteData.customerId !== "string" ||
      !websiteData.customerId.trim()
    ) {
      console.error("Customer ID missing in public mapping");
      return false;
    }

    marketingTenantId = websiteData.customerId.trim();
    marketingWebsiteMode = "customer";

    console.log("Marketing tenant:", marketingTenantId);

    return true;

  } catch (error) {
    console.error("Domain mapping error:", error);
    return false;
  }
}

/* =====================================
   LOAD TENANT-SPECIFIC DATA
===================================== */

async function loadMarketingContent() {
  const allGrids = Object.values(SECTION_CONFIG)
    .map(config => $(config.grid))
    .filter(Boolean);

  const heroSlider = $("heroMarketingSlider");

  if (!allGrids.length && !heroSlider) {
    console.warn("Marketing section elements not found");
    return;
  }

  try {
    const tenantResolved = await resolveMarketingTenant();

    if (!tenantResolved) {
      allGrids.forEach(grid => {
        grid.innerHTML = "";
      });

      if (heroSlider) {
        heroSlider.innerHTML = "";
      }

      console.error(
        "Website blocked: tenant could not be verified."
      );

      return;
    }

    let marketingItems = [];
    let oldProducts = [];
    let customerProducts = [];

    /* =====================================
       RB TECH SOLUTION - LEGACY WEBSITE
    ===================================== */

    if (marketingWebsiteMode === "legacy") {
      const results = await Promise.allSettled([
        getDocs(
          query(
            collection(db, MARKETING_COLLECTION),
            where("customerId", "==", "customer1"),
            where("active", "==", true)
          )
        ),

        getDocs(
          query(
            collection(db, "products"),
            where("active", "==", true)
          )
        ),

        getDocs(
          query(
            collection(db, "customerProducts"),
            where("customerId", "==", "customer1"),
            where("active", "==", true)
          )
        )
      ]);

      if (results[0].status === "fulfilled") {
        marketingItems = results[0].value.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      } else {
        console.error(
          "RB marketing error:",
          results[0].reason
        );
      }

      if (results[1].status === "fulfilled") {
        oldProducts = results[1].value.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      } else {
        console.error(
          "RB old products error:",
          results[1].reason
        );
      }

      if (results[2].status === "fulfilled") {
        customerProducts = results[2].value.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      } else {
        console.error(
          "RB customer products error:",
          results[2].reason
        );
      }
    }

    /* =====================================
       INTELLO / OTHER CUSTOMER WEBSITE
    ===================================== */

    else if (marketingWebsiteMode === "customer") {
      const results = await Promise.allSettled([
        getDocs(
          query(
            collection(db, MARKETING_COLLECTION),
            where("customerId", "==", marketingTenantId),
            where("active", "==", true)
          )
        ),

        getDocs(
          query(
            collection(db, "customerProducts"),
            where("customerId", "==", marketingTenantId),
            where("active", "==", true)
          )
        )
      ]);

      if (results[0].status === "fulfilled") {
        marketingItems = results[0].value.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      } else {
        console.error(
          "Customer marketing error:",
          results[0].reason
        );
      }

      if (results[1].status === "fulfilled") {
        customerProducts = results[1].value.docs.map(d => ({
          id: d.id,
          ...d.data()
        }));

      } else {
        console.error(
          "Customer products error:",
          results[1].reason
        );
      }

      // Do not load RB products on another customer's website.
      oldProducts = [];
    }

    /* =====================================
       CONVERT PRODUCTS TO GALLERY
    ===================================== */

    const oldProductGallery = oldProducts
      .map(convertOldProductToGallery)
      .filter(Boolean);

    const customerProductGallery = customerProducts
      .map(convertCustomerProductToGallery)
      .filter(Boolean);

    const allMarketingItems = [
      ...marketingItems,
      ...oldProductGallery,
      ...customerProductGallery
    ];

    /* =====================================
       HOMEPAGE TOP SLIDER
    ===================================== */

    renderHeroSlider(allMarketingItems);

    /* =====================================
       RENDER ALL SECTIONS
    ===================================== */

    Object.keys(SECTION_CONFIG).forEach(type => {
      renderSection(type, allMarketingItems);
    });

    /* =====================================
       DEBUG INFORMATION
    ===================================== */

    console.log("Website mode:", marketingWebsiteMode);
    console.log("Tenant ID:", marketingTenantId);

    console.log("Marketing items:", marketingItems.length);
    console.log("Old products:", oldProducts.length);
    console.log("Customer products:", customerProducts.length);

    console.log(
      "Old product gallery:",
      oldProductGallery.length
    );

    console.log(
      "Customer product gallery:",
      customerProductGallery.length
    );

    const finalGallery = getUniqueGalleryItems(
      allMarketingItems.filter(item =>
        item.type === "gallery" &&
        item.active === true
      )
    );

    console.log(
      "Final unique Gallery photos:",
      finalGallery.length
    );

    console.log(
      "Hero media items:",
      allMarketingItems.filter(item =>
        item.active === true &&
        (
          item.type === "videos" ||
          (
            ["companyNews", "gallery", "printPress"].includes(item.type) &&
            Boolean(getImage(item))
          )
        )
      ).length
    );

  } catch (error) {
    console.error("Marketing loading error:", error);

    allGrids.forEach(grid => {
      grid.innerHTML =
        "<p>Unable to load content. Please try again later.</p>";
    });

    if (heroSlider) {
      heroSlider.innerHTML = "";
    }
  }
}

/* =====================================
   VIEWER CLOSE EVENTS
===================================== */

$("closeMarketingViewer")?.addEventListener(
  "click",
  closeMarketingViewer
);

$("marketingViewer")?.addEventListener(
  "click",
  event => {
    if (event.target.id === "marketingViewer") {
      closeMarketingViewer();
    }
  }
);

document.addEventListener("keydown", event => {
  if (
    event.key === "Escape" &&
    $("marketingViewer")?.classList.contains("active")
  ) {
    closeMarketingViewer();
  }
});

/* =====================================
   START
===================================== */

loadMarketingContent();
