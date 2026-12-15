
export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  try {
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      return res.status(500).json({
        success: false,
        error: "Server configuration missing"
      });
    }

    const response = await fetch(
      `${supabaseUrl}/rest/v1/ota_releases?is_active=eq.true&select=version,sha256,file_size,release_notes,firmware_path&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`
        }
      }
    );

   if (!response.ok) {
  const errorBody = await response.text();

  console.error("Supabase OTA Error:", {
    status: response.status,
    details: errorBody
  });

  return res.status(502).json({
    success: false,
    error: "Supabase request failed",
    status: response.status
  });
}

    const releases = await response.json();

    if (!releases.length) {
      return res.status(404).json({
        success: false,
        error: "No active firmware release"
      });
    }

    const release = releases[0];

    return res.status(200).json({
      success: true,
      version: release.version,
      sha256: release.sha256,
      file_size: release.file_size,
      release_notes: release.release_notes
    });

  } catch (error) {
    console.error("OTA version error:", error);

    return res.status(500).json({
      success: false,
      error: "Internal server error"
    });
  }
}
