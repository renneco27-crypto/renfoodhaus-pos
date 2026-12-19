/**
 * RenFOODHaus — Shared Frontend State, Motion, Glassmorphic Toasts,
 * Comms Dispatch Inbox, Sign-Out & Responsive Dashboard Layer.
 */
(function (global) {
  const STORAGE_KEY = 'renfoodhaus_pos_state_v2';

  const DEFAULT_STATE = {
    session: {
      signedIn: true,
      staffId: '123456',
      name: 'Lawrence Cortes',
      role: 'Chief Executive Officer',
      terminal: 'TERMINAL 04',
      avatar: 'assets/avatar-lawrence.jpg'
    },
    salesTotal: 0,
    salesDeltaPct: 'No sales yet',
    tablesOccupied: 0,
    tablesTotal: 24,
    priorityQueue: [],
    kitchenOrders: [],
    cart: [],
    lastAlert: null
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      return Object.assign(structuredClone(DEFAULT_STATE), JSON.parse(raw));
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
    return state;
  }

  function resetState() {
    localStorage.removeItem(STORAGE_KEY);
    return structuredClone(DEFAULT_STATE);
  }

  function formatPHTTime(dateObj) {
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Manila',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }).format(dateObj || new Date());
    } catch {
      const d = new Date(Date.now() + 8 * 3600 * 1000);
      const h = d.getUTCHours();
      const m = String(d.getUTCMinutes()).padStart(2, '0');
      const ampm = h >= 12 ? 'PM' : 'AM';
      return `${h % 12 || 12}:${m} ${ampm}`;
    }
  }

  /* ==================== FRAMER MOTION LOADER ==================== */
  let motionModPromise = null;
  function loadMotion() {
    if (motionModPromise) return motionModPromise;
    motionModPromise = import('/assets/motion.js')
      .then((m) => {
        global.RenMotion = m;
        return m;
      })
      .catch(() => null);
    return motionModPromise;
  }

  function animateElements(selectorOrEls, opts = {}) {
    const els = typeof selectorOrEls === 'string'
      ? Array.from(document.querySelectorAll(selectorOrEls))
      : Array.from(selectorOrEls || []);
    if (!els.length) return;
    loadMotion().then((m) => {
      if (m && typeof m.animate === 'function') {
        try {
          m.animate(
            els,
            opts.keyframes || { opacity: [0, 1], y: [14, 0], scale: [0.985, 1] },
            {
              duration: opts.duration || 0.36,
              delay: m.stagger ? m.stagger(opts.stagger || 0.045) : 0,
              easing: opts.easing || [0.22, 1, 0.36, 1]
            }
          );
          return;
        } catch {
          // fallback below
        }
      }
      els.forEach((el, idx) => {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(12px) scale(0.985)' },
            { opacity: 1, transform: 'translateY(0) scale(1)' }
          ],
          {
            duration: 320,
            delay: idx * 40,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'both'
          }
        );
      });
    });
  }

  /* ==================== CRISP LIQUID GLASSMORPHIC TOASTS (TOP-RIGHT, NO CIRCLE DOT) ==================== */
  function showToast(message, tone = 'dark', detail = '') {
    try {
      if (window.self !== window.top && window.top && window.top.RenFoodState && window.top.RenFoodState.toast) {
        return window.top.RenFoodState.toast(message, tone, detail);
      }
    } catch (_) {}
    let host = document.getElementById('rfh-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rfh-toast-host';
      Object.assign(host.style, {
        position: 'fixed',
        top: '62px',
        right: '18px',
        zIndex: '10050',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: '8px',
        pointerEvents: 'none',
        maxWidth: 'min(360px, calc(100vw - 32px))'
      });
      document.body.appendChild(host);
    }

    const toast = document.createElement('div');
    Object.assign(toast.style, {
      position: 'relative',
      overflow: 'hidden',
      pointerEvents: 'auto',
      padding: '11px 16px',
      borderRadius: '12px',
      background: 'rgba(18, 18, 22, 0.68)',
      backdropFilter: 'blur(2px)',
      WebkitBackdropFilter: 'blur(2px)',
      border: '1px solid rgba(255, 255, 255, 0.24)',
      boxShadow: '0 10px 26px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
      color: '#FFFFFF',
      fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      fontSize: '13px',
      lineHeight: '1.36',
      maxWidth: '100%',
      opacity: '0',
      transform: 'translateX(24px) scale(0.97)'
    });

    toast.innerHTML = `
      <div style="font-weight:700; letter-spacing:-0.01em; color:#FFFFFF; text-shadow:0 1px 2px rgba(0,0,0,0.28);">${escapeHtml(message)}</div>
      ${detail ? `<div style="margin-top:3px; font-size:11.5px; color:rgba(255,255,255,0.88); font-weight:500;">${escapeHtml(detail)}</div>` : ''}
    `;

    host.appendChild(toast);

    const enterAnim = toast.animate(
      [
        { opacity: 0, transform: 'translateX(24px) scale(0.97)' },
        { opacity: 1, transform: 'translateX(0) scale(1)' }
      ],
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );

    const ttl = detail ? 4000 : 2800;
    setTimeout(() => {
      enterAnim.cancel();
      const exitAnim = toast.animate(
        [
          { opacity: 1, transform: 'translateX(0) scale(1)' },
          { opacity: 0, transform: 'translateX(18px) scale(0.97)' }
        ],
        { duration: 200, easing: 'ease-in', fill: 'forwards' }
      );
      exitAnim.onfinish = () => toast.remove();
    }, ttl);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ==================== FOLDER NAV CRADLE ==================== */
  function initFolderNav() {
    const shell = document.querySelector('.top-nav-shell');
    if (!shell) return;
    let activeTab = shell.querySelector('.nav-tab.active');
    if (!activeTab) return;

    const isChildFrame = (() => {
      try { return window.self !== window.top; } catch { return true; }
    })();
    if (isChildFrame) {
      document.documentElement.classList.add('rfh-in-shell');
      return;
    }

    shell.style.position = 'sticky';
    shell.style.top = '10px';
    shell.style.zIndex = '45';
    shell.style.background = 'transparent';
    shell.style.border = 'none';
    shell.style.clipPath = 'none';
    shell.style.overflow = 'visible';
    shell.style.paddingLeft = '22px';
    shell.style.paddingRight = '22px';
    shell.style.filter = 'drop-shadow(0 6px 14px rgba(24, 24, 21, 0.08))';

    let svg = shell.querySelector('.rfh-nav-cradle');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'rfh-nav-cradle');
      Object.assign(svg.style, {
        position: 'absolute',
        left: '0',
        top: '-8px',
        width: '100%',
        height: 'calc(100% + 16px)',
        pointerEvents: 'none',
        zIndex: '0',
        overflow: 'visible'
      });
      shell.insertBefore(svg, shell.firstChild);
    }

    shell.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.style.position = 'relative';
      tab.style.zIndex = tab.classList.contains('active') ? '3' : '2';
    });

    function drawOutlineRange(customLeft, customRight) {
      if (window.innerWidth <= 900) {
        svg.innerHTML = '';
        return;
      }
      const sRect = shell.getBoundingClientRect();
      const aRect = activeTab.getBoundingClientRect();
      if (sRect.width < 10) return;

      const W = sRect.width;
      const H = sRect.height;
      const padY = 8;
      const r = 8;
      const step = 6;
      const ch = 6;
      const rawL = customLeft !== undefined ? customLeft : (aRect.left - sRect.left);
      const rawR = customRight !== undefined ? customRight : (aRect.right - sRect.left);
      const ax1 = Math.max(r + ch + 2, rawL - 4);
      const ax2 = Math.min(W - r - ch - 2, rawR + 4);

      const yTop = padY;
      const yBtm = padY + H;
      const yHi = yTop - step;
      const yLo = yBtm + step;

      const d = [
        `M ${r},${yTop}`,
        `L ${ax1 - ch},${yTop}`,
        `L ${ax1},${yHi}`,
        `L ${ax2},${yHi}`,
        `L ${ax2 + ch},${yTop}`,
        `L ${W - r},${yTop}`,
        `Q ${W},${yTop} ${W},${yTop + r}`,
        `L ${W},${yBtm - r}`,
        `Q ${W},${yBtm} ${W - r},${yBtm}`,
        `L ${ax2 + ch},${yBtm}`,
        `L ${ax2},${yLo}`,
        `L ${ax1},${yLo}`,
        `L ${ax1 - ch},${yBtm}`,
        `L ${r},${yBtm}`,
        `Q 0,${yBtm} 0,${yBtm - r}`,
        `L 0,${yTop + r}`,
        `Q 0,${yTop} ${r},${yTop}`,
        'Z'
      ].join(' ');

      svg.setAttribute('viewBox', `0 0 ${W} ${H + padY * 2}`);
      svg.innerHTML = `<path d="${d}" fill="rgba(255,255,255,0.96)" stroke="#CFC9BF" stroke-width="1.5" stroke-linejoin="round" />`;
    }

    function drawOutline() { drawOutlineRange(); }

    // Create reusable liquid-bubble pill (EXACT same chamfered crimson shape as .nav-tab.active)
    let liquidPill = shell.querySelector('.rfh-liquid-pill');
    if (!liquidPill) {
      liquidPill = document.createElement('div');
      liquidPill.className = 'rfh-liquid-pill';
      Object.assign(liquidPill.style, {
        position: 'absolute',
        top: '50%',
        height: '46px',
        transform: 'translateY(-50%)',
        background: '#E53545',
        borderRadius: '7px 7px 0 7px',
        clipPath: 'polygon(0 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%)',
        boxShadow: '0 6px 14px rgba(229, 53, 69, 0.28)',
        pointerEvents: 'none',
        zIndex: '1',
        display: 'none',
        willChange: 'left, width'
      });
      shell.insertBefore(liquidPill, svg.nextSibling);
    }

    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
    function easeOutBack(t) {
      const c1 = 1.15;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    let animRaf = 0;
    function animateLiquidStretch(fromL, fromR, toL, toR, durationMs, onDone) {
      if (animRaf) cancelAnimationFrame(animRaf);
      const movingRight = toL >= fromL;
      liquidPill.style.display = 'block';
      const start = performance.now();
      function tick(now) {
        const p = Math.min(1, (now - start) / durationMs);
        const leadP = easeOutCubic(Math.min(1, p * 1.38));
        const trailP = easeOutBack(Math.max(0, (p - 0.14) / 0.86));
        const curL = movingRight
          ? fromL + (toL - fromL) * trailP
          : fromL + (toL - fromL) * leadP;
        const curR = movingRight
          ? fromR + (toR - fromR) * leadP
          : fromR + (toR - fromR) * trailP;
        liquidPill.style.left = `${Math.max(0, curL)}px`;
        liquidPill.style.width = `${Math.max(24, curR - curL)}px`;
        drawOutlineRange(curL, curR);
        if (p < 1) {
          animRaf = requestAnimationFrame(tick);
        } else {
          animRaf = 0;
          drawOutlineRange();
          if (onDone) onDone();
        }
      }
      animRaf = requestAnimationFrame(tick);
    }

    // ================= IN-MEMORY LAZY-LOADED TAB CACHE (ZERO REDIRECT, SILKY LIQUID BUBBLE) =================
    const homeHref = window.location.pathname;
    const frameCache = new Map(); // normalizedHref -> iframe
    let hostPinnedRect = null;

    function normalizeHref(href) {
      try { return new URL(href, window.location.origin).pathname; } catch { return href; }
    }

    function ensureTabFrame(href) {
      const key = normalizeHref(href);
      if (key === homeHref || !isServerMode()) return null;
      if (frameCache.has(key)) return frameCache.get(key);
      const iframe = document.createElement('iframe');
      iframe.className = 'rfh-spa-frame';
      iframe.setAttribute('data-rfh-tab', key);
      iframe.src = key;
      document.body.appendChild(iframe);
      frameCache.set(key, iframe);
      return iframe;
    }

    let navPlaceholder = null;
    let statusPlaceholder = null;
    const statusEl = document.getElementById('top-status-bar');
    function pinHostNavForSpa() {
      if (document.documentElement.classList.contains('rfh-spa-active')) return;
      const r = shell.getBoundingClientRect();
      hostPinnedRect = r;
      // Leave an exact-height placeholder inside .workspace and reparent shell & status bar onto <body>
      // so they completely escape .workspace's z-index: 3 stacking context and stay above iframes!
      if (!navPlaceholder) {
        navPlaceholder = document.createElement('div');
        navPlaceholder.id = 'rfh-nav-placeholder';
        navPlaceholder.setAttribute('aria-hidden', 'true');
      }
      const cs = window.getComputedStyle(shell);
      navPlaceholder.style.width = `${r.width}px`;
      navPlaceholder.style.height = `${r.height}px`;
      navPlaceholder.style.marginTop = cs.marginTop;
      navPlaceholder.style.marginBottom = cs.marginBottom;
      navPlaceholder.style.marginLeft = cs.marginLeft;
      navPlaceholder.style.marginRight = cs.marginRight;
      navPlaceholder.style.flexShrink = '0';
      navPlaceholder.style.visibility = 'hidden';
      if (shell.parentNode && shell.parentNode !== document.body) {
        shell.parentNode.insertBefore(navPlaceholder, shell);
        document.body.appendChild(shell);
      }
      if (statusEl && statusEl.parentNode && statusEl.parentNode !== document.body) {
        if (!statusPlaceholder) {
          statusPlaceholder = document.createElement('div');
          statusPlaceholder.id = 'rfh-status-placeholder';
          statusPlaceholder.setAttribute('aria-hidden', 'true');
          statusPlaceholder.style.height = `${statusEl.getBoundingClientRect().height || 18}px`;
          statusPlaceholder.style.visibility = 'hidden';
        }
        statusEl.parentNode.insertBefore(statusPlaceholder, statusEl);
        document.body.appendChild(statusEl);
      }
      document.documentElement.classList.add('rfh-spa-active');
      shell.style.position = 'fixed';
      shell.style.zIndex = '9500';
      shell.style.top = `${r.top}px`;
      shell.style.left = `${r.left}px`;
      shell.style.width = `${r.width}px`;
      shell.style.margin = '0';
      drawOutline();
    }

    function unpinHostNav() {
      if (!document.documentElement.classList.contains('rfh-spa-active')) return;
      document.documentElement.classList.remove('rfh-spa-active');
      if (navPlaceholder && navPlaceholder.parentNode) {
        navPlaceholder.parentNode.insertBefore(shell, navPlaceholder);
        navPlaceholder.remove();
      }
      if (statusEl && statusPlaceholder && statusPlaceholder.parentNode) {
        statusPlaceholder.parentNode.insertBefore(statusEl, statusPlaceholder);
        statusPlaceholder.remove();
      }
      shell.style.position = 'sticky';
      shell.style.zIndex = '45';
      shell.style.top = '10px';
      shell.style.left = '';
      shell.style.width = '';
      shell.style.margin = '';
      hostPinnedRect = null;
      drawOutline();
    }

    function switchTabInMemory(targetTab, pushHistory = true) {
      const href = targetTab.getAttribute('href');
      if (!href || targetTab === activeTab) return;
      const key = normalizeHref(href);
      const prevTab = activeTab;

      const sRect = shell.getBoundingClientRect();
      const fromRect = prevTab.getBoundingClientRect();
      const toRect = targetTab.getBoundingClientRect();
      const fromL = fromRect.left - sRect.left;
      const fromR = fromRect.right - sRect.left;
      const toL = toRect.left - sRect.left;
      const toR = toRect.right - sRect.left;

      // Pin host navbar BEFORE showing iframe so it never jumps a single pixel
      if (key !== homeHref) {
        pinHostNavForSpa();
      }

      // Reveal target frame FIRST at instant full opacity (z-index: 9002), then hide others
      // so the host page (Shift Overview) NEVER flashes through a transparent transition gap!
      let targetFrame = null;
      if (key !== homeHref) {
        targetFrame = ensureTabFrame(key);
        if (targetFrame) {
          if (targetFrame.contentDocument && targetFrame.contentDocument.readyState === 'complete') {
            targetFrame.classList.add('is-visible');
            try {
              if (targetFrame.contentWindow) targetFrame.contentWindow.dispatchEvent(new CustomEvent('rfh:refresh'));
            } catch (_) {}
          } else {
            targetFrame.addEventListener('load', () => {
              if (normalizeHref(activeTab.getAttribute('href')) === key) {
                targetFrame.classList.add('is-visible');
                frameCache.forEach((f, k) => { if (k !== key) f.classList.remove('is-visible'); });
              }
            }, { once: true });
          }
        }
      }

      if (key === homeHref) {
        frameCache.forEach((f) => f.classList.remove('is-visible'));
        unpinHostNav();
      } else if (targetFrame && targetFrame.classList.contains('is-visible')) {
        frameCache.forEach((f, k) => {
          if (k !== key) f.classList.remove('is-visible');
        });
      }

      // Update active tab state & play FULL uninterrupted 360ms liquid-bubble stretch-and-drag
      prevTab.classList.remove('active');
      prevTab.style.zIndex = '2';
      prevTab.style.background = '';
      prevTab.style.boxShadow = '';

      activeTab = targetTab;
      activeTab.classList.add('active');
      activeTab.style.zIndex = '3';
      activeTab.style.background = 'transparent';
      activeTab.style.boxShadow = 'none';

      if (pushHistory) {
        try { history.pushState({ rfhTab: key }, '', key); } catch (_) {}
      }

      // Show top-status-bar (time • overdue • pending) ONLY on Shift Overview
      if (statusEl) {
        const isOverview = (key === '/shift-overview' || key === '/shift-overview.html' || key === '/');
        statusEl.style.display = isOverview ? '' : 'none';
      }

      // Sync document title cleanly
      const label = (targetTab.textContent || '').trim();
      if (label) document.title = `RenFOODHaus — ${label}`;
      window.dispatchEvent(new CustomEvent('rfh:tabchange'));

      animateLiquidStretch(fromL, fromR, toL, toR, 360, () => {
        activeTab.style.background = '';
        activeTab.style.boxShadow = '';
        liquidPill.style.display = 'none';
        drawOutline();
      });
    }

    shell.querySelectorAll('.nav-tab').forEach((tab) => {
      const href = tab.getAttribute('href');
      if (!href) return;
      tab.addEventListener('pointerenter', () => ensureTabFrame(href), { once: true });
      tab.addEventListener('focus', () => ensureTabFrame(href), { once: true });
      tab.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || window.innerWidth <= 900 || !isServerMode()) return;
        e.preventDefault();
        switchTabInMemory(tab, true);
      });
    });

    window.addEventListener('popstate', () => {
      const curPath = window.location.pathname;
      const match = Array.from(shell.querySelectorAll('.nav-tab')).find((t) => normalizeHref(t.getAttribute('href')) === curPath);
      if (match) switchTabInMemory(match, false);
    });

    // Lazy-load all sibling dashboard tabs into memory in background during idle time
    const scheduleIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 450));
    scheduleIdle(() => {
      shell.querySelectorAll('.nav-tab:not(.active)').forEach((tab, idx) => {
        setTimeout(() => ensureTabFrame(tab.getAttribute('href')), idx * 220);
      });
    });

    // Universal modal/popup detector: blurs host navbar, status bar & Bell whenever ANY modal is open (host or iframe)
    function hasOpenModalInDoc(doc) {
      if (!doc) return false;
      if (doc.querySelector('.modal-backdrop.open, .rfh-comms-backdrop.open')) return true;
      const po = doc.getElementById('po-modal-bg');
      if (po && po.style.display && po.style.display !== 'none') return true;
      const candidates = doc.querySelectorAll('[id*="modal"], [class*="modal-backdrop"]');
      for (const el of candidates) {
        if (el.id === 'rfh-comms-backdrop') continue;
        const win = doc.defaultView;
        if (!win) continue;
        const cs = win.getComputedStyle(el);
        if (cs.position === 'fixed' && (cs.display === 'flex' || cs.display === 'grid') && cs.visibility !== 'hidden' && cs.opacity !== '0') {
          return true;
        }
      }
      return false;
    }

    const observedDocs = new WeakSet();
    function syncModalBlurState() {
      let anyOpen = hasOpenModalInDoc(document);
      if (!anyOpen) {
        document.querySelectorAll('.rfh-spa-frame.is-visible').forEach((f) => {
          try {
            if (hasOpenModalInDoc(f.contentDocument)) anyOpen = true;
          } catch (_) {}
        });
      }
      document.documentElement.classList.toggle('rfh-modal-open', anyOpen);
      if (anyOpen) {
        const pop = document.getElementById('rfh-bell-popover');
        if (pop) pop.classList.remove('open');
      }
    }

    function observeDocForModals(doc) {
      if (!doc || !doc.body || observedDocs.has(doc)) return;
      observedDocs.add(doc);
      const mo = new MutationObserver(() => syncModalBlurState());
      mo.observe(doc.body, { attributes: true, attributeFilter: ['class', 'style'], subtree: true, childList: true });
      syncModalBlurState();
    }

    observeDocForModals(document);
    // Re-check whenever iframes finish loading so their modals are observed automatically
    const origEnsureTabFrame = ensureTabFrame;
    ensureTabFrame = function (href) {
      const f = origEnsureTabFrame(href);
      if (f && !f.dataset.rfhModalObserved) {
        f.dataset.rfhModalObserved = '1';
        f.addEventListener('load', () => {
          try { observeDocForModals(f.contentDocument); } catch (_) {}
        });
        try {
          if (f.contentDocument && f.contentDocument.readyState === 'complete') {
            observeDocForModals(f.contentDocument);
          }
        } catch (_) {}
      }
      return f;
    };
    window.addEventListener('rfh:tabchange', syncModalBlurState);

    // Show top-status-bar (time • overdue • pending) ONLY on Shift Overview
    if (statusEl) {
      const isOverviewHome = (homeHref === '/shift-overview' || homeHref === '/shift-overview.html' || homeHref === '/');
      statusEl.style.display = isOverviewHome ? '' : 'none';
    }

    drawOutline();
    window.addEventListener('resize', () => {
      if (document.documentElement.classList.contains('rfh-spa-active')) {
        unpinHostNav();
        const curKey = normalizeHref(activeTab.getAttribute('href'));
        if (curKey !== homeHref) pinHostNavForSpa();
      }
      drawOutline();
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(drawOutline);
    }
  }

  /* ==================== SHARED API HELPERS ==================== */
  function isServerMode() {
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  function formatCountdown(sec) {
    const s = Math.round(Number(sec || 0));
    const abs = Math.abs(s);
    const mm = String(Math.floor(abs / 60)).padStart(2, '0');
    const ss = String(abs % 60).padStart(2, '0');
    return s < 0 ? `+${mm}:${ss} OVERDUE` : `${mm}:${ss} left`;
  }

  async function fetchBootstrap() {
    if (!isServerMode()) return null;
    try {
      const res = await fetch('/api/bootstrap', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      updateUnreadBadge(data?.metrics?.unread_messages || 0);
      return data;
    } catch {
      return null;
    }
  }

  async function apiPostFull(url, body) {
    if (!isServerMode()) return { ok: false, status: 0, data: null, error: 'Offline mode' };
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      return {
        ok: res.ok,
        status: res.status,
        data,
        error: !res.ok ? (data?.detail || data?.message || `HTTP ${res.status}`) : null
      };
    } catch (e) {
      return { ok: false, status: 0, data: null, error: e.message || 'Network error' };
    }
  }

  async function apiPost(url, body) {
    const r = await apiPostFull(url, body);
    return r.ok ? r.data : null;
  }

  async function apiPatch(url, body) {
    if (!isServerMode()) return null;
    try {
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  function updateGlobalStatusFromLive(data) {
    if (!data || !data.metrics) return;
    const clockStr = formatPHTTime();
    const txt = `${clockStr} • ${data.metrics.overdue_count} OVERDUE • ${data.metrics.pending_count} PENDING`;
    document.querySelectorAll('.top-status-bar, #top-status-bar').forEach((el) => {
      el.textContent = txt;
    });
    updateUnreadBadge(data.metrics.unread_messages || 0);
  }

  function getGlobalStatusText() {
    return `${formatPHTTime()} • 0 OVERDUE • 0 PENDING`;
  }

  function initGlobalStatus() {
    const txt = getGlobalStatusText();
    document.querySelectorAll('.top-status-bar, #top-status-bar').forEach((el) => {
      el.textContent = txt;
    });
  }

  /* ==================== SUBTLE GLASSY VERTICAL LINES BACKGROUND + VIEW TRANSITIONS ==================== */
  function injectSharedStylesAndBackdrop() {
    if (document.getElementById('rfh-shared-styles')) return;
    const style = document.createElement('style');
    style.id = 'rfh-shared-styles';
    style.textContent = `
      @view-transition { navigation: auto; }
      ::view-transition-old(root) {
        animation: rfh-fade-out 180ms cubic-bezier(0.4, 0, 1, 1) both;
      }
      ::view-transition-new(root) {
        animation: rfh-fade-in 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }
      @keyframes rfh-fade-out {
        from { opacity: 1; transform: translateY(0); }
        to { opacity: 0; transform: translateY(-6px); }
      }
      @keyframes rfh-fade-in {
        from { opacity: 0; transform: translateY(8px); }
        to { opacity: 1; transform: translateY(0); }
      }

      /* Prevent initial flash of unhydrated content */
      .rfh-hydrating { opacity: 0 !important; }
      .rfh-hydrated { opacity: 1 !important; transition: opacity 220ms ease; }

      /* YouTube-style dark rounded skeleton shimmer for empty/secondary slots */
      @keyframes rfh-shimmer-sweep {
        0% { background-position: 200% 0; }
        100% { background-position: -200% 0; }
      }
      .rfh-skel {
        background: linear-gradient(90deg, #C9C2B8 20%, #DED9D1 50%, #C9C2B8 80%);
        background-size: 200% 100%;
        animation: rfh-shimmer-sweep 1.55s ease-in-out infinite;
        border-radius: 10px;
      }
      .rfh-skel-circle {
        border-radius: 999px;
      }
      .rfh-skel-staff-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 4px;
        border-bottom: 1px solid #EFECE6;
      }
      .rfh-skel-staff-row:last-child { border-bottom: none; }

      /* When ANY modal/popup is open (host OR cached SPA iframe), blur & dim navbar, status bar, and bell seamlessly */
      html.rfh-modal-open .top-nav-shell,
      html.rfh-modal-open #top-status-bar,
      html.rfh-modal-open .rfh-bell-fab {
        filter: blur(5px) brightness(0.62) !important;
        opacity: 0.7 !important;
        pointer-events: none !important;
        transition: filter 160ms ease, opacity 160ms ease;
      }

      /* Lock global status bar (time • overdue • pending) to exact same Shift Overview spot on ALL 5 tabs */
      @media (min-width: 901px) {
        .top-status-bar {
          position: fixed !important;
          top: 6px !important;
          right: clamp(76px, calc(3vw + 58px), 102px) !important;
          z-index: 9520 !important;
          margin: 0 !important;
          pointer-events: none;
          line-height: 1.2;
        }
      }

      /* Child iframe inside persistent SPA shell hides only duplicate nav/status/bell/toasts while preserving exact layout slot */
      html.rfh-in-shell .top-nav-shell,
      html.rfh-in-shell .top-status-bar { visibility: hidden !important; pointer-events: none !important; }
      html.rfh-in-shell .rfh-bell-fab,
      html.rfh-in-shell .rfh-bell-popover,
      html.rfh-in-shell .rfh-toast-host,
      html.rfh-in-shell .rfh-comms-backdrop { display: none !important; }

      /* Host persistent nav shell floats seamlessly above cached tab iframes */
      html.rfh-spa-active .top-nav-shell {
        position: fixed !important;
        z-index: 9500 !important;
      }
      html.rfh-spa-active .top-nav-shell .rfh-bell-fab.in-nav {
        z-index: 9510 !important;
      }
      .rfh-spa-frame {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        border: 0;
        margin: 0;
        padding: 0;
        background: #F8F5EF;
        z-index: 9000;
        opacity: 0;
        pointer-events: none;
        visibility: hidden;
      }
      .rfh-spa-frame.is-visible {
        z-index: 9002;
        opacity: 1;
        pointer-events: auto;
        visibility: visible;
      }
      .rfh-spa-frame.is-home-hidden {
        display: none;
      }

      /* Notification Bell anchored beside the sticky navbar (scrolls smoothly with it — never fixed-floating off the page) */
      .rfh-bell-fab {
        position: fixed;
        top: 12px;
        right: 16px;
        z-index: 9995;
        width: 36px;
        height: 36px;
        border-radius: 10px;
        border: none;
        background: transparent;
        color: #1E1D1B;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: none;
        transition: transform 140ms ease, opacity 140ms ease;
      }
      .rfh-bell-fab.in-nav {
        position: absolute;
        top: 50%;
        right: -46px;
        transform: translateY(-50%);
      }
      .rfh-bell-fab.in-nav:hover {
        transform: translateY(-50%) scale(1.08);
      }
      .rfh-bell-fab:hover {
        transform: scale(1.08);
        opacity: 0.78;
      }
      .rfh-bell-badge {
        position: absolute;
        top: -5px;
        right: -5px;
        min-width: 17px;
        height: 17px;
        padding: 0 4px;
        border-radius: 999px;
        background: #E53545;
        color: #FFFFFF;
        font-size: 9.5px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 2px solid #F7F4EF;
        box-shadow: 0 2px 6px rgba(229, 53, 69, 0.45);
      }
      .rfh-bell-badge.zero { display: none; }

      /* Minimal Sign Out icon tucked INSIDE the dark gray header zone on main dashboard ONLY */
      .rfh-main-signout-icon {
        position: absolute;
        left: 225px;
        bottom: 24px;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.04);
        color: rgba(255, 255, 255, 0.72);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        z-index: 5;
        transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
      }
      .rfh-main-signout-icon:hover {
        background: rgba(229, 53, 69, 0.22);
        border-color: rgba(229, 53, 69, 0.55);
        color: #FFFFFF;
      }

      /* Reserve clean space on right of top-status-bar & top-nav-shell so floating Bell never touches or overlaps them */
      .top-status-bar {
        padding-right: 48px !important;
      }
      @media (min-width: 901px) {
        .top-nav-shell {
          margin-right: 54px !important;
          max-width: calc(100% - 54px) !important;
        }
      }

      /* Clean White Notification Bell Popover (anchored under top-right Bell) */
      .rfh-bell-popover {
        position: fixed;
        top: 56px;
        right: 16px;
        z-index: 10010;
        width: min(368px, calc(100vw - 24px));
        background: #FFFFFF;
        border: 1px solid #E6E1D8;
        border-radius: 14px;
        box-shadow: 0 18px 48px rgba(24, 24, 21, 0.16), 0 4px 12px rgba(24, 24, 21, 0.06);
        color: #181815;
        font-family: 'Inter', system-ui, sans-serif;
        display: none;
        flex-direction: column;
        overflow: hidden;
      }
      .rfh-bell-popover.open {
        display: flex;
        animation: rfh-pop-in 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
      }
      @keyframes rfh-pop-in {
        from { opacity: 0; transform: translateY(-6px) scale(0.98); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .rfh-pop-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 13px 16px;
        border-bottom: 1px solid #EFECE6;
      }
      .rfh-pop-title-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .rfh-pop-title {
        font-size: 14.5px;
        font-weight: 800;
        color: #181815;
        letter-spacing: -0.01em;
      }
      .rfh-pop-unread-chip {
        padding: 2px 9px;
        border-radius: 999px;
        background: #EA580C;
        color: #FFFFFF;
        font-size: 11px;
        font-weight: 700;
      }
      .rfh-pop-unread-chip.zero {
        background: #F1EDE7;
        color: #76726D;
      }
      .rfh-pop-markall {
        background: none;
        border: none;
        color: #76726D;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .rfh-pop-markall:hover { color: #181815; }
      .rfh-pop-list {
        max-height: 360px;
        overflow-y: auto;
      }
      .rfh-pop-item {
        padding: 13px 16px;
        border-bottom: 1px solid #F1EDE7;
        background: #FFFFFF;
      }
      .rfh-pop-item.unread {
        background: #FFFBF7;
      }
      .rfh-pop-item:last-child { border-bottom: none; }
      .rfh-pop-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        font-weight: 600;
        color: #8A857E;
        margin-bottom: 4px;
      }
      .rfh-pop-subj {
        font-size: 13.5px;
        font-weight: 800;
        color: #181815;
        line-height: 1.3;
        margin-bottom: 3px;
      }
      .rfh-pop-sub {
        font-size: 12px;
        color: #6E6A64;
        line-height: 1.4;
      }
      .rfh-pop-actions {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-top: 9px;
      }
      .rfh-btn-receive {
        padding: 5px 12px;
        border-radius: 7px;
        border: none;
        background: #22A861;
        color: #FFFFFF;
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
      }
      .rfh-btn-receive:hover { background: #1C9153; }
      .rfh-btn-dismiss {
        background: none;
        border: none;
        color: #B91C1C;
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
      }
      .rfh-btn-dismiss:hover { text-decoration: underline; }
      .rfh-pop-foot {
        padding: 11px 16px;
        border-top: 1px solid #EFECE6;
        text-align: center;
        background: #FFFFFF;
      }
      .rfh-pop-seeall {
        width: 100%;
        background: none;
        border: none;
        color: #5C5852;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .rfh-pop-seeall:hover { color: #181815; }

      /* Clean White Full Dispatches Drawer (opens ONLY on "See all dispatches ->" or Compose) */
      .rfh-comms-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10020;
        background: rgba(24, 24, 21, 0.28);
        backdrop-filter: blur(4px);
        -webkit-backdrop-filter: blur(4px);
        display: none;
        justify-content: flex-end;
      }
      .rfh-comms-backdrop.open { display: flex; }
      .rfh-comms-drawer {
        width: min(460px, 96vw);
        height: 100vh;
        background: #FFFFFF;
        border-left: 1px solid #E6E1D8;
        color: #181815;
        display: flex;
        flex-direction: column;
        font-family: 'Inter', system-ui, sans-serif;
        box-shadow: -16px 0 48px rgba(24, 24, 21, 0.14);
      }
      .rfh-comms-head {
        padding: 18px 20px;
        border-bottom: 1px solid #EFECE6;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .rfh-comms-tabs {
        display: flex;
        gap: 6px;
        padding: 10px 20px;
        border-bottom: 1px solid #EFECE6;
        background: #FAF8F5;
      }
      .rfh-comms-tab {
        flex: 1;
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid #E5E0D7;
        background: #FFFFFF;
        color: #6E6A64;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .rfh-comms-tab.active {
        background: #181815;
        border-color: #181815;
        color: #FFFFFF;
      }
      .rfh-comms-body {
        flex: 1;
        overflow-y: auto;
        padding: 14px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        background: #FFFFFF;
      }
      .rfh-msg-card {
        padding: 13px 14px;
        border-radius: 12px;
        background: #FAF8F5;
        border: 1px solid #EAE5DD;
      }
      .rfh-msg-card.unread {
        background: #FFFBF7;
        border-color: #FDBA74;
      }
      .rfh-msg-badge {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 5px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.05em;
        background: #EAE5DD;
        color: #3D3A35;
      }
      .rfh-msg-badge.PO { background: #DCFCE7; color: #166534; }
      .rfh-msg-badge.ALERT, .rfh-msg-badge.cat-86 { background: #FEE2E2; color: #B91C1C; }
      .rfh-msg-badge.SHIFT { background: #E0F2FE; color: #075985; }
      .rfh-msg-badge.ORDER { background: #FEF3C7; color: #92400E; }

      .rfh-comms-input {
        width: 100%;
        padding: 10px 12px;
        border-radius: 9px;
        border: 1px solid #DCD7CE;
        background: #FFFFFF;
        color: #181815;
        font-family: inherit;
        font-size: 13px;
        outline: none;
      }
      .rfh-comms-input:focus { border-color: #E53545; }

      /* Mobile responsive dashboard drawer & layout */
      .rfh-mobile-toggle {
        display: none;
        position: fixed;
        bottom: 18px;
        left: 16px;
        z-index: 9980;
        padding: 10px 14px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.22);
        background: rgba(24, 24, 26, 0.86);
        backdrop-filter: blur(18px);
        color: #FFFFFF;
        font-family: inherit;
        font-size: 12px;
        font-weight: 700;
        box-shadow: 0 10px 26px rgba(0,0,0,0.32);
        cursor: pointer;
      }

      @media (max-width: 900px) {
        html, body {
          overflow-y: auto !important;
          overflow-x: hidden !important;
          height: auto !important;
        }
        .app-shell, .screen {
          display: block !important;
          height: auto !important;
          min-height: 100vh !important;
          overflow: visible !important;
        }
        .sidebar-svg, .divider-bg { display: none !important; }
        .rfh-mobile-toggle { display: inline-flex !important; align-items: center; gap: 6px; }
        .sidebar {
          position: fixed !important;
          top: 0;
          left: 0;
          bottom: 0;
          width: min(310px, 86vw) !important;
          max-width: 86vw !important;
          background: #1E1E1C !important;
          z-index: 9990 !important;
          transform: translateX(-104%);
          transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
          overflow-y: auto !important;
          padding: 18px 18px 80px !important;
          box-shadow: 16px 0 48px rgba(0,0,0,0.45);
        }
        body.rfh-sidebar-open .sidebar { transform: translateX(0); }
        .sidebar .sales-block,
        .sidebar .manager-row,
        .sidebar .pulse-stats,
        .sidebar .command-bar,
        .sidebar .brand-block,
        .sidebar .shift-controls {
          max-width: 100% !important;
        }
        .main-panel, .main-content, .right-panel {
          width: 100% !important;
          min-height: 100vh !important;
          padding: 14px 14px 86px !important;
          overflow: visible !important;
        }
        .top-nav-shell {
          width: 100% !important;
          max-width: 100% !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          overflow-x: auto !important;
          -webkit-overflow-scrolling: touch;
          display: flex !important;
          gap: 6px !important;
          padding: 6px !important;
          background: rgba(255,255,255,0.85) !important;
          border: 1px solid #DCD8D0 !important;
          border-radius: 12px !important;
        }
        .top-nav-shell .nav-tab {
          flex: 0 0 auto !important;
          white-space: nowrap !important;
          padding: 9px 14px !important;
          font-size: 12px !important;
          left: auto !important;
          transform: none !important;
        }
        .receipt-grid, .cards-grid, .staff-grid, .inv-grid, .queue-grid, .kpi-grid, .bottom-grid {
          grid-template-columns: 1fr !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function initGlassyBackgroundLines() {
    // Only on dashboard pages (pages with .top-nav-shell), not on 3D order-menu or admin terminal
    if (!document.querySelector('.top-nav-shell')) return;
    if (document.getElementById('rfh-bg-lines')) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'rfh-bg-lines';
    Object.assign(canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      pointerEvents: 'none',
      zIndex: '0',
      opacity: '0.65'
    });
    document.body.insertBefore(canvas, document.body.firstChild);

    const ctx = canvas.getContext('2d');
    let w = 0, h = 0;
    const streaks = Array.from({ length: 16 }, (_, i) => ({
      xFrac: 0.28 + (i / 16) * 0.72,
      y: Math.random() * 900,
      len: 90 + Math.random() * 170,
      speed: 0.28 + Math.random() * 0.42,
      width: 1 + (i % 3 === 0 ? 0.8 : 0),
      isRed: i % 5 === 0
    }));

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    function frame() {
      ctx.clearRect(0, 0, w, h);
      for (const s of streaks) {
        const x = s.xFrac * w;
        // Static faint architectural hairline
        ctx.strokeStyle = 'rgba(180, 170, 158, 0.13)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();

        // Downward-drifting glassy light streak
        s.y += s.speed;
        if (s.y - s.len > h) s.y = -40;

        const grad = ctx.createLinearGradient(x, s.y - s.len, x, s.y);
        if (s.isRed) {
          grad.addColorStop(0, 'rgba(229, 53, 69, 0)');
          grad.addColorStop(0.65, 'rgba(229, 53, 69, 0.16)');
          grad.addColorStop(1, 'rgba(255, 255, 255, 0.55)');
        } else {
          grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          grad.addColorStop(0.6, 'rgba(215, 206, 194, 0.30)');
          grad.addColorStop(1, 'rgba(255, 255, 255, 0.75)');
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = s.width;
        ctx.beginPath();
        ctx.moveTo(x, s.y - s.len);
        ctx.lineTo(x, s.y);
        ctx.stroke();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ==================== WHITE BELL POPOVER & FULL DISPATCHES DRAWER ==================== */
  let commsEl = null;
  let popoverEl = null;

  let lastKnownServerUnread = 0;

  function updateUnreadBadge(count) {
    const num = Number(count || 0);
    lastKnownServerUnread = num;
    let seen = 0;
    try { seen = Number(localStorage.getItem('rfh_bell_seen_unread') || 0); } catch (_) {}
    if (num < seen) {
      seen = num;
      try { localStorage.setItem('rfh_bell_seen_unread', String(seen)); } catch (_) {}
    }
    if (popoverEl && popoverEl.classList.contains('open')) {
      seen = num;
      try { localStorage.setItem('rfh_bell_seen_unread', String(seen)); } catch (_) {}
    }
    const bellBadgeCount = Math.max(0, num - seen);
    document.querySelectorAll('.rfh-unread-pill').forEach((el) => {
      el.textContent = String(num);
      el.classList.toggle('zero', num <= 0);
    });
    document.querySelectorAll('.rfh-bell-badge').forEach((el) => {
      el.textContent = String(bellBadgeCount);
      el.classList.toggle('zero', bellBadgeCount <= 0);
    });
  }

  function parseMsgMeta(m) {
    try { return JSON.parse(m.meta_json || '{}'); } catch { return {}; }
  }

  function formatShortTime(ts) {
    return String(ts || '').split('•')[0].trim() || '';
  }

  function ensureBellPopover() {
    if (popoverEl) return popoverEl;
    popoverEl = document.createElement('div');
    popoverEl.className = 'rfh-bell-popover';
    popoverEl.id = 'rfh-bell-popover';
    popoverEl.innerHTML = `
      <div class="rfh-pop-head">
        <div class="rfh-pop-title-row">
          <span class="rfh-pop-title">Floor Comms</span>
          <span class="rfh-pop-unread-chip zero" id="rfh-pop-unread-chip">(0 unread)</span>
        </div>
        <button type="button" class="rfh-pop-markall" id="rfh-pop-markall">Mark all read</button>
      </div>
      <div class="rfh-pop-list" id="rfh-pop-list"></div>
      <div class="rfh-pop-foot">
        <button type="button" class="rfh-pop-seeall" id="rfh-pop-seeall">See all dispatches &rarr;</button>
      </div>
    `;
    document.body.appendChild(popoverEl);

    document.getElementById('rfh-pop-markall').addEventListener('click', async () => {
      const r = await apiPostFull('/api/messages/read-all', {});
      if (r.ok) {
        updateUnreadBadge(0);
        await refreshBellPopover();
        if (document.getElementById('rfh-comms-inbox-view')) await refreshCommsInbox();
      }
    });

    document.getElementById('rfh-pop-seeall').addEventListener('click', () => {
      popoverEl.classList.remove('open');
      openComms('inbox');
    });

    document.addEventListener('click', (e) => {
      if (!popoverEl.classList.contains('open')) return;
      const bell = document.getElementById('rfh-bell-fab');
      if (popoverEl.contains(e.target) || (bell && bell.contains(e.target))) return;
      popoverEl.classList.remove('open');
    });

    return popoverEl;
  }

  async function refreshBellPopover() {
    const listEl = document.getElementById('rfh-pop-list');
    const chipEl = document.getElementById('rfh-pop-unread-chip');
    if (!listEl) return;
    try {
      const res = await fetch('/api/messages', { cache: 'no-store' });
      const data = await res.json();
      const msgs = data.messages || [];
      const unread = data.unread_count || 0;
      updateUnreadBadge(unread);
      if (chipEl) {
        chipEl.textContent = `(${unread} unread)`;
        chipEl.classList.toggle('zero', unread <= 0);
      }
      if (!msgs.length) {
        listEl.innerHTML = `<div style="padding:28px 16px;text-align:center;color:#8A857E;font-size:12.5px;">No dispatches yet.</div>`;
        return;
      }
      listEl.innerHTML = msgs.slice(0, 5).map((m) => {
        const meta = parseMsgMeta(m);
        const isPO = m.category === 'PO' && m.status !== 'resolved';
        const topLabel = meta.po_num ? meta.po_num : m.category;
        const cleanTitle = isPO && meta.order_qty
          ? m.subject.replace(/^PO-\d+:\s*Restock\s*/i, '')
          : m.subject;
        const subLine = isPO && meta.supplier
          ? `${m.body.match(/Current stock:\s*[^)]+/i)?.[0]?.replace('Current stock', 'Stock') || ''} • ${meta.supplier}`.replace(/^ • /, '')
          : (m.body.length > 82 ? m.body.slice(0, 82) + '…' : m.body);

        return `
          <div class="rfh-pop-item ${m.status === 'unread' ? 'unread' : ''}">
            <div class="rfh-pop-meta">
              <span>${escapeHtml(topLabel)}</span>
              <span>${escapeHtml(formatShortTime(m.created_at))}</span>
            </div>
            <div class="rfh-pop-subj">${escapeHtml(cleanTitle)}</div>
            <div class="rfh-pop-sub">${escapeHtml(subLine)}</div>
            ${(isPO || m.status === 'unread') ? `
              <div class="rfh-pop-actions">
                ${isPO ? `<button type="button" class="rfh-btn-receive" data-mid="${m.id}" data-act="receive_po">Receive +${meta.order_qty || 20}</button>` : ''}
                <button type="button" class="rfh-btn-dismiss" data-mid="${m.id}" data-act="read">Dismiss</button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('button[data-mid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const mid = btn.dataset.mid;
          const act = btn.dataset.act;
          const r = await apiPostFull(`/api/messages/${mid}/read`, { action: act });
          if (r.ok && act === 'receive_po') {
            showToast('Purchase Order Received', 'green', 'Stock updated and item restored on menu.');
          }
          await refreshBellPopover();
          window.dispatchEvent(new CustomEvent('rfh:refresh'));
        });
      });
    } catch {
      listEl.innerHTML = `<div style="padding:20px 16px;color:#B91C1C;font-size:12px;">Unable to load dispatches.</div>`;
    }
  }

  function positionBellPopover() {
    const bell = document.getElementById('rfh-bell-fab');
    if (!bell || !popoverEl || !popoverEl.classList.contains('open')) return;
    const r = bell.getBoundingClientRect();
    popoverEl.style.top = `${Math.round(r.bottom + 8)}px`;
    popoverEl.style.right = `${Math.max(8, Math.round(window.innerWidth - r.right))}px`;
    popoverEl.style.left = 'auto';
  }

  window.addEventListener('resize', positionBellPopover);
  window.addEventListener('scroll', positionBellPopover, { capture: true, passive: true });

  function toggleBellPopover() {
    const pop = ensureBellPopover();
    const willOpen = !pop.classList.contains('open');
    pop.classList.toggle('open', willOpen);
    if (willOpen) {
      // Mark current notifications as seen on the Bell badge without deleting any messages
      try { localStorage.setItem('rfh_bell_seen_unread', String(lastKnownServerUnread)); } catch (_) {}
      document.querySelectorAll('.rfh-bell-badge').forEach((el) => {
        el.textContent = '0';
        el.classList.add('zero');
      });
      positionBellPopover();
      refreshBellPopover();
    }
  }

  function ensureCommsDrawer() {
    if (commsEl) return commsEl;
    commsEl = document.createElement('div');
    commsEl.className = 'rfh-comms-backdrop';
    commsEl.id = 'rfh-comms-backdrop';
    commsEl.innerHTML = `
      <div class="rfh-comms-drawer" role="dialog" aria-label="All Floor Comms Dispatches">
        <div class="rfh-comms-head">
          <div>
            <div style="font-size:15.5px;font-weight:800;letter-spacing:-0.01em;color:#181815;">Floor Comms &amp; Dispatches</div>
            <div style="font-size:11.5px;color:#76726D;margin-top:2px;">Internal Alerts • Purchase Orders • 86 Notices • Broadcasts</div>
          </div>
          <button type="button" id="rfh-comms-close" style="background:#F3EFE9;border:none;color:#181815;width:30px;height:30px;border-radius:8px;cursor:pointer;font-size:14px;font-weight:800;">✕</button>
        </div>
        <div class="rfh-comms-tabs">
          <button type="button" class="rfh-comms-tab active" data-ctab="inbox">All Dispatches</button>
          <button type="button" class="rfh-comms-tab" data-ctab="compose">Compose Dispatch</button>
        </div>
        <div class="rfh-comms-body" id="rfh-comms-inbox-view"></div>
        <div class="rfh-comms-body" id="rfh-comms-compose-view" style="display:none;">
          <label style="font-size:11px;font-weight:700;color:#6E6A64;">CATEGORY</label>
          <select id="rfh-c-cat" class="rfh-comms-input">
            <option value="ALERT">ALERT FLOOR</option>
            <option value="BROADCAST">TEAM / KOS BROADCAST</option>
            <option value="PO">PURCHASE ORDER (+PO)</option>
            <option value="86">86 ITEM NOTICE</option>
            <option value="SHIFT">SHIFT NOTICE</option>
          </select>
          <label style="font-size:11px;font-weight:700;color:#6E6A64;margin-top:4px;">RECIPIENT</label>
          <input id="rfh-c-to" class="rfh-comms-input" value="All Floor & Kitchen" placeholder="All Floor & Kitchen / Purchasing / Servers" />
          <label style="font-size:11px;font-weight:700;color:#6E6A64;margin-top:4px;">SUBJECT</label>
          <input id="rfh-c-sub" class="rfh-comms-input" placeholder="e.g. Rush Prep Needed on Ramen Line" />
          <label style="font-size:11px;font-weight:700;color:#6E6A64;margin-top:4px;">MESSAGE</label>
          <textarea id="rfh-c-body" class="rfh-comms-input" rows="5" placeholder="Write dispatch message..."></textarea>
          <button type="button" id="rfh-c-send" style="margin-top:8px;padding:11px 16px;border-radius:10px;border:none;background:#E53545;color:#fff;font-weight:800;font-size:12.5px;cursor:pointer;letter-spacing:0.04em;">SEND DISPATCH</button>
        </div>
      </div>
    `;
    document.body.appendChild(commsEl);

    commsEl.addEventListener('click', (e) => {
      if (e.target === commsEl || e.target.id === 'rfh-comms-close') {
        commsEl.classList.remove('open');
      }
    });

    commsEl.querySelectorAll('.rfh-comms-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        commsEl.querySelectorAll('.rfh-comms-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const isCompose = btn.dataset.ctab === 'compose';
        document.getElementById('rfh-comms-inbox-view').style.display = isCompose ? 'none' : 'flex';
        document.getElementById('rfh-comms-compose-view').style.display = isCompose ? 'flex' : 'none';
      });
    });

    document.getElementById('rfh-c-send').addEventListener('click', async () => {
      const category = document.getElementById('rfh-c-cat').value;
      const recipient = document.getElementById('rfh-c-to').value.trim();
      const subject = document.getElementById('rfh-c-sub').value.trim();
      const body = document.getElementById('rfh-c-body').value.trim();
      if (!subject || !body) {
        showToast('Dispatch incomplete', 'amber', 'Enter both a subject and message body.');
        return;
      }
      const st = loadState();
      const sender = `${st.session?.name || 'Alex M.'} (${st.session?.role || 'Shift Manager'})`;
      const res = await apiPostFull('/api/messages', { category, recipient, subject, body, sender });
      if (res.ok) {
        showToast('Dispatch sent to Floor Comms', 'green', `${category} → ${recipient}`);
        document.getElementById('rfh-c-sub').value = '';
        document.getElementById('rfh-c-body').value = '';
        if (category === 'BROADCAST') {
          const bDetail = { subject, body, recipient, sender, at: Date.now() };
          window.dispatchEvent(new CustomEvent('rfh:broadcast', { detail: bDetail }));
          // Also forward immediately to cached SPA child frames (e.g., Staff Floor chathead bubbles!)
          document.querySelectorAll('.rfh-spa-frame').forEach((f) => {
            try {
              if (f.contentWindow) f.contentWindow.dispatchEvent(new CustomEvent('rfh:broadcast', { detail: bDetail }));
            } catch (_) {}
          });
        }
        commsEl.querySelector('[data-ctab="inbox"]').click();
        await refreshCommsInbox();
      } else {
        showToast('Could not send dispatch', 'red', res.error || 'Server unavailable');
      }
    });

    return commsEl;
  }

  async function refreshCommsInbox() {
    const view = document.getElementById('rfh-comms-inbox-view');
    if (!view) return;
    view.innerHTML = `<div style="font-size:12px;color:#76726D;padding:16px 0;">Loading dispatches...</div>`;
    try {
      const res = await fetch('/api/messages', { cache: 'no-store' });
      const data = await res.json();
      const msgs = data.messages || [];
      updateUnreadBadge(data.unread_count || 0);
      if (!msgs.length) {
        view.innerHTML = `<div style="text-align:center;padding:36px 16px;color:#76726D;font-size:13px;">No dispatches yet. Alerts, +PO orders, 86 notices, and broadcasts will appear here.</div>`;
        return;
      }
      view.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span style="font-size:11.5px;color:#76726D;font-weight:600;">${msgs.length} dispatches (${data.unread_count || 0} unread)</span>
          <button type="button" id="rfh-mark-all-read" style="background:none;border:none;color:#EA580C;font-size:11.5px;font-weight:700;cursor:pointer;">Mark all read</button>
        </div>
        ${msgs.map((m) => {
          const meta = parseMsgMeta(m);
          const isPO = m.category === 'PO' && m.status !== 'resolved';
          return `
            <div class="rfh-msg-card ${m.status === 'unread' ? 'unread' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                <span class="rfh-msg-badge ${escapeHtml(m.category)}">${escapeHtml(meta.po_num || m.category)}</span>
                <span style="font-size:11px;color:#8A857E;">${escapeHtml(m.created_at)}</span>
              </div>
              <div style="font-size:13.5px;font-weight:800;color:#181815;margin-bottom:4px;">${escapeHtml(m.subject)}</div>
              <div style="font-size:12px;color:#5C5852;line-height:1.45;margin-bottom:8px;">${escapeHtml(m.body)}</div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span style="font-size:10.5px;color:#8A857E;">From ${escapeHtml(m.sender)} &rarr; ${escapeHtml(m.recipient)}</span>
                <div style="display:flex;gap:10px;align-items:center;">
                  ${isPO ? `<button type="button" class="rfh-btn-receive" data-mid="${m.id}" data-act="receive_po">Receive +${meta.order_qty || 20}</button>` : ''}
                  ${m.status === 'unread' ? `<button type="button" class="rfh-btn-dismiss" data-mid="${m.id}" data-act="read">Dismiss</button>` : `<span style="font-size:10.5px;color:#8A857E;text-transform:uppercase;font-weight:700;">${escapeHtml(m.status)}</span>`}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      `;

      const markAll = document.getElementById('rfh-mark-all-read');
      if (markAll) {
        markAll.addEventListener('click', async () => {
          const r = await apiPostFull('/api/messages/read-all', {});
          if (r.ok) {
            updateUnreadBadge(0);
            await refreshCommsInbox();
            if (document.getElementById('rfh-pop-list')) await refreshBellPopover();
          }
        });
      }
      view.querySelectorAll('button[data-mid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const mid = btn.dataset.mid;
          const act = btn.dataset.act;
          const r = await apiPostFull(`/api/messages/${mid}/read`, { action: act });
          if (r.ok && act === 'receive_po') {
            showToast('Purchase Order Received', 'green', 'Stock quantity updated and item restored on menu.');
          }
          await refreshCommsInbox();
          window.dispatchEvent(new CustomEvent('rfh:refresh'));
        });
      });
    } catch {
      view.innerHTML = `<div style="color:#B91C1C;font-size:12px;">Unable to load messages from server.</div>`;
    }
  }

  function openComms(mode = 'inbox', prefill = null) {
    try {
      if (window.self !== window.top && window.top && window.top.RenFoodState && window.top.RenFoodState.openComms) {
        return window.top.RenFoodState.openComms(mode, prefill);
      }
    } catch (_) {}
    const el = ensureCommsDrawer();
    el.classList.add('open');
    if (mode === 'compose') {
      el.querySelector('[data-ctab="compose"]').click();
      if (prefill) {
        if (prefill.category) document.getElementById('rfh-c-cat').value = prefill.category;
        if (prefill.recipient) document.getElementById('rfh-c-to').value = prefill.recipient;
        if (prefill.subject) document.getElementById('rfh-c-sub').value = prefill.subject;
        if (prefill.body) document.getElementById('rfh-c-body').value = prefill.body;
      }
    } else {
      el.querySelector('[data-ctab="inbox"]').click();
      refreshCommsInbox();
    }
  }

  function signOut() {
    const st = loadState();
    st.session = { signedIn: false, staffId: '', name: 'Signed Out', role: 'Guest', terminal: 'TERMINAL 04' };
    saveState(st);
    showToast('Signed out of POS Terminal', 'dark', 'Enter a valid 6-digit Staff ID to sign back in.');
    setTimeout(() => {
      window.location.href = '/order-menu?signin=1';
    }, 550);
  }

  function enhanceSidebarAndMobile() {
    const mgrRow = document.querySelector('.sidebar .manager-row');
    if (mgrRow) {
      const st = loadState();
      const nameEl = mgrRow.querySelector('.manager-name');
      const roleEl = mgrRow.querySelector('.manager-role');
      const avatarEl = mgrRow.querySelector('.manager-avatar');
      if (st.session?.signedIn && nameEl && st.session.name) {
        nameEl.textContent = st.session.name;
        if (roleEl && st.session.role) roleEl.textContent = st.session.role;
        if (avatarEl) {
          avatarEl.alt = st.session.name;
          if (st.session.avatar) {
            avatarEl.onerror = () => { avatarEl.onerror = null; avatarEl.src = 'assets/avatar-lawrence.jpg'; };
            avatarEl.src = st.session.avatar;
          }
        }
      }
    }

    // Floating top-right Bell icon ALWAYS on dashboard pages (and /admin)
    const isDashboardOrAdmin = Boolean(document.querySelector('.top-nav-shell') || document.querySelector('.admin-shell'));
    if (isDashboardOrAdmin && !document.getElementById('rfh-bell-fab')) {
      const bell = document.createElement('button');
      bell.id = 'rfh-bell-fab';
      bell.type = 'button';
      bell.className = 'rfh-bell-fab';
      bell.title = 'Floor Comms & Dispatch Inbox';
      bell.setAttribute('aria-label', 'Open Floor Comms Notifications');
      bell.innerHTML = `
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
        <span class="rfh-bell-badge zero">0</span>
      `;
      bell.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleBellPopover();
      });

      const adminTopBar = document.querySelector('.admin-shell .top-bar');
      const speedBox = adminTopBar?.querySelector('.speed-box');
      const navShell = document.querySelector('.top-nav-shell');
      if (adminTopBar && speedBox) {
        const rightGroup = document.createElement('div');
        rightGroup.id = 'rfh-admin-speed-bell';
        rightGroup.style.display = 'inline-flex';
        rightGroup.style.alignItems = 'center';
        rightGroup.style.gap = '10px';
        rightGroup.style.flexShrink = '0';
        bell.style.position = 'relative';
        bell.style.top = 'auto';
        bell.style.right = 'auto';
        function placeAdminSpeedBell() {
          if (window.innerWidth > 900) {
            rightGroup.style.position = 'fixed';
            rightGroup.style.left = '82.88%';
            rightGroup.style.top = '1.91%';
            rightGroup.style.zIndex = '9995';
          } else {
            rightGroup.style.position = 'static';
            rightGroup.style.left = 'auto';
            rightGroup.style.top = 'auto';
          }
        }
        placeAdminSpeedBell();
        window.addEventListener('resize', placeAdminSpeedBell);
        adminTopBar.insertBefore(rightGroup, speedBox);
        rightGroup.appendChild(speedBox);
        rightGroup.appendChild(bell);
      } else if (navShell) {
        bell.classList.add('in-nav');
        navShell.appendChild(bell);
      } else {
        document.body.appendChild(bell);
      }
    }

    // Minimal Sign Out icon tucked inside main dashboard (.sidebar-top) ONLY
    const mainSidebarTop = document.querySelector('.screen .sidebar .sidebar-top');
    if (mainSidebarTop && !document.getElementById('rfh-main-signout-icon')) {
      const so = document.createElement('button');
      so.id = 'rfh-main-signout-icon';
      so.type = 'button';
      so.className = 'rfh-main-signout-icon';
      so.title = 'Sign Out';
      so.setAttribute('aria-label', 'Sign Out');
      so.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
          <polyline points="16 17 21 12 16 7"/>
          <line x1="21" y1="12" x2="9" y2="12"/>
        </svg>
      `;
      so.addEventListener('click', signOut);
      mainSidebarTop.appendChild(so);
    }

    // Mobile sidebar drawer button on dashboard pages
    if (document.querySelector('.sidebar') && !document.getElementById('rfh-mobile-toggle')) {
      const btn = document.createElement('button');
      btn.id = 'rfh-mobile-toggle';
      btn.type = 'button';
      btn.className = 'rfh-mobile-toggle';
      btn.textContent = '☰ Controls';
      btn.addEventListener('click', () => {
        document.body.classList.toggle('rfh-sidebar-open');
        btn.textContent = document.body.classList.contains('rfh-sidebar-open') ? '✕ Close' : '☰ Controls';
      });
      document.body.appendChild(btn);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    injectSharedStylesAndBackdrop();
    initGlassyBackgroundLines();
    enhanceSidebarAndMobile();
    loadMotion();
  });

  global.RenFoodState = {
    load: loadState,
    save: saveState,
    reset: resetState,
    toast: showToast,
    initFolderNav: initFolderNav,
    getGlobalStatusText: getGlobalStatusText,
    initGlobalStatus: initGlobalStatus,
    isServerMode: isServerMode,
    formatCountdown: formatCountdown,
    formatPHTTime: formatPHTTime,
    fetchBootstrap: fetchBootstrap,
    apiPost: apiPost,
    apiPostFull: apiPostFull,
    apiPatch: apiPatch,
    updateGlobalStatusFromLive: updateGlobalStatusFromLive,
    openComms: openComms,
    signOut: signOut,
    animateCards: animateElements,
    escapeHtml: escapeHtml
  };
})(window);
