<!-- converted from RenFOODHaus_Presentation_Guide.docx -->

RenFOODHaus POS
Live Presentation Script, Staff & Admin Flow, and Render Deployment Guide
Stack: HTML5 / Three.js + GLSL + Cannon-es  |  FastAPI + SQLite (ramenhaus.db)  |  psutil Telemetry  |  openpyxl Excel Importer
1. Opening Pitch (30 Seconds)

2. Pre-Presentation Setup (2 Minutes Before Going Live)
- Open 2 Browser Tabs Side-by-Side (or Alt+Tab): Tab 1 = Customer & POS App (https://<your-render-url>/order-menu.html). Tab 2 = Admin Console (https://<your-render-url>/admin).
- Download the Excel Template Ahead of Time: In /admin -> Excel Import, click DOWNLOAD TEMPLATE (.XLSX) so mock_orders_template.xlsx is ready on your Desktop for the live bulk-import demo.
- Have a Sample Face Photo Ready: Keep any PNG/JPG headshot on your Desktop so you can demonstrate + ADD PERSON & FACE in /admin and watch them appear live on Staff Floor.
- Wake Render & Seed Demo Shift: Visit your Render URL 1 minute before presenting and click LOAD DEMO SHIFT in /admin so Shift Overview and the 4 signature orders are ticking live.
3. Live Presentation Flow (5–7 Minutes)
Act 1 — Customer Table Kiosk & Interactive 3D Ramen (/order-menu.html)
- 1. Hover over the 3D Signature Ramen bowl (hold 1 second): Point out the smooth circular miso broth wave transition, 42 swirling 3D ramen noodles, 3 independently floating chashu slices, whole ajitama egg, scallions, and bamboo shoots reacting to your cursor.
- 2. Place a Live Order: Click + on Spicy Miso Ramen or Crispy Gyoza, then click ORDER NOW. Explain that this immediately writes a real row into SQLite (orders + order_items), updates Shift Sales and Hourly Volume, decrements inventory, and pushes a new ticket to the Kitchen.
- 3. Scroll Down to Staff Login: Scroll once to show the Cannon-es straight-down gravity drop of the 3D bowl and seamless handoff to the Staff Login screen with the infinite boomerang steam loop.
Act 2 — Staff Login to Manager Dashboard (/shift-overview.html)
- 1. Sign In as Alex M. (Shift Manager): Click SIGN IN TO SYSTEM to enter Shift Overview.
- 2. Highlight Real-Time Metrics: Point to TOTAL SHIFT SALES, HOURLY VOLUME (8 AM – 11 PM) bar chart, and live hardware telemetry on the bottom-right (Order Backlog & Kitchen Temp are wired to real host CPU utilization via psutil).
- 3. Hover Priority Queue Dishes: Hover over any dish card to show the exploded-ingredient view, live ticking countdown timers (MM:SS left), and the bottom-peeking next dish.
- 4. End Shift Report: Click END SHIFT REPORT to show the live snapshot modal, then close it.
Act 3 — Kitchen Operations (/kitchen-queue.html)
- 1. Live Second-by-Second Cooking Timers: Show how every ticket counts down in real seconds (MM:SS left -> LOW TIME amber -> +MM:SS OVERDUE red), and how the newly placed order from Act 1 is already in the queue.
- 2. Interactive Line Actions: Click RUSH / VIP to escalate priority, REFIRE to reset a ticket timer, or DONE to bump an order off the line — watch the global top-right OVERDUE / PENDING bar update automatically across all screens.
Act 4 — Staff Floor, Inventory & 86, and Live Orders
- 1. Staff Floor (/staff-floor.html): Show Maya L., Marcus T., Ken J., and Chef Hiro with live load badges. Click ASSIGN FLOATER or START BREAK to show live SQLite persistence.
- 2. Inventory & 86 (/inventory.html): Click RESTORE on Ajitama Soft Eggs (or 86 ITEM on Chashu Pork Belly) and step quantities with - / + to demonstrate live stock-vault locking.
- 3. Live Orders (/live-orders.html): Show the serrated thermal receipt cards for Dine-In, Delivery, and Takeout with ticking timers. Click SETTLE BILL or HANDOFF to watch OPEN CHECKS and UNPAID totals recalculate live.
Act 5 — Admin Console & Live Database Control (/admin) — The Finale
- 1. People & Timers Tab (Add a Face & Speed Up Time): Click + ADD PERSON & FACE, upload a photo + name (e.g., Sora K.), and save. Flip to Staff Floor to show Sora K. live on the roster! Then click SPEED: 15x to watch the cooking timers visibly race down into LOW TIME and OVERDUE.
- 2. Start Empty (Clean Slate State): Click START EMPTY in the left sidebar. Flip to Kitchen Queue or Shift Overview to show the clean Empty State banner (0 active orders, 0 overdue, 0 pending).
- 3. Excel Bulk Mock Order Importer (Excel Import Tab): Drag-and-drop mock_orders_template.xlsx, show the instant validation preview table, and click COMMIT ORDERS TO SQLITE ->. Switch back to Kitchen Queue / Live Orders to show all imported orders ticking immediately!
- 4. Live SQLite Table Editor & Raw SQL Runner (SQLite Editor Tab): Browse orders / staff / inventory tables, run a live SELECT or UPDATE query in the Raw SQL Runner, and point out EXPORT .DB and SYNC TO SUPABASE.
4. Staff vs. Admin Workflow Summary
5. Deploying to Render (Step-by-Step)
- 1. Connect GitHub to Render: Go to https://dashboard.render.com -> New + -> Blueprint (or Web Service) -> select your GitHub repository (renfoodhaus-pos).
- 2. Automatic Configuration (render.yaml included): Render reads render.yaml and requirements.txt automatically with these settings:
- - Runtime: Python 3 (3.12.10)
- - Build Command: pip install -r requirements.txt
- - Start Command: uvicorn server:app --host 0.0.0.0 --port $PORT
- 3. Optional Environment Variables (Render Dashboard -> Environment): To enable the Sync to Supabase button in /admin, add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from your local .env file. (Your .env is gitignored so secrets are never exposed on GitHub.)
- 4. Free Tier Tip: Render free instances sleep after 15 minutes of inactivity and use an ephemeral filesystem (ramenhaus.db auto-seeds fresh with the 4 demo orders on each cold restart). Open the URL 1 minute before presenting!
6. Quick Q&A Cheat Sheet for Panelists
- Q: Does the 3D bowl require a heavy backend? No — all Three.js, GLSL liquid shaders, Cannon-es physics, and optimized WebP GLB models run client-side at 60 FPS, while FastAPI handles lightweight SQLite API calls.
- Q: How do the cooking timers stay synced across tabs? Every order stores remaining_seconds and last_tick_at in SQLite; the server advances active timers using real elapsed time multiplied by the Admin speed setting (1x/5x/15x).
- Q: Why is Kitchen Temp / Order Backlog tied to CPU? To demonstrate live hardware-to-UI telemetry via Python psutil — when server load spikes, the dashboard reflects it in real time without changing any UI layout.
| Say this:  "RenFOODHaus is a full-stack restaurant ordering and Point-of-Sale suite that connects the guest table experience directly to kitchen operations, floor staffing, inventory 86 controls, live billing, and a real-time SQLite Admin Console — complete with interactive 3D WebGL food presentation, second-by-second cooking countdown timers, Excel bulk order simulation, and live server hardware telemetry." |
| --- |
| Role / Screen | Primary Actions | Live Database Impact |
| --- | --- | --- |
| Customer Kiosk
(/order-menu.html) | Inspect 3D ramen, add items, click ORDER NOW | Inserts into orders + order_items, increments sales & hourly_volume, decrements inventory |
| Shift Manager
(/shift-overview.html) | Monitor sales, CPU telemetry, expedite/bump queue | Reads live psutil CPU/Temp, updates order status & sales metrics |
| Kitchen Line
(/kitchen-queue.html) | RUSH, REFIRE, PING WAITER, DONE, Throttle/Broadcast | Updates order priority, resets countdown timers, bumps completed tickets |
| Floor, Stock & Checks
(/staff-floor, /inventory, /live-orders) | Assign floaters, start breaks, 86/restore stock, settle checks | Updates staff load/status, inventory qty/86 locks, settles unpaid checks |
| Root Admin
(/admin) | Add people & faces, 1x/5x/15x timer speed, Start Empty, Excel Import, Raw SQL | Full CRUD on ramenhaus.db, saves uploaded avatars, bulk-imports .xlsx, syncs Supabase |