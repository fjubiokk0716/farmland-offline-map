// WGS84 (經緯度) -> TWD97 TM2 (二度分帶, 中央經線121度) 座標轉換
// 標準高斯克呂格投影公式，供野外核對地籍/林班座標使用。
function wgs84ToTWD97(latDeg, lonDeg) {
  const a = 6378137.0;
  const b = 6356752.314245;
  const long0 = (121 * Math.PI) / 180;
  const k0 = 0.9999;
  const dx = 250000;

  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;

  const e = Math.sqrt(1 - (b * b) / (a * a));
  const e2 = (e * e) / (1 - e * e);
  const n = (a - b) / (a + b);
  const nu = a / Math.sqrt(1 - e * e * Math.sin(lat) * Math.sin(lat));
  const p = lon - long0;

  const A = a * (1 - n + (5 * n * n / 4) * (1 - n) + (81 * Math.pow(n, 4) / 64) * (1 - n));
  const B = (3 * a * n / 2) * (1 - n - (7 * n * n / 8) * (1 - n) + (55 * Math.pow(n, 4)) / 64);
  const C = (15 * a * n * n / 16) * (1 - n + (3 * n * n / 4) * (1 - n));
  const D = (35 * a * Math.pow(n, 3) / 48) * (1 - n + (11 * n * n) / 16);
  const E = (315 * a * Math.pow(n, 4) / 512) * (1 - n);

  const S = A * lat - B * Math.sin(2 * lat) + C * Math.sin(4 * lat) - D * Math.sin(6 * lat) + E * Math.sin(8 * lat);

  const K1 = S * k0;
  const K2 = (k0 * nu * Math.sin(lat) * Math.cos(lat)) / 2;
  const K3 =
    ((k0 * nu * Math.sin(lat) * Math.pow(Math.cos(lat), 3)) / 24) *
    (5 - Math.pow(Math.tan(lat), 2) + 9 * e2 * Math.pow(Math.cos(lat), 2) + 4 * e2 * e2 * Math.pow(Math.cos(lat), 4));

  const northing = K1 + K2 * p * p + K3 * Math.pow(p, 4);

  const K4 = k0 * nu * Math.cos(lat);
  const K5 =
    ((k0 * nu * Math.pow(Math.cos(lat), 3)) / 6) *
    (1 - Math.pow(Math.tan(lat), 2) + e2 * Math.pow(Math.cos(lat), 2));

  const easting = K4 * p + K5 * Math.pow(p, 3) + dx;

  return { x: Math.round(easting), y: Math.round(northing) };
}
