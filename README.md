# SIKAMA

Sistem Informasi Pengelolaan Kegiatan Organisasi Mahasiswa

## Menjalankan di laptop

1. Ekstrak semua isi ZIP ke folder yang dapat ditulisi. Pastikan Python 3.10 atau lebih baru sudah terpasang dengan modul bawaan sqlite3.
2. Di Windows, klik dua kali **Jalankan.bat**. Alternatifnya, buka terminal di folder proyek dan jalankan `py -3 server.py` di Windows atau `python3 server.py` di macOS dan Linux.
3. Biarkan terminal terbuka. Jika halaman tidak terbuka otomatis, buka [SIKAMA lokal](http://127.0.0.1:8765/). Periksa apakah ada tulisan **SQLite di laptop · sikama.db**.
4. Lengkapi formulir, lalu pilih **Simpan Kegiatan**. Buka kembali halaman setelah server dimulai ulang untuk melihat data yang tersimpan. Tekan Ctrl+C di terminal untuk berhenti.

Gunakan peluncur saat ingin menulis ke berkas di folder. Membuka index.html secara langsung dari File Explorer tidak menjalankan server. Jika port sedang dipakai, jalankan `py -3 server.py --port 8766` di Windows.

## Empat operasi pada data kegiatan

- **Tambah** dengan mengisi enam kolom lalu memilih Simpan Kegiatan.
- **Lihat** daftar atau gunakan pencarian. Total mengikuti hasil yang tampil.
- **Ubah** dengan memilih baris, memperbaiki isian, lalu memilih Simpan Perubahan. Kode kegiatan tetap sama. Pilih Batal jika perubahan tidak diperlukan.
- **Hapus** dengan memeriksa nama dan kode pada kotak konfirmasi. Pilih Batal untuk mempertahankan data, atau Hapus Kegiatan untuk menghapus satu baris.

## Memeriksa database

Berkas **sikama.db** berada di samping server.py. Database dalam ZIP sudah memiliki tabel **kegiatan** dan belum berisi data. Jika berkas belum ada, server.py membuatnya dari skema.sql. Satu kegiatan yang berhasil disimpan menambah satu baris. Kode dihasilkan dari id. Basis data menolak pasangan tanggal dan kunci tempat yang sama. Aplikasi mengubah nama tempat menjadi huruf kecil dan merapikan spasi untuk menghasilkan kunci tersebut.

Buka salinan sikama.db di DB Browser for SQLite, pilih Browse Data dan pilih tabel kegiatan. Pilihan lain adalah menjalankan perintah berikut pada tab Execute SQL.

```sql
SELECT kode, nama, organisasi, tanggal, tempat, penanggung_jawab, anggaran
FROM kegiatan ORDER BY id;
```

Contoh uji dari database kosong

1. Simpan Seminar Karier, BEM, 15 Januari 2027, Aula Kampus, Divisi Acara, 1250000. Kode pertama adalah KGT-001.
2. Coba simpan Latihan Musik, UKM Seni, tanggal yang sama, aula kampus, Divisi Musik, 350000. Jadwal bentrok sehingga data kedua ditolak.
3. Ubah lokasi menjadi Studio Musik dan simpan. Kode kedua adalah KGT-002. Total menjadi Rp1.600.000.
4. Cari musik. Total hasil pencarian menjadi Rp350.000. Tombol **Unduh sikama.db** selalu menyalin seluruh database, termasuk kegiatan yang tidak terlihat saat pencarian.
5. Kosongkan pencarian. Ubah anggaran Latihan Musik menjadi 400000 dan simpan. Kode tetap KGT-002, total menjadi Rp1.650.000.
6. Klik Hapus untuk Latihan Musik, lalu pilih Batal. Periksa bahwa dua baris tetap ada. Ulangi dan pilih Hapus Kegiatan. Total kembali ke Rp1.250.000.

## Demo dan GitHub

- Untuk menjalankan di GitHub Pages, taruh index.html, style.css, script.js, skema.sql, server.py, assets dan vendor di direktori publikasi. Pertahankan susunan folder. Sumber Python dapat dibaca dari menu kode, tetapi hanya dijalankan saat memakai peluncur di laptop.
- Bagikan alamat aplikasi kepada dosen. Tambahkan `#kode` di akhir alamat untuk memperlihatkan kode dan skema tabel.
- Di web statis, sql.js menjalankan SQLite di peramban dan menyimpan isi database di IndexedDB. Tombol **Unduh sikama.db** membuat salinan yang bisa diperiksa di komputer. Salinan ini tidak otomatis mengganti file di folder proyek.
- Setiap profil peramban dan alamat situs memiliki data sendiri. Pemakaian laptop lokal, situs demo dan GitHub Pages tidak saling menyinkronkan data. Jika data situs dihapus, data demo dapat hilang. Unduh salinan sebelum membersihkannya.
- Bagikan ZIP asli yang berisi database kosong. File .gitignore mengecualikan database kerja saat memakai Git. Saat mengunggah melalui halaman web GitHub, pilih berkas secara manual dan jangan unggah database berisi data pribadi. Struktur tabel tersedia di skema.sql.
- Untuk membuka salinan hasil unduhan melalui aplikasi lokal, ekstrak ZIP ke folder baru. Saat server berhenti, ganti hanya sikama.db kosong di folder baru dengan salinan hasil unduhan, lalu jalankan peluncur. Jangan menimpa database kerja yang telah berisi data.

## Komponen

index.html memuat formulir dan daftar. style.css mengatur tampilan. script.js mengelola transaksi, pencarian, penjumlahan dan ekspor. server.py menyediakan akses lokal melalui Python dan SQLite. skema.sql memuat struktur tabel. Pustaka sql.js 1.17.0 dan lisensinya ada di folder vendor. Tidak perlu memasang paket npm atau pip untuk menjalankan aplikasi.
