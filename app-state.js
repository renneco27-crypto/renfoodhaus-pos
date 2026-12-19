/**
 * RenFOODHaus — Shared Frontend State, Motion, Glassmorphic Toasts,
 * Comms Dispatch Inbox, Sign-Out & Responsive Dashboard Layer.
 */
(function (global) {
  const STORAGE_KEY = 'renfoodhaus_pos_state_v2';

  const DEFAULT_STATE = {
    session: {
      signedIn: true,
      staffId: '408219',
      name: 'Alex M.',
      role: 'Shift Manager',
      terminal: 'TERMINAL 04',
      avatar: 'assets/avatar-alex.png'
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

  /* ==================== LIQUID GLASSMORPHIC TOASTS (TOP-RIGHT) ==================== */
  function showToast(message, tone = 'dark', detail = '') {
    let host = document.getElementById('rfh-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rfh-toast-host';
      Object.assign(host.style, {
        position: 'fixed',
        top: '18px',
        right: '20px',
        zIndex: '10050',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: '10px',
        pointerEvents: 'none',
        maxWidth: 'min(390px, calc(100vw - 32px))'
      });
      document.body.appendChild(host);
    }

    const accent =
      tone === 'red' ? '#FF4D5E'
      : tone === 'green' ? '#4ADE80'
      : tone === 'amber' ? '#FBBF24'
      : '#E5E7EB';

    const glow =
      tone === 'red' ? 'rgba(255, 77, 94, 0.22)'
      : tone === 'green' ? 'rgba(74, 222, 128, 0.20)'
      : tone === 'amber' ? 'rgba(251, 191, 36, 0.20)'
      : 'rgba(255, 255, 255, 0.10)';

    const toast = document.createElement('div');
    Object.assign(toast.style, {
      position: 'relative',
      overflow: 'hidden',
      pointerEvents: 'auto',
      display: 'flex',
      alignItems: 'flex-start',
      gap: '11px',
      padding: '12px 16px',
      borderRadius: '14px',
      background: 'linear-gradient(135deg, rgba(28, 28, 32, 0.62) 0%, rgba(16, 16, 20, 0.72) 100%)',
      backdropFilter: 'blur(26px) saturate(185%)',
      WebkitBackdropFilter: 'blur(26px) saturate(185%)',
      border: '1px solid rgba(255, 255, 255, 0.20)',
      boxShadow: `0 18px 42px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.26), 0 0 24px ${glow}`,
      color: '#F9FAFB',
      fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      fontSize: '13px',
      lineHeight: '1.38',
      maxWidth: '100%',
      opacity: '0',
      transform: 'translateX(28px) scale(0.96)'
    });

    toast.innerHTML = `
      <span style="
        width:9px; height:9px; border-radius:999px; flex:0 0 auto; margin-top:4px;
        background:${accent}; box-shadow:0 0 12px ${accent};
      "></span>
      <div style="min-width:0; flex:1;">
        <div style="font-weight:700; letter-spacing:-0.01em; color:#FFFFFF;">${escapeHtml(message)}</div>
        ${detail ? `<div style="margin-top:3px; font-size:11.5px; color:rgba(255,255,255,0.72); font-weight:500;">${escapeHtml(detail)}</div>` : ''}
      </div>
    `;

    host.appendChild(toast);

    // Animate with Motion or WAAPI
    const enterAnim = toast.animate(
      [
        { opacity: 0, transform: 'translateX(28px) scale(0.95)' },
        { opacity: 1, transform: 'translateX(0) scale(1)' }
      ],
      { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );

    const ttl = detail ? 4200 : 3000;
    setTimeout(() => {
      enterAnim.cancel();
      const exitAnim = toast.animate(
        [
          { opacity: 1, transform: 'translateX(0) scale(1)' },
          { opacity: 0, transform: 'translateX(20px) scale(0.96)' }
        ],
        { duration: 220, easing: 'ease-in', fill: 'forwards' }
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
    const activeTab = shell.querySelector('.nav-tab.active');
    if (!activeTab) return;

    shell.style.position = 'relative';
    shell.style.background = 'transparent';
    shell.style.border = 'none';
    shell.style.clipPath = 'none';
    shell.style.overflow = 'visible';
    shell.style.paddingLeft = '22px';
    shell.style.paddingRight = '22px';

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

    function drawOutline() {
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
      const ax1 = Math.max(r + ch + 2, (aRect.left - sRect.left) - 4);
      const ax2 = Math.min(W - r - ch - 2, (aRect.right - sRect.left) + 4);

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
      svg.innerHTML = `<path d="${d}" fill="rgba(255,255,255,0.68)" stroke="#CFC9BF" stroke-width="1.5" stroke-linejoin="round" />`;
    }

    drawOutline();
    window.addEventListener('resize', drawOutline);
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

      /* Sidebar utility actions (Comms Inbox & Sign Out) */
      .rfh-manager-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 8px;
        flex-wrap: wrap;
      }
      .rfh-util-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 9px;
        border-radius: 7px;
        border: 1px solid rgba(255,255,255,0.16);
        background: rgba(255,255,255,0.06);
        color: rgba(255,255,255,0.88);
        font-family: inherit;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.03em;
        cursor: pointer;
        transition: background 140ms ease, border-color 140ms ease, transform 120ms ease;
      }
      .rfh-util-btn:hover {
        background: rgba(255,255,255,0.14);
        border-color: rgba(255,255,255,0.32);
      }
      .rfh-util-btn.signout:hover {
        background: rgba(229,53,69,0.22);
        border-color: rgba(229,53,69,0.55);
        color: #FFD5D9;
      }
      .rfh-unread-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        background: #E53545;
        color: #FFFFFF;
        font-size: 9.5px;
        font-weight: 800;
      }
      .rfh-unread-pill.zero { display: none; }

      /* Glassmorphic Comms Drawer */
      .rfh-comms-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10020;
        background: rgba(15, 15, 18, 0.36);
        backdrop-filter: blur(6px);
        -webkit-backdrop-filter: blur(6px);
        display: none;
        justify-content: flex-end;
      }
      .rfh-comms-backdrop.open { display: flex; }
      .rfh-comms-drawer {
        width: min(460px, 96vw);
        height: 100vh;
        background: linear-gradient(160deg, rgba(28, 28, 32, 0.88) 0%, rgba(18, 18, 22, 0.94) 100%);
        backdrop-filter: blur(30px) saturate(170%);
        -webkit-backdrop-filter: blur(30px) saturate(170%);
        border-left: 1px solid rgba(255, 255, 255, 0.16);
        color: #FFFFFF;
        display: flex;
        flex-direction: column;
        font-family: 'Inter', system-ui, sans-serif;
        box-shadow: -20px 0 60px rgba(0, 0, 0, 0.45);
      }
      .rfh-comms-head {
        padding: 18px 20px;
        border-bottom: 1px solid rgba(255,255,255,0.10);
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .rfh-comms-tabs {
        display: flex;
        gap: 6px;
        padding: 10px 20px;
        border-bottom: 1px solid rgba(255,255,255,0.08);
      }
      .rfh-comms-tab {
        flex: 1;
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid rgba(255,255,255,0.12);
        background: rgba(255,255,255,0.05);
        color: rgba(255,255,255,0.72);
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .rfh-comms-tab.active {
        background: #E53545;
        border-color: #E53545;
        color: #FFFFFF;
      }
      .rfh-comms-body {
        flex: 1;
        overflow-y: auto;
        padding: 14px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .rfh-msg-card {
        padding: 13px 14px;
        border-radius: 12px;
        background: rgba(255,255,255,0.06);
        border: 1px solid rgba(255,255,255,0.11);
      }
      .rfh-msg-card.unread {
        background: rgba(229, 53, 69, 0.11);
        border-color: rgba(229, 53, 69, 0.35);
      }
      .rfh-msg-badge {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 5px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.05em;
        background: rgba(255,255,255,0.14);
        color: #FFFFFF;
      }
      .rfh-msg-badge.PO { background: rgba(59, 130, 246, 0.28); color: #93C5FD; }
      .rfh-msg-badge.ALERT, .rfh-msg-badge.\\38 6 { background: rgba(229, 53, 69, 0.32); color: #FCA5A5; }
      .rfh-msg-badge.SHIFT { background: rgba(74, 222, 128, 0.22); color: #86EFAC; }
      .rfh-msg-badge.ORDER { background: rgba(251, 191, 36, 0.22); color: #FDE68A; }

      .rfh-comms-input {
        width: 100%;
        padding: 10px 12px;
        border-radius: 9px;
        border: 1px solid rgba(255,255,255,0.16);
        background: rgba(255,255,255,0.07);
        color: #FFFFFF;
        font-family: inherit;
        font-size: 13px;
        outline: none;
      }
      .rfh-comms-input:focus { border-color: #E53545; }
      .rfh-comms-input option { background: #1E1E22; color: #FFFFFF; }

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

  /* ==================== COMMS INBOX & SIGN OUT UI ==================== */
  let commsEl = null;
  function updateUnreadBadge(count) {
    document.querySelectorAll('.rfh-unread-pill').forEach((el) => {
      el.textContent = String(count || 0);
      el.classList.toggle('zero', !count || count <= 0);
    });
  }

  function ensureCommsDrawer() {
    if (commsEl) return commsEl;
    commsEl = document.createElement('div');
    commsEl.className = 'rfh-comms-backdrop';
    commsEl.id = 'rfh-comms-backdrop';
    commsEl.innerHTML = `
      <div class="rfh-comms-drawer" role="dialog" aria-label="In-App Comms & Dispatch Inbox">
        <div class="rfh-comms-head">
          <div>
            <div style="font-size:15px;font-weight:800;letter-spacing:-0.01em;">FLOOR COMMS &amp; DISPATCH</div>
            <div style="font-size:11px;color:rgba(255,255,255,0.58);margin-top:2px;">Internal Alerts • Purchase Orders • 86 Notices • Broadcasts</div>
          </div>
          <button type="button" id="rfh-comms-close" style="background:rgba(255,255,255,0.10);border:none;color:#fff;width:30px;height:30px;border-radius:8px;cursor:pointer;font-size:15px;font-weight:700;">✕</button>
        </div>
        <div class="rfh-comms-tabs">
          <button type="button" class="rfh-comms-tab active" data-ctab="inbox">Inbox</button>
          <button type="button" class="rfh-comms-tab" data-ctab="compose">Compose Dispatch</button>
        </div>
        <div class="rfh-comms-body" id="rfh-comms-inbox-view"></div>
        <div class="rfh-comms-body" id="rfh-comms-compose-view" style="display:none;">
          <label style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.68);">CATEGORY</label>
          <select id="rfh-c-cat" class="rfh-comms-input">
            <option value="ALERT">ALERT FLOOR</option>
            <option value="BROADCAST">TEAM / KOS BROADCAST</option>
            <option value="PO">PURCHASE ORDER (+PO)</option>
            <option value="86">86 ITEM NOTICE</option>
            <option value="SHIFT">SHIFT NOTICE</option>
          </select>
          <label style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.68);margin-top:4px;">RECIPIENT</label>
          <input id="rfh-c-to" class="rfh-comms-input" value="All Floor & Kitchen" placeholder="All Floor & Kitchen / Purchasing / Servers" />
          <label style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.68);margin-top:4px;">SUBJECT</label>
          <input id="rfh-c-sub" class="rfh-comms-input" placeholder="e.g. Rush Prep Needed on Ramen Line" />
          <label style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.68);margin-top:4px;">MESSAGE</label>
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
    view.innerHTML = `<div style="font-size:12px;color:rgba(255,255,255,0.55);padding:16px 0;">Loading dispatches...</div>`;
    try {
      const res = await fetch('/api/messages', { cache: 'no-store' });
      const data = await res.json();
      const msgs = data.messages || [];
      updateUnreadBadge(data.unread_count || 0);
      if (!msgs.length) {
        view.innerHTML = `<div style="text-align:center;padding:36px 16px;color:rgba(255,255,255,0.56);font-size:13px;">No dispatches yet. Alerts, +PO orders, 86 notices, and broadcasts will appear here.</div>`;
        return;
      }
      view.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span style="font-size:11px;color:rgba(255,255,255,0.56);font-weight:600;">${msgs.length} dispatches (${data.unread_count || 0} unread)</span>
          <button type="button" id="rfh-mark-all-read" style="background:none;border:none;color:#93C5FD;font-size:11px;font-weight:700;cursor:pointer;">Mark all read</button>
        </div>
        ${msgs.map((m) => {
          const isPO = m.category === 'PO' && m.status !== 'resolved';
          return `
            <div class="rfh-msg-card ${m.status === 'unread' ? 'unread' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                <span class="rfh-msg-badge ${escapeHtml(m.category)}">${escapeHtml(m.category)}</span>
                <span style="font-size:10.5px;color:rgba(255,255,255,0.52);">${escapeHtml(m.created_at)}</span>
              </div>
              <div style="font-size:13px;font-weight:700;color:#fff;margin-bottom:4px;">${escapeHtml(m.subject)}</div>
              <div style="font-size:12px;color:rgba(255,255,255,0.75);line-height:1.45;margin-bottom:8px;">${escapeHtml(m.body)}</div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span style="font-size:10.5px;color:rgba(255,255,255,0.48);">From ${escapeHtml(m.sender)} → ${escapeHtml(m.recipient)}</span>
                <div style="display:flex;gap:6px;">
                  ${isPO ? `<button type="button" class="rfh-msg-act" data-mid="${m.id}" data-act="receive_po" style="padding:4px 9px;border-radius:6px;border:none;background:#22C55E;color:#052E16;font-size:10.5px;font-weight:800;cursor:pointer;">RECEIVE PO &amp; RESTOCK</button>` : ''}
                  ${m.status === 'unread' ? `<button type="button" class="rfh-msg-act" data-mid="${m.id}" data-act="read" style="padding:4px 8px;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:transparent;color:#fff;font-size:10.5px;font-weight:700;cursor:pointer;">Mark Read</button>` : `<span style="font-size:10px;color:rgba(255,255,255,0.42);text-transform:uppercase;">${escapeHtml(m.status)}</span>`}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      `;

      const markAll = document.getElementById('rfh-mark-all-read');
      if (markAll) {
        markAll.addEventListener('click', async () => {
          await apiPost('/api/messages/read-all', {});
          await refreshCommsInbox();
        });
      }
      view.querySelectorAll('.rfh-msg-act').forEach((btn) => {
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
      view.innerHTML = `<div style="color:#FCA5A5;font-size:12px;">Unable to load messages from server.</div>`;
    }
  }

  function openComms(mode = 'inbox', prefill = null) {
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
    if (mgrRow && !document.getElementById('rfh-mgr-util-bar')) {
      const st = loadState();
      const nameEl = mgrRow.querySelector('.manager-name');
      const roleEl = mgrRow.querySelector('.manager-role');
      if (st.session?.signedIn && nameEl && st.session.name) {
        nameEl.textContent = st.session.name;
        if (roleEl && st.session.role) roleEl.textContent = st.session.role;
      }
      const bar = document.createElement('div');
      bar.id = 'rfh-mgr-util-bar';
      bar.className = 'rfh-manager-actions';
      bar.innerHTML = `
        <button type="button" class="rfh-util-btn" id="rfh-open-comms-btn">
          <span>✉ Comms</span>
          <span class="rfh-unread-pill zero">0</span>
        </button>
        <button type="button" class="rfh-util-btn signout" id="rfh-signout-btn">⎋ Sign Out</button>
      `;
      mgrRow.insertAdjacentElement('afterend', bar);
      bar.querySelector('#rfh-open-comms-btn').addEventListener('click', () => openComms('inbox'));
      bar.querySelector('#rfh-signout-btn').addEventListener('click', signOut);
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
