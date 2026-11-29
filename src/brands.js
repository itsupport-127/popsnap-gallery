// Brand (merek) galeri: nama, logo, ikon tab, dan subdomain per brand. Satu server melayani banyak brand.
const { db, getSetting } = require("./db");

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
const RESERVED = new Set(["admin", "api", "www", "s", "assets", "brand", "healthz"]);
const cleanSlug = (v) => String(v || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
const slugOk = (v) => SLUG_RE.test(v) && !RESERVED.has(v);

const byId = (id) => db.prepare("SELECT * FROM brands WHERE id = ?").get(Number(id) || 0) || null;
const bySlug = (slug) => db.prepare("SELECT * FROM brands WHERE slug = ?").get(String(slug || "").toLowerCase()) || null;
const all = () => db.prepare("SELECT * FROM brands ORDER BY id").all();
/** Brand bawaan: dipakai studio tanpa brand dan alamat yang tidak dikenal. */
const defaultBrand = () => byId(getSetting("default_brand_id", "")) || db.prepare("SELECT * FROM brands ORDER BY id LIMIT 1").get();
/** Brand milik satu baris studio (brand_id NULL = brand bawaan). */
const ofStudio = (studioRow) => (studioRow && studioRow.brand_id ? byId(studioRow.brand_id) : null) || defaultBrand();
/** Brand milik sebuah sesi (lewat nama studionya). */
const ofSession = (sess) => ofStudio(sess ? db.prepare("SELECT * FROM studios WHERE skey = ?").get(String(sess.studio || "").trim().toLowerCase()) : null);

/** BASE_DOMAIN mis. galerrystudio.duckdns.org -> popsnap.galerrystudio.duckdns.org = brand 'popsnap'. */
const baseDomain = () => String(process.env.BASE_DOMAIN || "").trim().toLowerCase().replace(/^\.+|\.+$/g, "").replace(/:\d+$/, "");
function ofHost(host) {
  const h = String(host || "").toLowerCase().replace(/:\d+$/, ""), base = baseDomain();
  if (base && h.endsWith("." + base)) { const sub = h.slice(0, -(base.length + 1)); if (sub && !sub.includes(".")) { const b = bySlug(sub); if (b) return b; } }
  return defaultBrand();
}
/** Alamat dasar publik sebuah brand: https://<slug>.<BASE_DOMAIN>[:port dari PUBLIC_URL]; tanpa BASE_DOMAIN = PUBLIC_URL apa adanya. */
function baseUrl(brand) {
  const pub = String(process.env.PUBLIC_URL || "").replace(/\/+$/, ""), base = baseDomain();
  if (!base || !brand) return pub;
  try { const u = new URL(pub || `https://${base}`); return `${u.protocol}//${brand.slug}.${base}${u.port ? ":" + u.port : ""}`; } catch { return pub; }
}

/** Link pelanggan dibuka di subdomain brand lain (mis. kode POPSNAP diketik di papyrus.…): alamat tujuan di subdomain brand yang benar, atau null bila tidak perlu pindah.
 *  Hanya untuk alamat di bawah BASE_DOMAIN (apex atau subdomain); alamat lain (IP, localhost, domain lama) dibiarkan apa adanya. */
function redirectTarget(host, brand, pathAndQuery) {
  const base = baseDomain(), h = String(host || "").toLowerCase().replace(/:\d+$/, "");
  if (!base || !brand || !(h === base || h.endsWith("." + base)) || h === `${brand.slug}.${base}`) return null;
  try { return new URL(baseUrl(brand)).origin + pathAndQuery; } catch { return null; }
}

// ---- Cakupan akun: admin = semua brand; staf = hanya brand yang diberikan ----
const parseIds = (raw) => { try { const v = JSON.parse(raw || "[]"); return Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => n > 0))] : []; } catch { return []; } };
/** null = semua brand (admin); array = id brand yang boleh (bisa kosong = tidak ada akses). */
const scopeOf = (user) => (!user || user.admin ? null : user.brandIds || []);
const inScope = (scope, brandId) => scope === null || scope.includes(Number(brandId));
/** Brand sebuah studio untuk keperluan cakupan (NULL = brand bawaan). */
const studioBrandId = (studioRow) => ofStudio(studioRow)?.id || 0;
/** SQL: sesi s dimiliki brand dalam cakupan. Mengembalikan { sql, args } atau null bila tidak dibatasi. */
function sessionScopeSql(scope, alias = "s") {
  if (scope === null) return null;
  if (!scope.length) return { sql: "0", args: [] };
  const def = defaultBrand()?.id || 0, ph = scope.map(() => "?").join(",");
  return { sql: `(EXISTS (SELECT 1 FROM studios sx WHERE sx.skey = lower(trim(${alias}.studio)) AND COALESCE(sx.brand_id, ${def}) IN (${ph}))`
    + (scope.includes(def) ? ` OR NOT EXISTS (SELECT 1 FROM studios sy WHERE sy.skey = lower(trim(${alias}.studio))))` : ")"), args: scope };
}

/** SQL: baris studio (alias) dimiliki brand dalam cakupan. null = tidak dibatasi. */
function studioScopeSql(scope, alias = "st") {
  if (scope === null) return null;
  if (!scope.length) return { sql: "0", args: [] };
  return { sql: `COALESCE(${alias}.brand_id, ${defaultBrand()?.id || 0}) IN (${scope.map(() => "?").join(",")})`, args: scope };
}
/** Baris studio untuk nama studio sebuah sesi (null bila studio belum terdaftar). */
const studioRowOfName = (name) => db.prepare("SELECT * FROM studios WHERE skey = ?").get(String(name || "").trim().toLowerCase()) || null;
/** Id brand yang memiliki sebuah nama studio (belum terdaftar = brand bawaan). */
const brandIdOfStudioName = (name) => studioBrandId(studioRowOfName(name));

module.exports = { redirectTarget, studioScopeSql, studioRowOfName, brandIdOfStudioName, SLUG_RE, cleanSlug, slugOk, byId, bySlug, all, defaultBrand, ofStudio, ofSession, ofHost, baseUrl, baseDomain, parseIds, scopeOf, inScope, studioBrandId, sessionScopeSql };
