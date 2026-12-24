"""SIKAMA lokal. Jalankan dengan Python 3.10+ dari folder hasil ekstraksi."""
import argparse
from contextlib import closing
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import re
import sqlite3
import tempfile
from urllib.parse import urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
DB = ROOT / "sikama.db"
FILE_WEB = {"index.html", "script.js", "style.css", "server.py", "skema.sql",
            "assets/logo.webp", "assets/header.webp", "vendor/sql-wasm-inline.js"}
ORG = {"BEM", "Himpunan Mahasiswa", "UKM Olahraga", "UKM Seni"}
BENTROK = "Tempat sudah dipakai pada tanggal tersebut. Pilih tempat atau tanggal lain."


def siapkan():
    with closing(sqlite3.connect(DB)) as db:
        db.executescript((ROOT / "skema.sql").read_text(encoding="utf-8"))


def baca(db):
    db.row_factory = sqlite3.Row
    hasil = db.execute("""SELECT kode, nama, organisasi AS org, tanggal, tempat,
                          penanggung_jawab AS pj, anggaran AS dana FROM kegiatan ORDER BY id""")
    return [dict(baris) for baris in hasil]


def validasi(data):
    if not isinstance(data, dict):
        raise ValueError("Format data tidak valid.")
    teks = {}
    for kolom, batas in (("nama", 100), ("org", 30), ("tanggal", 10), ("tempat", 90), ("pj", 80)):
        nilai = data.get(kolom)
        if not isinstance(nilai, str) or not 1 <= len(nilai.strip()) <= batas or "\x00" in nilai:
            raise ValueError("Periksa kelengkapan dan panjang isian.")
        teks[kolom] = nilai.strip()
    if teks["org"] not in ORG:
        raise ValueError("Pilih organisasi dari daftar.")
    try:
        hari = date.fromisoformat(teks["tanggal"])
        if hari.year < 1900 or hari.isoformat() != teks["tanggal"]:
            raise ValueError
    except ValueError:
        raise ValueError("Tanggal kegiatan tidak valid.") from None
    dana = str(data.get("dana", ""))
    if not re.fullmatch(r"[0-9]{1,12}", dana):
        raise ValueError("Anggaran harus berupa rupiah bulat dari 0 sampai 999.999.999.999.")
    kunci = " ".join(teks["tempat"].lower().split())
    return teks["nama"], teks["org"], teks["tanggal"], teks["tempat"], kunci, teks["pj"], int(dana)


def simpan(data):
    nilai = validasi(data)
    with closing(sqlite3.connect(DB, timeout=5)) as db, db:
        baris = db.execute("""INSERT INTO kegiatan
            (nama, organisasi, tanggal, tempat, kunci_tempat, penanggung_jawab, anggaran)
            VALUES (?, ?, ?, ?, ?, ?, ?)""", nilai)
        # SQLite melakukan COMMIT saat keluar dari blok 'with db'.
        return {"kode": f"KGT-{baris.lastrowid:03d}", "daftar": baca(db)}


def ubah_atau_hapus(kode, data):
    with closing(sqlite3.connect(DB, timeout=5)) as db, db:
        if data is None:
            hasil = db.execute("DELETE FROM kegiatan WHERE kode = ?", (kode,))
        else:
            nilai = validasi(data)
            hasil = db.execute("""UPDATE kegiatan SET nama=?, organisasi=?, tanggal=?,
                tempat=?, kunci_tempat=?, penanggung_jawab=?, anggaran=? WHERE kode=?""",
                (*nilai, kode))
        if hasil.rowcount != 1:
            raise LookupError("Kegiatan sudah tidak tersedia. Muat ulang daftar.")
        return {"kode": kode, "daftar": baca(db)}


def salinan():
    # Buat salinan konsisten meskipun pengguna lain sedang menambah kegiatan.
    with tempfile.TemporaryDirectory() as folder:
        tujuan = Path(folder) / "sikama.db"
        with closing(sqlite3.connect(DB)) as asal, closing(sqlite3.connect(tujuan)) as hasil:
            asal.backup(hasil)
        return tujuan.read_bytes()


class Halaman(BaseHTTPRequestHandler):
    def kirim(self, status, isi, mime="application/json; charset=utf-8", unduh=False):
        if not isinstance(isi, bytes):
            isi = json.dumps(isi, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(isi)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if unduh:
            self.send_header("Content-Disposition", 'attachment; filename="sikama.db"')
        self.end_headers()
        self.wfile.write(isi)

    def di_laptop(self):
        port = self.server.server_port
        host = self.headers.get("Host", "")
        return host in (f"127.0.0.1:{port}", f"localhost:{port}") and (
            self.headers.get("Origin") in (None, "http://" + host))

    def do_GET(self):
        if not self.di_laptop():
            return self.kirim(403, {"gagal": "Gunakan alamat lokal SIKAMA."})
        path = urlsplit(self.path).path.lstrip("/") or "index.html"
        try:
            if path == "api/kegiatan":
                with closing(sqlite3.connect(DB)) as db:
                    return self.kirim(200, {"daftar": baca(db)})
            if path == "api/unduh":
                return self.kirim(200, salinan(), "application/vnd.sqlite3", True)
            if path not in FILE_WEB:
                return self.kirim(404, {"gagal": "Berkas tidak tersedia."})
            isi = (ROOT / path).read_bytes()
            if path == "index.html":
                isi = isi.replace(b'<html lang="id">', b'<html lang="id" data-mode="server">', 1)
            mime = {".js": "text/javascript", ".py": "text/plain", ".sql": "text/plain",
                    ".webp": "image/webp", ".css": "text/css"}.get(Path(path).suffix)
            return self.kirim(200, isi, mime or mimetypes.guess_type(path)[0] or "text/plain")
        except (OSError, sqlite3.Error):
            self.kirim(500, {"gagal": "Berkas atau database tidak bisa dibaca."})

    def do_POST(self):
        self.transaksi()

    def do_PUT(self):
        self.transaksi()

    def do_DELETE(self):
        self.transaksi()

    def transaksi(self):
        if not self.di_laptop():
            return self.kirim(403, {"gagal": "Gunakan alamat lokal SIKAMA."})
        path = urlsplit(self.path).path
        tambah = self.command == "POST"
        sasaran = re.fullmatch(r"/api/kegiatan/(KGT-[0-9]{3,19})", path)
        if (tambah and path != "/api/kegiatan") or (not tambah and not sasaran):
            return self.kirim(404, {"gagal": "Alamat tidak tersedia."})
        if self.headers.get_content_type() != "application/json":
            return self.kirim(415, {"gagal": "Format permintaan harus JSON."})
        try:
            if self.command == "DELETE":
                hasil = ubah_atau_hapus(sasaran[1], None)
            else:
                ukuran = int(self.headers.get("Content-Length", 0))
                if not 0 < ukuran <= 8192:
                    return self.kirim(400, {"gagal": "Ukuran permintaan tidak valid."})
                data = json.loads(self.rfile.read(ukuran))
                if not isinstance(data, dict):
                    return self.kirim(400, {"gagal": "Format kegiatan tidak valid."})
                hasil = simpan(data) if tambah else ubah_atau_hapus(sasaran[1], data)
        except LookupError as error:
            return self.kirim(404, {"gagal": str(error)})
        except (json.JSONDecodeError, UnicodeError):
            return self.kirim(400, {"gagal": "Data tidak terbaca."})
        except ValueError as error:
            return self.kirim(400, {"gagal": str(error)})
        except sqlite3.IntegrityError as error:
            if "UNIQUE" in str(error):
                return self.kirim(409, {"gagal": BENTROK})
            return self.kirim(400, {"gagal": "Periksa kembali data kegiatan."})
        except sqlite3.Error:
            return self.kirim(503, {"gagal": "Database belum dapat menyimpan kegiatan."})
        self.kirim(201 if tambah else 200, hasil)


if __name__ == "__main__":
    opsi = argparse.ArgumentParser(description="SIKAMA dengan SQLite")
    opsi.add_argument("--port", type=int, default=8765)
    opsi.add_argument("--tanpa-browser", action="store_true")
    args = opsi.parse_args()
    siapkan()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Halaman) as server:
        alamat = f"http://127.0.0.1:{server.server_port}/"
        print(f"SIKAMA aktif di {alamat}\nDatabase: {DB}\nTekan Ctrl+C untuk berhenti.", flush=True)
        if not args.tanpa_browser:
            webbrowser.open(alamat)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("Server berhenti. Data tersimpan di sikama.db.")
