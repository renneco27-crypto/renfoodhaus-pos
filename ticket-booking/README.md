# TicketDesk — OOP Ticket Booking System

A standalone, modular Object-Oriented Programming (OOP) JavaScript ticket booking application satisfying 100% of the Finals Output checklist.

## Project Structure
```text
ticket-booking/
├── index.html                  # Host entry point (minimal baseline styling — plug in custom UI)
├── app.js                      # Application bootstrap & view router
├── models/
│   ├── Booking.js              # Booking entity (ID, customer, dest, tier, qty, add-ons, totals, change)
│   └── User.js                 # Staff auth & role model (Admin vs. Cashier)
├── views/
│   ├── LoginView.js            # Auth form (Show Password, 3-attempt limiter, Enter submit)
│   ├── DashboardView.js        # Split booking form + live monospace receipt + history table
│   └── SalesReportModal.js     # End-of-shift summary modal (Tickets, Revenue, Regular vs. VIP)
└── utils/
    ├── ReceiptFormatter.js     # Monospace receipt generator & .txt downloader
    └── FileStorage.js          # localStorage persistence, TXN-YYYY-NNN IDs & CSV exporter
```

## Demo Credentials
- **Admin:** `admin` / `admin123`
- **Cashier:** `cashier` / `1234`

## How to Run Locally
Because ES modules (`type="module"`) require HTTP (not `file://`), run any local server inside `ticket-booking/`:
```bash
python -m http.server 8080
```
Then open `http://localhost:8080`.

## Implemented Features
- **Login:** Show/Hide password checkbox, 3-attempt lockout with security alert, Enter-to-submit.
- **Booking Form:** Customer name, auto-generated `TXN-YYYY-NNN` ID, destination/movie selector, Regular/VIP tier, quantity clamping (`min="1"`), add-ons, Discount Tier (`None 0%`, `Student 10%`, `Senior/PWD 20%`), Seat Capacity counter (`50/50`), overbooking protection, and Reset/Clear button.
- **Validation:** Safe numeric cash parsing, insufficient cash remaining-balance error, `isBillComputed` guard before confirming (resets automatically whenever any input changes).
- **Receipts & Logs:** Live monospace receipt preview, `.txt` receipt download, Recent Transactions table, CSV export, and Shift Summary modal (Regular vs. VIP breakdown).
- **Logout:** Returns cleanly to the Login screen without closing the app.
