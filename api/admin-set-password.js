
import { timingSafeEqual } from "node:crypto";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  const setupToken = process.env.AIRWATCH_SETUP_TOKEN;
  const providedToken = req.headers["x-setup-token"];

  if (!setupToken || typeof providedToken !== "string") {
    return res.status(401).json({
      success: false,
      error: "Unauthorized"
    });
  }

  const expected = Buffer.from(setupToken);
  const received = Buffer.from(providedToken);

  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    return res.status(401).json({
      success: false,
      error: "Unauthorized"
    });
  }

  const password = req.body?.password;

  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({
      success: false,
      error: "Password minimal 8 karakter."
    });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      success: false,
      error: "Supabase environment variables belum lengkap."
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
        body: JSON.stringify({ password })
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        error: result.message || result.msg || "Gagal mengatur password."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Password akun Admin berhasil diperbarui."
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: "Terjadi kesalahan saat menghubungi Supabase."
    });
  }
}
