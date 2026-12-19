/**
 * Status sinkron untuk UI — dipakai PANEL PENGATURAN lewat context.
 *
 * Kenapa context, bukan props: `syncing`/`syncedAt`/`syncLaporan` berubah setiap
 * sinkron mulai/selesai. Dulu ketiganya lewat props ke dalam memo `page`, jadi
 * SETIAP perubahan membangun ulang seluruh halaman — di Dashboard berarti
 * semua grafik dirender ulang dua kali tiap Sinkron padahal tidak memakai
 * status itu, dan `syncLaporan` rawan basi karena tidak ikut dependensi memo.
 *
 * Lewat context, nilai baru hanya merender ulang KONSUMENNYA (Settings).
 * Context menembus memo/useMemo: elemen halaman yang identik tetap dilewatkan,
 * konsumen tetap menerima nilai segar. Shell tetap memakai objek `sync` dari
 * App (ia memang harus ikut berputar untuk spinner tombol Sinkron).
 */
import { createContext, useContext } from 'react'

export const SyncUIContext = createContext({ syncing: false, syncedAt: null, syncLaporan: null })

export const useSyncUI = () => useContext(SyncUIContext)
