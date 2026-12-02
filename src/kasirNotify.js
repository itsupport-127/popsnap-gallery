// Kabari KASIR bahwa isi galeri berubah (file selesai diunggah, sesi baru, izin foto berubah) supaya halaman
// Transaksi Photobox di kasir ikut berubah seketika (live), tanpa perlu muat ulang halaman.
// Ditulis agar TIDAK pernah mengganggu proses utama: tanpa KASIR_URL / KASIR_API_KEY tidak melakukan apa-apa,
// kegagalan kirim diabaikan, dan sinyal beruntun digabung (debounce) jadi satu kiriman.
const DELAY_MS = 1500;
let timer = null;

function target() {
  const base = String(process.env.KASIR_URL || "").trim().replace(/\/+$/, "").replace(/\/api\/photobox$/i, "");
  const key = String(process.env.KASIR_API_KEY || "").trim();
  return base && key ? { url: `${base}/api/photobox/gallery-changed`, key } : null;
}

function notify() {
  if (!target() || timer) return; // sudah ada kiriman terjadwal: cukup satu untuk semua perubahan dalam jeda ini
  timer = setTimeout(async () => {
    timer = null;
    const t = target();
    if (!t) return;
    try {
      const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 5000);
      await fetch(t.url, { method: "POST", headers: { Authorization: `Bearer ${t.key}`, Accept: "application/json", "Content-Type": "application/json" }, body: "{}", signal: ctrl.signal });
      clearTimeout(to);
    } catch { /* kasir mati / tidak terjangkau: abaikan, kasir tetap bisa muat ulang manual */ }
  }, DELAY_MS);
  if (timer.unref) timer.unref();
}

module.exports = { notify, DELAY_MS };
