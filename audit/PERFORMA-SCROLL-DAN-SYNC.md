# Optimasi scroll dan sinkronisasi

## Pendekatan

- Kartu dan tombol tidak lagi membuat lapisan backdrop blur masing-masing; header tetap terbaca dengan latar putih. Ini mengurangi biaya komposisi tanpa menghilangkan informasi atau kontrol.
- Daftar unit inspeksi bulanan menampilkan 30 unit per halaman dengan navigasi, pencarian dan filter atas seluruh daftar. Sebelumnya 151 unit fixture dirender sekaligus dan hasil di atas 300 bahkan tidak dapat dijangkau di daftar. Form unit dari pencarian dan tautan langsung tetap tersedia.
- Sinkronisasi tetap mengirim antrean lebih dulu. Sesudah itu pembacaan riwayat dan service berjalan paralel dengan penulisan ringkasan master; pembacaan master sendiri menunggu hingga penulisan selesai. Kegagalan tiap tahap masih dilaporkan terpisah.
- Tombol Pengaturan “Ringkasan & warna master” dahulu memanggil penulisan master dua kali: secara langsung, lalu sekali lagi melalui sinkronisasi. Setelah penulisan, sekarang hanya menarik ulang data, tanpa mengulang tulis.

## Pengukuran terbatas

Pada Chromium headless lokal, CPU dibatasi 4×, endpoint mock dan data sintetis 151 unit, jumlah elemen halaman inspeksi bulanan turun dari 3.032 menjadi 889; baris unit yang dirender turun dari 151 ke 30. Dalam satu percobaan, p95 interval frame saat scroll pada viewport 390×844 turun dari 32,5 ms ke 17,9 ms; pada viewport 1440×900 dari 101,0 ms ke 63,1 ms. Nilai ini berfluktuasi dan bukan pengukuran pada HP/perangkat atau jaringan produksi.

Pada simulasi latensi jaringan terkontrol (tulis 300 ms, master 100 ms, riwayat 500 ms, service 400 ms), sinkron manual turun dari sekitar 805 ms ke 502 ms. Besarnya manfaat nyata bergantung pada respons Apps Script, spreadsheet dan jaringan; jika penulisan master dominan, keuntungan paralelisasi bisa lebih kecil. Menekan Sinkron manual tetap melakukan penulisan penuh ringkasan master dan dapat memerlukan waktu.

## Verifikasi

Regresi antrean, urutan sinkron, kegagalan parsial, pengaturan, form SPE dan form sebelumnya, 151 unit serta 351 unit sintetis dalam paginasi, build, dan smoke test luapan untuk enam rute di lima lebar layar lulus. Semua penulisan uji menggunakan mock lokal; kinerja dan kebenaran data pada spreadsheet produksi belum diukur. Apps Script tidak diubah.
