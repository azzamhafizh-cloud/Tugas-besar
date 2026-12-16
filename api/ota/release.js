import { createClient } from '@supabase/supabase-js';
import formidable from 'formidable';
import fs from 'fs';
import crypto from 'crypto';

export const config = {
  api: {
    bodyParser: false, // Wajib false agar formidable bisa membaca multipart .bin
  },
};

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function verifyAdmin(req) {
  const token = req.headers['x-admin-token'];
  const expected = process.env.OTA_ADMIN_TOKEN;
  if (!expected || !token || token !== expected) return false;
  return true;
}

export default async function handler(req, res) {
  if (!verifyAdmin(req)) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Token admin OTA tidak valid.' });
  }

  // PATCH: Nonaktifkan rilis aktif
  if (req.method === 'PATCH') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');

    const { error } = await supabase
      .from('ota_releases')
      .update({ is_active: Boolean(body.is_active) })
      .eq('id', body.id);

    if (error) return res.status(500).json({ success: false, error: error.message });
    return res.status(200).json({ success: true });
  }

  // POST: Upload .bin ke private bucket airwatch-firmware & simpan ke ota_releases
  if (req.method === 'POST') {
    const form = formidable({ maxFileSize: 4 * 1024 * 1024 });

    form.parse(req, async (err, fields, files) => {
      if (err) return res.status(400).json({ success: false, error: err.message });

      const version = Array.isArray(fields.version) ? fields.version[0] : fields.version;
      const releaseNotes = Array.isArray(fields.release_notes) ? fields.release_notes[0] : (fields.release_notes || '');
      const uploaded = Array.isArray(files.firmware) ? files.firmware[0] : files.firmware;

      if (!version || !uploaded) {
        return res.status(400).json({ success: false, error: 'Versi dan file .bin wajib diisi.' });
      }

      try {
        const fileBuffer = fs.readFileSync(uploaded.filepath);
        const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
        const fileSize = fileBuffer.length;
        const firmwarePath = `releases/${version}-${Date.now()}.bin`;

        // 1. Upload ke Supabase Storage (private bucket: airwatch-firmware)
        const { error: uploadErr } = await supabase.storage
          .from('airwatch-firmware')
          .upload(firmwarePath, fileBuffer, {
            contentType: 'application/octet-stream',
            upsert: false,
          });

        if (uploadErr) throw uploadErr;

        // 2. Nonaktifkan rilis sebelumnya agar hanya 1 rilis yang is_active = true
        await supabase
          .from('ota_releases')
          .update({ is_active: false })
          .eq('is_active', true);

        // 3. Simpan metadata rilis baru ke tabel ota_releases
        const { data: inserted, error: dbErr } = await supabase
          .from('ota_releases')
          .insert({
            version,
            firmware_path: firmwarePath,
            sha256,
            file_size: fileSize,
            release_notes: releaseNotes,
            is_active: true,
          })
          .select()
          .single();

        if (dbErr) throw dbErr;

        return res.status(200).json({ success: true, data: inserted });
      } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
      }
    });
    return;
  }

  return res.status(405).json({ success: false, error: 'Method not allowed' });
}
