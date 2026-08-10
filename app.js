// ---- 图资来源（内政部国土测绘中心「国土测绘图资服务云」，免申请公开 WMTS 图层）----
const LAYER_URLS = {
  EMAP5: "https://wmts.nlsc.gov.tw/wmts/EMAP5/default/EPSG:3857/{z}/{y}/{x}",
  PHOTO2: "https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/EPSG:3857/{z}/{y}/{x}",
};
const TILE_CACHE_NAME = "map-tiles-v1";
const MAX_CACHE_TILES_PER_RUN = 600; // 单次「快取此画面」上限，避免一次下载过量

// ---- 注册 Service Worker（离线快取的核心）----
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.error("Service worker 注再失败", err);
    });
  });
}

// ---- 初始化地图 ----
const map = L.map("map", { zoomControl: true }).setView([23.7, 121.0], 8);

const layers = {};
Object.entries(LAYER_URLS).forEach(([key, url]) => {
  layers[key] = L.tileLayer(url, {
    maxZoom: 18,
    minZoom: 3,
    attribution: "内政部国土测绘中心 国土测绘图资服务云",
  });
});
layers.PHOTO2.addTo(map);

const layerSelect = document.getElementById("layerSelect");
layerSelect.addEventListener("change", () => {
  Object.values(layers).forEach((l) => map.removeLayer(l));
  layers[layerSelect.value].addTo(map);
});

// ---- 自家地号皂层（从「农务e把抓」匯出资料转换而来的 parcels.geojson）----
let parcelsLayer = null;
fetch("./parcels.geojson")
  .then((r) => (r.ok ? r.json() : null))
  .then((geojson) => {
    if (!geojson || !geojson.features || geojson.features.length === 0) return;
    parcelsLayer = L.geoJSON(geojson, {
      style: { color: "#ffca28", weight: 2, fillColor: "#ffca28", fillOpacity: 0.15 },
      onEachFeature: (feature, layer) => {
        const p = feature.properties || {};
        const rows = [
          ["地段", p["地段"]],
          ["地號", p["地號"]],
          ["區號", p["區號"]],
          ["耕地面積", p["耕地面積"]],
          ["類型", p["類型"]],
          ["農民名稱", p["農民名稱"]],
        ]
          .filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(([k, v]) => `<b>${k}</b>：${v}`)
          .join("<br/>");
        layer.bindPopup(rows || "（无資料）");
      },
    }).addTo(map);
    map.fitBounds(parcelsLayer.getBounds(), { padding: [30, 30] });
  })
  .catch(() => {
    /* 没有 parcels.geojson 也不影响其他功能 */
  });

document.getElementById("myLandBtn").addEventListener("click", () => {
  if (parcelsLayer) map.fitBounds(parcelsLayer.getBounds(), { padding: [30, 30] });
  else showToast("目前没有匯入任何地号资料");
});

// ---- 在线/离线状态显示 ----
const netStatus = document.getElementById("netStatus");
function updateNetStatus() {
  if (navigator.onLine) {
    netStatus.textContent = "有网路";
    netStatus.className = "badge online";
  } else {
    netStatus.textContent = "离线中（使用快取地图）";
    netStatus.className = "badge offline";
  }
}
window.addEventListener("online", updateNetStatus);
window.addEventListener("offline", updateNetStatus);
updateNetStatus();

// ---- GPS 定位（纯手机 GPS 硬件，不需要网路）----
const coordWGS = document.getElementById("coordWGS");
const coordTWD97 = document.getElementById("coordTWD97");
const accuracyEl = document.getElementById("accuracy");
const locateBtn = document.getElementById("locateBtn");

let watchId = null;
let meMarker = null;
let meCircle = null;
let following = false;

function onPosition(pos) {
  const { latitude, longitude, accuracy } = pos.coords;
  const latlng = [latitude, longitude];

  if (!meMarker) {
    meMarker = L.circleMarker(latlng, {
      radius: 8,
      color: "#fff",
      weight: 2,
      fillColor: "#1565c0",
      fillOpacity: 1,
    }).addTo(map);
    meCircle = L.circle(latlng, { radius: accuracy, color: "#1565c0", weight: 1, fillOpacity: 0.1 }).addTo(map);
  } else {
    meMarker.setLatLng(latlng);
    meCircle.setLatLng(latlng);
    meCircle.setRadius(accuracy);
  }

  if (following) map.setView(latlng, map.getZoom());

  const twd97 = wgs84ToTWD97(latitude, longitude);
  coordWGS.textContent = `WGS84：${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  coordTWD97.textContent = `TWD97：X ${twd97.x}  Y ${twd97.y}`;
  accuracyEl.textContent = `精度：约 ${Math.round(accuracy)} 公尺`;
}

function onPositionError(err) {
  showToast("定位失败：" + err.message);
}

locateBtn.addEventListener("click", () => {
  if (!("geolocation" in navigator)) {
    showToast("此浏览器不支援定位功能");
    return;
  }
  if (watchId === null) {
    following = true;
    locateBtn.textContent = "📍 追踪中…";
    watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
      enableHighAccuracy: true,
      maximumAge: 1000,
      timeout: 20000,
    });
  } else {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    following = false;
    locateBtn.textContent = "📍 定位";
  }
});

// ---- 「快取此画面」：把目前可视范围的地图图砖存进手机，之后离线可用 ----
function lon2x(lon, z) {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, z));
}
function lat2y(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z));
}

const cacheBtn = document.getElementById("cacheBtn");
const cacheProgress = document.getElementById("cacheProgress");
const cacheProgressBar = document.getElementById("cacheProgressBar");
const cacheProgressText = document.getElementById("cacheProgressText");

cacheBtn.addEventListener("click", async () => {
  if (!navigator.onLine) {
    showToast("目前离线中，请先连上网路再快取地图");
    return;
  }
  const currentUrl = LAYER_URLS[layerSelect.value];
  const bounds = map.getBounds();
  const baseZoom = map.getZoom();
  const zooms = [baseZoom, Math.min(baseZoom + 1, 18), Math.min(baseZoom + 2, 18)].filter(
    (z, i, arr) => arr.indexOf(z) === i
  );

  const tiles = [];
  zooms.forEach((z) => {
    const xMin = lon2x(bounds.getWest(), z);
    const xMax = lon2x(bounds.getEast(), z);
    const yMin = lat2y(bounds.getNorth(), z);
    const yMax = lat2y(bounds.getSouth(), z);
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        tiles.push(currentUrl.replace("{z}", z).replace("{y}", y).replace("{x}", x));
      }
    }
  });

  if (tiles.length === 0) return;
  if (tiles.length > MAX_CACHE_TILES_PER_RUN) {
    showToast(`范围太大（约 ${tiles.length} 张），请缩小画面或放大 zoom 后再快取`);
    return;
  }

  cacheProgress.classList.remove("hidden");
  cacheBtn.disabled = true;
  const cache = await caches.open(TILE_CACHE_NAME);
  let done = 0;
  let failed = 0;

  for (const url of tiles) {
    try {
      const resp = await fetch(url, { cache: "no-store" });
      if (resp.ok) await cache.put(url, resp.clone());
      else failed++;
    } catch (e) {
      failed++;
    }
    done++;
    const pct = Math.round((done / tiles.length) * 100);
    cacheProgressBar.style.setProperty("--pct", pct + "%");
    cacheProgressText.textContent = `快取中… ${done}/${tiles.length}（失败 ${failed}）`;
  }

  cacheBtn.disabled = false;
  cacheProgressText.textContent = `完成！已快取 ${done - failed} 张图砖`;
  setTimeout(() => cacheProgress.classList.add("hidden"), 3000);
  showToast(`快取完成，共 ${done - failed} 张地图图砖已存到手机`);
});

// ---- 简易提示 ----
let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3500);
}
