#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把「农务e把抓」匯出的耕地资料 xlsx，转换成 KML，可汇入 OsmAnd / Google Earth /
Locus Map / Gaia GPS 等支援离线叠图的地图 App。

用法：
    python3 convert_xlsx_to_kml.py 匯出耕地資料-xxxx.xlsx farmland.kml
"""
import sys
import openpyxl
from xml.sax.saxutils import escape


def parse_polygon(cell_text):
    ring = []
    for pair in cell_text.split(";"):
        pair = pair.strip()
        if not pair:
            continue
        lat_str, lon_str = [p.strip() for p in pair.split(",")]
        ring.append((float(lon_str), float(lat_str)))
    if len(ring) >= 3 and ring[0] != ring[-1]:
        ring.append(ring[0])
    return ring


def convert(xlsx_path, out_path):
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    ws = wb.worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    header = [str(h).strip() if h else "" for h in rows[0]]
    map_col = header.index("地圖資料")

    placemarks = []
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

        props = {k: v for k, v in zip(header, row) if k and k != "地圖資料" and v not in (None, "")}
        name = f'{props.get("地段", "")} {props.get("地號", "")}'.strip() or "地号"
        desc_lines = [f"{k}：{v}" for k, v in props.items()]
        description = "\n".join(desc_lines)
        coords_text = " ".join(f"{lon},{lat},0" for lon, lat in ring)

        placemarks.append(
            f"""  <Placemark>
    <name>{escape(name)}</name>
    <description>{escape(description)}</description>
    <Style>
      <LineStyle><color>ff29caff</color><width>2</width></LineStyle>
      <PolyStyle><color>4d29caff</color></PolyStyle>
    </Style>
    <Polygon>
      <outerBoundaryIs>
        <LinearRing>
          <coordinates>{coords_text}</coordinates>
        </LinearRing>
      </outerBoundaryIs>
    </Polygon>
  </Placemark>"""
        )

    kml = f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>我的耕地边界</name>
{chr(10).join(placemarks)}
</Document>
</kml>
"""
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(kml)
    print(f"完成：共 {len(placemarks)} 筆地號轉換成功，{skipped} 筆略過。輸出：{out_path}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("用法：python3 convert_xlsx_to_kml.py <輽入xlsx> <輸出kml>")
        sys.exit(1)
    convert(sys.argv[1], sys.argv[2])
