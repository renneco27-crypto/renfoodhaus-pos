# RenFOODHaus POS — Java Swing + JDBC + MySQL (DBMS Finals Edition)

A clean, standalone **Java 17 + Java Swing + JDBC + MySQL 8.0** desktop database application built strictly to match **Prof. Dunhill Leal's Prefinal & Final Exam Project Rubric**.

## Project Structure
```text
java-dbms-pos/
├── lib/
│   └── mysql-connector-j-8.4.0.jar   # Official MySQL JDBC driver (downloaded)
├── sql/
│   └── schema.sql                    # 5-table 3NF MySQL schema, seed data, JOIN/GROUP BY/TXN queries
├── src/com/renfoodhaus/
│   ├── Main.java                     # Swing EDT launcher
│   ├── db/
│   │   ├── DatabaseConfig.java       # Reads env vars / db.properties (no hardcoded UI creds)
│   │   └── DatabaseConnection.java   # JDBC DriverManager helper & status check
│   ├── dao/
│   │   └── PosRepository.java        # PreparedStatement CRUD, JOIN, GROUP BY, Transaction
│   └── ui/
│       └── MainFrame.java            # BorderLayout, GridBagLayout, JTabbedPane, JTable, JOptionPane
├── db.properties.example             # Copy to db.properties (gitignored!)
├── compile.bat                       # One-click javac build
└── run.bat                           # One-click java launcher
```

## Setup Steps (With MySQL Server / Workbench)
1. **Install MySQL Server + MySQL Workbench** (if not yet installed — e.g., MySQL Community Installer or XAMPP/MariaDB).
2. **Import the 3NF schema** in MySQL Workbench: open and execute `sql/schema.sql`.
3. **Generate your ERD diagram** in MySQL Workbench:
   - `Database -> Reverse Engineer...` -> select `renfoodhaus_db` -> save as `.mwb` for your defense!
4. **Configure credentials:** copy `db.properties.example` to `db.properties` and set your MySQL username/password (never commit `db.properties`).
5. **Compile & Run:**
   ```bat
   cd java-dbms-pos
   compile.bat
   run.bat
   ```

## Rubric Compliance Checklist
- [x] **Java JDK 17+ + Java Swing** (`BorderLayout`, `GridBagLayout`, `JTabbedPane`, `JTable` + `DefaultTableModel`, `JOptionPane`)
- [x] **MySQL Connector/J 8.4.0 JDBC driver** downloaded to `lib/`
- [x] **5 related 3NF tables** (`staff`, `menu_items`, `inventory`, `orders`, `order_items`)
- [x] **PK, FK (`ON DELETE`/`ON UPDATE`), `NOT NULL`, `UNIQUE`, `CHECK` constraints** in `sql/schema.sql`
- [x] **Full CRUD + Parameterized search/filter** using `PreparedStatement` everywhere (SQL injection safe)
- [x] **Multi-table `JOIN` query** (`Orders (JOIN View)` tab)
- [x] **Aggregate query** (`COUNT`, `SUM`, `AVG`, `GROUP BY` on `Sales Summary` tab)
- [x] **Explicit JDBC Transaction** (`setAutoCommit(false)`, `commit()`, `rollback()` on `Inventory & Txn` tab)
- [x] **Non-blocking startup connection test** via `SwingWorker` + friendly duplicate/FK error dialogs
- [x] **Credentials outside UI classes** (`db.properties` / `RFH_DB_*` env vars)
- [ ] **Local MySQL Server installed & `sql/schema.sql` imported** *(required on your exam machine)*
- [ ] **ERD `.mwb` exported from MySQL Workbench** *(Database -> Reverse Engineer)*
- [ ] **Exam Day Requirements:** Permit, Receipt, Promissory Note (Signed)
