/* =====================================================================
 * TicketDesk — OOP Ticket Booking System (Single-File JS Architecture)
 * Organized cleanly with ES6 Classes:
 *   Models    : User, Booking
 *   Utilities : ReceiptFormatter, FileStorage
 *   Views     : LoginView, SalesReportModal, DashboardView
 *   Controller: TicketApp
 * ===================================================================== */

(function () {
  'use strict';

  /* ==================== CONSTANTS ==================== */
  const STORAGE_KEY = 'tb_bookings_v1';
  const SEATS_KEY = 'tb_seats_remaining_v1';

  const DESTINATIONS = [
    { name: 'Manila -> Boracay (Express)', regular: 1200, vip: 2200 },
    { name: 'Manila -> Palawan (Direct)', regular: 1500, vip: 2600 },
    { name: 'IMAX: Neon Horizon', regular: 480, vip: 850 },
    { name: 'Concert: Harbor Nights', regular: 950, vip: 1800 },
  ];

  const ADD_ONS = [
    { id: 'meal', label: 'Snack / Meal Combo (+PHP 180)', price: 180 },
    { id: 'bag', label: 'Priority Baggage / Fast-Lane (+PHP 250)', price: 250 },
    { id: 'ins', label: 'Travel / Booking Insurance (+PHP 120)', price: 120 },
  ];

  const DISCOUNTS = {
    none: { label: 'None (0%)', rate: 0 },
    student: { label: 'Student (10%)', rate: 0.10 },
    senior: { label: 'Senior Citizen / PWD (20%)', rate: 0.20 },
  };

  /* ==================== MODELS ==================== */
  class User {
    constructor(username, password, role = 'Cashier', displayName = '') {
      this.username = username.trim();
      this.password = password;
      this.role = role;
      this.displayName = displayName || username;
    }

    authenticate(inputUsername, inputPassword) {
      return (
        this.username.toLowerCase() === String(inputUsername || '').trim().toLowerCase() &&
        this.password === String(inputPassword || '')
      );
    }

    isAdmin() {
      return this.role.toLowerCase() === 'admin';
    }
  }

  class Booking {
    constructor({
      bookingId,
      customerName,
      destination,
      tier,
      quantity,
      addOns = [],
      unitPrice = 0,
      addOnTotal = 0,
      discountTier = 'None (0%)',
      discountRate = 0,
      subtotal = 0,
      discountAmount = 0,
      totalAmount = 0,
      cashTendered = 0,
      change = 0,
      createdBy = 'Cashier',
      timestamp = new Date().toISOString(),
    }) {
      this.bookingId = bookingId;
      this.customerName = customerName;
      this.destination = destination;
      this.tier = tier;
      this.quantity = Number(quantity);
      this.addOns = addOns;
      this.unitPrice = Number(unitPrice);
      this.addOnTotal = Number(addOnTotal);
      this.discountTier = discountTier;
      this.discountRate = Number(discountRate);
      this.subtotal = Number(subtotal);
      this.discountAmount = Number(discountAmount);
      this.totalAmount = Number(totalAmount);
      this.cashTendered = Number(cashTendered);
      this.change = Number(change);
      this.createdBy = createdBy;
      this.timestamp = timestamp;
    }

    toCSVRow() {
      const safe = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      return [
        safe(this.bookingId),
        safe(this.customerName),
        safe(this.destination),
        safe(this.tier),
        this.quantity,
        safe(this.addOns.join(' | ') || 'None'),
        safe(this.discountTier),
        this.subtotal.toFixed(2),
        this.discountAmount.toFixed(2),
        this.totalAmount.toFixed(2),
        this.cashTendered.toFixed(2),
        this.change.toFixed(2),
        safe(this.createdBy),
        safe(this.timestamp),
      ].join(',');
    }
  }

  /* ==================== UTILITIES ==================== */
  class ReceiptFormatter {
    static line(char = '-', width = 42) {
      return char.repeat(width);
    }

    static pair(label, value, width = 42) {
      const left = String(label);
      const right = String(value);
      const gap = Math.max(1, width - left.length - right.length);
      return `${left}${' '.repeat(gap)}${right}`;
    }

    static format(booking, isPreview = false) {
      const W = 42;
      const fmt = (n) => `PHP ${Number(n || 0).toFixed(2)}`;
      return [
        this.line('=', W),
        '        TICKET BOOKING RECEIPT            ',
        isPreview ? '             [ LIVE PREVIEW ]             ' : '           [ CONFIRMED BOOKING ]          ',
        this.line('=', W),
        this.pair('Txn ID:', booking.bookingId, W),
        this.pair('Date:', new Date(booking.timestamp).toLocaleString(), W),
        this.pair('Customer:', booking.customerName || 'Walk-in Guest', W),
        this.pair('Cashier:', booking.createdBy || '-', W),
        this.line('-', W),
        this.pair('Item/Dest:', booking.destination, W),
        this.pair('Tier:', booking.tier, W),
        this.pair('Quantity:', `${booking.quantity} x ${fmt(booking.unitPrice)}`, W),
        this.pair('Add-Ons:', booking.addOns.length ? booking.addOns.join(', ') : 'None', W),
        this.line('-', W),
        this.pair('Subtotal:', fmt(booking.subtotal), W),
        this.pair(`Discount (${booking.discountTier}):`, `-${fmt(booking.discountAmount)}`, W),
        this.pair('TOTAL PAYABLE:', fmt(booking.totalAmount), W),
        this.pair('Cash Tendered:', fmt(booking.cashTendered), W),
        this.pair('Change:', fmt(booking.change), W),
        this.line('=', W),
        '      Thank you for booking with us!      ',
        this.line('=', W),
      ].join('\n');
    }

    static downloadTxt(booking) {
      const content = this.format(booking, false);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${booking.bookingId}_receipt.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  }

  class FileStorage {
    constructor(totalSeats = 50) {
      this.totalSeats = totalSeats;
    }

    loadBookings() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const arr = JSON.parse(raw);
        return Array.isArray(arr) ? arr.map((b) => new Booking(b)) : [];
      } catch {
        return [];
      }
    }

    saveBookings(bookings) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
    }

    loadRemainingSeats() {
      const raw = localStorage.getItem(SEATS_KEY);
      if (raw === null) return this.totalSeats;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? Math.min(this.totalSeats, n) : this.totalSeats;
    }

    saveRemainingSeats(seats) {
      localStorage.setItem(SEATS_KEY, String(Math.max(0, Math.min(this.totalSeats, seats))));
    }

    nextTransactionId(bookings) {
      const year = new Date().getFullYear();
      const seq = bookings.length + 1;
      return `TXN-${year}-${String(seq).padStart(3, '0')}`;
    }

    exportCSV(bookings) {
      const headers = [
        'Txn ID', 'Customer', 'Destination/Movie', 'Tier', 'Qty', 'Add-Ons',
        'Discount Tier', 'Subtotal', 'Discount', 'Total', 'Cash', 'Change', 'Cashier', 'Timestamp',
      ].join(',');
      const rows = bookings.map((b) => (b instanceof Booking ? b : new Booking(b)).toCSVRow());
      const csv = [headers, ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ticket_bookings_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  }

  /* ==================== VIEWS ==================== */
  class LoginView {
    constructor(users, onSuccess) {
      this.users = users;
      this.onSuccess = onSuccess;
      this.failedAttempts = 0;
      this.maxAttempts = 3;
      this.locked = false;
    }

    render(container) {
      this.failedAttempts = 0;
      this.locked = false;

      container.innerHTML = `
        <section class="tb-login-screen">
          <form id="tb-login-form" class="tb-login-card" autocomplete="off">
            <h1>TicketDesk Login</h1>
            <p class="tb-sub">Staff Authentication • Enter credentials to continue</p>

            <label for="tb-user">Username</label>
            <input id="tb-user" type="text" required placeholder="admin or cashier" />

            <label for="tb-pass">Password</label>
            <input id="tb-pass" type="password" required placeholder="Enter password" />

            <label class="tb-check-row">
              <input id="tb-show-pass" type="checkbox" />
              <span>Show Password</span>
            </label>

            <p id="tb-login-error" class="tb-error" role="alert"></p>
            <button id="tb-login-btn" type="submit" class="tb-btn-primary">Login</button>

            <p class="tb-hint">Demo: <code>admin / admin123</code> or <code>cashier / 1234</code></p>
          </form>
        </section>
      `;

      const form = container.querySelector('#tb-login-form');
      const userEl = container.querySelector('#tb-user');
      const passEl = container.querySelector('#tb-pass');
      const showEl = container.querySelector('#tb-show-pass');
      const errEl = container.querySelector('#tb-login-error');
      const btnEl = container.querySelector('#tb-login-btn');

      showEl.addEventListener('change', () => {
        passEl.type = showEl.checked ? 'text' : 'password';
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (this.locked) return;

        const u = userEl.value.trim();
        const p = passEl.value;
        const match = this.users.find((usr) => usr.authenticate(u, p));

        if (match) {
          this.failedAttempts = 0;
          errEl.textContent = '';
          this.onSuccess(match);
          return;
        }

        this.failedAttempts += 1;
        const remaining = this.maxAttempts - this.failedAttempts;
        if (remaining <= 0) {
          this.locked = true;
          btnEl.disabled = true;
          userEl.disabled = true;
          passEl.disabled = true;
          errEl.textContent = 'Security Alert: Too many failed attempts (3/3). Login disabled.';
          alert('Security Alert: Maximum failed login attempts reached. Login button has been disabled.');
        } else {
          errEl.textContent = `Invalid credentials. ${remaining} attempt(s) remaining.`;
        }
      });

      setTimeout(() => userEl.focus(), 40);
    }
  }

  class SalesReportModal {
    static open(bookings) {
      const existing = document.getElementById('tb-report-modal');
      if (existing) existing.remove();

      const totalTickets = bookings.reduce((sum, b) => sum + Number(b.quantity || 0), 0);
      const totalRevenue = bookings.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);

      const reg = bookings.filter((b) => b.tier === 'Regular');
      const vip = bookings.filter((b) => b.tier === 'VIP');
      const regTickets = reg.reduce((s, b) => s + b.quantity, 0);
      const regRev = reg.reduce((s, b) => s + b.totalAmount, 0);
      const vipTickets = vip.reduce((s, b) => s + b.quantity, 0);
      const vipRev = vip.reduce((s, b) => s + b.totalAmount, 0);

      const overlay = document.createElement('div');
      overlay.id = 'tb-report-modal';
      overlay.className = 'tb-modal-backdrop';
      overlay.innerHTML = `
        <div class="tb-modal-card" role="dialog" aria-modal="true" aria-label="Shift Summary">
          <header class="tb-modal-head">
            <h2>End-of-Shift Summary</h2>
            <button type="button" id="tb-report-close" class="tb-btn-ghost">&times;</button>
          </header>
          <div class="tb-report-grid">
            <div class="tb-stat"><span>Total Tickets Sold</span><strong>${totalTickets}</strong></div>
            <div class="tb-stat"><span>Total Gross Revenue</span><strong>PHP ${totalRevenue.toFixed(2)}</strong></div>
            <div class="tb-stat"><span>Regular Tier</span><strong>${regTickets} tickets • PHP ${regRev.toFixed(2)}</strong></div>
            <div class="tb-stat"><span>VIP Tier</span><strong>${vipTickets} tickets • PHP ${vipRev.toFixed(2)}</strong></div>
          </div>
          <footer class="tb-modal-foot">
            <button type="button" id="tb-report-ok" class="tb-btn-primary">Close</button>
          </footer>
        </div>
      `;

      const close = () => overlay.remove();
      overlay.querySelector('#tb-report-close').addEventListener('click', close);
      overlay.querySelector('#tb-report-ok').addEventListener('click', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
      document.body.appendChild(overlay);
    }
  }

  class DashboardView {
    constructor(user, storage, onLogout) {
      this.user = user;
      this.storage = storage;
      this.onLogout = onLogout;
      this.bookings = this.storage.loadBookings();
      this.remainingSeats = this.storage.loadRemainingSeats();
      this.isBillComputed = false;
      this.pendingCalculation = null;
    }

    render(container) {
      const nextId = this.storage.nextTransactionId(this.bookings);

      container.innerHTML = `
        <div class="tb-shell">
          <header class="tb-topbar">
            <div>
              <h1>TicketDesk Booking System</h1>
              <p class="tb-sub">Signed in as <strong>${this.user.displayName}</strong> (${this.user.role})</p>
            </div>
            <div class="tb-top-actions">
              <span id="tb-seat-badge" class="tb-seat-badge">Seats Available: ${this.remainingSeats}/${this.storage.totalSeats}</span>
              <button type="button" id="tb-shift-btn" class="tb-btn-outline">Shift Summary</button>
              <button type="button" id="tb-export-csv" class="tb-btn-outline">Export CSV</button>
              <button type="button" id="tb-logout-btn" class="tb-btn-danger">Logout</button>
            </div>
          </header>

          <main class="tb-split">
            <section class="tb-panel">
              <div class="tb-panel-head">
                <h2>New Booking</h2>
                <span id="tb-txn-id" class="tb-txn-pill">${nextId}</span>
              </div>

              <div class="tb-field">
                <label for="tb-customer">Customer Name</label>
                <input id="tb-customer" type="text" placeholder="Enter customer name" />
              </div>

              <div class="tb-field">
                <label for="tb-dest">Destination / Movie</label>
                <select id="tb-dest">
                  ${DESTINATIONS.map((d, i) => `<option value="${i}">${d.name} (Reg PHP ${d.regular} / VIP PHP ${d.vip})</option>`).join('')}
                </select>
              </div>

              <div class="tb-row-2">
                <div class="tb-field">
                  <label>Seat Tier</label>
                  <div class="tb-radio-row">
                    <label><input type="radio" name="tb-tier" value="Regular" checked /> Regular</label>
                    <label><input type="radio" name="tb-tier" value="VIP" /> VIP</label>
                  </div>
                </div>
                <div class="tb-field">
                  <label for="tb-qty">Quantity</label>
                  <input id="tb-qty" type="number" min="1" step="1" value="1" />
                </div>
              </div>

              <div class="tb-field">
                <label>Add-Ons</label>
                <div class="tb-addons">
                  ${ADD_ONS.map((a) => `<label><input type="checkbox" class="tb-addon" value="${a.id}" /> ${a.label}</label>`).join('')}
                </div>
              </div>

              <div class="tb-row-2">
                <div class="tb-field">
                  <label for="tb-discount">Discount Tier</label>
                  <select id="tb-discount">
                    <option value="none">None (0%)</option>
                    <option value="student">Student (10%)</option>
                    <option value="senior">Senior Citizen / PWD (20%)</option>
                  </select>
                </div>
                <div class="tb-field">
                  <label for="tb-cash">Cash Tendered (PHP)</label>
                  <input id="tb-cash" type="text" inputmode="decimal" placeholder="e.g. 2000" />
                </div>
              </div>

              <p id="tb-form-error" class="tb-error" role="alert"></p>

              <div class="tb-btn-group">
                <button type="button" id="tb-compute-btn" class="tb-btn-outline">Compute Bill</button>
                <button type="button" id="tb-confirm-btn" class="tb-btn-primary">Confirm Booking</button>
                <button type="button" id="tb-reset-btn" class="tb-btn-ghost">Reset / Clear</button>
              </div>
            </section>

            <section class="tb-panel">
              <div class="tb-panel-head">
                <h2>Live Receipt Preview</h2>
                <button type="button" id="tb-download-txt" class="tb-btn-outline" disabled>Download .txt</button>
              </div>
              <pre id="tb-receipt-preview" class="tb-receipt">Click "Compute Bill" to generate live receipt preview...</pre>
            </section>
          </main>

          <section class="tb-panel tb-history">
            <h2>Recent Transactions</h2>
            <div class="tb-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Txn ID</th>
                    <th>Customer</th>
                    <th>Destination/Movie</th>
                    <th>Tier</th>
                    <th>Qty</th>
                    <th>Total</th>
                    <th>Change</th>
                  </tr>
                </thead>
                <tbody id="tb-history-body"></tbody>
              </table>
            </div>
          </section>
        </div>
      `;

      this.bindElements(container);
      this.renderHistory();
    }

    bindElements(root) {
      this.els = {
        seatBadge: root.querySelector('#tb-seat-badge'),
        txnId: root.querySelector('#tb-txn-id'),
        customer: root.querySelector('#tb-customer'),
        dest: root.querySelector('#tb-dest'),
        qty: root.querySelector('#tb-qty'),
        discount: root.querySelector('#tb-discount'),
        cash: root.querySelector('#tb-cash'),
        err: root.querySelector('#tb-form-error'),
        receipt: root.querySelector('#tb-receipt-preview'),
        downloadTxt: root.querySelector('#tb-download-txt'),
        historyBody: root.querySelector('#tb-history-body'),
      };

      const invalidateBill = () => {
        this.isBillComputed = false;
        this.pendingCalculation = null;
        this.els.downloadTxt.disabled = true;
      };

      [this.els.customer, this.els.dest, this.els.qty, this.els.discount, this.els.cash].forEach((el) => {
        el.addEventListener('input', invalidateBill);
        el.addEventListener('change', invalidateBill);
      });
      root.querySelectorAll('input[name="tb-tier"], .tb-addon').forEach((el) => {
        el.addEventListener('change', invalidateBill);
      });

      root.querySelector('#tb-compute-btn').addEventListener('click', () => this.computeBill(root));
      root.querySelector('#tb-confirm-btn').addEventListener('click', () => this.confirmBooking(root));
      root.querySelector('#tb-reset-btn').addEventListener('click', () => this.resetForm(root));
      root.querySelector('#tb-shift-btn').addEventListener('click', () => SalesReportModal.open(this.bookings));
      root.querySelector('#tb-export-csv').addEventListener('click', () => this.storage.exportCSV(this.bookings));
      root.querySelector('#tb-logout-btn').addEventListener('click', () => this.onLogout());
      this.els.downloadTxt.addEventListener('click', () => {
        if (this.pendingCalculation) ReceiptFormatter.downloadTxt(this.pendingCalculation);
      });
    }

    readForm(root) {
      const destObj = DESTINATIONS[Number(this.els.dest.value)] || DESTINATIONS[0];
      const tier = root.querySelector('input[name="tb-tier"]:checked')?.value || 'Regular';
      const qtyRaw = Number(this.els.qty.value);
      const quantity = Number.isFinite(qtyRaw) ? Math.floor(qtyRaw) : NaN;
      const selectedAddOns = Array.from(root.querySelectorAll('.tb-addon:checked')).map((c) => {
        return ADD_ONS.find((a) => a.id === c.value);
      }).filter(Boolean);
      const discObj = DISCOUNTS[this.els.discount.value] || DISCOUNTS.none;
      return {
        customerName: this.els.customer.value.trim(),
        destObj,
        tier,
        quantity,
        selectedAddOns,
        discObj,
        cashRaw: this.els.cash.value.trim(),
      };
    }

    computeBill(root) {
      this.els.err.textContent = '';
      const f = this.readForm(root);

      if (!Number.isFinite(f.quantity) || f.quantity < 1) {
        this.els.qty.value = '1';
        this.els.err.textContent = 'Quantity must be at least 1.';
        return;
      }
      if (f.quantity > this.remainingSeats) {
        this.els.err.textContent = `Not enough seats! Only ${this.remainingSeats} seat(s) left.`;
        return;
      }

      const unitPrice = f.tier === 'VIP' ? f.destObj.vip : f.destObj.regular;
      const addOnTotal = f.selectedAddOns.reduce((s, a) => s + a.price, 0) * f.quantity;
      const subtotal = unitPrice * f.quantity + addOnTotal;
      const discountAmount = subtotal * f.discObj.rate;
      const totalAmount = subtotal - discountAmount;

      let cashTendered = 0;
      let change = 0;
      if (f.cashRaw !== '') {
        const parsed = Number(f.cashRaw);
        if (!Number.isFinite(parsed) || parsed < 0) {
          this.els.err.textContent = 'Invalid cash amount. Enter a non-negative number.';
          return;
        }
        cashTendered = parsed;
        change = parsed - totalAmount;
      }

      this.pendingCalculation = new Booking({
        bookingId: this.storage.nextTransactionId(this.bookings),
        customerName: f.customerName || 'Walk-in Guest',
        destination: f.destObj.name,
        tier: f.tier,
        quantity: f.quantity,
        addOns: f.selectedAddOns.map((a) => a.id.toUpperCase()),
        unitPrice,
        addOnTotal,
        discountTier: f.discObj.label,
        discountRate: f.discObj.rate,
        subtotal,
        discountAmount,
        totalAmount,
        cashTendered,
        change: Math.max(0, change),
        createdBy: this.user.displayName,
      });

      this.isBillComputed = true;
      this.els.receipt.textContent = ReceiptFormatter.format(this.pendingCalculation, true);
      this.els.downloadTxt.disabled = false;
    }

    confirmBooking(root) {
      this.els.err.textContent = '';

      if (!this.isBillComputed || !this.pendingCalculation) {
        this.els.err.textContent = 'Please click "Compute Bill" first before confirming.';
        return;
      }

      const cashRaw = this.els.cash.value.trim();
      if (cashRaw === '') {
        this.els.err.textContent = 'Cash tendered is required.';
        return;
      }
      const cash = Number(cashRaw);
      if (!Number.isFinite(cash) || cash < 0) {
        this.els.err.textContent = 'Invalid cash input. Enter a valid number.';
        return;
      }
      if (cash < this.pendingCalculation.totalAmount) {
        const balance = this.pendingCalculation.totalAmount - cash;
        this.els.err.textContent = `Insufficient cash. Remaining balance needed: PHP ${balance.toFixed(2)}`;
        return;
      }
      if (this.pendingCalculation.quantity > this.remainingSeats) {
        this.els.err.textContent = `Overbooking blocked. Only ${this.remainingSeats} seat(s) left.`;
        return;
      }

      this.pendingCalculation.cashTendered = cash;
      this.pendingCalculation.change = cash - this.pendingCalculation.totalAmount;
      this.pendingCalculation.timestamp = new Date().toISOString();

      this.bookings.unshift(this.pendingCalculation);
      this.remainingSeats -= this.pendingCalculation.quantity;
      this.storage.saveBookings(this.bookings);
      this.storage.saveRemainingSeats(this.remainingSeats);

      this.els.seatBadge.textContent = `Seats Available: ${this.remainingSeats}/${this.storage.totalSeats}`;
      this.els.receipt.textContent = ReceiptFormatter.format(this.pendingCalculation, false);
      this.els.downloadTxt.disabled = false;
      this.renderHistory();

      alert(`Booking ${this.pendingCalculation.bookingId} confirmed!\nChange: PHP ${this.pendingCalculation.change.toFixed(2)}`);
      this.resetForm(root, false);
    }

    resetForm(root, clearReceipt = true) {
      this.els.customer.value = '';
      this.els.dest.selectedIndex = 0;
      this.els.qty.value = '1';
      this.els.discount.value = 'none';
      this.els.cash.value = '';
      this.els.err.textContent = '';
      const regRadio = root.querySelector('input[name="tb-tier"][value="Regular"]');
      if (regRadio) regRadio.checked = true;
      root.querySelectorAll('.tb-addon').forEach((c) => { c.checked = false; });
      this.els.txnId.textContent = this.storage.nextTransactionId(this.bookings);
      this.isBillComputed = false;
      if (clearReceipt) {
        this.pendingCalculation = null;
        this.els.receipt.textContent = 'Click "Compute Bill" to generate live receipt preview...';
        this.els.downloadTxt.disabled = true;
      }
    }

    renderHistory() {
      if (!this.bookings.length) {
        this.els.historyBody.innerHTML = '<tr><td colspan="7" class="tb-empty">No confirmed bookings yet.</td></tr>';
        return;
      }
      this.els.historyBody.innerHTML = this.bookings
        .map(
          (b) => `
          <tr>
            <td><code>${b.bookingId}</code></td>
            <td>${b.customerName}</td>
            <td>${b.destination}</td>
            <td>${b.tier}</td>
            <td>${b.quantity}</td>
            <td>PHP ${b.totalAmount.toFixed(2)}</td>
            <td>PHP ${b.change.toFixed(2)}</td>
          </tr>`
        )
        .join('');
    }
  }

  /* ==================== APP CONTROLLER ==================== */
  class TicketApp {
    constructor(rootEl) {
      this.root = rootEl;
      this.storage = new FileStorage(50);
      this.users = [
        new User('admin', 'admin123', 'Admin', 'Admin User'),
        new User('cashier', '1234', 'Cashier', 'Front Desk Cashier'),
      ];
    }

    start() {
      this.showLogin();
    }

    showLogin() {
      const loginView = new LoginView(this.users, (user) => this.showDashboard(user));
      loginView.render(this.root);
    }

    showDashboard(user) {
      const dashboardView = new DashboardView(user, this.storage, () => this.showLogin());
      dashboardView.render(this.root);
    }
  }

  const app = new TicketApp(document.getElementById('app'));
  app.start();
})();
