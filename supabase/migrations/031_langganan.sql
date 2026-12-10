-- Paket langganan instalasi ini: batas akun dan kunci mode/fitur. Dikendalikan Administrator.
-- Sengaja tabel tersendiri: Reset Total tidak boleh membuka kunci paket.
CREATE TABLE IF NOT EXISTS langganan (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  batas_akun integer CHECK (batas_akun IS NULL OR batas_akun > 0),
  kunci text[] NOT NULL DEFAULT '{}',
  updated_at timestamp NOT NULL DEFAULT now()
);
ALTER TABLE langganan ENABLE ROW LEVEL SECURITY;
INSERT INTO langganan (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
