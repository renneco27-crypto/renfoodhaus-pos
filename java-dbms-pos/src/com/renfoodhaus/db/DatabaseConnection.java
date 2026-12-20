package com.renfoodhaus.db;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

/**
 * Provides JDBC connections to MySQL Server using MySQL Connector/J.
 */
public final class DatabaseConnection {
    private static final DatabaseConfig CONFIG = DatabaseConfig.load();

    private DatabaseConnection() {}

    public static Connection getConnection() throws SQLException {
        return DriverManager.getConnection(
                CONFIG.getUrl(),
                CONFIG.getUser(),
                CONFIG.getPassword()
        );
    }

    public static String testConnection() {
        try (Connection conn = getConnection()) {
            return "Connected: " + conn.getMetaData().getDatabaseProductName()
                    + " " + conn.getMetaData().getDatabaseProductVersion();
        } catch (SQLException ex) {
            return "Disconnected: " + ex.getMessage();
        }
    }
}
