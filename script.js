'use strict';

const $ = id => document.getElementById(id);
const lokal = document.documentElement.dataset.mode === 'server';
const formatRupiah = angka => 'Rp ' + Number(angka).toLocaleString('id-ID');
const rapikan = nilai => nilai.trim().replace(/\s+/g, ' ').toLowerCase();
const bentrok = 'Tempat sudah dipakai pada tanggal tersebut. Pilih tempat atau tanggal lain.';

class Kegiatan {
  constructor(k) {
    this.kode = k.kode;
    this.putaran = k.putaran ?? 0;
    this.nama = k.nama.trim();
    this.org = k.org.trim();
    this.tanggal = k.tanggal;
    this.tempat = k.tempat.trim();
    this.pj = k.pj.trim();
    this.dana = Number(k.dana);
  }
  cocok(teks) {
    const kata = rapikan(teks);
    return [this.kode, this.nama, this.org, this.tempat, this.pj]
      .some(v => rapikan(v).includes(kata));
  }
}

// Di laptop, server.py mengakses berkas sikama.db.
// Di GitHub Pages, sql.js menjalankan SQLite di peramban.
class PenyimpananSQLite {
  async siapkan() {
    if (lokal) return;
    if (location.protocol === 'file:') throw Error('Ekstrak ZIP, lalu buka Jalankan.bat untuk memakai sikama.db.');
    const skema = await fetch('skema.sql');
    if (!skema.ok) throw Error('Skema database tidak tersedia.');
    this.skema = await skema.text();
    this.SQL = await initSqlJs();
    const jalur = location.pathname.replace(/index\.html$/, '');
    this.arsip = await new Promise((resolve, reject) => {
      const buka = indexedDB.open('sikama-sqlite:' + jalur, 1);
      buka.onupgradeneeded = () => buka.result.createObjectStore('berkas');
      buka.onsuccess = () => resolve(buka.result);
      buka.onerror = () => reject(buka.error);
    });
  }

  async baca() {
    if (lokal) {
      const r = await fetch('api/kegiatan', {cache:'no-store'});
      if (!r.ok) throw Error('Gagal membaca sikama.db.');
      return (await r.json()).daftar;
    }
    return (await this.transaksi()).daftar;
  }

  async simpan(k) {
    if (!lokal) return this.transaksi(k);
    return this.kirim(k.kode ? 'PUT' : 'POST', k.kode, k);
  }

  async hapus(kode, putaran) {
    if (!lokal) return this.transaksi(null, false, kode, putaran);
    return this.kirim('DELETE', kode);
  }

  async kirim(method, kode, data) {
    const path = 'api/kegiatan' + (kode ? '/' + encodeURIComponent(kode) : '');
    const r = await fetch(path, {
      method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
    });
    const hasil = await r.json();
    if (!r.ok) throw Error(hasil.gagal || 'Perubahan gagal disimpan.');
    return hasil;
  }

  // Seluruh perubahan dilakukan dalam satu transaksi IndexedDB agar tab lain
  // tidak dapat menimpa versi terakhir database. Nilai yang disimpan berupa SQLite.
  transaksi(kegiatan = null, unduh = false, kodeHapus = null, putaranHapus = 0) {
    return new Promise((resolve, reject) => {
      const tx = this.arsip.transaction('berkas', 'readwrite');
      const berkas = tx.objectStore('berkas');
      // Nomor dapat dipakai lagi setelah daftar kosong. Tandai putarannya agar
      // formulir atau dialog lama di tab lain tidak mengubah kegiatan baru.
      const versi = berkas.get('putaran');
      const baca = berkas.get('sikama.db');
      let hasil, gagal;
      tx.oncomplete = () => resolve(hasil);
      tx.onabort = () => reject(gagal || Error('Penyimpanan peramban gagal. Periksa izin dan ruang penyimpanan.'));
      baca.onsuccess = () => {
        let db;
        try {
          const putaran = versi.result ?? 0;
          if ((kodeHapus && putaranHapus !== putaran) ||
              (kegiatan?.kode && kegiatan.putaran !== putaran)) {
            throw Error('Kegiatan sudah tidak tersedia. Muat ulang daftar.');
          }
          db = new this.SQL.Database(baca.result);
          if (!baca.result) {
            db.run(this.skema);
            // Salin data versi sebelumnya satu kali. Data asal tetap berada di peramban.
            const lama = localStorage.getItem('kegiatanOrmawa');
            if (lama) {
              const daftar = JSON.parse(lama);
              if (!Array.isArray(daftar)) throw Error('Format data lama tidak dikenali.');
              for (const k of daftar) this.masukkan(db, new Kegiatan(k));
            }
          }
          // Versi lama dapat menyimpan penghitung walaupun semua baris sudah dihapus.
          // Periksa tabel lengkap di SQLite, bukan jumlah hasil pencarian di layar.
          if (kegiatan && !kegiatan.kode) this.mulaiJikaKosong(db);
          if (kodeHapus) {
            db.run('DELETE FROM kegiatan WHERE kode=?', [kodeHapus]);
          } else if (kegiatan?.kode) {
            const k = kegiatan;
            db.run(`UPDATE kegiatan SET nama=?, organisasi=?, tanggal=?, tempat=?,
              kunci_tempat=?, penanggung_jawab=?, anggaran=? WHERE kode=?`,
              [k.nama, k.org, k.tanggal, k.tempat, rapikan(k.tempat), k.pj, k.dana, k.kode]);
          } else if (kegiatan) {
            this.masukkan(db, kegiatan);
          }
          if ((kodeHapus || kegiatan?.kode) && db.getRowsModified() !== 1)
            throw Error('Kegiatan sudah tidak tersedia. Muat ulang daftar.');
          const baris = db.exec(`SELECT kode, nama, organisasi AS org, tanggal, tempat,
            penanggung_jawab AS pj, anggaran AS dana FROM kegiatan ORDER BY id`)[0];
          const daftar = baris ? baris.values.map(nilai => Object.fromEntries(
            baris.columns.map((nama, i) => [nama, nilai[i]]))) : [];
          if (kodeHapus && daftar.length === 0) {
            this.mulaiJikaKosong(db);
            berkas.put(putaran + 1, 'putaran');
          }
          for (const baris of daftar) baris.putaran = putaran;
          hasil = {daftar};
          if (kegiatan) hasil.kode = kegiatan.kode || daftar[daftar.length - 1].kode;
          if (!baca.result || kodeHapus || kegiatan || unduh) {
            const data = db.export();
            if (!baca.result || kodeHapus || kegiatan) berkas.put(data, 'sikama.db');
            if (unduh) hasil.data = data;
          }
        } catch (e) {
          gagal = e.message?.startsWith('Kegiatan sudah') ? e : Error(String(e).includes('UNIQUE constraint') ? bentrok :
            'Database tidak dapat diproses. Periksa isian atau data versi sebelumnya.');
          tx.abort();
        } finally { if (db) db.close(); }
      };
    });
  }

  mulaiJikaKosong(db) {
    // Hanya reset penghitung tabel kegiatan. Data aktivitas tidak diubah.
    db.run(`DELETE FROM sqlite_sequence
            WHERE name = 'kegiatan' AND NOT EXISTS (SELECT 1 FROM kegiatan)`);
  }

  masukkan(db, k) {
    db.run(`INSERT INTO kegiatan
      (nama, organisasi, tanggal, tempat, kunci_tempat, penanggung_jawab, anggaran)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [k.nama, k.org, k.tanggal, k.tempat, rapikan(k.tempat), k.pj, k.dana]);
  }

  async unduh() {
    let file;
    if (lokal) {
      const r = await fetch('api/unduh', {cache:'no-store'});
      if (!r.ok) throw Error('Database gagal diunduh.');
      file = await r.blob();
    } else {
      const {data} = await this.transaksi(null, true);
      file = new Blob([data], {type:'application/vnd.sqlite3'});
    }
    const tautan = document.createElement('a');
    tautan.href = URL.createObjectURL(file);
    tautan.download = 'sikama.db';
    tautan.click();
    setTimeout(() => URL.revokeObjectURL(tautan.href), 30000);
  }
}

class PengelolaKegiatan {
  #data = [];
  #arsip;
  constructor(arsip) { this.#arsip = arsip; }
  async siapkan() { await this.#arsip.siapkan(); }
  async muat() {
    this.#data = (await this.#arsip.baca()).map(k => new Kegiatan(k));
  }
  cari(teks) {
    const hasil = this.#data.filter(k => k.cocok(teks));
    const total = hasil.reduce((jumlah, k) => jumlah + k.dana, 0);
    return {hasil, total, kosong: this.#data.length === 0};
  }
  async hapus(kode, putaran) {
    const hasil = await this.#arsip.hapus(kode, putaran);
    this.#data = hasil.daftar.map(d => new Kegiatan(d));
  }
  async simpan(k) {
    if (['nama','org','tanggal','tempat','pj','dana'].some(f => !String(k[f] ?? '').trim()))
      throw Error('Semua kolom wajib diisi.');
    if (!Number.isSafeInteger(Number(k.dana)) || k.dana < 0 || k.dana > 999999999999)
      throw Error('Anggaran harus berupa rupiah bulat dari 0 sampai 999.999.999.999.');
    const hasil = await this.#arsip.simpan(new Kegiatan(k));
    this.#data = hasil.daftar.map(d => new Kegiatan(d));
    return hasil.kode;
  }
  async unduh() { await this.#arsip.unduh(); }
}

class HalamanKegiatan {
  #pengelola;
  #kodeEdit = null;
  #putaranEdit = 0;
  constructor(pengelola) {
    this.#pengelola = pengelola;
    $('form').addEventListener('submit', e => { e.preventDefault(); this.kirim(); });
    $('form').addEventListener('input', () => { if (!$('simpan').disabled) this.pesan(''); });
    $('cari').addEventListener('input', () => this.tampilkan());
    $('salin-db').addEventListener('click', async () => {
      try { await this.#pengelola.unduh(); }
      catch { this.pesan('Salinan database belum dapat diunduh.', true); }
    });
    $('batal').onclick = () => { this.reset(); this.pesan(''); };
    $('kembali').onclick = () => $('konfirmasi').close();
    this.buka();
  }

  async buka() {
    try {
      await this.#pengelola.siapkan();
      await this.#pengelola.muat();
      this.tampilkan();
      if (lokal) $('lokasi').textContent = 'SQLite di laptop · sikama.db';
      $('simpan').disabled = $('salin-db').disabled = false;
      window.addEventListener('focus', async () => {
        if ($('simpan').disabled) return;
        try { await this.#pengelola.muat(); this.tampilkan(); }
        catch { this.pesan('Gagal memuat data terbaru. Muat ulang halaman.', true); }
      });
    } catch (e) {
      this.pesan(location.protocol === 'file:' ? e.message :
        'Database belum bisa dibuka. Periksa koneksi dan izin penyimpanan, lalu muat ulang.', true);
    }
  }

  reset() {
    $('form').reset();
    this.#kodeEdit = null;
    $('judul-tambah').textContent = 'Tambah Kegiatan';
    $('label-simpan').textContent = 'Simpan Kegiatan';
    $('simpan').classList.remove('edit');
    $('batal').hidden = true;
  }

  ubah(k) {
    if ($('simpan').disabled) return;
    this.#kodeEdit = k.kode;
    this.#putaranEdit = k.putaran;
    for (const f of ['nama','org','tanggal','tempat','pj','dana']) $(f).value = k[f];
    $('judul-tambah').textContent = 'Ubah Kegiatan · ' + k.kode;
    $('label-simpan').textContent = 'Simpan Perubahan';
    $('simpan').classList.add('edit');
    $('batal').hidden = false;
    this.pesan('');
    $('judul-tambah').scrollIntoView({block:'start'});
    $('nama').focus({preventScroll:true});
  }

  konfirmasi(k) {
    if ($('simpan').disabled) return;
    $('rincian').textContent = k.nama + ' (' + k.kode + ') akan dihapus dari daftar. Tindakan ini tidak dapat dibatalkan.';
    $('setuju').onclick = async () => {
      $('setuju').disabled = $('simpan').disabled = true;
      try {
        await this.#pengelola.hapus(k.kode, k.putaran);
        if (this.#kodeEdit === k.kode) this.reset();
        this.tampilkan();
        this.pesan('Kegiatan ' + k.kode + ' berhasil dihapus.');
      } catch (e) {
        this.pesan(e instanceof TypeError ? 'Koneksi gagal. Periksa server lokal.' : e.message,true);
      } finally {
        $('konfirmasi').close();
        $('setuju').disabled = $('simpan').disabled = false;
      }
    };
    $('konfirmasi').showModal();
  }

  async kirim() {
    if ($('simpan').disabled) return;
    const k = {};
    ['nama','org','tanggal','tempat','pj','dana'].forEach(f => k[f] = $(f).value.trim());
    $('simpan').disabled = true;
    try {
      const edit = this.#kodeEdit;
      if (edit) { k.kode = edit; k.putaran = this.#putaranEdit; }
      const kode = await this.#pengelola.simpan(k);
      this.reset();
      $('cari').value = '';
      this.tampilkan();
      this.pesan('Kegiatan ' + kode + (edit ? ' berhasil diubah.' : ' berhasil disimpan.'));
    } catch (e) {
      this.pesan(e instanceof TypeError ? 'Koneksi gagal. Periksa server dan muat ulang.' : e.message, true);
    } finally { $('simpan').disabled = false; }
  }
  tampilkan() {
    const {hasil,total,kosong} = this.#pengelola.cari($('cari').value);
    const label = ['Kode','Kegiatan','Organisasi','Tanggal','Tempat','PJ','Anggaran'];
    $('isi').textContent = '';
    hasil.forEach(k => {
      const baris = $('isi').insertRow();
      const nilai = [k.kode,k.nama,k.org,k.tanggal.split('-').reverse().join('/'),
                     k.tempat,k.pj,formatRupiah(k.dana)];
      nilai.forEach((v,i) => {
        const sel = baris.insertCell();
        sel.dataset.label = label[i];
        sel.textContent = v;
      });
      const aksi = baris.insertCell();
      aksi.dataset.label = 'Aksi';
      const opsi = document.createElement('div');
      opsi.className = 'opsi';
      for (const nama of ['Ubah', 'Hapus']) {
        const tombol = document.createElement('button');
        tombol.type = 'button';
        tombol.textContent = nama;
        tombol.setAttribute('aria-label', nama + ' ' + k.nama + ' ' + k.kode);
        tombol.onclick = () => nama === 'Ubah' ? this.ubah(k) : this.konfirmasi(k);
        opsi.append(tombol);
      }
      aksi.append(opsi);
    });
    if (!hasil.length) {
      const sel = $('isi').insertRow().insertCell();
      sel.colSpan = 8;
      sel.className = 'kosong';
      sel.append($('kosong').content.cloneNode(true));
      sel.append(kosong ? 'Belum ada kegiatan' : 'Kegiatan tidak ditemukan');
      const bantuan = document.createElement('p');
      bantuan.textContent = kosong ? 'Isi formulir di atas untuk mencatat kegiatan pertama.'
        : 'Coba kata kunci lain atau kosongkan pencarian.';
      sel.append(bantuan);
    }
    $('jumlah').textContent = hasil.length;
    $('total').textContent = formatRupiah(total);
    $('label-total').textContent = $('cari').value.trim() ? 'Total hasil pencarian' : 'Total anggaran';
  }
  pesan(teks, gagal = false) {
    $('pesan').hidden = !teks;
    if (lokal) $('catatan').hidden = !!teks;
    $('pesan').textContent = teks;
    $('pesan').classList.toggle('gagal', gagal);
  }
}

// Penampil kode di #kode hanya mengambil berkas proyek, tanpa isi penyimpanan pengguna.
const berkas = {html: 'index.html', css: 'style.css', js: 'script.js', sql: 'skema.sql', py: 'server.py'};
const htmlAwal = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
let sumber;

function contohLokal() {
  // Saat dibuka langsung dari disk, sebagian peramban membatasi pembacaan berkas.
  const kelas = [Kegiatan, PenyimpananSQLite, PengelolaKegiatan, HalamanKegiatan];
  let css = '/* Buka style.css di editor untuk melihat kode tampilan. */';
  try {
    css = Array.from(document.styleSheets[0].cssRules, r => r.cssText).join('\n');
  } catch { /* Peramban membatasi akses ke lembar gaya lokal. */ }
  return {
    html: htmlAwal, css, sql: 'Buka skema.sql dari folder proyek.', py: 'Buka server.py dari folder proyek.',
    js: '// Kelas utama SIKAMA. Kode lengkap tersedia di script.js.\n' +
        kelas.map(k => k.toString()).join('\n\n')
  };
}

async function lihatKode() {
  if (!$('sumber').open) $('sumber').showModal();
  if (!sumber) {
    $('kode').textContent = 'Memuat kode…';
    if (location.protocol === 'file:') {
      sumber = contohLokal();
    } else {
      try {
        const isi = await Promise.all(Object.entries(berkas).map(async ([jenis, nama]) => {
          const respons = await fetch(nama, {cache:'no-store'});
          if (!respons.ok) throw Error('Berkas tidak dapat dibaca.');
          return [jenis, await respons.text()];
        }));
        sumber = Object.fromEntries(isi);
      } catch { sumber = contohLokal(); }
    }
  }
  if ($('sumber').open) tampilkanKode();
}

function tampilkanKode() {
  if (!sumber) return;
  const pilihan = $('bagian').value;
  const potongan = document.createDocumentFragment();
  for (const [jenis, nama] of Object.entries(berkas)) {
    if (pilihan !== 'semua' && pilihan !== jenis) continue;
    const judul = document.createElement('span');
    judul.className = 'komentar';
    judul.textContent = nama;
    potongan.append(judul);
    sumber[jenis].trimEnd().split('\n').forEach((teks, i) => {
      const baris = document.createElement('span');
      baris.dataset.baris = i + 1;
      baris.textContent = teks || ' ';
      if (teks.trim().startsWith('//')) baris.className = 'komentar';
      if (/^(class |function |async function )/.test(teks)) baris.className = 'fungsi';
      potongan.append(baris);
    });
  }
  $('kode').replaceChildren(potongan);
  $('kode').parentElement.scrollTo(0,0);
}

function periksaTautan() {
  if (location.hash === '#kode') lihatKode();
  else if ($('sumber').open) $('sumber').close();
}
$('tutup').onclick = () => $('sumber').close();
$('sumber').onclose = () => {
  if (location.hash === '#kode') {
    try { history.replaceState(null,'',location.pathname+location.search); }
    catch { location.hash = ''; }
  }
};
$('bagian').onchange = tampilkanKode;
window.addEventListener('hashchange', periksaTautan);
// Ikon antarmuka.
const ikon = {
  org:'M15 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM22 20v-1a4 4 0 0 0-4-4M16 4a3.5 3.5 0 0 1 0 7',
  person:'M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  tambah:'M20 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7M7 2v4m9-4v4M3 9h17m-6 8h8m-4-4v8',
  teks:'M6 3h9l4 4v13H5V3Zm8 0v5h5M8 12h8m-8 4h6',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  plus:'M12 4v16M4 12h16',bawah:'m6 9 6 6 6-6',close:'m6 6 12 12M6 18 18 6',
  daftar:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  info:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM12 11v5M12 7h.01',
  cari:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
  unduh:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'
};
function simbol(k) {
  return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+ikon[k]+'"/></svg>';
}
// Di web, ruang di sebelah tombol hanya dipakai untuk pesan hasil transaksi.
if (!lokal) {
  $('catatan')?.remove();
  $('simpan').parentElement.style.flexGrow = '1';
}
document.querySelectorAll('[data-ikon]').forEach(i => i.outerHTML = simbol(i.dataset.ikon));
new HalamanKegiatan(new PengelolaKegiatan(new PenyimpananSQLite()));
periksaTautan();
