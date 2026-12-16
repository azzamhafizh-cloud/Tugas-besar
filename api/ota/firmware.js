
import { createHash, timingSafeEqual } from "crypto";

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
    const deviceToken = process.env.DEVICE_API_TOKEN;

    if (!supabaseUrl || !serviceKey || !deviceToken) {
      return res.status(500).json({
        success: false,
        error: "Server configuration missing"
      });
    }

    // 1. Autentikasi perangkat
    const receivedToken = req.headers["x-device-token"];

    const receivedBuffer =
      typeof receivedToken === "string"
        ? Buffer.from(receivedToken)
        : Buffer.alloc(0);

    const expectedBuffer = Buffer.from(deviceToken);

    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(receivedBuffer, expectedBuffer)
    ) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized device"
      });
    }

    // 2. Ambil firmware aktif
    const releaseResponse = await fetch(
      `${supabaseUrl}/rest/v1/ota_releases?is_active=eq.true&select=version,firmware_path,sha256,file_size&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`
        }
      }
    );

    if (!releaseResponse.ok) {
      console.error(
        "OTA release query failed:",
        releaseResponse.status,
        await releaseResponse.text()
      );

      return res.status(502).json({
        success: false,
        error: "Failed to retrieve firmware release"
      });
    }

    const releases = await releaseResponse.json();

    if (!releases.length) {
      return res.status(404).json({
        success: false,
        error: "No active firmware release"
      });
    }

    const release = releases[0];

    // 3. Validasi metadata
    if (
      !release.version ||
      !release.firmware_path ||
      !/^[a-f0-9]{64}$/i.test(release.sha256 || "") ||
      !Number.isSafeInteger(Number(release.file_size)) ||
      Number(release.file_size) <= 0 ||
      Number(release.file_size) > 10 * 1024 * 1024
    ) {
      return res.status(500).json({
        success: false,
        error: "Invalid firmware metadata"
      });
    }

    // 4. Ambil firmware dari private Supabase Storage
    const encodedPath = release.firmware_path
      .split("/")
      .map(encodeURIComponent)
      .join("/");

    const storageUrl =
      `${supabaseUrl}/storage/v1/object/authenticated/airwatch-firmware/${encodedPath}`;

    const firmwareResponse = await fetch(storageUrl, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    });

    if (!firmwareResponse.ok) {
      console.error(
        "OTA storage error:",
        firmwareResponse.status,
        await firmwareResponse.text()
      );

      return res.status(502).json({
        success: false,
        error: "Failed to download firmware from storage"
      });
    }

    // 5. Periksa ukuran firmware
    const firmwareBuffer = Buffer.from(
      await firmwareResponse.arrayBuffer()
    );

    if (firmwareBuffer.length !== Number(release.file_size)) {
      return res.status(422).json({
        success: false,
        error: "Firmware size mismatch"
      });
    }

    // 6. Verifikasi SHA-256
    const actualHash = createHash("sha256")
      .update(firmwareBuffer)
      .digest("hex");

    if (
      actualHash.toLowerCase() !==
      release.sha256.toLowerCase()
    ) {
      return res.status(422).json({
        success: false,
        error: "Firmware integrity check failed"
      });
    }

    // 7. Kirim firmware ke ESP32
    res.setHeader(
      "Content-Type",
      "application/octet-stream"
    );

    res.setHeader(
      "Content-Length",
      firmwareBuffer.length
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="airwatch-firmware.bin"'
    );

    res.setHeader("X-Firmware-Version", release.version);
    res.setHeader("X-Firmware-SHA256", actualHash);
    res.setHeader("Cache-Control", "no-store");

    return res.status(200).send(firmwareBuffer);

  } catch (error) {
    console.error("OTA firmware error:", error);

    return res.status(500).json({
      success: false,
      error: "Internal server error"
    });
  }
}
