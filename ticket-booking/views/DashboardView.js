import { Booking } from '../models/Booking.js';
import { ReceiptFormatter } from '../utils/ReceiptFormatter.js';
import { SalesReportModal } from './SalesReportModal.js';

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

/**
 * DashboardView
 * Split-layout main booking interface with full validation, live receipt preview,
 * seat capacity counter, CSV/.txt exports, recent transactions table, and shift summary.
 */
export class DashboardView {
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
          <!-- LEFT PANEL: BOOKING FORM -->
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

          <!-- RIGHT PANEL: LIVE RECEIPT PREVIEW -->
          <section class="tb-panel">
            <div class="tb-panel-head">
              <h2>Live Receipt Preview</h2>
              <button type="button" id="tb-download-txt" class="tb-btn-outline" disabled>Download .txt</button>
            </div>
            <pre id="tb-receipt-preview" class="tb-receipt">Click "Compute Bill" to generate live receipt preview...</pre>
          </section>
        </main>

        <!-- RECENT TRANSACTIONS TABLE -->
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
