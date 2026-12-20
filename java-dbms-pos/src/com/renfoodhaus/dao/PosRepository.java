package com.renfoodhaus.dao;

import com.renfoodhaus.db.DatabaseConnection;

import java.math.BigDecimal;
import java.sql.*;
import java.util.ArrayList;
import java.util.List;

/**
 * Repository / DAO layer using PreparedStatement everywhere (SQL injection safe),
 * multi-table JOIN reporting, aggregate GROUP BY summaries, and explicit JDBC transactions.
 */
public class PosRepository {

    public List<Object[]> fetchStaff(String searchKeyword) throws SQLException {
        String sql = "SELECT staff_pk, staff_id, full_name, role_title, section_name, status, load_pct, hourly_rate "
                   + "FROM staff WHERE full_name LIKE ? OR staff_id LIKE ? OR role_title LIKE ? "
                   + "ORDER BY staff_pk ASC";
        String like = "%" + (searchKeyword == null ? "" : searchKeyword.trim()) + "%";
        List<Object[]> rows = new ArrayList<>();
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, like);
            ps.setString(2, like);
            ps.setString(3, like);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rows.add(new Object[]{
                            rs.getInt("staff_pk"),
                            rs.getString("staff_id"),
                            rs.getString("full_name"),
                            rs.getString("role_title"),
                            rs.getString("section_name"),
                            rs.getString("status"),
                            rs.getInt("load_pct"),
                            rs.getBigDecimal("hourly_rate")
                    });
                }
            }
        }
        return rows;
    }

    public void addStaff(String staffId, String name, String role, String section, BigDecimal rate, String pin)
            throws SQLException {
        String sql = "INSERT INTO staff (staff_id, full_name, role_title, section_name, status, load_pct, hourly_rate, access_pin) "
                   + "VALUES (?, ?, ?, ?, 'active', 0, ?, ?)";
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, staffId);
            ps.setString(2, name);
            ps.setString(3, role);
            ps.setString(4, section);
            ps.setBigDecimal(5, rate);
            ps.setString(6, pin);
            ps.executeUpdate();
        }
    }

    public void updateStaffLoad(int staffPk, int loadPct, String status) throws SQLException {
        String sql = "UPDATE staff SET load_pct = ?, status = ? WHERE staff_pk = ?";
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setInt(1, Math.max(0, Math.min(100, loadPct)));
            ps.setString(2, status);
            ps.setInt(3, staffPk);
            ps.executeUpdate();
        }
    }

    public void deleteStaff(int staffPk) throws SQLException {
        String sql = "DELETE FROM staff WHERE staff_pk = ?";
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setInt(1, staffPk);
            ps.executeUpdate();
        }
    }

    /** Multi-table JOIN report: orders + staff + order_items + menu_items */
    public List<Object[]> fetchOrderDetailsJoin(String channelFilter) throws SQLException {
        boolean hasFilter = channelFilter != null && !channelFilter.equalsIgnoreCase("ALL");
        String sql = "SELECT o.order_number, o.channel, o.table_or_ref, o.status, "
                   + "COALESCE(s.full_name, 'Unassigned') AS handled_by, "
                   + "m.item_name, oi.quantity, oi.unit_price, (oi.quantity * oi.unit_price) AS line_total "
                   + "FROM orders o "
                   + "LEFT JOIN staff s ON o.assigned_staff_pk = s.staff_pk "
                   + "INNER JOIN order_items oi ON oi.order_id = o.order_id "
                   + "INNER JOIN menu_items m ON m.menu_item_id = oi.menu_item_id "
                   + (hasFilter ? "WHERE o.channel = ? " : "")
                   + "ORDER BY o.order_id DESC, oi.order_item_id ASC";
        List<Object[]> rows = new ArrayList<>();
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            if (hasFilter) ps.setString(1, channelFilter);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rows.add(new Object[]{
                            rs.getString("order_number"),
                            rs.getString("channel"),
                            rs.getString("table_or_ref"),
                            rs.getString("status"),
                            rs.getString("handled_by"),
                            rs.getString("item_name"),
                            rs.getInt("quantity"),
                            rs.getBigDecimal("unit_price"),
                            rs.getBigDecimal("line_total")
                    });
                }
            }
        }
        return rows;
    }

    /** Aggregate query: COUNT, SUM, AVG, GROUP BY */
    public List<Object[]> fetchSalesSummaryByChannel() throws SQLException {
        String sql = "SELECT channel, COUNT(*) AS order_count, SUM(total_amount) AS revenue, "
                   + "ROUND(AVG(total_amount), 2) AS avg_ticket "
                   + "FROM orders WHERE status <> 'void' GROUP BY channel ORDER BY revenue DESC";
        List<Object[]> rows = new ArrayList<>();
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                rows.add(new Object[]{
                        rs.getString("channel"),
                        rs.getInt("order_count"),
                        rs.getBigDecimal("revenue"),
                        rs.getBigDecimal("avg_ticket")
                });
            }
        }
        return rows;
    }

    public List<Object[]> fetchInventory() throws SQLException {
        String sql = "SELECT inventory_id, ingredient, category, qty_on_hand, par_level, is_86 FROM inventory ORDER BY inventory_id ASC";
        List<Object[]> rows = new ArrayList<>();
        try (Connection conn = DatabaseConnection.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                rows.add(new Object[]{
                        rs.getInt("inventory_id"),
                        rs.getString("ingredient"),
                        rs.getString("category"),
                        rs.getInt("qty_on_hand"),
                        rs.getInt("par_level"),
                        rs.getInt("is_86") == 1 ? "86'D" : "IN STOCK"
                });
            }
        }
        return rows;
    }

    /**
     * Explicit JDBC Transaction:
     * Deducts stock AND inserts order + order_item atomically (rollback on any failure).
     */
    public void placeOrderTransaction(String orderNumber, String channel, String ref,
                                      int menuItemId, int inventoryId, int qty,
                                      BigDecimal unitPrice, Integer staffPk) throws SQLException {
        Connection conn = null;
        try {
            conn = DatabaseConnection.getConnection();
            conn.setAutoCommit(false);

            // 1. Deduct inventory stock (prevents negative quantity)
            try (PreparedStatement psInv = conn.prepareStatement(
                    "UPDATE inventory SET qty_on_hand = qty_on_hand - ?, "
                  + "is_86 = CASE WHEN qty_on_hand - ? = 0 THEN 1 ELSE 0 END "
                  + "WHERE inventory_id = ? AND qty_on_hand >= ?")) {
                psInv.setInt(1, qty);
                psInv.setInt(2, qty);
                psInv.setInt(3, inventoryId);
                psInv.setInt(4, qty);
                int updated = psInv.executeUpdate();
                if (updated == 0) {
                    throw new SQLException("Insufficient stock for inventory_id=" + inventoryId);
                }
            }

            // 2. Insert order header
            BigDecimal total = unitPrice.multiply(BigDecimal.valueOf(qty));
            int orderId;
            try (PreparedStatement psOrd = conn.prepareStatement(
                    "INSERT INTO orders (order_number, channel, table_or_ref, status, total_amount, assigned_staff_pk) "
                  + "VALUES (?, ?, ?, 'pending', ?, ?)", Statement.RETURN_GENERATED_KEYS)) {
                psOrd.setString(1, orderNumber);
                psOrd.setString(2, channel);
                psOrd.setString(3, ref);
                psOrd.setBigDecimal(4, total);
                if (staffPk == null) psOrd.setNull(5, Types.INTEGER);
                else psOrd.setInt(5, staffPk);
                psOrd.executeUpdate();
                try (ResultSet keys = psOrd.getGeneratedKeys()) {
                    if (!keys.next()) throw new SQLException("Failed to retrieve generated order_id.");
                    orderId = keys.getInt(1);
                }
            }

            // 3. Insert order line item
            try (PreparedStatement psItem = conn.prepareStatement(
                    "INSERT INTO order_items (order_id, menu_item_id, quantity, unit_price) VALUES (?, ?, ?, ?)")) {
                psItem.setInt(1, orderId);
                psItem.setInt(2, menuItemId);
                psItem.setInt(3, qty);
                psItem.setBigDecimal(4, unitPrice);
                psItem.executeUpdate();
            }

            conn.commit();
        } catch (SQLException ex) {
            if (conn != null) {
                try { conn.rollback(); } catch (SQLException ignored) {}
            }
            throw ex;
        } finally {
            if (conn != null) {
                try { conn.setAutoCommit(true); conn.close(); } catch (SQLException ignored) {}
            }
        }
    }
}
