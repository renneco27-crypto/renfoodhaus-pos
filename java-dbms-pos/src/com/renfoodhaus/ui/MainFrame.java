package com.renfoodhaus.ui;

import com.renfoodhaus.dao.PosRepository;
import com.renfoodhaus.db.DatabaseConnection;

import javax.swing.*;
import javax.swing.table.DefaultTableModel;
import java.awt.*;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.util.List;

/**
 * Structured Java Swing UI (BorderLayout, GridBagLayout, JTabbedPane, JTable, JOptionPane).
 * Checks MySQL connectivity on a background SwingWorker so startup never freezes the UI thread.
 */
public class MainFrame extends JFrame {
    private final PosRepository repo = new PosRepository();
    private final JLabel statusLabel = new JLabel("Connecting to MySQL...");

    private DefaultTableModel staffModel;
    private DefaultTableModel ordersJoinModel;
    private DefaultTableModel inventoryModel;
    private DefaultTableModel summaryModel;

    private JTable staffTable;
    private JTextField staffSearchField;
    private JComboBox<String> channelFilterBox;

    public MainFrame() {
        super("RenFOODHaus POS — Java Swing + JDBC (MySQL 3NF)");
        setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        setSize(1080, 680);
        setMinimumSize(new Dimension(900, 560));
        setLocationRelativeTo(null);
        setLayout(new BorderLayout(8, 8));

        // TOP HEADER + CONNECTION STATUS
        JPanel header = new JPanel(new BorderLayout());
        header.setBorder(BorderFactory.createEmptyBorder(10, 14, 6, 14));
        header.setBackground(new Color(0x1E, 0x1E, 0x1D));
        JLabel title = new JLabel("RenFOODHaus POS  •  DBMS Console (MySQL + JDBC)");
        title.setForeground(Color.WHITE);
        title.setFont(new Font("SansSerif", Font.BOLD, 16));
        statusLabel.setForeground(new Color(0xF4, 0xC4, 0x6A));
        JButton refreshBtn = new JButton("Test & Refresh DB");
        refreshBtn.addActionListener(e -> checkConnectionAndReload());
        JPanel rightHdr = new JPanel(new FlowLayout(FlowLayout.RIGHT, 10, 0));
        rightHdr.setOpaque(false);
        rightHdr.add(statusLabel);
        rightHdr.add(refreshBtn);
        header.add(title, BorderLayout.WEST);
        header.add(rightHdr, BorderLayout.EAST);
        add(header, BorderLayout.NORTH);

        // CENTER TABBED PANES
        JTabbedPane tabs = new JTabbedPane();
        tabs.addTab("Staff CRUD", buildStaffPanel());
        tabs.addTab("Orders (JOIN View)", buildOrdersJoinPanel());
        tabs.addTab("Inventory & Txn", buildInventoryPanel());
        tabs.addTab("Sales Summary (GROUP BY)", buildSummaryPanel());
        add(tabs, BorderLayout.CENTER);

        checkConnectionAndReload();
    }

    private JPanel buildStaffPanel() {
        JPanel panel = new JPanel(new BorderLayout(8, 8));
        panel.setBorder(BorderFactory.createEmptyBorder(10, 10, 10, 10));

        // Search toolbar
        JPanel top = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 4));
        staffSearchField = new JTextField(22);
        JButton searchBtn = new JButton("Search");
        searchBtn.addActionListener(e -> loadStaff());
        JButton clearBtn = new JButton("Clear");
        clearBtn.addActionListener(e -> { staffSearchField.setText(""); loadStaff(); });
        JButton deleteBtn = new JButton("Delete Selected");
        deleteBtn.addActionListener(e -> deleteSelectedStaff());
        top.add(new JLabel("Filter (Name / ID / Role):"));
        top.add(staffSearchField);
        top.add(searchBtn);
        top.add(clearBtn);
        top.add(deleteBtn);
        panel.add(top, BorderLayout.NORTH);

        // JTable
        staffModel = new DefaultTableModel(
                new String[]{"PK", "Staff ID", "Full Name", "Role", "Section", "Status", "Load %", "Rate ($)"}, 0) {
            @Override public boolean isCellEditable(int r, int c) { return false; }
        };
        staffTable = new JTable(staffModel);
        panel.add(new JScrollPane(staffTable), BorderLayout.CENTER);

        // Add Staff Form (GridBagLayout)
        JPanel form = new JPanel(new GridBagLayout());
        form.setBorder(BorderFactory.createTitledBorder("Add New Staff Member (PreparedStatement INSERT)"));
        GridBagConstraints g = new GridBagConstraints();
        g.insets = new Insets(4, 6, 4, 6);
        g.fill = GridBagConstraints.HORIZONTAL;

        JTextField fId = new JTextField(8);
        JTextField fName = new JTextField(14);
        JTextField fRole = new JTextField(12);
        JTextField fSec = new JTextField("Main Floor", 10);
        JTextField fRate = new JTextField("18.50", 6);
        JPasswordField fPin = new JPasswordField(6);
        JButton addBtn = new JButton("Add Staff");

        g.gridy = 0;
        g.gridx = 0; form.add(new JLabel("6-Digit ID:"), g);
        g.gridx = 1; form.add(fId, g);
        g.gridx = 2; form.add(new JLabel("Full Name:"), g);
        g.gridx = 3; form.add(fName, g);
        g.gridx = 4; form.add(new JLabel("Role:"), g);
        g.gridx = 5; form.add(fRole, g);

        g.gridy = 1;
        g.gridx = 0; form.add(new JLabel("Section:"), g);
        g.gridx = 1; form.add(fSec, g);
        g.gridx = 2; form.add(new JLabel("Hourly Rate:"), g);
        g.gridx = 3; form.add(fRate, g);
        g.gridx = 4; form.add(new JLabel("PIN (4+):"), g);
        g.gridx = 5; form.add(fPin, g);
        g.gridx = 6; form.add(addBtn, g);

        addBtn.addActionListener(e -> {
            String sid = fId.getText().trim();
            String nm = fName.getText().trim();
            String rl = fRole.getText().trim();
            String sc = fSec.getText().trim();
            String pin = new String(fPin.getPassword()).trim();
            if (!sid.matches("\\d{6}")) {
                showError("Staff ID must be exactly 6 digits.");
                return;
            }
            if (nm.isEmpty() || rl.isEmpty() || pin.length() < 4) {
                showError("Name, Role, and a 4+ char PIN are required.");
                return;
            }
            BigDecimal rate;
            try {
                rate = new BigDecimal(fRate.getText().trim());
                if (rate.signum() < 0) throw new NumberFormatException();
            } catch (NumberFormatException ex) {
                showError("Hourly Rate must be a valid non-negative number.");
                return;
            }
            try {
                repo.addStaff(sid, nm, rl, sc.isEmpty() ? "Main Floor" : sc, rate, pin);
                JOptionPane.showMessageDialog(this, "Staff member added successfully!", "Success", JOptionPane.INFORMATION_MESSAGE);
                fId.setText(""); fName.setText(""); fRole.setText(""); fPin.setText("");
                loadStaff();
            } catch (SQLException ex) {
                showSqlError("Could not add staff", ex);
            }
        });

        panel.add(form, BorderLayout.SOUTH);
        return panel;
    }

    private JPanel buildOrdersJoinPanel() {
        JPanel panel = new JPanel(new BorderLayout(8, 8));
        panel.setBorder(BorderFactory.createEmptyBorder(10, 10, 10, 10));

        JPanel top = new JPanel(new FlowLayout(FlowLayout.LEFT, 8, 4));
        channelFilterBox = new JComboBox<>(new String[]{"ALL", "DINE-IN", "TAKEOUT", "DELIVERY"});
        channelFilterBox.addActionListener(e -> loadOrdersJoin());
        top.add(new JLabel("Channel Filter:"));
        top.add(channelFilterBox);
        panel.add(top, BorderLayout.NORTH);

        ordersJoinModel = new DefaultTableModel(
                new String[]{"Order #", "Channel", "Ref/Table", "Status", "Handled By", "Item", "Qty", "Unit $", "Line $"}, 0) {
            @Override public boolean isCellEditable(int r, int c) { return false; }
        };
        panel.add(new JScrollPane(new JTable(ordersJoinModel)), BorderLayout.CENTER);
        return panel;
    }

    private JPanel buildInventoryPanel() {
        JPanel panel = new JPanel(new BorderLayout(8, 8));
        panel.setBorder(BorderFactory.createEmptyBorder(10, 10, 10, 10));

        inventoryModel = new DefaultTableModel(
                new String[]{"ID", "Ingredient", "Category", "Qty", "Par", "Status"}, 0) {
            @Override public boolean isCellEditable(int r, int c) { return false; }
        };
        panel.add(new JScrollPane(new JTable(inventoryModel)), BorderLayout.CENTER);

        JButton demoTxnBtn = new JButton("Run Sample Order Transaction (Deduct Stock + Insert Order Atomically)");
        demoTxnBtn.addActionListener(e -> {
            String orderNo = "#" + (500 + (int) (Math.random() * 499));
            try {
                repo.placeOrderTransaction(orderNo, "TAKEOUT", orderNo, 1, 2, 1, new BigDecimal("16.50"), 4);
                JOptionPane.showMessageDialog(this, "Transaction committed for " + orderNo + " (stock deducted).", "COMMIT OK", JOptionPane.INFORMATION_MESSAGE);
                loadAllTables();
            } catch (SQLException ex) {
                showSqlError("Transaction rolled back", ex);
            }
        });
        panel.add(demoTxnBtn, BorderLayout.SOUTH);
        return panel;
    }

    private JPanel buildSummaryPanel() {
        JPanel panel = new JPanel(new BorderLayout(8, 8));
        panel.setBorder(BorderFactory.createEmptyBorder(10, 10, 10, 10));
        summaryModel = new DefaultTableModel(
                new String[]{"Channel", "Order Count", "Total Revenue ($)", "Avg Ticket ($)"}, 0) {
            @Override public boolean isCellEditable(int r, int c) { return false; }
        };
        panel.add(new JScrollPane(new JTable(summaryModel)), BorderLayout.CENTER);
        return panel;
    }

    private void checkConnectionAndReload() {
        statusLabel.setText("Checking MySQL...");
        new SwingWorker<String, Void>() {
            @Override protected String doInBackground() { return DatabaseConnection.testConnection(); }
            @Override protected void done() {
                try {
                    String msg = get();
                    statusLabel.setText(msg);
                    statusLabel.setForeground(msg.startsWith("Connected")
                            ? new Color(0x82, 0xE3, 0xA1)
                            : new Color(0xFF, 0x8A, 0x8A));
                    if (msg.startsWith("Connected")) loadAllTables();
                } catch (Exception ex) {
                    statusLabel.setText("Error: " + ex.getMessage());
                }
            }
        }.execute();
    }

    private void loadAllTables() {
        loadStaff();
        loadOrdersJoin();
        loadInventory();
        loadSummary();
    }

    private void loadStaff() {
        try {
            fillModel(staffModel, repo.fetchStaff(staffSearchField.getText()));
        } catch (SQLException ex) { showSqlError("Failed to load staff", ex); }
    }

    private void loadOrdersJoin() {
        try {
            fillModel(ordersJoinModel, repo.fetchOrderDetailsJoin((String) channelFilterBox.getSelectedItem()));
        } catch (SQLException ex) { showSqlError("Failed to load JOIN orders", ex); }
    }

    private void loadInventory() {
        try {
            fillModel(inventoryModel, repo.fetchInventory());
        } catch (SQLException ex) { showSqlError("Failed to load inventory", ex); }
    }

    private void loadSummary() {
        try {
            fillModel(summaryModel, repo.fetchSalesSummaryByChannel());
        } catch (SQLException ex) { showSqlError("Failed to load sales summary", ex); }
    }

    private void deleteSelectedStaff() {
        int row = staffTable.getSelectedRow();
        if (row < 0) {
            showError("Select a staff row first.");
            return;
        }
        int pk = (int) staffModel.getValueAt(row, 0);
        String name = String.valueOf(staffModel.getValueAt(row, 2));
        int confirm = JOptionPane.showConfirmDialog(
                this, "Delete staff member '" + name + "'?", "Confirm Delete", JOptionPane.YES_NO_OPTION);
        if (confirm != JOptionPane.YES_OPTION) return;
        try {
            repo.deleteStaff(pk);
            loadStaff();
        } catch (SQLException ex) { showSqlError("Could not delete staff", ex); }
    }

    private void fillModel(DefaultTableModel model, List<Object[]> rows) {
        model.setRowCount(0);
        for (Object[] r : rows) model.addRow(r);
    }

    private void showError(String msg) {
        JOptionPane.showMessageDialog(this, msg, "Validation Error", JOptionPane.WARNING_MESSAGE);
    }

    private void showSqlError(String prefix, SQLException ex) {
        String friendly = ex.getErrorCode() == 1062
                ? "Duplicate key: that unique ID or name already exists."
                : (ex.getErrorCode() == 1451
                    ? "Cannot delete: record is referenced by related rows."
                    : ex.getMessage());
        JOptionPane.showMessageDialog(this, prefix + ":\n" + friendly, "Database Error", JOptionPane.ERROR_MESSAGE);
    }
}
