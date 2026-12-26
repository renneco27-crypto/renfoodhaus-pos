import csv
import hmac
import io
import json
import os
import random
import secrets
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
import openpyxl
import psutil
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

PHT = timezone(timedelta(hours=8))


def now_pht() -> datetime:
    return datetime.now(PHT)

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
    # Prefer live process environment variables (Render dashboard env vars) over .env
    for k, v in os.environ.items():
        if v:
            env[k] = v
    return env


ENV_CONFIG = load_env_file()
SNAPSHOT_TABLES = [
    "orders", "order_items", "staff", "inventory", "menu_items", "hourly_volume", "system_state", "messages"
]
SUPABASE_TABLE = "rfh_pos_snapshots"
_SYNC_LOCK = threading.Lock()
_SALES_HISTORY: List[tuple[float, float]] = []


def get_supabase_creds() -> tuple[str, str]:
    url = (os.environ.get("SUPABASE_URL") or ENV_CONFIG.get("SUPABASE_URL", "")).rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ENV_CONFIG.get("SUPABASE_SERVICE_ROLE_KEY", "")
        or os.environ.get("SUPABASE_ANON_KEY")
        or ENV_CONFIG.get("SUPABASE_ANON_KEY", "")
    )
    return url, key


def export_snapshot_dict(conn: sqlite3.Connection) -> Dict[str, List[Dict[str, Any]]]:
    snap: Dict[str, List[Dict[str, Any]]] = {}
    for tbl in SNAPSHOT_TABLES:
        try:
            rows = conn.execute(f"SELECT * FROM {tbl}").fetchall()
            snap[tbl] = [dict(r) for r in rows]
        except sqlite3.Error:
            snap[tbl] = []
    return snap


def import_snapshot_dict(conn: sqlite3.Connection, snap: Dict[str, Any]) -> None:
    if not isinstance(snap, dict):
        return
    cur = conn.cursor()
    cur.execute("PRAGMA foreign_keys = OFF")
    for tbl in SNAPSHOT_TABLES:
        rows = snap.get(tbl)
        if not isinstance(rows, list):
            continue
        cur.execute(f"DELETE FROM {tbl}")
        if not rows:
            continue
        existing_cols = {r[1] for r in cur.execute(f"PRAGMA table_info({tbl})").fetchall()}
        cols = [c for c in rows[0].keys() if c in existing_cols]
        if not cols:
            continue
        placeholders = ",".join("?" for _ in cols)
        col_sql = ",".join(cols)
        vals = [tuple(r.get(c) for c in cols) for r in rows]
        cur.executemany(f"INSERT OR REPLACE INTO {tbl} ({col_sql}) VALUES ({placeholders})", vals)
    cur.execute("PRAGMA foreign_keys = ON")
    conn.commit()


def pull_snapshot_from_supabase(conn: sqlite3.Connection) -> bool:
    url, key = get_supabase_creds()
    if not url or not key:
        return False
    try:
        resp = httpx.get(
            f"{url}/rest/v1/{SUPABASE_TABLE}?id=eq.main&select=payload",
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
            timeout=6.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            if isinstance(data, list) and data and isinstance(data[0].get("payload"), dict):
                payload = data[0]["payload"]
                if payload.get("system_state"):
                    import_snapshot_dict(conn, payload)
                    return True
    except Exception:
        pass
    return False


def push_snapshot_to_supabase_sync() -> tuple[bool, str]:
    url, key = get_supabase_creds()
    if not url or not key:
        return False, "SUPABASE_URL or key missing"
    with _SYNC_LOCK:
        conn = get_conn()
        try:
            payload = export_snapshot_dict(conn)
        finally:
            conn.close()
        try:
            resp = httpx.post(
                f"{url}/rest/v1/{SUPABASE_TABLE}",
                headers={
                    "apikey": key,
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates",
                },
                json={
                    "id": "main",
                    "payload": payload,
                    "updated_at": now_pht().isoformat(timespec="seconds"),
                },
                timeout=8.0,
            )
            if resp.status_code < 400:
                return True, "Synced SQLite snapshot to Supabase"
            return False, f"Supabase HTTP {resp.status_code}: {resp.text[:160]}"
        except Exception as exc:
            return False, f"Supabase unreachable: {exc}"


def schedule_supabase_sync() -> None:
    url, key = get_supabase_creds()
    if not url or not key:
        return
    threading.Thread(target=push_snapshot_to_supabase_sync, daemon=True).start()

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
    ("maya", "Maya L.", "Server", "Section A (T01–T06)", "Floor", "active", 84, 6, 22, 14.2, 0, 18.5, "assets/avatar-maya.png", "102488", "1234"),
    ("marcus", "Marcus T.", "Server", "Section B (T07–T12)", "Floor", "active", 40, 3, 8, 6.5, 0, 18.5, "assets/avatar-marcus.png", "501234", "1234"),
    ("ken", "Ken J.", "Cashier", "Register 01", "Register", "active", 58, 0, 8, 4.5, 0, 17.0, "assets/avatar-ken.png", "204910", "1234"),
    ("hiro", "Chef Hiro", "Kitchen Head", "Ramen Line 1", "Ramen", "active", 78, 0, 0, 12.4, 8, 28.0, "assets/avatar-hiro.png", "309512", "1234"),
]

DEFAULT_INVENTORY = [
    ("chashu", "Chashu Pork Belly", "Ramen Protein", 40, 6, 0, "assets/dishes/inv-chashu.png"),
    ("noodles", "House-Made Noodles", "Dry & Fresh", 60, 48, 0, "assets/dishes/inv-noodles.png"),
    ("eggs", "Ajitama Soft Eggs", "Toppings", 30, 0, 1, "assets/dishes/inv-eggs.png"),
    ("mayu", "Black Garlic Mayu", "Sauces & Oils", 25, 5, 0, "assets/dishes/inv-mayu.png"),
    ("salmon", "Fresh Atlantic Salmon", "Sushi & Sashimi", 30, 18, 0, "assets/dishes/salmon-roll.webp"),
    ("yuzu", "Yuzu Craft Syrup", "Beverage Bar", 40, 26, 0, "assets/dishes/yuzu-soda.webp"),
    ("matcha", "Ceremonial Uji Matcha", "Beverage Bar", 35, 22, 0, "assets/dishes/iced-matcha.webp"),
]

DEFAULT_MENU = [
    ("sig-tonkotsu", "Signature Tonkotsu", "Ramen", "Ramen Line", 16.50, 480, "Chashu Pork Belly", 0, "assets/dishes/tonkotsu-intact.png"),
    ("spicy-miso", "Spicy Miso Ramen", "Ramen", "Ramen Line", 16.50, 420, "House-Made Noodles", 0, "assets/dishes/spicy-miso-intact.png"),
    ("tom-yum", "Spicy Tom Yum Goong", "Ramen", "Ramen Line", 17.50, 450, "House-Made Noodles", 0, "assets/dishes/tomyum-intact.png"),
    ("salmon-roll", "Salmon Roll", "Sushi", "Sushi Bar", 12.50, 300, "Fresh Atlantic Salmon", 0, "assets/dishes/salmon-roll.webp"),
    ("crispy-gyoza", "Crispy Gyoza", "Sides", "Appetizer", 9.00, 300, "Pork Filling", 0, "assets/dishes/gyoza-intact.png"),
    ("takoyaki", "Osaka Takoyaki", "Sides", "Appetizer", 8.50, 240, "Octopus Batter", 0, "assets/dishes/takoyaki-intact.png"),
    ("yuzu-soda", "Yuzu Soda", "Drinks", "Bar", 4.50, 60, "Yuzu Craft Syrup", 0, "assets/dishes/yuzu-soda.webp"),
    ("iced-matcha", "Iced Matcha", "Drinks", "Bar", 5.50, 90, "Ceremonial Uji Matcha", 0, "assets/dishes/iced-matcha.webp"),
]

VALID_STAFF_PINS = {
    "408219": {"staffId": "408219", "name": "Alex M.", "role": "Shift Manager", "terminal": "TERMINAL 04", "avatar": "assets/avatar-alex.png"},
    "102488": {"staffId": "102488", "name": "Maya L.", "role": "Server", "terminal": "TERMINAL 02", "avatar": "assets/avatar-maya.png"},
    "204910": {"staffId": "204910", "name": "Ken J.", "role": "Cashier", "terminal": "REGISTER 01", "avatar": "assets/avatar-ken.png"},
    "309512": {"staffId": "309512", "name": "Chef Hiro", "role": "Kitchen Head", "terminal": "KITCHEN KDS", "avatar": "assets/avatar-hiro.png"},
    "501234": {"staffId": "501234", "name": "Marcus T.", "role": "Server", "terminal": "TERMINAL 03", "avatar": "assets/avatar-marcus.png"},
}

ALLOWED_ADMIN_TABLES = {
    "orders", "order_items", "staff", "inventory", "menu_items", "hourly_volume", "system_state", "messages"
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
            avatar TEXT NOT NULL DEFAULT 'assets/avatar-alex.png',
            staff_id TEXT NOT NULL DEFAULT '',
            access_pin TEXT NOT NULL DEFAULT '1234'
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

        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT NOT NULL DEFAULT 'BROADCAST',
            sender TEXT NOT NULL DEFAULT 'Alex M. (Shift Manager)',
            recipient TEXT NOT NULL DEFAULT 'All Floor & Kitchen',
            subject TEXT NOT NULL,
            body TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'unread',
            meta_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        """
    )

    already_initialized = cur.execute("SELECT COUNT(*) FROM system_state WHERE key='initialized'").fetchone()[0] > 0

    # Safe schema migration for staff_id and access_pin columns on existing DBs
    staff_cols = {r[1] for r in cur.execute("PRAGMA table_info(staff)").fetchall()}
    if "staff_id" not in staff_cols:
        cur.execute("ALTER TABLE staff ADD COLUMN staff_id TEXT NOT NULL DEFAULT ''")
    if "access_pin" not in staff_cols:
        cur.execute("ALTER TABLE staff ADD COLUMN access_pin TEXT NOT NULL DEFAULT '1234'")

    # Backfill missing 6-digit staff_id on any existing staff rows
    default_id_map = {"maya": "102488", "marcus": "501234", "ken": "204910", "hiro": "309512"}
    for row in cur.execute("SELECT id, staff_id FROM staff").fetchall():
        if not (row["staff_id"] or "").strip():
            gen_id = default_id_map.get(row["id"], str(random.randint(100000, 999999)))
            cur.execute("UPDATE staff SET staff_id=? WHERE id=?", (gen_id, row["id"]))

    # Fresh database starts in Clean Empty State (0 orders, 0 staff, $0.00 sales, 0 messages).
    # Menu & inventory catalog remain available so ordering works immediately; use /admin "LOAD DEMO SHIFT" to populate sample shift data.
    if not already_initialized:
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
            for idx, (slot, _reg, _rush, _sales) in enumerate(DEFAULT_HOURLY):
                cur.execute(
                    "INSERT INTO hourly_volume (hour_slot, sort_order, regular_count, rush_count, sales_amount) VALUES (?,?,?,?,?)",
                    (slot, idx, 0, 0, 0.0),
                )
    else:
        # Ensure new inventory items (salmon, yuzu, matcha) & updated dish images are migrated cleanly
        for inv_row in DEFAULT_INVENTORY:
            cur.execute("INSERT OR IGNORE INTO inventory VALUES (?,?,?,?,?,?,?)", inv_row)
        for m_row in DEFAULT_MENU:
            cur.execute("INSERT OR IGNORE INTO menu_items VALUES (?,?,?,?,?,?,?,?,?)", m_row)
        cur.execute("DELETE FROM menu_items WHERE id='black-garlic'")
        cur.execute("UPDATE menu_items SET image='assets/dishes/spicy-miso-intact.png' WHERE id='spicy-miso'")
        cur.execute("UPDATE menu_items SET image='assets/dishes/salmon-roll.webp', linked_stock='Fresh Atlantic Salmon' WHERE id='salmon-roll'")
        cur.execute("UPDATE menu_items SET image='assets/dishes/yuzu-soda.webp', linked_stock='Yuzu Craft Syrup' WHERE id='yuzu-soda'")
        cur.execute("UPDATE menu_items SET image='assets/dishes/iced-matcha.webp', linked_stock='Ceremonial Uji Matcha' WHERE id='iced-matcha'")

    defaults_sys = {
        "speed_multiplier": "1",
        "yesterday_sales": "11819.37",
        "throttle_until": "0",
        "last_broadcast": "",
        "broadcast_at": "0",
        "root_admin_name": "Lawrence Cortes",
        "root_admin_role": "Chief Executive Officer",
        "root_admin_staff_id": "123456",
        "root_admin_pin": "1234",
        "root_admin_avatar": "assets/avatar-lawrence.jpg",
    }
    for k, v in defaults_sys.items():
        cur.execute("INSERT OR IGNORE INTO system_state (key, value) VALUES (?,?)", (k, v))

    if not already_initialized:
        cur.execute("INSERT INTO system_state (key, value) VALUES ('initialized', '1')")
    conn.commit()

    # Restore latest persistent snapshot from Supabase on server startup so Render redeploys never lose data!
    pulled = pull_snapshot_from_supabase(conn)
    if not pulled:
        # Ensure defaults stay intact if Supabase snapshot does not exist yet
        for k, v in defaults_sys.items():
            cur.execute("INSERT OR IGNORE INTO system_state (key, value) VALUES (?,?)", (k, v))
        conn.commit()
    conn.close()


def insert_message(
    conn: sqlite3.Connection,
    category: str,
    subject: str,
    body: str,
    sender: str = "Alex M. (Shift Manager)",
    recipient: str = "All Floor & Kitchen",
    meta: Optional[Dict[str, Any]] = None,
) -> int:
    iso = now_pht().strftime("%I:%M %p • %b %d").lstrip("0")
    cur = conn.execute(
        "INSERT INTO messages (category, sender, recipient, subject, body, status, meta_json, created_at) VALUES (?,?,?,?,?,?,?,?)",
        (category.upper(), sender, recipient, subject, body, "unread", json.dumps(meta or {}), iso),
    )
    return cur.lastrowid


def seed_demo_orders(conn: sqlite3.Connection) -> None:
    now = time.time()
    iso = now_pht().isoformat(timespec="seconds")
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
            420, 258.0, 0, now, iso, "assets/dishes/spicy-miso-intact.png",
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
            121, "DINE-IN", "Table 15", "RAMEN STATION", "new", "UNPAID", 0, 0, 17.50,
            450, 385.0, 0, now, iso, "assets/dishes/tomyum-intact.png",
            "1x Spicy Tom Yum Goong",
            [("Spicy Tom Yum Goong", 1, 17.50)],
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


def seed_demo_all(conn: sqlite3.Connection) -> None:
    """Restore EVERYTHING for a complete demo shift: staff, inventory, menu, orders, hourly volume, messages."""
    cur = conn.cursor()
    cur.execute("DELETE FROM staff")
    cur.executemany("INSERT INTO staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", DEFAULT_STAFF)

    cur.execute("DELETE FROM inventory")
    cur.executemany("INSERT INTO inventory VALUES (?,?,?,?,?,?,?)", DEFAULT_INVENTORY)

    cur.execute("DELETE FROM menu_items")
    cur.executemany("INSERT INTO menu_items VALUES (?,?,?,?,?,?,?,?,?)", DEFAULT_MENU)

    cur.execute("INSERT OR REPLACE INTO system_state VALUES ('speed_multiplier', '1')")
    cur.execute("INSERT OR REPLACE INTO system_state VALUES ('throttle_until', '0')")
    cur.execute("INSERT OR REPLACE INTO system_state VALUES ('last_broadcast', '')")
    cur.execute("INSERT OR REPLACE INTO system_state VALUES ('broadcast_at', '0')")

    cur.execute("DELETE FROM messages")
    insert_message(
        conn,
        "SHIFT",
        "Demo Shift Initialized — Dinner Service Ready",
        "All 4 staff members clocked in, 7 stock items loaded, 8 menu dishes synced, and 4 live orders queued.",
        sender="System",
        recipient="All Floor & Kitchen",
    )
    insert_message(
        conn,
        "86",
        "Stock Alert: Ajitama Soft Eggs (0 / 30)",
        "Ajitama Soft Eggs hit 0 units and was automatically marked 86'd. Submit a +PO from Inventory to restock.",
        sender="Inventory Watch",
        recipient="Kitchen Head & Purchasing",
    )
    seed_demo_orders(conn)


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
        return "assets/dishes/spicy-miso-intact.png"
    if "salmon" in low:
        return "assets/dishes/salmon-roll.webp"
    if "sushi" in low or "dragon" in low:
        return "assets/dishes/sushi-intact.png"
    if "yuzu" in low or "soda" in low or "ramune" in low:
        return "assets/dishes/yuzu-soda.webp"
    if "matcha" in low:
        return "assets/dishes/iced-matcha.webp"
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
        "clock_str": now_pht().strftime("%I:%M %p").lstrip("0"),
        "timezone": "Asia/Manila (PHT)",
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


@app.middleware("http")
async def auto_sync_supabase_middleware(request: Request, call_next):
    response = await call_next(request)
    if (
        request.method in ("POST", "PATCH", "DELETE")
        and response.status_code < 400
        and request.url.path.startswith("/api/")
        and request.url.path not in ("/api/auth/login", "/api/admin/sync-supabase", "/api/admin/parse-excel")
    ):
        schedule_supabase_sync()
    return response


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
        messages = [dict(r) for r in conn.execute("SELECT * FROM messages ORDER BY id DESC LIMIT 60").fetchall()]
        unread_messages = sum(1 for m in messages if m["status"] == "unread")
        sys_map = get_sys_map(conn)
        telemetry = build_telemetry(conn)

        hourly_sales = sum(float(h["sales_amount"]) for h in hourly)
        order_sales = sum(float(o["total"]) for o in orders if o["payment_status"] != "VOIDED / REFUNDED")
        total_sales = round(hourly_sales if hourly_sales > 0 else order_sales, 2)

        # Rolling 1-minute sales baseline (keeps the "vs yesterday" label while updating live during demos)
        now_ts = time.time()
        if not _SALES_HISTORY or (now_ts - _SALES_HISTORY[-1][0]) >= 2.0:
            _SALES_HISTORY.append((now_ts, total_sales))
        # Prune samples older than 120s
        while len(_SALES_HISTORY) > 1 and (now_ts - _SALES_HISTORY[0][0]) > 120.0:
            _SALES_HISTORY.pop(0)
        # Pick the sample closest to 60 seconds ago (or earliest recorded sample)
        target_ts = now_ts - 60.0
        baseline_sample = min(_SALES_HISTORY, key=lambda pair: abs(pair[0] - target_ts))
        baseline_val = baseline_sample[1]
        if baseline_val > 0:
            delta_pct = round(((total_sales - baseline_val) / baseline_val) * 100.0, 1)
        elif total_sales > 0:
            delta_pct = 100.0
        else:
            delta_pct = 0.0

        active_orders = [o for o in orders if o["status"] not in ("done", "settled")]
        overdue_cnt = sum(1 for o in active_orders if o["status"] == "overdue" or o["remaining_seconds"] <= 0)
        pending_cnt = len(active_orders) - overdue_cnt
        unpaid_total = round(sum(float(o["total"]) for o in orders if o["payment_status"] == "UNPAID"), 2)
        open_tables = len({o["table_or_ref"] for o in active_orders if o["channel"] == "DINE-IN"})

        throttle_until = float(sys_map.get("throttle_until", "0") or 0)
        throttle_remaining = max(0, int(round(throttle_until - time.time())))

        return {
            "telemetry": telemetry,
            "root_admin": {
                "name": sys_map.get("root_admin_name", "Lawrence Cortes"),
                "role": sys_map.get("root_admin_role", "Chief Executive Officer"),
                "staff_id": sys_map.get("root_admin_staff_id", "123456"),
                "access_pin": sys_map.get("root_admin_pin", "1234"),
                "avatar": sys_map.get("root_admin_avatar", "assets/avatar-lawrence.jpg"),
            },
            "system": {
                "speed_multiplier": int(float(sys_map.get("speed_multiplier", "1"))),
                "throttle_until": throttle_until,
                "throttle_active": throttle_remaining > 0,
                "throttle_remaining_sec": throttle_remaining,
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
                "unread_messages": unread_messages,
            },
            "orders": orders,
            "staff": staff,
            "inventory": inventory,
            "menu_items": menu_items,
            "hourly_volume": hourly,
            "messages": messages,
        }
    finally:
        conn.close()


# ================= AUTH & IN-APP DISPATCH COMMS =================

class AuthLoginReq(BaseModel):
    staff_id: str
    access_pin: Optional[str] = None


@app.post("/api/auth/login")
def api_auth_login(req: AuthLoginReq):
    ident = (req.staff_id or "").strip()
    ident_low = ident.lower()
    pin = (req.access_pin or "").strip()
    if not ident:
        raise HTTPException(status_code=401, detail="Wrong name or password.")

    conn = get_conn()
    try:
        sys_map = get_sys_map(conn)
        root_sid = sys_map.get("root_admin_staff_id", "123456").strip()
        root_pin = sys_map.get("root_admin_pin", "1234").strip()
        root_name = sys_map.get("root_admin_name", "Lawrence Cortes").strip()
        root_first = root_name.split()[0].lower() if root_name else ""
        if ident_low in ("admin", root_name.lower(), root_first, root_sid.lower()):
            if pin and pin != root_pin:
                raise HTTPException(status_code=401, detail="Wrong name or password.")
            return {
                "ok": True,
                "session": {
                    "signedIn": True,
                    "staffId": root_sid,
                    "name": root_name,
                    "role": sys_map.get("root_admin_role", "Chief Executive Officer"),
                    "terminal": "TERMINAL 04",
                    "avatar": sys_map.get("root_admin_avatar", "assets/avatar-lawrence.jpg"),
                },
            }

        row = conn.execute(
            "SELECT * FROM staff WHERE staff_id=? OR LOWER(name)=? OR LOWER(name) LIKE ?",
            (ident, ident_low, f"{ident_low} %"),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=401, detail="Wrong name or password.")
        expected_pin = (row["access_pin"] or "1234").strip()
        if pin and pin != expected_pin:
            raise HTTPException(status_code=401, detail="Wrong name or password.")
        return {
            "ok": True,
            "session": {
                "signedIn": True,
                "staffId": row["staff_id"],
                "name": row["name"],
                "role": row["role"],
                "terminal": row["section"] or "TERMINAL 04",
                "avatar": row["avatar"] or "assets/avatar-alex.png",
            },
        }
    finally:
        conn.close()


@app.post("/api/admin/root-profile")
async def api_update_root_profile(
    name: str = Form(...),
    role: str = Form("Root Admin"),
    staff_id: str = Form(...),
    access_pin: str = Form(...),
    photo: Optional[UploadFile] = File(None),
):
    sid = staff_id.strip()
    pin = access_pin.strip()
    if not sid.isdigit() or len(sid) != 6:
        raise HTTPException(status_code=400, detail="Root Admin Staff ID must be exactly 6 digits.")
    if len(pin) < 4:
        raise HTTPException(status_code=400, detail="Access PIN must be at least 4 characters.")

    conn = get_conn()
    try:
        sys_map = get_sys_map(conn)
        avatar_rel = sys_map.get("root_admin_avatar", "assets/avatar-lawrence.jpg")
        if photo and photo.filename:
            ext = Path(photo.filename).suffix.lower() or ".png"
            if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
                ext = ".png"
            fname = f"root_{uuid.uuid4().hex[:10]}{ext}"
            (UPLOADS_DIR / fname).write_bytes(await photo.read())
            avatar_rel = f"assets/uploads/{fname}"

        updates = {
            "root_admin_name": name.strip(),
            "root_admin_role": role.strip() or "Root Admin",
            "root_admin_staff_id": sid,
            "root_admin_pin": pin,
            "root_admin_avatar": avatar_rel,
        }
        for k, v in updates.items():
            conn.execute("INSERT OR REPLACE INTO system_state VALUES (?, ?)", (k, v))
        conn.commit()
        return {"ok": True, "root_admin": {
            "name": updates["root_admin_name"],
            "role": updates["root_admin_role"],
            "staff_id": sid,
            "access_pin": pin,
            "avatar": avatar_rel,
        }}
    finally:
        conn.close()


@app.get("/api/messages")
def api_get_messages():
    conn = get_conn()
    try:
        rows = [dict(r) for r in conn.execute("SELECT * FROM messages ORDER BY id DESC LIMIT 80").fetchall()]
        unread = sum(1 for r in rows if r["status"] == "unread")
        return {"ok": True, "messages": rows, "unread_count": unread}
    finally:
        conn.close()


class NewMessageReq(BaseModel):
    category: str = "BROADCAST"
    sender: str = "Alex M. (Shift Manager)"
    recipient: str = "All Floor & Kitchen"
    subject: str
    body: str
    meta: Optional[Dict[str, Any]] = None


@app.post("/api/messages")
def api_create_message(req: NewMessageReq):
    if not (req.subject or "").strip() or not (req.body or "").strip():
        raise HTTPException(status_code=400, detail="Subject and message body are required.")
    conn = get_conn()
    try:
        mid = insert_message(
            conn,
            req.category,
            req.subject.strip(),
            req.body.strip(),
            sender=req.sender.strip() or "Alex M. (Shift Manager)",
            recipient=req.recipient.strip() or "All Floor & Kitchen",
            meta=req.meta,
        )
        if req.category.upper() in ("ALERT", "BROADCAST"):
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('last_broadcast', ?)", (req.body.strip(),))
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('broadcast_at', ?)", (str(time.time()),))
        conn.commit()
        return {"ok": True, "id": mid}
    finally:
        conn.close()


class MessageActionReq(BaseModel):
    action: str = "read"  # read, resolve, receive_po


@app.post("/api/messages/{msg_id}/read")
def api_message_action(msg_id: int, req: MessageActionReq):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM messages WHERE id=?", (msg_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Message not found")
        if req.action == "receive_po":
            meta = json.loads(row["meta_json"] or "{}")
            inv_id = meta.get("inv_id")
            order_qty = int(meta.get("order_qty") or 20)
            if inv_id:
                inv = conn.execute("SELECT * FROM inventory WHERE id=?", (inv_id,)).fetchone()
                if inv:
                    new_qty = int(inv["qty"]) + order_qty
                    conn.execute("UPDATE inventory SET qty=?, is_86=0 WHERE id=?", (new_qty, inv_id))
                    conn.execute("UPDATE menu_items SET is_86=0 WHERE linked_stock=?", (inv["name"],))
            conn.execute("UPDATE messages SET status='resolved' WHERE id=?", (msg_id,))
            conn.commit()
            return {"ok": True, "status": "resolved", "restocked": True}
        new_status = "resolved" if req.action == "resolve" else "read"
        conn.execute("UPDATE messages SET status=? WHERE id=?", (new_status, msg_id))
        conn.commit()
        return {"ok": True, "status": new_status}
    finally:
        conn.close()


@app.post("/api/messages/read-all")
def api_messages_read_all():
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM messages")
        conn.execute("INSERT OR REPLACE INTO system_state VALUES ('last_broadcast', '')")
        conn.execute("INSERT OR REPLACE INTO system_state VALUES ('broadcast_at', '0')")
        conn.commit()
        return {"ok": True, "deleted": cur.rowcount}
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
        sys_map = get_sys_map(conn)
        throttle_until = float(sys_map.get("throttle_until", "0") or 0)
        now = time.time()
        if throttle_until > now:
            rem = int(round(throttle_until - now))
            mm, ss = divmod(rem, 60)
            raise HTTPException(
                status_code=429,
                detail=f"Kitchen orders are temporarily throttled (paused) for {mm}m {ss:02d}s. Please try again shortly.",
            )

        # Check if any ordered item is 86'd
        for it in req.items:
            m_row = conn.execute(
                "SELECT name, is_86 FROM menu_items WHERE LOWER(name)=LOWER(?)",
                (it.name,),
            ).fetchone()
            if m_row and m_row["is_86"]:
                raise HTTPException(
                    status_code=409,
                    detail=f"{m_row['name']} is currently 86'd (sold out). Remove it from your order.",
                )

        cur = conn.cursor()
        max_no = cur.execute("SELECT COALESCE(MAX(order_number), 120) FROM orders").fetchone()[0]
        next_no = int(max_no) + 1
        total = round(sum(i.qty * i.price for i in req.items), 2)
        summary = ", ".join(f"{i.qty}x {i.name}" for i in req.items)
        dish_img = pick_dish_image(summary)
        iso = now_pht().isoformat(timespec="seconds")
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
            elif "salmon" in low:
                cur.execute("UPDATE inventory SET qty = MAX(0, qty - ?) WHERE id='salmon'", (it.qty,))
            elif "yuzu" in low:
                cur.execute("UPDATE inventory SET qty = MAX(0, qty - ?) WHERE id='yuzu'", (it.qty,))
            elif "matcha" in low:
                cur.execute("UPDATE inventory SET qty = MAX(0, qty - ?) WHERE id='matcha'", (it.qty,))

        # Update current hour bucket in hourly_volume (PHT)
        # Demo-friendly real-seconds bucketing across the 16 "Hourly Volume" bars (rotates every 10s)
        # so placing multiple orders during a live presentation visibly updates distinct bars immediately!
        slot_idx = int(time.time() // 10) % len(HOUR_SLOTS)
        slot = HOUR_SLOTS[slot_idx]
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
    action: str  # rush, refire, done, settle, handoff, pickup, adjust_seconds, pause, reset, void, comp, split, merge
    delta_seconds: int = 0
    discount_pct: int = 100
    reason: str = ""
    merge_order_id: Optional[int] = None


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
        elif act == "void":
            conn.execute(
                "UPDATE orders SET status='settled', payment_status='VOIDED / REFUNDED', total=0, timer_paused=1 WHERE id=?",
                (order_id,),
            )
            insert_message(
                conn,
                "ORDER",
                f"Order #{row['order_number']} ({row['table_or_ref']}) Voided / Refunded",
                f"Original total ${float(row['total']):.2f} was voided/refunded. Reason: {req.reason or 'Manager override'}.",
            )
        elif act == "comp":
            pct = max(5, min(100, int(req.discount_pct or 100)))
            orig = float(row["total"])
            new_total = round(orig * (1.0 - pct / 100.0), 2)
            if pct >= 100:
                conn.execute(
                    "UPDATE orders SET status='settled', payment_status='COMPED (100%)', total=0, timer_paused=1 WHERE id=?",
                    (order_id,),
                )
            else:
                conn.execute(
                    "UPDATE orders SET payment_status=?, total=? WHERE id=?",
                    (f"DISCOUNTED (-{pct}%)", new_total, order_id),
                )
            insert_message(
                conn,
                "ORDER",
                f"Order #{row['order_number']} ({row['table_or_ref']}) Comp / Discount (-{pct}%)",
                f"Adjusted from ${orig:.2f} to ${new_total:.2f}. Reason: {req.reason or 'VIP / Apology Comp'}.",
            )
        elif act == "split":
            items = conn.execute("SELECT * FROM order_items WHERE order_id=?", (order_id,)).fetchall()
            half_total = round(float(row["total"]) / 2.0, 2)
            other_half = round(float(row["total"]) - half_total, 2)
            max_no = int(conn.execute("SELECT COALESCE(MAX(order_number), 120) FROM orders").fetchone()[0]) + 1
            base_ref = row["table_or_ref"].replace(" (A)", "").replace(" (B)", "")
            conn.execute(
                "UPDATE orders SET table_or_ref=?, total=? WHERE id=?",
                (f"{base_ref} (A)", half_total, order_id),
            )
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO orders (
                    order_number, channel, table_or_ref, station, status, payment_status,
                    rush, vip, total, prep_seconds, remaining_seconds, timer_paused,
                    last_tick_at, created_at, dish_image, items_summary
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    max_no, row["channel"], f"{base_ref} (B)", row["station"], row["status"], "UNPAID",
                    row["rush"], row["vip"], other_half, row["prep_seconds"], row["remaining_seconds"],
                    row["timer_paused"], now, now_pht().isoformat(timespec="seconds"), row["dish_image"],
                    f"Split Share (50%) — {row['items_summary']}",
                ),
            )
            new_oid = cur.lastrowid
            cur.execute(
                "INSERT INTO order_items (order_id, item_name, qty, unit_price) VALUES (?,?,?,?)",
                (new_oid, f"Split Share of #{row['order_number']}", 1, other_half),
            )
        elif act == "merge":
            if not req.merge_order_id or req.merge_order_id == order_id:
                raise HTTPException(status_code=400, detail="Select a second distinct order to merge.")
            other = conn.execute("SELECT * FROM orders WHERE id=?", (req.merge_order_id,)).fetchone()
            if not other:
                raise HTTPException(status_code=404, detail="Target order to merge not found.")
            combined_total = round(float(row["total"]) + float(other["total"]), 2)
            combined_summary = f"{row['items_summary']}, {other['items_summary']}"
            conn.execute(
                "UPDATE order_items SET order_id=? WHERE order_id=?",
                (order_id, req.merge_order_id),
            )
            conn.execute(
                "UPDATE orders SET total=?, items_summary=?, table_or_ref=? WHERE id=?",
                (combined_total, combined_summary, f"{row['table_or_ref']} + {other['table_or_ref']}", order_id),
            )
            conn.execute("DELETE FROM orders WHERE id=?", (req.merge_order_id,))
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
    staff_id: str = Form(""),
    access_pin: str = Form("1234"),
    photo: Optional[UploadFile] = File(None),
):
    sid_num = staff_id.strip()
    if not sid_num:
        sid_num = str(random.randint(100000, 999999))
    elif not sid_num.isdigit() or len(sid_num) != 6:
        raise HTTPException(status_code=400, detail="Staff ID must be exactly 6 digits.")
    pin_val = access_pin.strip() or "1234"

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
            "INSERT INTO staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (sid, name.strip(), role.strip(), section.strip(), station.strip(), "active", 45, 2, 6, 7.5, 0, hourly_rate, avatar_rel, sid_num, pin_val),
        )
        conn.commit()
        return {"ok": True, "id": sid, "avatar": avatar_rel, "staff_id": sid_num}
    finally:
        conn.close()


@app.post("/api/staff/{row_id}/profile")
async def api_update_staff_profile(
    row_id: str,
    name: str = Form(...),
    role: str = Form("Server"),
    section: str = Form("Section C"),
    hourly_rate: float = Form(18.0),
    staff_id: str = Form(...),
    access_pin: str = Form(...),
    load_pct: Optional[int] = Form(None),
    tables_count: Optional[int] = Form(None),
    guests_count: Optional[int] = Form(None),
    tickets_count: Optional[int] = Form(None),
    photo: Optional[UploadFile] = File(None),
):
    sid_num = staff_id.strip()
    pin_val = access_pin.strip()
    if not sid_num.isdigit() or len(sid_num) != 6:
        raise HTTPException(status_code=400, detail="Staff ID must be exactly 6 digits.")
    if len(pin_val) < 4:
        raise HTTPException(status_code=400, detail="Access PIN must be at least 4 characters.")

    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM staff WHERE id=?", (row_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Staff member not found")
        avatar_rel = row["avatar"]
        if photo and photo.filename:
            ext = Path(photo.filename).suffix.lower() or ".png"
            if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
                ext = ".png"
            fname = f"face_{uuid.uuid4().hex[:10]}{ext}"
            (UPLOADS_DIR / fname).write_bytes(await photo.read())
            avatar_rel = f"assets/uploads/{fname}"

        new_load = row["load_pct"] if load_pct is None else max(0, min(100, int(load_pct)))
        new_tables = row["tables_count"] if tables_count is None else max(0, int(tables_count))
        new_guests = row["guests_count"] if guests_count is None else max(0, int(guests_count))
        new_tickets = row["tickets_count"] if tickets_count is None else max(0, int(tickets_count))

        conn.execute(
            """UPDATE staff SET name=?, role=?, section=?, hourly_rate=?, avatar=?, staff_id=?, access_pin=?,
               load_pct=?, tables_count=?, guests_count=?, tickets_count=? WHERE id=?""",
            (name.strip(), role.strip(), section.strip(), hourly_rate, avatar_rel, sid_num, pin_val,
             new_load, new_tables, new_guests, new_tickets, row_id),
        )
        conn.commit()
        return {"ok": True, "id": row_id, "staff_id": sid_num, "avatar": avatar_rel, "load_pct": new_load}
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
        elif act == "spike":
            if (row["tickets_count"] or 0) > 0 or "kitchen" in (row["role"] or "").lower() or "chef" in (row["role"] or "").lower():
                conn.execute("UPDATE staff SET status='active', load_pct=MIN(98, MAX(84, load_pct+22)), tickets_count=tickets_count+2 WHERE id=?", (staff_id,))
            else:
                conn.execute("UPDATE staff SET status='active', load_pct=MIN(98, MAX(82, load_pct+24)), tables_count=tables_count+1, guests_count=guests_count+4 WHERE id=?", (staff_id,))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


class GlobalStaffActionReq(BaseModel):
    action: str  # cut_lowest, send_break, call_backup
    message: str = ""


@app.post("/api/staff/global-action")
def api_staff_global_action(req: GlobalStaffActionReq):
    conn = get_conn()
    try:
        all_staff = [dict(r) for r in conn.execute("SELECT * FROM staff ORDER BY load_pct ASC").fetchall()]
        if not all_staff:
            raise HTTPException(
                status_code=400,
                detail="Action failed: Staff floor is completely empty. Add staff or Load Demo Shift in /admin first.",
            )
        act = req.action
        active = [s for s in all_staff if s["status"] == "active"]
        if act == "cut_lowest":
            if not active:
                raise HTTPException(status_code=400, detail="Cannot cut shift: no active staff members on the floor right now.")
            target = active[0]
            conn.execute("UPDATE staff SET status='cut', load_pct=0, tables_count=0, guests_count=0 WHERE id=?", (target["id"],))
            insert_message(
                conn,
                "SHIFT",
                f"Shift Cut: {target['name']} ({target['role']})",
                f"{target['name']} was sent home early due to low station load ({target['load_pct']}%).",
            )
            conn.commit()
            return {"ok": True, "message": f"Cut shift for {target['name']} (lowest load: {target['load_pct']}%)"}
        elif act == "send_break":
            if not active:
                raise HTTPException(status_code=400, detail="Cannot send on break: no active staff available to rotate.")
            target = active[-1]  # highest-load active staff gets priority break
            conn.execute("UPDATE staff SET status='break' WHERE id=?", (target["id"],))
            insert_message(
                conn,
                "SHIFT",
                f"30m Break Rotation: {target['name']}",
                f"{target['name']} ({target['section']}) started a 30-minute break rotation.",
            )
            conn.commit()
            return {"ok": True, "message": f"{target['name']} sent on 30-minute break rotation"}
        elif act == "call_backup":
            standby = [s for s in all_staff if s["status"] in ("cut", "break")]
            if standby:
                target = standby[0]
                conn.execute("UPDATE staff SET status='active', load_pct=45 WHERE id=?", (target["id"],))
                insert_message(
                    conn,
                    "SHIFT",
                    f"Backup Recalled: {target['name']}",
                    f"{target['name']} was recalled from standby ({target['status']}) back onto the active floor.",
                )
                conn.commit()
                return {"ok": True, "message": f"Recalled {target['name']} from standby to active floor"}
            insert_message(
                conn,
                "SHIFT",
                "Standby Backup Pinged",
                "All scheduled staff are already active on the floor. Off-shift standby pool has been pinged via Comms.",
            )
            conn.commit()
            return {"ok": True, "message": "All scheduled staff are already active — standby pool pinged in Comms"}
        raise HTTPException(status_code=400, detail=f"Unknown shift action: {act}")
    finally:
        conn.close()


# ================= INVENTORY & MENU =================

class NewInventoryReq(BaseModel):
    name: str
    category: str = "Ramen Protein"
    par: int = 30
    qty: int = 20
    image: str = ""


@app.post("/api/inventory")
def api_add_inventory(req: NewInventoryReq):
    iid = f"inv_{uuid.uuid4().hex[:8]}"
    img = req.image.strip() or pick_dish_image(req.name)
    is_86 = 1 if req.qty <= 0 else 0
    conn = get_conn()
    try:
        conn.execute(
            "INSERT INTO inventory VALUES (?,?,?,?,?,?,?)",
            (iid, req.name.strip(), req.category.strip(), max(1, req.par), max(0, req.qty), is_86, img),
        )
        conn.commit()
        return {"ok": True, "id": iid}
    finally:
        conn.close()


class InventoryPatchReq(BaseModel):
    qty: Optional[int] = None
    par: Optional[int] = None
    is_86: Optional[int] = None
    category: Optional[str] = None
    name: Optional[str] = None


@app.patch("/api/inventory/{inv_id}")
def api_patch_inventory(inv_id: str, req: InventoryPatchReq):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM inventory WHERE id=?", (inv_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Inventory item not found")
        qty = row["qty"] if req.qty is None else max(0, req.qty)
        par = row["par"] if req.par is None else max(1, req.par)
        name = row["name"] if req.name is None else req.name.strip()
        category = row["category"] if req.category is None else req.category.strip()
        is_86 = row["is_86"] if req.is_86 is None else (1 if req.is_86 else 0)
        if qty == 0 and req.is_86 is None:
            is_86 = 1
        conn.execute(
            "UPDATE inventory SET name=?, category=?, par=?, qty=?, is_86=? WHERE id=?",
            (name, category, par, qty, is_86, inv_id),
        )
        # Sync linked menu item 86 status & dispatch alert if 86 state changed
        if is_86 != row["is_86"]:
            conn.execute("UPDATE menu_items SET is_86=? WHERE linked_stock=?", (is_86, row["name"]))
            if is_86:
                insert_message(
                    conn,
                    "86",
                    f"86 ALERT: {name} Marked Sold Out",
                    f"{name} ({qty}/{par}) has been 86'd. Linked dishes are now disabled on the Ordering Menu.",
                    recipient="All Servers & Kitchen",
                    meta={"inv_id": inv_id},
                )
            else:
                insert_message(
                    conn,
                    "86",
                    f"RESTOCKED: {name} Back On Menu",
                    f"{name} ({qty}/{par}) has been restored and is available for ordering again.",
                    recipient="All Servers & Kitchen",
                    meta={"inv_id": inv_id},
                )
        conn.commit()
        return {"ok": True, "qty": qty, "par": par, "is_86": is_86}
    finally:
        conn.close()


class PurchaseOrderReq(BaseModel):
    order_qty: int = 25
    supplier: str = "RenFood Wholesale Supply"
    notes: str = ""


@app.post("/api/inventory/{inv_id}/po")
def api_create_po(inv_id: str, req: PurchaseOrderReq):
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM inventory WHERE id=?", (inv_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Inventory item not found")
        po_num = f"PO-{random.randint(1000, 9999)}"
        qty_ord = max(1, int(req.order_qty or row["par"]))
        body = (
            f"Purchase Order {po_num} dispatched to {req.supplier} for +{qty_ord} units of {row['name']} "
            f"(Current stock: {row['qty']}/{row['par']}). "
            f"{('Notes: ' + req.notes) if req.notes else 'Mark as Received in Comms Inbox once delivered to auto-restock.'}"
        )
        mid = insert_message(
            conn,
            "PO",
            f"{po_num}: Restock +{qty_ord} {row['name']}",
            body,
            recipient=req.supplier,
            meta={"po_num": po_num, "inv_id": inv_id, "order_qty": qty_ord, "supplier": req.supplier},
        )
        conn.commit()
        return {"ok": True, "po_num": po_num, "message_id": mid}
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
            if req.throttle_minutes > 0:
                insert_message(
                    conn,
                    "ALERT",
                    f"Order Throttle Activated ({req.throttle_minutes}m)",
                    f"Incoming online & kiosk orders are paused for {req.throttle_minutes} minutes while the kitchen clears backlog.",
                    recipient="All Terminals & Order Kiosks",
                )
            else:
                insert_message(
                    conn,
                    "ALERT",
                    "Order Throttle Lifted",
                    "Kitchen is accepting incoming online & table orders again.",
                    recipient="All Terminals & Order Kiosks",
                )
        if req.broadcast is not None:
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('last_broadcast', ?)", (req.broadcast,))
            conn.execute("INSERT OR REPLACE INTO system_state VALUES ('broadcast_at', ?)", (str(time.time()),))
            insert_message(
                conn,
                "BROADCAST",
                "Floor & Kitchen Broadcast",
                req.broadcast.strip(),
                recipient="All Floor & Kitchen Displays",
            )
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
        conn.execute("DELETE FROM staff")
        conn.execute("DELETE FROM messages")
        conn.execute("UPDATE hourly_volume SET regular_count=0, rush_count=0, sales_amount=0")
        conn.execute("INSERT OR REPLACE INTO system_state VALUES ('throttle_until', '0')")
        conn.commit()
        return {"ok": True, "message": "Database cleared to Clean Slate (0 orders, 0 staff, $0.00 sales)"}
    finally:
        conn.close()


@app.post("/api/admin/load-demo")
def api_admin_load_demo():
    conn = get_conn()
    try:
        seed_demo_all(conn)
        return {"ok": True, "message": "Loaded full demo shift: 4 staff, 7 stock items, 8 menu dishes, 4 live orders & shift volume"}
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
        iso = now_pht().isoformat(timespec="seconds")
        # Spread imported orders across demo-second bars so chart immediately reflects batch activity
        base_slot_idx = int(time.time() // 10) % len(HOUR_SLOTS)

        inserted = 0
        for r in req.rows:
            slot = HOUR_SLOTS[(base_slot_idx + inserted) % len(HOUR_SLOTS)]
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


class AdminLoginReq(BaseModel):
    email: str
    password: str


_ADMIN_SESSIONS: Dict[str, str] = {}
_ADMIN_COOKIE = "rfh_admin_session"


def _get_admin_creds():
    email = (os.environ.get("ADMIN_EMAIL") or ENV_CONFIG.get("ADMIN_EMAIL") or "admin@gmail.com").strip().lower()
    password = (os.environ.get("ADMIN_PASSWORD") or ENV_CONFIG.get("ADMIN_PASSWORD") or "1234").strip()
    return email, password


def require_admin_session(request: Request) -> str:
    token = request.cookies.get(_ADMIN_COOKIE, "")
    email = _ADMIN_SESSIONS.get(token)
    if not email:
        raise HTTPException(status_code=401, detail="Admin authentication required.")
    return email


@app.get("/api/admin/session")
def api_admin_session(request: Request):
    token = request.cookies.get(_ADMIN_COOKIE, "")
    email = _ADMIN_SESSIONS.get(token)
    return {"ok": True, "authenticated": bool(email), "email": email or ""}


@app.post("/api/admin/login")
def api_admin_login(req: AdminLoginReq):
    expected_email, expected_password = _get_admin_creds()
    got_email = (req.email or "").strip().lower()
    got_pw = (req.password or "").strip()
    ok_email = hmac.compare_digest(got_email, expected_email)
    ok_pw = hmac.compare_digest(got_pw, expected_password)
    if not (ok_email and ok_pw):
        raise HTTPException(status_code=401, detail="Wrong email or password.")
    token = secrets.token_urlsafe(32)
    _ADMIN_SESSIONS[token] = expected_email
    resp = JSONResponse({"ok": True, "email": expected_email})
    resp.set_cookie(
        key=_ADMIN_COOKIE,
        value=token,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return resp


@app.post("/api/admin/logout")
def api_admin_logout(request: Request):
    token = request.cookies.get(_ADMIN_COOKIE, "")
    _ADMIN_SESSIONS.pop(token, None)
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(key=_ADMIN_COOKIE, path="/")
    return resp


class SqlRunnerReq(BaseModel):
    sql: str


@app.post("/api/admin/sql")
def api_admin_sql(req: SqlRunnerReq, request: Request):
    require_admin_session(request)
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
    ok, msg = push_snapshot_to_supabase_sync()
    if ok:
        return {"ok": True, "message": "Synced local SQLite snapshot to Supabase successfully!"}
    return JSONResponse(status_code=502, content={"ok": False, "detail": msg})


# ================= CLEAN ROUTES & STATIC FILES =================

CLEAN_PAGES = {
    "admin": "admin.html",
    "shift-overview": "shift-overview.html",
    "kitchen-queue": "kitchen-queue.html",
    "staff-floor": "staff-floor.html",
    "inventory": "inventory.html",
    "live-orders": "live-orders.html",
    "order-menu": "order-menu.html",
}


@app.get("/")
def route_root():
    return FileResponse(ROOT_DIR / "order-menu.html")


@app.get("/{page}.html")
def redirect_html_ext(page: str, request: Request):
    if page in CLEAN_PAGES:
        qs = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse(url=f"/{page}{qs}", status_code=302)
    raise HTTPException(status_code=404, detail="Page not found")


@app.get("/{page}")
def route_clean_page(page: str):
    if page in CLEAN_PAGES:
        return FileResponse(ROOT_DIR / CLEAN_PAGES[page])
    # Fall back to static file if it exists at root (e.g., favicon.ico, app-state.js)
    candidate = ROOT_DIR / page
    if candidate.is_file():
        return FileResponse(candidate)
    raise HTTPException(status_code=404, detail="Not found")


app.mount("/", StaticFiles(directory=str(ROOT_DIR), html=True), name="static")
