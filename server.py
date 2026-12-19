import csv
import io
import json
import os
import random
import sqlite3
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
import openpyxl
import psutil
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT_DIR = Path(__file__).resolve().parent
DB_PATH = ROOT_DIR / "ramenhaus.db"
ENV_PATH = ROOT_DIR / ".env"
UPLOADS_DIR = ROOT_DIR / "assets" / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def load_env_file() -> Dict[str, str]:
    env: Dict[str, str] = {}
    if ENV_PATH.exists():
        for raw in ENV_PATH.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


ENV_CONFIG = load_env_file()

app = FastAPI(title="RenFOODHaus POS Server", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Prime psutil CPU sampler once
psutil.cpu_percent(interval=None)

HOUR_SLOTS = [
    "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM",
    "4 PM", "5 PM", "6 PM", "7 PM", "8 PM", "9 PM", "10 PM", "11 PM",
]

DEFAULT_HOURLY = [
    ("8 AM", 12, 4, 240.0),
    ("9 AM", 10, 3, 195.0),
    ("10 AM", 16, 5, 310.0),
    ("11 AM", 36, 18, 860.0),
    ("12 PM", 50, 29, 1320.0),
    ("1 PM", 25, 16, 670.0),
    ("2 PM", 38, 26, 1010.0),
    ("3 PM", 22, 18, 635.0),
    ("4 PM", 14, 14, 460.0),
    ("5 PM", 34, 28, 980.0),
    ("6 PM", 46, 36, 1490.0),
    ("7 PM", 56, 40, 1780.0),
    ("8 PM", 36, 30, 1140.0),
    ("9 PM", 24, 20, 740.0),
    ("10 PM", 16, 14, 598.56),
    ("11 PM", 9, 7, 360.0),
]

DEFAULT_STAFF = [
    ("maya", "Maya L.", "Server", "Section A (T01–T06)", "Floor", "active", 84, 6, 22, 14.2, 0, 18.5, "assets/avatar-maya.png"),
    ("marcus", "Marcus T.", "Server", "Section B (T07–T12)", "Floor", "active", 40, 3, 8, 6.5, 0, 18.5, "assets/avatar-marcus.png"),
    ("ken", "Ken J.", "Cashier", "Register 01", "Register", "active", 58, 0, 8, 4.5, 0, 17.0, "assets/avatar-ken.png"),
    ("hiro", "Chef Hiro", "Kitchen Head", "Ramen Line 1", "Ramen", "active", 78, 0, 0, 12.4, 8, 28.0, "assets/avatar-hiro.png"),
]

DEFAULT_INVENTORY = [
    ("chashu", "Chashu Pork Belly", "Ramen Protein", 40, 6, 0, "assets/dishes/inv-chashu.png"),
    ("noodles", "House-Made Noodles", "Dry & Fresh", 60, 48, 0, "assets/dishes/inv-noodles.png"),
    ("eggs", "Ajitama Soft Eggs", "Toppings", 30, 0, 1, "assets/dishes/inv-eggs.png"),
    ("mayu", "Black Garlic Mayu", "Sauces & Oils", 25, 5, 0, "assets/dishes/inv-mayu.png"),
]

DEFAULT_MENU = [
    ("sig-tonkotsu", "Signature Tonkotsu", "Ramen", "Ramen Line", 16.50, 480, "Chashu Pork Belly", 0, "assets/dishes/lo-tonkotsu.png"),
    ("spicy-miso", "Spicy Miso Ramen", "Ramen", "Ramen Line", 16.50, 420, "House-Made Noodles", 0, "assets/dishes/kq-112-spicy-miso.png"),
    ("black-garlic", "Black Garlic Ramen", "Ramen", "Ramen Line", 17.00, 450, "Black Garlic Mayu", 0, "assets/dishes/kq-121-black-garlic.png"),
    ("salmon-roll", "Salmon Roll", "Sushi", "Sushi Bar", 12.50, 300, "Fresh Salmon", 0, "assets/dishes/dragon-sushi-intact.png"),
    ("crispy-gyoza", "Crispy Gyoza", "Sides", "Appetizer", 9.00, 300, "Pork Filling", 0, "assets/dishes/lo-gyoza.png"),
    ("takoyaki", "Osaka Takoyaki", "Sides", "Appetizer", 8.50, 240, "Octopus Batter", 1, "assets/dishes/takoyaki-intact.png"),
    ("yuzu-soda", "Yuzu Soda", "Drinks", "Bar", 4.50, 60, "Yuzu Syrup", 0, "assets/dishes/mango-sticky-intact.png"),
    ("iced-matcha", "Iced Matcha", "Drinks", "Bar", 5.50, 90, "Uji Matcha", 0, "assets/dishes/mango-sticky-intact.png"),
]

ALLOWED_ADMIN_TABLES = {
    "orders", "order_items", "staff", "inventory", "menu_items", "hourly_volume", "system_state"
}


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_number INTEGER NOT NULL,
            channel TEXT NOT NULL DEFAULT 'DINE-IN',
            table_or_ref TEXT NOT NULL DEFAULT 'Table 04',
            station TEXT NOT NULL DEFAULT 'RAMEN STATION',
            status TEXT NOT NULL DEFAULT 'pending',
            payment_status TEXT NOT NULL DEFAULT 'UNPAID',
            rush INTEGER NOT NULL DEFAULT 0,
            vip INTEGER NOT NULL DEFAULT 0,
            total REAL NOT NULL DEFAULT 0,
            prep_seconds INTEGER NOT NULL DEFAULT 480,
            remaining_seconds REAL NOT NULL DEFAULT 480,
            timer_paused INTEGER NOT NULL DEFAULT 0,
            last_tick_at REAL NOT NULL,
            created_at TEXT NOT NULL,
            dish_image TEXT NOT NULL DEFAULT 'assets/dishes/lo-tonkotsu.png',
            items_summary TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            item_name TEXT NOT NULL,
            qty INTEGER NOT NULL DEFAULT 1,
            unit_price REAL NOT NULL DEFAULT 0,
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS staff (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            section TEXT NOT NULL,
            station TEXT NOT NULL DEFAULT 'Floor',
            status TEXT NOT NULL DEFAULT 'active',
            load_pct INTEGER NOT NULL DEFAULT 50,
            tables_count INTEGER NOT NULL DEFAULT 0,
            guests_count INTEGER NOT NULL DEFAULT 0,
            avg_mins REAL NOT NULL DEFAULT 8.0,
            tickets_count INTEGER NOT NULL DEFAULT 0,
            hourly_rate REAL NOT NULL DEFAULT 18.0,
            avatar TEXT NOT NULL DEFAULT 'assets/avatar-alex.png'
        );

        CREATE TABLE IF NOT EXISTS inventory (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            par INTEGER NOT NULL DEFAULT 30,
            qty INTEGER NOT NULL DEFAULT 10,
            is_86 INTEGER NOT NULL DEFAULT 0,
            image TEXT NOT NULL DEFAULT 'assets/dishes/inv-chashu.png'
        );

        CREATE TABLE IF NOT EXISTS menu_items (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            station TEXT NOT NULL DEFAULT 'Ramen Line',
            price REAL NOT NULL DEFAULT 14.0,
            prep_seconds INTEGER NOT NULL DEFAULT 360,
            linked_stock TEXT NOT NULL DEFAULT '',
            is_86 INTEGER NOT NULL DEFAULT 0,
            image TEXT NOT NULL DEFAULT 'assets/dishes/lo-tonkotsu.png'
        );

        CREATE TABLE IF NOT EXISTS hourly_volume (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            hour_slot TEXT UNIQUE NOT NULL,
            sort_order INTEGER NOT NULL,
            regular_count INTEGER NOT NULL DEFAULT 0,
            rush_count INTEGER NOT NULL DEFAULT 0,
            sales_amount REAL NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS system_state (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        """
    )

    # Seed defaults if empty
    if cur.execute("SELECT COUNT(*) FROM staff").fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            DEFAULT_STAFF,
        )
    if cur.execute("SELECT COUNT(*) FROM inventory").fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO inventory VALUES (?,?,?,?,?,?,?)",
            DEFAULT_INVENTORY,
        )
    if cur.execute("SELECT COUNT(*) FROM menu_items").fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO menu_items VALUES (?,?,?,?,?,?,?,?,?)",
            DEFAULT_MENU,
        )
    if cur.execute("SELECT COUNT(*) FROM hourly_volume").fetchone()[0] == 0:
        for idx, (slot, reg, rush, sales) in enumerate(DEFAULT_HOURLY):
            cur.execute(
                "INSERT INTO hourly_volume (hour_slot, sort_order, regular_count, rush_count, sales_amount) VALUES (?,?,?,?,?)",
                (slot, idx, reg, rush, sales),
            )

    defaults_sys = {
        "speed_multiplier": "1",
        "yesterday_sales": "11819.37",
        "throttle_until": "0",
        "last_broadcast": "",
        "broadcast_at": "0",
    }
    for k, v in defaults_sys.items():
        cur.execute("INSERT OR IGNORE INTO system_state (key, value) VALUES (?,?)", (k, v))

    # Seed demo orders on very first boot unless DB already initialized
    if cur.execute("SELECT COUNT(*) FROM system_state WHERE key='initialized'").fetchone()[0] == 0:
        cur.execute("INSERT INTO system_state (key, value) VALUES ('initialized', '1')")
        conn.commit()
        seed_demo_orders(conn)
    else:
        conn.commit()
    conn.close()


def seed_demo_orders(conn: sqlite3.Connection) -> None:
    now = time.time()
    iso = datetime.now().isoformat(timespec="seconds")
    cur = conn.cursor()
    cur.execute("DELETE FROM order_items")
    cur.execute("DELETE FROM orders")

    demo_orders = [
        (
            104, "DINE-IN", "Table 04", "RAMEN STATION", "overdue", "UNPAID", 1, 1, 51.00,
            480, -19.0, 0, now, iso, "assets/dishes/tonkotsu-intact.png",
            "2x Signature Tonkotsu, 1x Crispy Gyoza, 2x Yuzu Soda",
            [("Signature Tonkotsu", 2, 16.50), ("Crispy Gyoza", 1, 9.00), ("Yuzu Soda", 2, 4.50)],
        ),
        (
            112, "DELIVERY", "#409", "RAMEN & SUSHI", "pending", "PAID • COURIER HERE", 0, 0, 39.00,
            420, 258.0, 0, now, iso, "assets/dishes/kq-112-spicy-miso.png",
            "1x Spicy Miso Ramen, 1x Salmon Roll, 1x Karaage Chicken",
            [("Spicy Miso Ramen", 1, 16.50), ("Salmon Roll", 1, 12.50), ("Karaage Chicken", 1, 10.00)],
        ),
        (
            118, "TAKEOUT", "#882", "APPETIZER STATION", "pending", "PAID • READY", 0, 0, 26.00,
            300, 102.0, 0, now, iso, "assets/dishes/gyoza-intact.png",
            "2x Crispy Gyoza, 1x Karaage Chicken",
            [("Crispy Gyoza", 2, 9.00), ("Karaage Chicken", 1, 8.00)],
        ),
        (
            121, "DINE-IN", "Table 15", "RAMEN STATION", "new", "UNPAID", 0, 0, 17.00,
            450, 385.0, 0, now, iso, "assets/dishes/kq-121-black-garlic.png",
            "1x Black Garlic Ramen",
            [("Black Garlic Ramen", 1, 17.00)],
        ),
    ]
    for row in demo_orders:
        items = row[-1]
        cur.execute(
            """
            INSERT INTO orders (
                order_number, channel, table_or_ref, station, status, payment_status,
                rush, vip, total, prep_seconds, remaining_seconds, timer_paused,
                last_tick_at, created_at, dish_image, items_summary
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            row[:-1],
        )
        oid = cur.lastrowid
        for name, qty, price in items:
            cur.execute(
                "INSERT INTO order_items (order_id, item_name, qty, unit_price) VALUES (?,?,?,?)",
                (oid, name, qty, price),
            )

    # Restore realistic hourly volume
    cur.execute("DELETE FROM hourly_volume")
    for idx, (slot, reg, rush, sales) in enumerate(DEFAULT_HOURLY):
        cur.execute(
            "INSERT INTO hourly_volume (hour_slot, sort_order, regular_count, rush_count, sales_amount) VALUES (?,?,?,?,?)",
            (slot, idx, reg, rush, sales),
        )
    conn.commit()


def get_sys_map(conn: sqlite3.Connection) -> Dict[str, str]:
    rows = conn.execute("SELECT key, value FROM system_state").fetchall()
    return {r["key"]: r["value"] for r in rows}


def tick_order_timers(conn: sqlite3.Connection) -> None:
    """Advance all active order countdown timers in real seconds * speed_multiplier."""
    now = time.time()
    sys_map = get_sys_map(conn)
    speed = max(1, min(60, int(float(sys_map.get("speed_multiplier", "1")))))
    rows = conn.execute(
        "SELECT id, status, remaining_seconds, timer_paused, last_tick_at FROM orders WHERE status NOT IN ('done', 'settled')"
    ).fetchall()
    for r in rows:
        last_t = float(r["last_tick_at"] or now)
        dt = max(0.0, min(30.0, now - last_t))
        if r["timer_paused"]:
            conn.execute("UPDATE orders SET last_tick_at=? WHERE id=?", (now, r["id"]))
            continue
        new_rem = float(r["remaining_seconds"]) - dt * speed
        new_status = r["status"]
        if new_rem <= 0 and new_status not in ("done", "settled"):
            new_status = "overdue"
        conn.execute(
            "UPDATE orders SET remaining_seconds=?, status=?, last_tick_at=? WHERE id=?",
            (new_rem, new_status, now, r["id"]),
        )
    conn.commit()


def pick_dish_image(text: str) -> str:
    low = (text or "").lower()
    if "gyoza" in low:
        return "assets/dishes/gyoza-intact.png"
    if "spicy miso" in low or "miso" in low:
        return "assets/dishes/kq-112-spicy-miso.png"
    if "black garlic" in low:
        return "assets/dishes/kq-121-black-garlic.png"
    if "sushi" in low or "salmon" in low or "dragon" in low:
        return "assets/dishes/dragon-sushi-intact.png"
    if "takoyaki" in low:
        return "assets/dishes/takoyaki-intact.png"
    if "tom yum" in low:
        return "assets/dishes/tomyum-intact.png"
    return "assets/dishes/tonkotsu-intact.png"


def build_telemetry(conn: sqlite3.Connection) -> Dict[str, Any]:
    cpu = round(psutil.cpu_percent(interval=None), 1)
    mem = round(psutil.virtual_memory().percent, 1)
    # Map live CPU load to realistic kitchen temp (22°C idle -> up to 38°C under load)
    temp_c = int(round(22 + (cpu / 100.0) * 16))
    backlog = "Low" if cpu < 45 else ("Moderate" if cpu < 75 else "High")
    active_orders = conn.execute(
        "SELECT COUNT(*) FROM orders WHERE status NOT IN ('done', 'settled')"
    ).fetchone()[0]
    if active_orders >= 8 and backlog == "Low":
        backlog = "Moderate"
    return {
        "cpu_pct": cpu,
        "mem_pct": mem,
        "kitchen_temp_c": temp_c,
        "backlog": backlog,
        "clock_str": datetime.now().strftime("%I:%M %p").lstrip("0"),
        "db_file": "ramenhaus.db",
    }


def serialize_orders(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    orders = [dict(r) for r in conn.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()]
    for o in orders:
        items = [
            dict(i)
            for i in conn.execute(
                "SELECT id, item_name, qty, unit_price FROM order_items WHERE order_id=?",
                (o["id"],),
            ).fetchall()
        ]
        o["items"] = items
    return orders


@app.on_event("startup")
def on_startup() -> None:
    init_db()


# ================= CORE POS API =================

@app.get("/api/telemetry")
def api_telemetry():
    conn = get_conn()
    try:
        return build_telemetry(conn)
    finally:
        conn.close()


@app.get("/api/bootstrap")
def api_bootstrap():
    conn = get_conn()
    try:
        tick_order_timers(conn)
        orders = serialize_orders(conn)
        staff = [dict(r) for r in conn.execute("SELECT * FROM staff ORDER BY rowid ASC").fetchall()]
        inventory = [dict(r) for r in conn.execute("SELECT * FROM inventory ORDER BY rowid ASC").fetchall()]
        menu_items = [dict(r) for r in conn.execute("SELECT * FROM menu_items ORDER BY rowid ASC").fetchall()]
        hourly = [dict(r) for r in conn.execute("SELECT * FROM hourly_volume ORDER BY sort_order ASC").fetchall()]
        sys_map = get_sys_map(conn)
        telemetry = build_telemetry(conn)

        hourly_sales = sum(float(h["sales_amount"]) for h in hourly)
        order_sales = sum(float(o["total"]) for o in orders)
        total_sales = round(hourly_sales if hourly_sales > 0 else order_sales, 2)
        yesterday = float(sys_map.get("yesterday_sales", "11819.37") or 11819.37)
        delta_pct = round(((total_sales - yesterday) / yesterday) * 100.0, 1) if yesterday > 0 else 0.0

        active_orders = [o for o in orders if o["status"] not in ("done", "settled")]
        overdue_cnt = sum(1 for o in active_orders if o["status"] == "overdue" or o["remaining_seconds"] <= 0)
        pending_cnt = len(active_orders) - overdue_cnt
        unpaid_total = round(sum(float(o["total"]) for o in orders if o["payment_status"] == "UNPAID"), 2)
        open_tables = len({o["table_or_ref"] for o in active_orders if o["channel"] == "DINE-IN"})

        return {
            "telemetry": telemetry,
            "system": {
                "speed_multiplier": int(float(sys_map.get("speed_multiplier", "1"))),
                "throttle_until": float(sys_map.get("throttle_until", "0")),
                "last_broadcast": sys_map.get("last_broadcast", ""),
                "broadcast_at": float(sys_map.get("broadcast_at", "0")),
            },
            "metrics": {
                "total_sales": total_sales,
                "sales_delta_pct": delta_pct,
                "overdue_count": overdue_cnt,
                "pending_count": max(0, pending_cnt),
                "active_order_count": len(active_orders),
                "unpaid_total": unpaid_total,
                "open_tables": open_tables,
            },
            "orders": orders,
            "staff": staff,
            "inventory": inventory,
            "menu_items": menu_items,
            "hourly_volume": hourly,
        }
    finally:
        conn.close()


class NewOrderItem(BaseModel):
    name: str
    qty: int = 1
    price: float = 12.0


class NewOrderReq(BaseModel):
    channel: str = "DINE-IN"
    table_or_ref: str = "Table 04"
    station: str = "RAMEN STATION"
    prep_seconds: int = 420
    rush: bool = False
    items: List[NewOrderItem]


@app.post("/api/orders")
def api_create_order(req: NewOrderReq):
    conn = get_conn()
    try:
        cur = conn.cursor()
        max_no = cur.execute("SELECT COALESCE(MAX(order_number), 120) FROM orders").fetchone()[0]
        next_no = int(max_no) + 1
        total = round(sum(i.qty * i.price for i in req.items), 2)
        summary = ", ".join(f"{i.qty}x {i.name}" for i in req.items)
        dish_img = pick_dish_image(summary)
        now = time.time()
        iso = datetime.now().isoformat(timespec="seconds")
        pay_status = "UNPAID" if req.channel == "DINE-IN" else "PAID • READY"
        cur.execute(
            """
            INSERT INTO orders (
                order_number, channel, table_or_ref, station, status, payment_status,
                rush, vip, total, prep_seconds, remaining_seconds, timer_paused,
                last_tick_at, created_at, dish_image, items_summary
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                next_no, req.channel, req.table_or_ref, req.station,
                "rush" if req.rush else "new", pay_status,
                1 if req.rush else 0, 0, total,
                req.prep_seconds, float(req.prep_seconds), 0,
                now, iso, dish_img, summary,
            ),
        )
        oid = cur.lastrowid
        for it in req.items:
            cur.execute(
                "INSERT INTO order_items (order_id, item_name, qty, unit_price) VALUES (?,?,?,?)",
                (oid, it.name, it.qty, it.price),
            )
            # Decrement matching inventory gently
            low = it.name.lower()
            if "ramen" in low or "tonkotsu" in low:
                cur.execute("UPDATE inventory SET qty = MAX(0, qty - ?) WHERE id IN ('chashu', 'noodles')", (it.qty,))

        # Update current hour bucket in hourly_volume
        hr = datetime.now().hour
        hr_clamped = max(8, min(23, hr))
        slot = f"{hr_clamped} AM" if hr_clamped < 12 else ("12 PM" if hr_clamped == 12 else f"{hr_clamped - 12} PM")
        if req.rush:
            cur.execute(
                "UPDATE hourly_volume SET rush_count = rush_count + 1, sales_amount = sales_amount + ? WHERE hour_slot = ?",
                (total, slot),
            )
        else:
            cur.execute(
                "UPDATE hourly_volume SET regular_count = regular_count + 1, sales_amount = sales_amount + ? WHERE hour_slot = ?",
                (total, slot),
            )
        conn.commit()
        return {"ok": True, "order_id": oid, "order_number": next_no, "total": total}
    finally:
        conn.close()


class OrderActionReq(BaseModel):
    action: str  # rush, refire, done, settle, handoff, pickup, adjust_seconds, pause, reset
    delta_seconds: int = 0


@app.post("/api/orders/{order_id}/action")
def api_order_action(order_id: int, req: OrderActionReq):
    conn = get_conn()
    try:
        tick_order_timers(conn)
        row = conn.execute("SELECT * FROM orders WHERE id=?", (order_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Order not found")
        now = time.time()
        act = req.action
        if act == "rush":
            new_rush = 0 if row["rush"] else 1
            conn.execute("UPDATE orders SET rush=?, status=? WHERE id=?", (new_rush, "rush" if new_rush else "pending", order_id))
        elif act == "refire":
            conn.execute(
                "UPDATE orders SET remaining_seconds=?, status='pending', timer_paused=0, last_tick_at=? WHERE id=?",
                (float(row["prep_seconds"]), now, order_id),
            )
        elif act == "done":
            conn.execute("UPDATE orders SET status='done', timer_paused=1 WHERE id=?", (order_id,))
        elif act == "settle":
            conn.execute("UPDATE orders SET status='settled', payment_status='PAID • SETTLED', timer_paused=1 WHERE id=?", (order_id,))
        elif act == "handoff":
            conn.execute("UPDATE orders SET status='settled', payment_status='HANDED TO COURIER', timer_paused=1 WHERE id=?", (order_id,))
        elif act == "pickup":
            conn.execute("UPDATE orders SET status='settled', payment_status='PICKED UP', timer_paused=1 WHERE id=?", (order_id,))
        elif act == "adjust_seconds":
            new_rem = float(row["remaining_seconds"]) + req.delta_seconds
            new_st = "overdue" if new_rem <= 0 else ("pending" if row["status"] == "overdue" else row["status"])
            conn.execute("UPDATE orders SET remaining_seconds=?, status=?, last_tick_at=? WHERE id=?", (new_rem, new_st, now, order_id))
        elif act == "pause":
            conn.execute("UPDATE orders SET timer_paused=?, last_tick_at=? WHERE id=?", (0 if row["timer_paused"] else 1, now, order_id))
        elif act == "reset":
            conn.execute("UPDATE orders SET remaining_seconds=?, status='pending', timer_paused=0, last_tick_at=? WHERE id=?", (float(row["prep_seconds"]), now, order_id))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# ================= STAFF & FACE UPLOAD =================

@app.post("/api/staff")
async def api_add_staff(
    name: str = Form(...),
    role: str = Form("Server"),
    section: str = Form("Section C"),
    station: str = Form("Floor"),
    hourly_rate: float = Form(18.0),
    photo: Optional[UploadFile] = File(None),
):
    avatar_rel = "assets/avatar-alex.png"
    if photo and photo.filename:
        ext = Path(photo.filename).suffix.lower() or ".png"
        if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
            ext = ".png"
        fname = f"face_{uuid.uuid4().hex[:10]}{ext}"
        dst = UPLOADS_DIR / fname
        content = await photo.read()
        dst.write_bytes(content)
        avatar_rel = f"assets/uploads/{fname}"

    sid = f"staff_{uuid.uuid4().hex[:8]}"
    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (sid, name.strip(), role.strip(), section.strip(), station.strip(), "active", 45, 2, 6, 7.5, 0, hourly_rate, avatar_rel),
        )
        conn.commit()
        return {"ok": True, "id": sid, "avatar": avatar_rel}
    finally:
        conn.close()


class StaffActionReq(BaseModel):
    action: str  # floater, reassign, cut, break, rotate, swap_prep


@app.post("/api/staff/{staff_id}/action")
def api_staff_action(staff_id: str, req: StaffActionReq):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM staff WHERE id=?", (staff_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Staff member not found")
        act = req.action
        if act == "floater":
            conn.execute("UPDATE staff SET load_pct=MAX(25, load_pct-20), tables_count=MAX(1, tables_count-1) WHERE id=?", (staff_id,))
        elif act == "reassign":
            conn.execute("UPDATE staff SET load_pct=MIN(80, load_pct+15), tables_count=tables_count+1, guests_count=guests_count+4 WHERE id=?", (staff_id,))
        elif act == "cut":
            conn.execute("UPDATE staff SET status='cut', load_pct=0, tables_count=0, guests_count=0 WHERE id=?", (staff_id,))
        elif act == "break":
            new_st = "active" if row["status"] == "break" else "break"
            conn.execute("UPDATE staff SET status=? WHERE id=?", (new_st, staff_id))
        elif act == "rotate":
            conn.execute("UPDATE staff SET status='active', load_pct=45 WHERE id=?", (staff_id,))
        elif act == "swap_prep":
            conn.execute("UPDATE staff SET tickets_count=MAX(1, tickets_count-2), load_pct=MAX(35, load_pct-15) WHERE id=?", (staff_id,))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# ================= INVENTORY & MENU =================

class InventoryPatchReq(BaseModel):
    qty: Optional[int] = None
    is_86: Optional[int] = None


@app.patch("/api/inventory/{inv_id}")
def api_patch_inventory(inv_id: str, req: InventoryPatchReq):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM inventory WHERE id=?", (inv_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Inventory item not found")
        qty = row["qty"] if req.qty is None else max(0, req.qty)
        is_86 = row["is_86"] if req.is_86 is None else (1 if req.is_86 else 0)
        if qty == 0:
            is_86 = 1
        conn.execute("UPDATE inventory SET qty=?, is_86=? WHERE id=?", (qty, is_86, inv_id))
        conn.commit()
        return {"ok": True, "qty": qty, "is_86": is_86}
    finally:
        conn.close()


class NewMenuItemReq(BaseModel):
    name: str
    category: str = "Ramen"
    station: str = "Ramen Line"
    price: float = 15.0
    prep_seconds: int = 360
    linked_stock: str = "Chashu Pork Belly"


@app.post("/api/menu")
def api_add_menu_item(req: NewMenuItemReq):
    mid = f"dish_{uuid.uuid4().hex[:8]}"
    img = pick_dish_image(req.name)
    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO menu_items VALUES (?,?,?,?,?,?,?,?,?)",
            (mid, req.name.strip(), req.category, req.station, req.price, req.prep_seconds, req.linked_stock, 0, img),
        )
        conn.commit()
        return {"ok": True, "id": mid}
    finally:
        conn.close()


class MenuPatchReq(BaseModel):
    price: Optional[float] = None
    prep_seconds: Optional[int] = None
    is_86: Optional[int] = None


@app.patch("/api/menu/{menu_id}")
def api_patch_menu(menu_id: str, req: MenuPatchReq):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM menu_items WHERE id=?", (menu_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Menu item not found")
        price = row["price"] if req.price is None else req.price
        prep = row["prep_seconds"] if req.prep_seconds is None else req.prep_seconds
        is_86 = row["is_86"] if req.is_86 is None else (1 if req.is_86 else 0)
        conn.execute("UPDATE menu_items SET price=?, prep_seconds=?, is_86=? WHERE id=?", (price, prep, is_86, menu_id))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# ================= SYSTEM / BROADCAST / SPEED =================

class SystemActionReq(BaseModel):
    speed_multiplier: Optional[int] = None
    throttle_minutes: Optional[int] = None
    broadcast: Optional[str] = None


@app.post("/api/system")
def api_system(req: SystemActionReq):
    conn = get_conn()
    try:
        if req.speed_multiplier is not None:
            tick_order_timers(conn)
            sp = max(1, min(60, req.speed_multiplier))
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('speed_multiplier', ?)", (str(sp),))
        if req.throttle_minutes is not None:
            until = time.time() + req.throttle_minutes * 60 if req.throttle_minutes > 0 else 0
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('throttle_until', ?)", (str(until),))
        if req.broadcast is not None:
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('last_broadcast', ?)", (req.broadcast,))
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('broadcast_at', ?)", (str(time.time()),))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# ================= ADMIN: CLEAN SLATE, DEMO SEED, EXCEL, SQL, SUPABASE =================

@app.post("/api/admin/start-empty")
def api_admin_start_empty():
    conn = get_conn()
    try:
        conn.execute("DELETE FROM order_items")
        conn.execute("DELETE FROM orders")
        conn.execute("UPDATE hourly_volume SET regular_count=0, rush_count=0, sales_amount=0")
        conn.commit()
        return {"ok": True, "message": "Database cleared to Clean Slate (0 active orders)"}
    finally:
        conn.close()


@app.post("/api/admin/load-demo")
def api_admin_load_demo():
    conn = get_conn()
    try:
        seed_demo_orders(conn)
        return {"ok": True, "message": "Loaded 4 signature demo orders & shift volume"}
    finally:
        conn.close()


@app.get("/api/admin/excel-template")
def api_excel_template():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "MockOrders"
    ws.append(["channel", "table_or_ref", "station", "items", "prep_seconds", "total"])
    ws.append(["DINE-IN", "Table 04", "RAMEN STATION", "2x Signature Tonkotsu", 480, 33.00])
    ws.append(["DELIVERY", "#415", "APPETIZER STATION", "1x Crispy Gyoza, 1x Takoyaki", 300, 17.50])
    ws.append(["TAKEOUT", "#889", "RAMEN STATION", "1x Spicy Miso Ramen", 420, 16.50])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="mock_orders_template.xlsx"'},
    )


@app.post("/api/admin/parse-excel")
async def api_parse_excel(file: UploadFile = File(...)):
    raw = await file.read()
    fname = file.filename or "upload.xlsx"
    rows: List[Dict[str, Any]] = []

    if fname.lower().endswith(".csv"):
        text = raw.decode("utf-8-sig", errors="ignore")
        reader = csv.DictReader(io.StringIO(text))
        for r in reader:
            rows.append({
                "channel": (r.get("channel") or "DINE-IN").strip().upper(),
                "table_or_ref": (r.get("table_or_ref") or "Table 01").strip(),
                "station": (r.get("station") or "RAMEN STATION").strip().upper(),
                "items": (r.get("items") or "1x Signature Tonkotsu").strip(),
                "prep_seconds": int(float(r.get("prep_seconds") or 420)),
                "total": round(float(r.get("total") or 16.50), 2),
            })
    else:
        wb = openpyxl.load_workbook(io.BytesIO(raw), data_only=True)
        ws = wb.active
        headers = [str(c.value or "").strip().lower() for c in next(ws.iter_rows(min_row=1, max_row=1))]
        for row_vals in ws.iter_rows(min_row=2, values_only=True):
            if not any(row_vals):
                continue
            r = {headers[i]: row_vals[i] for i in range(min(len(headers), len(row_vals)))}
            rows.append({
                "channel": str(r.get("channel") or "DINE-IN").strip().upper(),
                "table_or_ref": str(r.get("table_or_ref") or "Table 01").strip(),
                "station": str(r.get("station") or "RAMEN STATION").strip().upper(),
                "items": str(r.get("items") or "1x Signature Tonkotsu").strip(),
                "prep_seconds": int(float(r.get("prep_seconds") or 420)),
                "total": round(float(r.get("total") or 16.50), 2),
            })

    return {"ok": True, "filename": fname, "rows": rows, "valid_count": len(rows)}


class CommitExcelReq(BaseModel):
    rows: List[Dict[str, Any]]


@app.post("/api/admin/commit-orders")
def api_commit_excel_orders(req: CommitExcelReq):
    conn = get_conn()
    try:
        cur = conn.cursor()
        max_no = int(cur.execute("SELECT COALESCE(MAX(order_number), 400) FROM orders").fetchone()[0])
        now = time.time()
        iso = datetime.now().isoformat(timespec="seconds")
        hr = max(8, min(23, datetime.now().hour))
        slot = f"{hr} AM" if hr < 12 else ("12 PM" if hr == 12 else f"{hr - 12} PM")

        inserted = 0
        for r in req.rows:
            max_no += 1
            ch = str(r.get("channel") or "DINE-IN").upper()
            ref = str(r.get("table_or_ref") or f"Table {random.randint(1, 16):02d}")
            station = str(r.get("station") or "RAMEN STATION").upper()
            items_txt = str(r.get("items") or "1x Signature Tonkotsu")
            prep = int(float(r.get("prep_seconds") or 420))
            total = round(float(r.get("total") or 16.50), 2)
            pay = "UNPAID" if ch == "DINE-IN" else ("PAID • COURIER HERE" if ch == "DELIVERY" else "PAID • READY")

            cur.execute(
                """
                INSERT INTO orders (
                    order_number, channel, table_or_ref, station, status, payment_status,
                    rush, vip, total, prep_seconds, remaining_seconds, timer_paused,
                    last_tick_at, created_at, dish_image, items_summary
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (max_no, ch, ref, station, "pending", pay, 0, 0, total, prep, float(prep), 0, now, iso, pick_dish_image(items_txt), items_txt),
            )
            oid = cur.lastrowid
            for part in [p.strip() for p in items_txt.split(",") if p.strip()]:
                cur.execute(
                    "INSERT INTO order_items (order_id, item_name, qty, unit_price) VALUES (?,?,?,?)",
                    (oid, part, 1, total),
                )
            cur.execute(
                "UPDATE hourly_volume SET regular_count = regular_count + 1, sales_amount = sales_amount + ? WHERE hour_slot = ?",
                (total, slot),
            )
            inserted += 1
        conn.commit()
        return {"ok": True, "inserted": inserted}
    finally:
        conn.close()


@app.get("/api/admin/table/{table_name}")
def api_admin_get_table(table_name: str):
    if table_name not in ALLOWED_ADMIN_TABLES:
        raise HTTPException(status_code=400, detail="Unknown table")
    conn = get_conn()
    try:
        cur = conn.execute(f"SELECT * FROM {table_name} LIMIT 200")
        cols = [d[0] for d in cur.description]
        rows = [dict(r) for r in cur.fetchall()]
        return {"table": table_name, "columns": cols, "rows": rows}
    finally:
        conn.close()


@app.delete("/api/admin/table/{table_name}/{row_id}")
def api_admin_delete_row(table_name: str, row_id: str):
    if table_name not in ALLOWED_ADMIN_TABLES:
        raise HTTPException(status_code=400, detail="Unknown table")
    pk_col = "key" if table_name == "system_state" else "id"
    conn = get_conn()
    try:
        conn.execute(f"DELETE FROM {table_name} WHERE {pk_col}=?", (row_id,))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


class SqlRunnerReq(BaseModel):
    sql: str


@app.post("/api/admin/sql")
def api_admin_sql(req: SqlRunnerReq):
    sql = (req.sql or "").strip()
    if not sql:
        raise HTTPException(status_code=400, detail="Empty SQL query")
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(sql)
        if cur.description:
            cols = [d[0] for d in cur.description]
            rows = [dict(r) for r in cur.fetchall()]
            conn.commit()
            return {"ok": True, "columns": cols, "rows": rows, "rowcount": len(rows)}
        conn.commit()
        return {"ok": True, "columns": [], "rows": [], "rowcount": cur.rowcount}
    except sqlite3.Error as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        conn.close()


@app.get("/api/admin/export-db")
def api_export_db():
    if not DB_PATH.exists():
        raise HTTPException(status_code=404, detail="Database not found")
    return FileResponse(DB_PATH, filename="ramenhaus.db", media_type="application/octet-stream")


@app.post("/api/admin/sync-supabase")
async def api_sync_supabase():
    url = ENV_CONFIG.get("SUPABASE_URL", "").rstrip("/")
    key = ENV_CONFIG.get("SUPABASE_SERVICE_ROLE_KEY", "") or ENV_CONFIG.get("SUPABASE_ANON_KEY", "")
    if not url or not key:
        return JSONResponse(status_code=400, content={"ok": False, "detail": "SUPABASE_URL or key missing in .env"})
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.get(
                f"{url}/rest/v1/",
                headers={"apikey": key, "Authorization": f"Bearer {key}"},
            )
            return {
                "ok": resp.status_code < 400,
                "status": resp.status_code,
                "message": "Connected to Supabase project successfully (local SQLite snapshot ready)" if resp.status_code < 400 else f"Supabase HTTP {resp.status_code}",
            }
    except Exception as exc:
        return JSONResponse(status_code=502, content={"ok": False, "detail": f"Supabase unreachable: {exc}"})


# ================= CLEAN ROUTES & STATIC FILES =================

@app.get("/admin")
def route_admin():
    return FileResponse(ROOT_DIR / "admin.html")


@app.get("/")
def route_root():
    return FileResponse(ROOT_DIR / "order-menu.html")


app.mount("/", StaticFiles(directory=str(ROOT_DIR), html=True), name="static")
