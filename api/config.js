import crypto from "crypto";

export default async function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const adminToken = process.env.CONFIG_ADMIN_TOKEN;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      success: false,
      error: "Supabase environment variables missing"
    });
  }

  const deviceId = "ESP32-AIRWATCH";

  // Field yang boleh dibaca dashboard.
  // wifi_password sengaja tidak dimasukkan.
  const publicFields = [
    "max_temperature",
    "min_humidity",
    "max_humidity",
    "max_pm1",
    "max_pm25",
    "max_pm10",
    "max_gas_raw",
    "gas_alarm_enabled",
    "wifi_ssid",
    "sensor_interval_ms",
    "send_interval_ms",
    "config_interval_ms",
    "display_interval_ms",
    "buzzer_enabled",
    "oled_enabled",
    "run_diagnostic"
  ];

  // Field yang boleh diperbarui.
  const allowedFields = [
    ...publicFields,
    "wifi_password"
  ];

  const numericRules = {
    max_temperature: [-40, 80],
    min_humidity: [0, 100],
    max_humidity: [0, 100],
    max_pm1: [0, 1000],
    max_pm25: [0, 1000],
    max_pm10: [0, 1000],
    max_gas_raw: [0, 4095],
    sensor_interval_ms: [1000, 60000],
    send_interval_ms: [5000, 300000],
    config_interval_ms: [5000, 600000],
    display_interval_ms: [250, 10000]
  };

  const booleanFields = [
    "gas_alarm_enabled",
    "buzzer_enabled",
    "oled_enabled",
    "run_diagnostic"
  ];

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json"
  };

  function isValidAdminToken(token) {
    if (!adminToken || !token) return false;

    const a = Buffer.from(String(token));
    const b = Buffer.from(String(adminToken));

    return (
      a.length === b.length &&
      crypto.timingSafeEqual(a, b)
    );
  }

  function configUrl(fields) {
    const url = new URL(
      `${supabaseUrl}/rest/v1/device_config`
    );

    url.searchParams.set("device_id", `eq.${deviceId}`);
    url.searchParams.set("select", fields.join(","));
    url.searchParams.set("limit", "1");

    return url;
  }

  try {
    // =====================================
    // GET: BACA KONFIGURASI
    // =====================================

    if (req.method === "GET") {
      const response = await fetch(
        configUrl(publicFields),
        { headers }
      );

      const result = await response.json();

      if (!response.ok) {
        console.error("Config GET error:", result);

        return res.status(500).json({
          success: false,
          error: "Failed to retrieve device configuration"
        });
      }

      return res.status(200).json({
        success: true,
        data: result[0] || null
      });
    }

    // =====================================
    // POST: SIMPAN KONFIGURASI
    // =====================================

    if (req.method === "POST") {
      const token = req.headers["x-admin-token"];

      if (!isValidAdminToken(token)) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized configuration request"
        });
      }

      const body = req.body || {};
      const updates = {};

      for (const field of allowedFields) {
        if (body[field] !== undefined) {
          updates[field] = body[field];
        }
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({
          success: false,
          error: "No valid configuration fields provided"
        });
      }

      // Validasi angka.
      for (const [field, range] of Object.entries(numericRules)) {
        if (updates[field] === undefined || updates[field] === null) continue;

        const value = Number(updates[field]);

        if (
          !Number.isFinite(value) ||
          value < range[0] ||
          value > range[1]
        ) {
          return res.status(400).json({
            success: false,
            error: `Invalid value for ${field}`
          });
        }

        updates[field] = value;
      }

      // Validasi boolean.
      for (const field of booleanFields) {
        if (
          updates[field] !== undefined &&
          typeof updates[field] !== "boolean"
        ) {
          return res.status(400).json({
            success: false,
            error: `${field} must be boolean`
          });
        }
      }

      // Validasi SSID & password saat mengganti jaringan.
      if (updates.wifi_ssid !== undefined) {
        if (
          typeof updates.wifi_ssid !== "string" ||
          updates.wifi_ssid.trim().length < 1 ||
          updates.wifi_ssid.trim().length > 32
        ) {
          return res.status(400).json({
            success: false,
            error: "Invalid Wi-Fi SSID"
          });
        }
        updates.wifi_ssid = updates.wifi_ssid.trim();
      }

      if (updates.wifi_password !== undefined) {
        if (
          typeof updates.wifi_password !== "string" ||
          updates.wifi_password.length > 63
        ) {
          return res.status(400).json({
            success: false,
            error: "Invalid Wi-Fi password"
          });
        }
      }

      if (
        updates.wifi_ssid !== undefined &&
        updates.wifi_password === undefined
      ) {
        return res.status(400).json({
          success: false,
          error: "Wi-Fi password must be provided with SSID"
        });
      }

      if (
        updates.wifi_password !== undefined &&
        updates.wifi_ssid === undefined
      ) {
        return res.status(400).json({
          success: false,
          error: "Wi-Fi SSID must be provided with password"
        });
      }

      // Validasi hubungan min_humidity dan max_humidity.
      const currentResponse = await fetch(
        configUrl(["min_humidity", "max_humidity"]),
        { headers }
      );

      const currentResult = await currentResponse.json();

      if (!currentResponse.ok) {
        console.error("Config validation error:", currentResult);

        return res.status(500).json({
          success: false,
          error: "Failed to validate existing configuration"
        });
      }

      if (!currentResult || currentResult.length === 0) {
        return res.status(404).json({
          success: false,
          error: "Device configuration not found"
        });
      }

      const current = currentResult[0];

      const minHumidity =
        updates.min_humidity !== undefined
          ? updates.min_humidity
          : current.min_humidity;

      const maxHumidity =
        updates.max_humidity !== undefined
          ? updates.max_humidity
          : current.max_humidity;

      if (
        minHumidity !== null &&
        maxHumidity !== null &&
        Number(minHumidity) > Number(maxHumidity)
      ) {
        return res.status(400).json({
          success: false,
          error: "Minimum humidity cannot exceed maximum humidity"
        });
      }

      // Update database.
      const url = new URL(
        `${supabaseUrl}/rest/v1/device_config`
      );

      url.searchParams.set("device_id", `eq.${deviceId}`);
      url.searchParams.set("select", publicFields.join(","));

      const response = await fetch(url, {
        method: "PATCH",
        headers: {
          ...headers,
          Prefer: "return=representation"
        },
        body: JSON.stringify(updates)
      });

      const result = await response.json();

      if (!response.ok) {
        console.error("Config POST error:", result);

        return res.status(500).json({
          success: false,
          error: "Failed to update device configuration"
        });
      }

      if (!result || result.length === 0) {
        return res.status(404).json({
          success: false,
          error: "Device configuration not found"
        });
      }

      return res.status(200).json({
        success: true,
        message: "Device configuration updated",
        data: result[0]
      });
    }

    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });

  } catch (error) {
    console.error("Config API error:", error);

    return res.status(500).json({
      success: false,
      error: "Internal server error"
    });
  }
}
