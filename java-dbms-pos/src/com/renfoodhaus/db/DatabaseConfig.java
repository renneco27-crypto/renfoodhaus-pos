package com.renfoodhaus.db;

import java.io.FileInputStream;
import java.io.IOException;
import java.util.Properties;

/**
 * Loads JDBC credentials from environment variables or db.properties (never hardcoded in UI).
 */
public final class DatabaseConfig {
    private final String url;
    private final String user;
    private final String password;

    private DatabaseConfig(String url, String user, String password) {
        this.url = url;
        this.user = user;
        this.password = password;
    }

    public static DatabaseConfig load() {
        Properties props = new Properties();
        try (FileInputStream fis = new FileInputStream("db.properties")) {
            props.load(fis);
        } catch (IOException ignored) {
            // Fall back to environment variables if db.properties is absent
        }

        String url = firstNonBlank(
                System.getenv("RFH_DB_URL"),
                props.getProperty("db.url"),
                "jdbc:mysql://localhost:3306/renfoodhaus_db?useSSL=false&serverTimezone=Asia/Manila&allowPublicKeyRetrieval=true"
        );
        String user = firstNonBlank(
                System.getenv("RFH_DB_USER"),
                props.getProperty("db.user"),
                "root"
        );
        String pass = firstNonBlank(
                System.getenv("RFH_DB_PASSWORD"),
                props.getProperty("db.password"),
                ""
        );
        return new DatabaseConfig(url, user, pass);
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) return v.trim();
        }
        return "";
    }

    public String getUrl() { return url; }
    public String getUser() { return user; }
    public String getPassword() { return password; }
}
