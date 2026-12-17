export default async function handler(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      success: false,
      error: "Supabase environment variables missing"
    });
  }

  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 1, 1), 20);
    const url = new URL(`${supabaseUrl}/rest/v1/device_logs`);
    url.searchParams.set("device_id", "eq.ESP32-AIRWATCH");
    url.searchParams.set("component", "eq.SYSTEM_DIAGNOSTIC");
    url.searchParams.set("order", "created_at.desc");
    url.searchParams.set("limit", String(limit));

    const response = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json"
      }
    });

    const result = await response.json();

    if (!response.ok) {
      return res.status(500).json({
        success: false,
        error: "Failed to retrieve device diagnostics"
      });
    }

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    console.error("Diagnostics API error:", error);
    return res.status(500).json({
      success: false,
      error: "Internal server error"
    });
  }
}
