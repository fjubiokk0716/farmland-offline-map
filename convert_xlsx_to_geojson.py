#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把「农务e把抓」匯出的耕地资料 xlsx，转换成地图 App 看得懂的 parcels.geojson。

用法：
    python3 convert_xlsx_to_geojson.py 匯出耕地資料-xxxx.xlsx parcels.geojson

xlsx 需含欄位「地圖資料」，內容格式為多個 "緯度, 經度" 用分號分隔，
例如："23.86152, 120.68819; 23.86150, 120.68814; ..."（此為地號土地的多邊形邊界）。
其餘欄位（地段、地號、耕地面積、農民名稱…）會原樣保留成地圖上的可點選資訊。
"""
import sys
import json
import openpyxl


def parse_polygon(cell_text):
    """把 "lat, lon; lat, lon; ..." 轉成 GeoJSON 的 [[lon, lat], ...] 環"""
    ring = []
    for pair in cell_text.split(";"):
        pair = pair.strip()
        if not pair:
            continue
        lat_str, lon_str = [p.strip() for p in pair.split(",")]
        lat, lon = float(lat_str), float(lon_str)
        ring.append([lon, lat])  # GeoJSON 座標順序是 [經度, 緯度]
    if len(ring) >= 3 and ring[0] != ring[-1]:
        ring.append(ring[0])  # 確保頭尾閉合
    return ring


def convert(xlsx_path, out_path):
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    ws = wb.worksheets[0]

    rows = list(ws.iter_rows(values_only=True))
    header = [str(h).strip() if h else "" for h in rows[0]]
    map_col = header.index("地圖資料")

    features = []
    skipped = 0
    for row in rows[1:]:
        row = list(row)
        if map_col >= len(row) or not row[map_col]:
            skipped += 1
            continue
        try:
            ring = parse_polygon(str(row[map_col]))
        except Exception:
            skipped += 1
            continue
        if len(ring) < 4:
            skipped += 1
            continue

        props = {}
        for key, val in zip(header, row):
            if key in ("地圖資料",) or not key:
                continue
            props[key] = val

        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [ring]},
                "properties": props,
            }
        )

    geojson = {"type": "FeatureCollection", "features": features}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(geojson, f, ensure_ascii=False)

    print(f"完成：共 {len(features)} 筆地號轉換成功，{skipped} 筆略過。輸出：{out_path}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("用法：python3 convert_xlsx_to_geojson.py <輸入xlsx> <輸出geojson>")
        sys.exit(1)
    convert(sys.argv[1], sys.argv[2])
