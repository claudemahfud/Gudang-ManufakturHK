-- Tiap member: slug URL (hikimori.com/<slug>) dan sambungan Supabase miliknya sendiri.
-- db_url_enc = sambungan terenkripsi AES-256-GCM (tidak pernah dikirim ke browser).
-- db_info    = "user@host:port" tanpa sandi, untuk tampilan dan agar satu database tidak dipakai dua member.
ALTER TABLE membership ADD COLUMN IF NOT EXISTS slug text NOT NULL DEFAULT '';
ALTER TABLE membership ADD COLUMN IF NOT EXISTS db_url_enc text NOT NULL DEFAULT '';
ALTER TABLE membership ADD COLUMN IF NOT EXISTS db_info text NOT NULL DEFAULT '';

-- Isi slug member lama dari nama usahanya: huruf kecil, tanpa spasi atau simbol. Bentrok diberi nomor id.
UPDATE membership m SET slug = CASE
  WHEN s.dasar = '' THEN 'member' || m.id
  WHEN (SELECT count(*) FROM membership x WHERE x.id < m.id AND regexp_replace(lower(x.nama_usaha), '[^a-z0-9._-]', '', 'g') = s.dasar) > 0 THEN s.dasar || m.id
  ELSE s.dasar END
FROM (SELECT id, regexp_replace(lower(nama_usaha), '[^a-z0-9._-]', '', 'g') AS dasar FROM membership) s
WHERE s.id = m.id AND m.slug = '';

CREATE UNIQUE INDEX IF NOT EXISTS membership_slug_unik ON membership (slug) WHERE slug <> '';
CREATE UNIQUE INDEX IF NOT EXISTS membership_db_info_unik ON membership (db_info) WHERE db_info <> '';
