import { Booking } from '../models/Booking.js';

const STORAGE_KEY = 'tb_bookings_v1';
const SEATS_KEY = 'tb_seats_remaining_v1';

/**
 * FileStorage Utility
 * Persists bookings & seat capacity in localStorage and exports transaction logs as CSV.
 */
export class FileStorage {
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
