/**
 * RenFOODHaus — Shared Frontend State & Navigation (localStorage-backed)
 * Connects all 7 ordering system screens seamlessly without a backend.
 */
(function (global) {
  const STORAGE_KEY = 'renfoodhaus_pos_state_v2';

  const DEFAULT_STATE = {
    session: {
      signedIn: true,
      staffId: '408219',
      name: 'Alex M.',
      role: 'Shift Manager',
      terminal: 'TERMINAL 04'
    },
    salesTotal: 12788.56,
    salesDeltaPct: '+8.2% vs yesterday',
    tablesOccupied: 18,
    tablesTotal: 24,
    priorityQueue: [
      {
        id: 'pq-104',
        orderNum: 104,
        title: 'Signature Tonkotsu',
        subtitle: 'Table 04 • 2x Tonkotsu',
        meta: 'Rush • 12m',
        status: 'rush',
        actionLabel: 'EXPEDITE',
        hasArrow: true,
        image: 'assets/dishes/tonkotsu-intact.png',
        explodedImage: 'assets/dishes/tonkotsu-exploded.png'
      },
      {
        id: 'pq-114',
        orderNum: 114,
        title: 'Crispy Gyoza',
        subtitle: 'Table 14 • 1x Gyoza',
        meta: '6m',
        status: 'ready',
        actionLabel: 'READY',
        hasArrow: false,
        image: 'assets/dishes/gyoza-intact.png',
        explodedImage: 'assets/dishes/gyoza-exploded.png'
      },
      {
        id: 'pq-116',
        orderNum: 116,
        title: 'Dragon Sushi Platter',
        subtitle: 'Table 04 • 2x Dragon Roll',
        meta: 'Rush • 12m',
        status: 'rush',
        actionLabel: 'EXPEDITE',
        hasArrow: true,
        image: 'assets/dishes/sushi-intact.png',
        explodedImage: 'assets/dishes/sushi-exploded.png'
      },
      {
        id: 'pq-117',
        orderNum: 117,
        title: 'Mango Sticky Rice',
        subtitle: 'Table 14 • 1x Dessert',
        meta: '6m',
        status: 'ready',
        actionLabel: 'READY',
        hasArrow: false,
        image: 'assets/dishes/mango-intact.png',
        explodedImage: 'assets/dishes/mango-exploded.png'
      },
      {
        id: 'pq-119',
        orderNum: 119,
        title: 'Spicy Tom Yum Goong',
        subtitle: 'Table 04 • 2x Tom Yum',
        meta: 'Rush • 12m',
        status: 'rush',
        actionLabel: 'EXPEDITE',
        hasArrow: true,
        image: 'assets/dishes/tomyum-intact.png',
        explodedImage: 'assets/dishes/tomyum-exploded.png'
      },
      {
        id: 'pq-120',
        orderNum: 120,
        title: 'Takoyaki',
        subtitle: 'Table 14 • 1x Takoyaki',
        meta: '6m',
        status: 'ready',
        actionLabel: 'READY',
        hasArrow: false,
        image: 'assets/dishes/takoyaki-intact.png',
        explodedImage: 'assets/dishes/takoyaki-exploded.png'
      }
    ],
    kitchenOrders: [
      {
        id: 'ord-104',
        number: 104,
        table: 'Table 04',
        station: 'RAMEN STATION',
        elapsed: '14m ago',
        badge: 'OVERDUE',
        rush: true,
        vip: true,
        items: ['2x Signature Tonkotsu', '1x Crispy Gyoza'],
        image: 'assets/tonkotsu-ramen.png',
        done: false
      },
      {
        id: 'ord-112',
        number: 112,
        table: 'Table 12',
        station: 'RAMEN & SUSHI',
        elapsed: '8m ago',
        badge: 'ON TIME',
        rush: false,
        vip: false,
        items: ['1x Spicy Miso Ramen', '1x Salmon Roll'],
        image: 'assets/tonkotsu-ramen.png',
        done: false
      },
      {
        id: 'ord-118',
        number: 118,
        table: 'Table 07',
        station: 'APPETIZER STATION',
        elapsed: '8m ago',
        badge: 'ON TIME',
        rush: false,
        vip: false,
        items: ['2x Crispy Gyoza', '1x Karaage Chicken'],
        image: 'assets/crispy-gyoza.png',
        done: false
      },
      {
        id: 'ord-121',
        number: 121,
        table: 'Table 15',
        station: 'RAMEN STATION',
        elapsed: '2m ago',
        badge: 'NEW',
        rush: false,
        vip: false,
        items: ['1x Black Garlic Ramen'],
        image: 'assets/tonkotsu-ramen.png',
        done: false
      }
    ],
    cart: [
      { id: 'spicy-miso', name: 'Spicy Miso Ramen', price: 16.50, qty: 1 },
      { id: 'salmon-roll', name: 'Salmon Roll', price: 12.50, qty: 1 }
    ],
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

  function showToast(message, tone = 'dark') {
    let host = document.getElementById('rfh-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rfh-toast-host';
      Object.assign(host.style, {
        position: 'fixed',
        bottom: '22px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '9999',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        pointerEvents: 'none'
      });
      document.body.appendChild(host);
    }
    const toast = document.createElement('div');
    const bg = tone === 'red' ? '#E23747' : tone === 'green' ? '#2E7D52' : '#232320';
    Object.assign(toast.style, {
      background: bg,
      color: '#FFFFFF',
      padding: '11px 20px',
      borderRadius: '10px',
      fontSize: '13px',
      fontWeight: '600',
      letterSpacing: '0.02em',
      boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
      opacity: '0',
      transform: 'translateY(10px)',
      transition: 'opacity 180ms ease, transform 180ms ease',
      fontFamily: "'Inter', system-ui, sans-serif",
      whiteSpace: 'nowrap'
    });
    toast.textContent = message;
    host.appendChild(toast);
    requestAnimationFrame(() => {
      toast.style.opacity = '1';
      toast.style.transform = 'translateY(0)';
    });
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 220);
    }, 2400);
  }

  /**
   * Renders the exact chamfered folder-tab outline SVG that wraps around
   * the taller active crimson parallelogram tab on all manager pages.
   */
  function initFolderNav() {
    const shell = document.querySelector('.top-nav-shell');
    if (!shell) return;
    const activeTab = shell.querySelector('.nav-tab.active');
    if (!activeTab) return;

    // Ensure shared styling for folder-cradle shell
    shell.style.position = 'relative';
    shell.style.background = 'transparent';
    shell.style.border = 'none';
    shell.style.clipPath = 'none';
    shell.style.overflow = 'visible';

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

    // Ensure nav links sit above the SVG outline
    shell.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.style.position = 'relative';
      tab.style.zIndex = tab.classList.contains('active') ? '3' : '2';
    });

    function drawOutline() {
      const sRect = shell.getBoundingClientRect();
      const aRect = activeTab.getBoundingClientRect();
      if (sRect.width < 10) return;

      const W = sRect.width;
      const H = sRect.height;
      const padY = 8; // extra SVG height top & bottom
      const r = 10;   // outer pill corner radius
      const step = 6; // raised cradle bulge above & below bar
      const ch = 7;   // 45-deg chamfer horizontal run
      const ax1 = Math.max(r + ch + 2, (aRect.left - sRect.left) - 6);
      const ax2 = Math.min(W - r - ch - 2, (aRect.right - sRect.left) + 6);

      const yTop = padY;
      const yBtm = padY + H;
      const yHi = yTop - step;
      const yLo = yBtm + step;

      // Single crisp closed path: rounded outer bar that steps UP & DOWN with 45-deg chamfers around the active crimson tab!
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
      svg.innerHTML = `<path d="${d}" fill="rgba(255,255,255,0.62)" stroke="#CFC9BF" stroke-width="1.5" stroke-linejoin="round" />`;
    }

    drawOutline();
    window.addEventListener('resize', drawOutline);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(drawOutline);
    }
  }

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
      return await res.json();
    } catch {
      return null;
    }
  }

  async function apiPost(url, body) {
    if (!isServerMode()) return null;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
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
    if (!data || !data.metrics || !data.telemetry) return;
    const txt = `${data.telemetry.clock_str} • ${data.metrics.overdue_count} OVERDUE • ${data.metrics.pending_count} PENDING`;
    document.querySelectorAll('.top-status-bar, #top-status-bar').forEach((el) => {
      el.textContent = txt;
    });
  }

  function getGlobalStatusText(state) {
    const s = state || loadState();
    const orders = Array.isArray(s.kitchenOrders) ? s.kitchenOrders : [];
    const doneCount = orders.filter((o) => o.done).length;
    const overdue = Math.max(0, 4 - (orders[0] && orders[0].done ? 1 : 0));
    const pending = Math.max(0, 10 - doneCount);
    return `11:42 AM • ${overdue} OVERDUE • ${pending} PENDING`;
  }

  function initGlobalStatus(state) {
    const txt = getGlobalStatusText(state);
    document.querySelectorAll('.top-status-bar, #top-status-bar').forEach((el) => {
      el.textContent = txt;
    });
  }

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
    fetchBootstrap: fetchBootstrap,
    apiPost: apiPost,
    apiPatch: apiPatch,
    updateGlobalStatusFromLive: updateGlobalStatusFromLive
  };
})(window);
