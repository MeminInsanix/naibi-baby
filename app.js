(() => {
  const cfg = window.NAIBI_CONFIG || {};
  const SELLER_WHATSAPP = cfg.SELLER_WHATSAPP || "50433808720";
  const ADMIN_EMAILS = (cfg.ADMIN_EMAILS || (cfg.ADMIN_EMAIL ? [cfg.ADMIN_EMAIL] : [])).map((e) => e.toLowerCase());
  const isSupabaseConfigured =
    cfg.SUPABASE_URL &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("TU-PROYECTO") &&
    window.supabase;

  const sb = isSupabaseConfigured
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

  let products = [];
  let announcements = [];
  let activeCategory = "Todas";
  let searchQuery = "";
  let currentUser = null;
  const cart = new Map();

  const categoryFiltersEl = document.getElementById("category-filters");
  const productGridEl = document.getElementById("product-grid");
  const catalogStatusEl = document.getElementById("catalog-status");
  const searchInputEl = document.getElementById("search-input");
  const authControlsEl = document.getElementById("auth-controls");

  const announcementBarEl = document.getElementById("announcement-bar");
  const announcementBadgeEl = document.getElementById("announcement-badge");
  const announcementTextEl = document.getElementById("announcement-text");
  const announcementLinkEl = document.getElementById("announcement-link");

  const openCartBtn = document.getElementById("open-cart-btn");
  const closeCartBtn = document.getElementById("close-cart-btn");
  const cartDrawerEl = document.getElementById("cart-drawer");
  const cartBackdropEl = document.getElementById("cart-backdrop");
  const cartCountEl = document.getElementById("cart-count");
  const cartItemsEl = document.getElementById("cart-items");
  const cartTotalEl = document.getElementById("cart-total");
  const paymentMethodEl = document.getElementById("payment-method");
  const checkoutBtn = document.getElementById("checkout-btn");

  const ordersListEl = document.getElementById("orders-list");
  const adminFeedbackEl = document.getElementById("admin-feedback");
  const adminProductForm = document.getElementById("admin-product-form");
  const adminNoticeForm = document.getElementById("admin-notice-form");
  const adminProductsListEl = document.getElementById("admin-products-list");
  const adminOffersListEl = document.getElementById("admin-offers-list");
  const adminNoticesListEl = document.getElementById("admin-notices-list");
  const adminProductFormTitle = document.getElementById("admin-product-form-title");
  const adminProductSubmitBtn = document.getElementById("admin-product-submit");
  const adminCancelEditBtn = document.getElementById("admin-cancel-edit");
  const adminImageManagerEl = document.getElementById("admin-image-manager");
  const adminImageListEl = document.getElementById("admin-image-list");
  let editingProductId = null;
  let editingImages = [];

  const isAdmin = () => Boolean(currentUser?.email && ADMIN_EMAILS.includes(currentUser.email.toLowerCase()));
  const formatPrice = (amount) => `L ${Number(amount).toLocaleString("es-HN")}`;
  const getEffectivePrice = (p) => (p.offer_price && p.offer_price < p.price ? Number(p.offer_price) : Number(p.price));

  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]
    ));

  const safeUrl = (url) => {
    const raw = String(url ?? "").trim();
    if (/^(https?:\/\/|assets\/)/i.test(raw)) return raw;
    return "assets/naibi-logo.jpg";
  };

  const getAvailableStock = (product) => Math.max(0, product.stock - (cart.get(product.id) || 0));

  const getStockInfo = (available) => {
    if (available === 0) return { label: "Agotado", className: "stock-out" };
    if (available <= 4) return { label: `Últimas ${available} uds.`, className: "stock-low" };
    return { label: `Stock: ${available} uds.`, className: "stock-ok" };
  };

  const showAdminFeedback = (msg) => {
    adminFeedbackEl.textContent = msg;
    adminFeedbackEl.hidden = false;
    setTimeout(() => { adminFeedbackEl.hidden = true; }, 4000);
  };

  const openModal = (id) => {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    modal.querySelector("[data-close-modal]")?.focus();
  };

  const closeModal = (id) => {
    const modal = document.getElementById(id);
    if (modal) modal.hidden = true;
  };

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  // --- Auth ---
  const loginWithGoogle = async () => {
    if (!sb) {
      alert("Configura SUPABASE_URL y SUPABASE_ANON_KEY en config.js para activar Google Login.");
      return;
    }
    await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname }
    });
  };

  const renderAuthControls = () => {
    authControlsEl.innerHTML = "";
    if (!currentUser) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-auth";
      btn.textContent = "Entrar con Google";
      btn.addEventListener("click", loginWithGoogle);
      authControlsEl.appendChild(btn);
      return;
    }

    const name = currentUser.user_metadata?.full_name || currentUser.email.split("@")[0];
    const avatar = currentUser.user_metadata?.avatar_url;

    const chip = document.createElement("span");
    chip.className = "user-chip";
    if (avatar) {
      const img = document.createElement("img");
      img.src = avatar;
      img.alt = "";
      img.className = "user-avatar";
      chip.appendChild(img);
    }
    const nameSpan = document.createElement("span");
    nameSpan.className = "user-name-text";
    nameSpan.textContent = name.split(" ")[0];
    chip.appendChild(nameSpan);
    authControlsEl.appendChild(chip);

    const ordersBtn = document.createElement("button");
    ordersBtn.type = "button";
    ordersBtn.className = "btn-auth";
    ordersBtn.textContent = "Mis pedidos";
    ordersBtn.addEventListener("click", () => {
      loadUserOrders();
      openModal("orders-modal");
    });
    authControlsEl.appendChild(ordersBtn);

    if (isAdmin()) {
      const adminBtn = document.createElement("button");
      adminBtn.type = "button";
      adminBtn.className = "btn-auth btn-auth-admin";
      adminBtn.textContent = "Admin";
      adminBtn.addEventListener("click", () => {
        renderAdminLists();
        openModal("admin-modal");
      });
      authControlsEl.appendChild(adminBtn);
    }

    const logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = "btn-auth";
    logoutBtn.textContent = "Salir";
    logoutBtn.addEventListener("click", async () => {
      await sb?.auth.signOut();
      currentUser = null;
      renderAuthControls();
    });
    authControlsEl.appendChild(logoutBtn);
  };

  // --- Announcements ---
  const renderAnnouncementBar = () => {
    const active = announcements.find((a) => a.active);
    if (!active) {
      announcementBarEl.hidden = true;
      return;
    }
    const isLive = active.type === "live";
    announcementBadgeEl.textContent = isLive ? "TikTok LIVE" : "Aviso";
    announcementBadgeEl.classList.toggle("is-live", isLive);
    announcementTextEl.textContent = active.message;
    if (active.link_url) {
      announcementLinkEl.href = active.link_url;
      announcementLinkEl.textContent = isLive ? "Ver LIVE ahora" : "Más información";
      announcementLinkEl.hidden = false;
    } else {
      announcementLinkEl.hidden = true;
    }
    announcementBarEl.hidden = false;
  };

  // --- Catalog ---
  const renderCategories = () => {
    const categories = ["Todas", ...new Set(products.map((p) => (p.category || "").trim()).filter(Boolean))];
    categoryFiltersEl.innerHTML = "";
    categories.forEach((category) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-btn";
      btn.setAttribute("aria-pressed", String(category === activeCategory));
      btn.textContent = category;
      btn.addEventListener("click", () => {
        activeCategory = category;
        renderCategories();
        renderProducts();
        const activeBtn = categoryFiltersEl.querySelector('[aria-pressed="true"]');
        activeBtn?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      });
      categoryFiltersEl.appendChild(btn);
    });
  };

  const renderProducts = () => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      const cat = (p.category || "").trim();
      const matchesCategory = activeCategory === "Todas" || cat === activeCategory;
      const matchesSearch =
        !query ||
        p.name.toLowerCase().includes(query) ||
        (p.description || "").toLowerCase().includes(query) ||
        cat.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });

    productGridEl.innerHTML = "";
    catalogStatusEl.textContent = `Mostrando ${filtered.length} productos.`;

    if (filtered.length === 0) {
      productGridEl.innerHTML = `<p class="cart-empty">No se encontraron productos con esos filtros.</p>`;
      return;
    }

    filtered.forEach((product) => {
      const available = getAvailableStock(product);
      const stockInfo = getStockInfo(available);
      const hasOffer = product.offer_price && product.offer_price < product.price;
      const badgeText = hasOffer ? "Oferta" : product.badge;
      const productImages = (Array.isArray(product.images) && product.images.length ? product.images : [product.image]).map(safeUrl);
      const hasMultiple = productImages.length > 1;
      const slidesHtml = productImages
        .map((imgSrc, i) => `<button type="button" class="gallery-slide" data-idx="${i}" aria-label="Ver foto ${i + 1} de ${escapeHtml(product.name)} en grande"><img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(product.name)}" loading="lazy" /></button>`)
        .join("");
      const dotsHtml = hasMultiple
        ? `<div class="gallery-dots" aria-hidden="true">${productImages.map((_, i) => `<span class="dot${i === 0 ? " active" : ""}"></span>`).join("")}</div>`
        : "";

      const card = document.createElement("article");
      card.className = "product-card";
      card.innerHTML = `
        <div class="product-image-wrap">
          ${badgeText ? `<span class="product-badge">${escapeHtml(badgeText)}</span>` : ""}
          ${hasMultiple ? `<span class="gallery-counter">1 / ${productImages.length}</span>` : ""}
          <div class="gallery-track">${slidesHtml}</div>
          ${dotsHtml}
        </div>
        <div class="product-body">
          <span class="product-category">${escapeHtml(product.category)}</span>
          <h3 class="product-title">${escapeHtml(product.name)}</h3>
          <p class="product-desc">${escapeHtml(product.description || "")}</p>
          <div class="product-meta">
            <div class="product-price-wrap">
              <span class="product-price">${formatPrice(getEffectivePrice(product))}</span>
              ${hasOffer ? `<span class="product-price-old">${formatPrice(product.price)}</span>` : ""}
            </div>
            <span class="stock-pill ${stockInfo.className}">${stockInfo.label}</span>
          </div>
          <button type="button" class="btn btn-primary btn-full add-to-cart-btn" ${available === 0 ? "disabled" : ""}>
            ${available === 0 ? "Sin stock disponible" : "Agregar al carrito"}
          </button>
        </div>
      `;

      const track = card.querySelector(".gallery-track");
      if (hasMultiple) {
        const counter = card.querySelector(".gallery-counter");
        const dots = card.querySelectorAll(".dot");
        track.addEventListener("scroll", () => {
          const idx = Math.round(track.scrollLeft / track.clientWidth);
          counter.textContent = `${idx + 1} / ${productImages.length}`;
          dots.forEach((d, i) => d.classList.toggle("active", i === idx));
        }, { passive: true });
      }

      card.querySelectorAll(".gallery-slide").forEach((btn) => {
        btn.addEventListener("click", () => {
          openLightbox(product.name, formatPrice(getEffectivePrice(product)), productImages, Number(btn.dataset.idx));
        });
      });

      card.querySelector(".add-to-cart-btn").addEventListener("click", () => addToCart(product.id));
      productGridEl.appendChild(card);
    });
  };

  // --- Cart ---
  const addToCart = (productId) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const currentQty = cart.get(productId) || 0;
    if (currentQty >= product.stock) return;

    cart.set(productId, currentQty + 1);
    renderProducts();
    renderCart();
    catalogStatusEl.textContent = `${product.name} agregado al carrito.`;
    cartCountEl.classList.remove("bump");
    void cartCountEl.offsetWidth;
    cartCountEl.classList.add("bump");
  };

  const updateCartQty = (productId, delta) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const nextQty = (cart.get(productId) || 0) + delta;
    if (nextQty <= 0) cart.delete(productId);
    else if (nextQty <= product.stock) cart.set(productId, nextQty);
    renderProducts();
    renderCart();
  };

  const renderCart = () => {
    let totalItems = 0;
    let totalAmount = 0;
    cartItemsEl.innerHTML = "";

    cart.forEach((qty, productId) => {
      const product = products.find((p) => p.id === productId);
      if (!product) return;
      const unitPrice = getEffectivePrice(product);
      totalItems += qty;
      totalAmount += unitPrice * qty;

      const itemEl = document.createElement("div");
      itemEl.className = "cart-item";
      itemEl.innerHTML = `
        <div class="cart-item-info">
          <h3>${escapeHtml(product.name)}</h3>
          <p>${formatPrice(unitPrice)} c/u • Máx: ${Number(product.stock)}</p>
        </div>
        <div class="cart-item-controls">
          <button type="button" class="qty-btn" aria-label="Disminuir cantidad de ${escapeHtml(product.name)}">-</button>
          <span aria-label="Cantidad">${qty}</span>
          <button type="button" class="qty-btn" aria-label="Aumentar cantidad de ${escapeHtml(product.name)}" ${qty >= product.stock ? "disabled" : ""}>+</button>
        </div>
      `;

      const [minusBtn, plusBtn] = itemEl.querySelectorAll(".qty-btn");
      minusBtn.addEventListener("click", () => updateCartQty(productId, -1));
      plusBtn.addEventListener("click", () => updateCartQty(productId, 1));
      cartItemsEl.appendChild(itemEl);
    });

    if (totalItems === 0) {
      cartItemsEl.innerHTML = `<p class="cart-empty">Tu carrito está vacío. Agrega productos del catálogo para comenzar.</p>`;
    }
    cartCountEl.textContent = String(totalItems);
    cartTotalEl.textContent = formatPrice(totalAmount);
    checkoutBtn.disabled = totalItems === 0;
  };

  const toggleCart = (open) => {
    cartDrawerEl.hidden = !open;
    cartBackdropEl.hidden = !open;
    openCartBtn.setAttribute("aria-expanded", String(open));
    if (open) closeCartBtn.focus();
    else openCartBtn.focus();
  };

  const sendWhatsAppOrder = async () => {
    if (cart.size === 0) return;

    const customerName = currentUser?.user_metadata?.full_name || "";
    const lines = [
      customerName ? `Hola, soy ${customerName}. Me gustaría realizar el siguiente pedido:` : "Hola, me gustaría realizar el siguiente pedido:"
    ];
    const itemsPayload = [];
    const imageUrls = [];
    let total = 0;

    cart.forEach((qty, productId) => {
      const product = products.find((p) => p.id === productId);
      if (!product) return;
      const unitPrice = getEffectivePrice(product);
      const subtotal = unitPrice * qty;
      total += subtotal;
      const productImg = (Array.isArray(product.images) && product.images.length ? product.images[0] : product.image);
      const absoluteImgUrl = new URL(safeUrl(productImg), window.location.origin).href;
      imageUrls.push({ url: absoluteImgUrl, name: product.name });
      lines.push(`• ${qty}x ${product.name} (${formatPrice(subtotal)})\n  Foto: ${absoluteImgUrl}`);
      itemsPayload.push({ id: product.id, name: product.name, qty, unit_price: unitPrice });
    });

    lines.push(`\nTotal estimado: ${formatPrice(total)}`);
    lines.push(`Método de pago preferido: ${paymentMethodEl.value}`);
    const orderText = lines.join("\n");

    if (sb && currentUser) {
      await sb.from("orders").insert({
        user_id: currentUser.id,
        customer_name: customerName || currentUser.email,
        customer_email: currentUser.email,
        items: itemsPayload,
        total,
        payment_method: paymentMethodEl.value
      });
    }

    // En celulares compatibles, intenta compartir las fotos reales adjuntas junto al texto
    if (navigator.share && navigator.canShare) {
      try {
        const files = (await Promise.all(
          imageUrls.map(async (item, idx) => {
            const res = await fetch(item.url);
            if (!res.ok) return null;
            const blob = await res.blob();
            const ext = blob.type.split("/")[1] || "jpg";
            return new File([blob], `producto-${idx + 1}.${ext}`, { type: blob.type || "image/jpeg" });
          })
        )).filter(Boolean);

        if (files.length && navigator.canShare({ files, text: orderText })) {
          await navigator.share({ files, text: orderText, title: "Pedido Naibi Baby" });
          return;
        }
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }

    const url = `https://wa.me/${SELLER_WHATSAPP}?text=${encodeURIComponent(orderText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // --- User Orders ---
  const loadUserOrders = async () => {
    if (!sb || !currentUser) return;
    ordersListEl.innerHTML = `<p>Cargando pedidos...</p>`;
    const { data, error } = await sb.from("orders").select("*").order("created_at", { ascending: false });
    if (error || !data?.length) {
      ordersListEl.innerHTML = `<p class="cart-empty">Aún no tienes pedidos registrados con esta cuenta.</p>`;
      return;
    }
    ordersListEl.innerHTML = data
      .map((o) => {
        const date = new Date(o.created_at).toLocaleDateString("es-HN");
        const summary = (o.items || []).map((i) => `${Number(i.qty)}x ${escapeHtml(i.name)}`).join(", ");
        return `<div class="admin-row"><div><strong>${escapeHtml(date)} — ${formatPrice(o.total)}</strong><p>${summary} (${escapeHtml(o.payment_method)})</p></div></div>`;
      })
      .join("");
  };

  // --- Admin Panel ---
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.adminTab;
      document.querySelectorAll("[data-admin-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      document.querySelectorAll(".admin-tab-panel").forEach((p) => {
        p.hidden = p.id !== `admin-tab-${target}`;
      });
    });
  });

  const renderImageManager = () => {
    if (!adminImageManagerEl || !adminImageListEl) return;
    adminImageManagerEl.hidden = !editingProductId;
    adminImageListEl.innerHTML = editingImages
      .map((src, i) => `
        <div class="image-thumb">
          <img src="${escapeHtml(safeUrl(src))}" alt="Foto ${i + 1} del producto" />
          ${i === 0 ? '<span class="image-thumb-cover">Portada</span>' : `<button type="button" class="image-thumb-cover-btn" data-cover-image="${i}" aria-label="Hacer portada la foto ${i + 1}">Portada</button>`}
          <button type="button" class="image-thumb-remove" data-remove-image="${i}" aria-label="Eliminar foto ${i + 1}">✕</button>
        </div>
      `)
      .join("") || '<p class="cart-empty">Este producto no tiene fotos. Agrega al menos una.</p>';

    adminImageListEl.querySelectorAll("[data-remove-image]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingImages.splice(Number(btn.dataset.removeImage), 1);
        renderImageManager();
      });
    });
    adminImageListEl.querySelectorAll("[data-cover-image]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [img] = editingImages.splice(Number(btn.dataset.coverImage), 1);
        editingImages.unshift(img);
        renderImageManager();
      });
    });
  };

  const resetProductForm = () => {
    editingProductId = null;
    editingImages = [];
    renderImageManager();
    adminProductForm?.reset();
    if (adminProductFormTitle) adminProductFormTitle.textContent = "Agregar nuevo producto";
    if (adminProductSubmitBtn) adminProductSubmitBtn.textContent = "Guardar producto";
    if (adminCancelEditBtn) adminCancelEditBtn.hidden = true;
  };

  adminCancelEditBtn?.addEventListener("click", resetProductForm);

  const renderAdminLists = () => {
    adminProductsListEl.innerHTML = products
      .map((p) => `
        <div class="admin-row">
          <div><strong>${escapeHtml(p.name)}</strong><br /><small>${escapeHtml(p.category)} · ${formatPrice(p.price)} · Stock: ${Number(p.stock)}</small></div>
          <div class="admin-row-actions">
            <button type="button" class="btn-auth" data-edit-product="${escapeHtml(p.id)}">Editar</button>
            <button type="button" class="btn-auth" data-delete-product="${escapeHtml(p.id)}">Eliminar</button>
          </div>
        </div>
      `)
      .join("");

    adminProductsListEl.querySelectorAll("[data-edit-product]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = products.find((item) => String(item.id) === btn.dataset.editProduct);
        if (!p || !adminProductForm) return;
        editingProductId = p.id;
        adminProductForm.elements.name.value = p.name || "";
        adminProductForm.elements.category.value = p.category || "";
        adminProductForm.elements.price.value = p.price ?? "";
        adminProductForm.elements.offer_price.value = p.offer_price ?? "";
        adminProductForm.elements.stock.value = p.stock ?? 0;
        adminProductForm.elements.badge.value = p.badge || "";
        adminProductForm.elements.description.value = p.description || "";
        const imgs = Array.isArray(p.images) && p.images.length ? p.images : (p.image ? [p.image] : []);
        editingImages = [...imgs];
        adminProductForm.elements.image_url.value = "";
        adminProductForm.elements.image_file.value = "";
        renderImageManager();
        if (adminProductFormTitle) adminProductFormTitle.textContent = `Editando: ${p.name}`;
        if (adminProductSubmitBtn) adminProductSubmitBtn.textContent = "Guardar cambios";
        if (adminCancelEditBtn) adminCancelEditBtn.hidden = false;
        adminProductForm.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    adminProductsListEl.querySelectorAll("[data-delete-product]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!sb || !isAdmin()) return;
        const { data, error } = await sb.from("products").delete().eq("id", btn.dataset.deleteProduct).select();
        if (error || !data?.length) return showAdminFeedback("No se pudo eliminar el producto.");
        showAdminFeedback("Producto eliminado.");
        await loadData();
        renderAdminLists();
      });
    });

    adminOffersListEl.innerHTML = products
      .map((p) => `
        <div class="admin-row">
          <div><strong>${escapeHtml(p.name)}</strong><br /><small>Normal: ${formatPrice(p.price)} ${p.offer_price ? `· Oferta: ${formatPrice(p.offer_price)}` : ""}</small></div>
          <div class="admin-row-actions">
            <input type="number" min="1" placeholder="Oferta L" value="${p.offer_price ? Number(p.offer_price) : ""}" data-offer-input="${escapeHtml(p.id)}" class="offer-input" />
            <button type="button" class="btn-auth" data-save-offer="${escapeHtml(p.id)}">Aplicar</button>
          </div>
        </div>
      `)
      .join("");

    adminOffersListEl.querySelectorAll("[data-save-offer]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!sb || !isAdmin()) return;
        const id = btn.dataset.saveOffer;
        const val = adminOffersListEl.querySelector(`[data-offer-input="${id}"]`).value;
        const offerPrice = val ? Number(val) : null;
        const { error } = await sb.from("products").update({ offer_price: offerPrice }).eq("id", id);
        if (error) return showAdminFeedback("Error al actualizar oferta.");
        showAdminFeedback(offerPrice ? "Oferta guardada." : "Oferta removida.");
        await loadData();
        renderAdminLists();
      });
    });

    adminNoticesListEl.innerHTML = announcements.length
      ? announcements
          .map((a) => `
            <div class="admin-row">
              <div><strong>[${escapeHtml(a.type).toUpperCase()}]</strong> ${escapeHtml(a.message)} <small>(${a.active ? "Activo" : "Oculto"})</small></div>
              <div class="admin-row-actions">
                <button type="button" class="btn-auth" data-toggle-notice="${escapeHtml(a.id)}" data-active="${Boolean(a.active)}">${a.active ? "Ocultar" : "Activar"}</button>
                <button type="button" class="btn-auth" data-delete-notice="${escapeHtml(a.id)}">Eliminar</button>
              </div>
            </div>
          `)
          .join("")
      : `<p class="cart-empty">No hay avisos publicados.</p>`;

    adminNoticesListEl.querySelectorAll("[data-toggle-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!sb || !isAdmin()) return;
        const nextActive = btn.dataset.active !== "true";
        await sb.from("announcements").update({ active: nextActive }).eq("id", btn.dataset.toggleNotice);
        await loadData();
        renderAdminLists();
      });
    });

    adminNoticesListEl.querySelectorAll("[data-delete-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!sb || !isAdmin()) return;
        await sb.from("announcements").delete().eq("id", btn.dataset.deleteNotice);
        await loadData();
        renderAdminLists();
      });
    });
  };

  adminProductForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!sb || !isAdmin()) return;
    const fd = new FormData(adminProductForm);
    const imagesList = editingProductId ? [...editingImages] : [];

    const files = adminProductForm.querySelector('input[name="image_file"]')?.files || [];
    for (const file of files) {
      if (file.size <= 0) continue;
      const filePath = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error: uploadErr } = await sb.storage.from("product-images").upload(filePath, file);
      if (uploadErr) return showAdminFeedback("Error al subir una de las imágenes.");
      imagesList.push(sb.storage.from("product-images").getPublicUrl(filePath).data.publicUrl);
    }

    const rawUrls = (fd.get("image_url") || "").toString();
    rawUrls.split(/[\s,]+/).map((u) => u.trim()).filter(Boolean).forEach((u) => {
      if (/^(https?:\/\/|assets\/)/i.test(u)) imagesList.push(u);
    });

    if (imagesList.length === 0) return showAdminFeedback("Sube al menos una foto o pega un enlace válido.");

    const payload = {
      name: fd.get("name"),
      category: fd.get("category"),
      price: Number(fd.get("price")),
      offer_price: fd.get("offer_price") ? Number(fd.get("offer_price")) : null,
      stock: Number(fd.get("stock")),
      badge: fd.get("badge") || "",
      description: fd.get("description") || "",
      image: imagesList[0],
      images: imagesList
    };

    const { error } = editingProductId
      ? await sb.from("products").update(payload).eq("id", editingProductId)
      : await sb.from("products").insert(payload);

    if (error) return showAdminFeedback("Error al guardar producto.");
    const wasEditing = Boolean(editingProductId);
    resetProductForm();
    showAdminFeedback(wasEditing ? `Producto actualizado (${imagesList.length} foto(s)).` : `Producto agregado con ${imagesList.length} foto(s).`);
    await loadData();
    renderAdminLists();
  });

  adminNoticeForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!sb || !isAdmin()) return;
    const fd = new FormData(adminNoticeForm);
    const { error } = await sb.from("announcements").insert({
      type: fd.get("type"),
      message: fd.get("message"),
      link_url: fd.get("link_url") || "",
      active: true
    });
    if (error) return showAdminFeedback("Error al publicar aviso.");
    adminNoticeForm.reset();
    showAdminFeedback("Aviso publicado.");
    await loadData();
    renderAdminLists();
  });

  // --- Data & Events ---
  const loadData = async () => {
    let loadedFromSupabase = false;
    if (sb) {
      const [prodRes, annRes] = await Promise.all([
        sb.from("products").select("*").order("created_at", { ascending: false }),
        sb.from("announcements").select("*").order("created_at", { ascending: false })
      ]);
      if (!prodRes.error) {
        products = prodRes.data || [];
        loadedFromSupabase = true;
      }
      if (!annRes.error && annRes.data) announcements = annRes.data;
    }

    if (!loadedFromSupabase) {
      const response = await fetch("data/products.json");
      if (response.ok) products = await response.json();
    }

    renderAnnouncementBar();
    renderCategories();
    renderProducts();
    renderCart();
  };

  openCartBtn.addEventListener("click", () => toggleCart(true));
  closeCartBtn.addEventListener("click", () => toggleCart(false));
  cartBackdropEl.addEventListener("click", () => toggleCart(false));
  checkoutBtn.addEventListener("click", sendWhatsAppOrder);
  searchInputEl.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderProducts();
  });

  document.addEventListener("keydown", (e) => {
    if (!lbEl.hidden) {
      if (e.key === "Escape") return closeLightbox();
      if (e.key === "ArrowLeft") return stepLightbox(-1);
      if (e.key === "ArrowRight") return stepLightbox(1);
    }
    if (e.key === "Escape") {
      if (!cartDrawerEl.hidden) toggleCart(false);
      closeModal("orders-modal");
      closeModal("admin-modal");
    }
  });

  // --- Lightbox Vista Previa Grande ---
  const lbEl = document.getElementById("product-lightbox");
  const lbImg = document.getElementById("lb-img");
  const lbName = document.getElementById("lb-name");
  const lbPrice = document.getElementById("lb-price");
  const lbCount = document.getElementById("lb-count");
  const lbPrev = document.getElementById("lb-prev");
  const lbNext = document.getElementById("lb-next");
  const lbClose = document.getElementById("lb-close");
  const lbStage = document.getElementById("lb-stage");
  let lbImages = [];
  let lbIdx = 0;
  let lbTouchX = 0;

  const updateLightbox = () => {
    lbImg.src = lbImages[lbIdx];
    lbImg.alt = lbName.textContent;
    lbCount.textContent = lbImages.length > 1 ? `${lbIdx + 1} / ${lbImages.length}` : "";
    lbPrev.hidden = lbImages.length <= 1;
    lbNext.hidden = lbImages.length <= 1;
  };

  const openLightbox = (name, price, imgs, startIdx) => {
    lbImages = imgs;
    lbIdx = startIdx;
    lbName.textContent = name;
    lbPrice.textContent = price;
    updateLightbox();
    lbEl.hidden = false;
    lbClose.focus();
  };

  const closeLightbox = () => { lbEl.hidden = true; };
  const stepLightbox = (delta) => {
    if (lbImages.length <= 1) return;
    lbIdx = (lbIdx + delta + lbImages.length) % lbImages.length;
    updateLightbox();
  };

  lbPrev?.addEventListener("click", () => stepLightbox(-1));
  lbNext?.addEventListener("click", () => stepLightbox(1));
  lbClose?.addEventListener("click", closeLightbox);
  lbEl?.addEventListener("click", (e) => { if (e.target === lbEl) closeLightbox(); });
  lbStage?.addEventListener("touchstart", (e) => { lbTouchX = e.changedTouches[0].clientX; }, { passive: true });
  lbStage?.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - lbTouchX;
    if (Math.abs(dx) > 40) stepLightbox(dx < 0 ? 1 : -1);
  }, { passive: true });

  const medallionBtn = document.getElementById("logo-medallion");
  const heroBubble = document.getElementById("hero-bubble");
  medallionBtn?.addEventListener("click", () => { heroBubble.hidden = !heroBubble.hidden; });

  const heroSection = document.querySelector(".hero");
  const clouds = document.querySelectorAll(".hero-cloud");
  if (heroSection && clouds.length && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    heroSection.addEventListener("mousemove", (e) => {
      const rect = heroSection.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      clouds.forEach((cloud) => {
        const speed = Number(cloud.dataset.speed) || 12;
        cloud.style.transform = `translate3d(${nx * speed}px, ${ny * speed}px, 0)`;
      });
    });
  }

  const init = async () => {
    const introLoader = document.getElementById("intro-loader");
    const introImg = document.getElementById("intro-lamb-anim");
    const skipIntroBtn = document.getElementById("skip-intro-btn");
    if (introLoader && introImg) {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let introTimer = null;
      const closeIntro = () => {
        clearTimeout(introTimer);
        introLoader.classList.add("is-opening");
        setTimeout(() => { introLoader.hidden = true; }, reducedMotion ? 50 : 820);
      };
      if (reducedMotion) {
        introImg.src = "assets/naibi-logo.jpg";
        introTimer = setTimeout(closeIntro, 600);
      } else {
        introTimer = setTimeout(closeIntro, 2650);
      }
      skipIntroBtn?.addEventListener("click", closeIntro);
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !introLoader.hidden) closeIntro();
      });
    }

    if (sb) {
      const { data } = await sb.auth.getSession();
      currentUser = data.session?.user || null;
      sb.auth.onAuthStateChange((_event, session) => {
        currentUser = session?.user || null;
        renderAuthControls();
      });
    }
    renderAuthControls();
    await loadData();
  };

  init();
})();
