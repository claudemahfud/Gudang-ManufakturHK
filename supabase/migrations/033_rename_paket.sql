-- Ganti nama paket awal: Basic -> Standart, Pro -> Profesional, Full -> Platinum+.
-- Hanya paket dengan id bawaan (basic, pro, full) dan nama bawaan; paket yang sudah diganti Administrator dibiarkan.
UPDATE langganan SET paket = (
  SELECT COALESCE(jsonb_object_agg(m.key, (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN p->>'id' = 'basic' AND p->>'nama' = 'Basic' THEN jsonb_set(p, '{nama}', '"Standart"')
        WHEN p->>'id' = 'pro'   AND p->>'nama' = 'Pro'   THEN jsonb_set(p, '{nama}', '"Profesional"')
        WHEN p->>'id' = 'full'  AND p->>'nama' = 'Full'  THEN jsonb_set(p, '{nama}', '"Platinum+"')
        ELSE p
      END ORDER BY o), '[]'::jsonb)
    FROM jsonb_array_elements(m.value) WITH ORDINALITY AS t(p, o)
  )), '{}'::jsonb)
  FROM jsonb_each(langganan.paket) AS m
)
WHERE id = 1 AND paket <> '{}'::jsonb;
