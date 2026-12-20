/**
 * ReceiptFormatter Utility
 * Produces clean, monospace-aligned text receipts for live preview, modal display, and .txt download.
 */
export class ReceiptFormatter {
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
    const lines = [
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
    ];
    return lines.join('\n');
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
