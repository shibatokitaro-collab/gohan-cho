/* 写真の撮影日と撮影場所を読む（おみせ帖の app.js と同じもの） */
'use strict';
async function photoExif(file) {
  const out = { date: null, lat: null, lng: null };
  try {
    const b = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xFFD8) return out;
    let o = 2;
    while (o + 4 < b.byteLength) {
      const mk = b.getUint16(o), len = b.getUint16(o + 2);
      if (mk === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {   // "Exif"
        const t = o + 10, le = b.getUint16(t) === 0x4949;
        const u16 = (x) => b.getUint16(t + x, le), u32 = (x) => b.getUint32(t + x, le);
        const tags = (ifd) => { const n = u16(ifd), m = {}; for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; m[u16(e)] = e; } return m; };
        const str = (e) => { const off = u32(e + 8); let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(b.getUint8(t + off + i)); return s; };
        const ifd0 = tags(u32(4));
        let s = '';
        if (ifd0[0x8769]) { const ex = tags(u32(ifd0[0x8769] + 8)); if (ex[0x9003]) s = str(ex[0x9003]); }
        if (!s && ifd0[0x0132]) s = str(ifd0[0x0132]);
        const m = s.match(/^(\d{4}):(\d{2}):(\d{2})/);
        if (m && m[1] !== '0000') out.date = `${m[1]}-${m[2]}-${m[3]}`;
        // 撮影場所（GPS）：度・分・秒の分数3つ
        if (ifd0[0x8825]) {
          const g = tags(u32(ifd0[0x8825] + 8));
          const dms = (e) => { const off = u32(e + 8); let v = 0; for (let i = 0; i < 3; i++) { const n = u32(off + i * 8), dd = u32(off + i * 8 + 4); v += (dd ? n / dd : 0) / [1, 60, 3600][i]; } return v; };
          const ref = (e) => String.fromCharCode(b.getUint8(t + e + 8));
          if (g[2] && g[4]) {
            const lat = dms(g[2]) * (g[1] && ref(g[1]) === 'S' ? -1 : 1), lng = dms(g[4]) * (g[3] && ref(g[3]) === 'W' ? -1 : 1);
            if (lat || lng) { out.lat = lat; out.lng = lng; }
          }
        }
        return out;
      }
      if ((mk & 0xFF00) !== 0xFF00) return out;
      o += 2 + len;
    }
  } catch { /* 読めない写真 */ }
  return out;
}
