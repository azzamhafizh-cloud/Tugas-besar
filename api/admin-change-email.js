
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  const token = req.headers["x-setup-token"];

  if (!process.env.AIRWATCH_SETUP_TOKEN ||
      token !== process.env.AIRWATCH_SETUP_TOKEN) {
    return res.status(401).json({
      success: false,
      error: "Unauthorized"
    });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      success: false,
      error: "Supabase configuration missing"
    });
  }

  try {
    const response = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/auth/v1/admin/users/56f7e5d0-66d7-4629-9e8c-6f4d12471d8e`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "apikey": serviceKey,
          "Authorization": `Bearer ${serviceKey}`
        },
        body: JSON.stringify({
          email: "adminkelompok2@gmail.com",
          email_confirm: false
        })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        error: result.message || result.msg || "Gagal mengganti email."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Email berhasil diperbarui. Periksa email baru untuk verifikasi."
    });
  } catch {
    return res.status(500).json({
      success: false,
      error: "Gagal menghubungi Supabase."
    });
  }
}
