-- =====================================================================
-- RenFOODHaus POS — Normalized 3NF MySQL Schema (MySQL 8.0 / Workbench)
-- Ready to import directly into MySQL Workbench or Reverse-Engineer ERD
-- =====================================================================

CREATE DATABASE IF NOT EXISTS renfoodhaus_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE renfoodhaus_db;

-- Drop in FK-safe reverse order if re-initializing
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS inventory;
DROP TABLE IF EXISTS menu_items;
DROP TABLE IF EXISTS staff;

-- 1. STAFF (3NF: staff attributes depend solely on staff_pk)
CREATE TABLE staff (
  staff_pk      INT AUTO_INCREMENT PRIMARY KEY,
  staff_id      CHAR(6) NOT NULL UNIQUE,
  full_name     VARCHAR(100) NOT NULL,
  role_title    VARCHAR(60) NOT NULL,
  section_name  VARCHAR(60) NOT NULL DEFAULT 'Main Floor',
  status        ENUM('active', 'break', 'cut') NOT NULL DEFAULT 'active',
  load_pct      INT NOT NULL DEFAULT 0 CHECK (load_pct BETWEEN 0 AND 100),
  hourly_rate   DECIMAL(8,2) NOT NULL DEFAULT 18.00 CHECK (hourly_rate >= 0),
  access_pin    VARCHAR(64) NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. MENU_ITEMS (3NF: catalog prices & categories isolated from orders)
CREATE TABLE menu_items (
  menu_item_id  INT AUTO_INCREMENT PRIMARY KEY,
  item_name     VARCHAR(100) NOT NULL UNIQUE,
  category      ENUM('Ramen', 'Sushi', 'Sides', 'Drinks') NOT NULL,
  price         DECIMAL(8,2) NOT NULL CHECK (price > 0),
  is_available  TINYINT(1) NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1))
) ENGINE=InnoDB;

-- 3. INVENTORY (3NF: stock levels linked 1-to-many or optionally to menu_items)
CREATE TABLE inventory (
  inventory_id  INT AUTO_INCREMENT PRIMARY KEY,
  ingredient    VARCHAR(100) NOT NULL UNIQUE,
  category      VARCHAR(60) NOT NULL,
  qty_on_hand   INT NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  par_level     INT NOT NULL DEFAULT 20 CHECK (par_level > 0),
  is_86         TINYINT(1) NOT NULL DEFAULT 0 CHECK (is_86 IN (0, 1)),
  menu_item_id  INT NULL,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inv_menu_item
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(menu_item_id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 4. ORDERS (3NF: references staff_pk via FK; line items normalized in order_items)
CREATE TABLE orders (
  order_id          INT AUTO_INCREMENT PRIMARY KEY,
  order_number      VARCHAR(20) NOT NULL UNIQUE,
  channel           ENUM('DINE-IN', 'TAKEOUT', 'DELIVERY') NOT NULL,
  table_or_ref      VARCHAR(40) NOT NULL,
  status            ENUM('pending', 'cooking', 'ready', 'settled', 'void') NOT NULL DEFAULT 'pending',
  total_amount      DECIMAL(10,2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
  assigned_staff_pk INT NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_staff
    FOREIGN KEY (assigned_staff_pk) REFERENCES staff(staff_pk)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- 5. ORDER_ITEMS (Junction table resolving M:N between orders & menu_items)
CREATE TABLE order_items (
  order_item_id INT AUTO_INCREMENT PRIMARY KEY,
  order_id      INT NOT NULL,
  menu_item_id  INT NOT NULL,
  quantity      INT NOT NULL CHECK (quantity >= 1),
  unit_price    DECIMAL(8,2) NOT NULL CHECK (unit_price > 0),
  CONSTRAINT fk_oi_order
    FOREIGN KEY (order_id) REFERENCES orders(order_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_oi_menu
    FOREIGN KEY (menu_item_id) REFERENCES menu_items(menu_item_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- =====================================================================
-- SEED DATA
-- =====================================================================
INSERT INTO staff (staff_id, full_name, role_title, section_name, status, load_pct, hourly_rate, access_pin) VALUES
  ('123456', 'Lawrence Cortes', 'Chief Executive Officer', 'Executive', 'active', 20, 45.00, '1234'),
  ('200101', 'Maya L.',         'Server',                  'Section A', 'active', 64, 18.50, '1111'),
  ('200102', 'Marcus T.',       'Server',                  'Section B', 'active', 45, 18.50, '2222'),
  ('200103', 'Ken J.',          'Cashier',                 'Register 01','active',58, 17.50, '3333'),
  ('200104', 'Chef Hiro',       'Kitchen Head',            'Ramen Line 1','active',72, 26.00, '4444');

INSERT INTO menu_items (item_name, category, price, is_available) VALUES
  ('Spicy Miso Ramen',    'Ramen',  16.50, 1),
  ('Signature Tonkotsu',  'Ramen',  16.50, 1),
  ('Spicy Tom Yum Goong', 'Ramen',  17.50, 1),
  ('Salmon Roll',         'Sushi',  12.50, 1),
  ('Crispy Gyoza',        'Sides',   9.00, 1),
  ('Karaage Chicken',     'Sides',  10.00, 1),
  ('Yuzu Craft Soda',     'Drinks',  4.50, 1),
  ('Iced Uji Matcha',     'Drinks',  5.50, 1);

INSERT INTO inventory (ingredient, category, qty_on_hand, par_level, is_86, menu_item_id) VALUES
  ('Chashu Pork Belly',    'Ramen Protein', 6,  40, 0, 2),
  ('House-Made Noodles',   'Dry & Fresh',   48, 60, 0, 1),
  ('Ajitama Soft Eggs',    'Toppings',      0,  30, 1, 1),
  ('Black Garlic Mayu',    'Sauces & Oils', 5,  25, 0, 2),
  ('Fresh Atlantic Salmon','Sushi',         18, 30, 0, 4),
  ('Yuzu Craft Syrup',     'Beverage Bar',  26, 40, 0, 7),
  ('Ceremonial Uji Matcha','Beverage Bar',  22, 35, 0, 8);

INSERT INTO orders (order_number, channel, table_or_ref, status, total_amount, assigned_staff_pk) VALUES
  ('#104', 'DINE-IN',  'Table 04', 'cooking', 51.00, 2),
  ('#112', 'DELIVERY', '#409',     'ready',   39.00, 5),
  ('#118', 'TAKEOUT',  '#882',     'ready',   26.00, 4),
  ('#121', 'DINE-IN',  'Table 15', 'pending', 17.50, 3);

INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price) VALUES
  (1, 2, 2, 16.50), (1, 5, 1, 9.00),  (1, 7, 2, 4.50),
  (2, 1, 1, 16.50), (2, 4, 1, 12.50), (2, 6, 1, 10.00),
  (3, 5, 2, 9.00),  (3, 6, 1, 8.00),
  (4, 3, 1, 17.50);

-- =====================================================================
-- SAMPLE RUBRIC QUERIES (JOIN, AGGREGATES, GROUP BY, TRANSACTION)
-- =====================================================================

-- A) Multi-table JOIN: Orders with assigned staff & item breakdown
SELECT o.order_number, o.channel, o.table_or_ref, o.status,
       s.full_name AS handled_by,
       m.item_name, oi.quantity, oi.unit_price,
       (oi.quantity * oi.unit_price) AS line_total
FROM orders o
LEFT JOIN staff s ON o.assigned_staff_pk = s.staff_pk
INNER JOIN order_items oi ON oi.order_id = o.order_id
INNER JOIN menu_items m ON m.menu_item_id = oi.menu_item_id
ORDER BY o.order_id DESC;

-- B) Aggregate Report: Revenue & ticket count by channel
SELECT channel,
       COUNT(*) AS order_count,
       SUM(total_amount) AS total_revenue,
       ROUND(AVG(total_amount), 2) AS avg_order_value
FROM orders
WHERE status <> 'void'
GROUP BY channel
ORDER BY total_revenue DESC;

-- C) Transaction Example: Deduct stock & create order atomically
START TRANSACTION;
  UPDATE inventory SET qty_on_hand = qty_on_hand - 1 WHERE inventory_id = 2 AND qty_on_hand >= 1;
  INSERT INTO orders (order_number, channel, table_or_ref, status, total_amount, assigned_staff_pk)
  VALUES ('#999', 'TAKEOUT', '#999', 'pending', 16.50, 4);
COMMIT;
-- On any failure: ROLLBACK;
