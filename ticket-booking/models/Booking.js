/**
 * Booking Model
 * Encapsulates a single confirmed ticket booking transaction.
 */
export class Booking {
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
