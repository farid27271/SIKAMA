-- Satu baris mewakili satu kegiatan organisasi mahasiswa.
CREATE TABLE IF NOT EXISTS kegiatan (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    kode              TEXT GENERATED ALWAYS AS (printf('KGT-%03d', id)) STORED,
    nama              TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 1 AND 100),
    organisasi        TEXT NOT NULL CHECK (organisasi IN ('BEM','Himpunan Mahasiswa','UKM Olahraga','UKM Seni')),
    tanggal           TEXT NOT NULL CHECK (tanggal BETWEEN '1900-01-01' AND '9999-12-31'
                       AND date(tanggal, '+0 days') IS NOT NULL AND date(tanggal, '+0 days') = tanggal),
    tempat            TEXT NOT NULL CHECK (length(trim(tempat)) BETWEEN 1 AND 90),
    kunci_tempat      TEXT NOT NULL CHECK (length(kunci_tempat) > 0),
    penanggung_jawab  TEXT NOT NULL CHECK (length(trim(penanggung_jawab)) BETWEEN 1 AND 80),
    anggaran          INTEGER NOT NULL CHECK (typeof(anggaran) = 'integer' AND anggaran BETWEEN 0 AND 999999999999),
    UNIQUE (tanggal, kunci_tempat)
);
