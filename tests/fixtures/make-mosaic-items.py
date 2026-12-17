"""Writes mosaic-items.parquet: a stac-geoparquet list of four synthetic map sheets in RD (EPSG:28992).

Run with Python, pyarrow and pyproj: python3 tests/fixtures/make-mosaic-items.py
The sheets themselves are made by scripts/ui-tests/portolan-mosaic.mjs.
"""
import json
import struct
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
from pyproj import Transformer

to_lnglat = Transformer.from_crs(28992, 4326, always_xy=True).transform
rows = []
for name, x, y in [("nw", 130000, 455000), ("no", 135000, 455000), ("zw", 130000, 450000), ("zo", 135000, 450000)]:
    ring = [to_lnglat(*p) for p in [(x, y), (x + 5000, y), (x + 5000, y + 5000), (x, y + 5000), (x, y)]]
    lng, lat = zip(*ring)
    rows.append({
        "type": "Feature",
        "id": name,
        "title": f"Blad {name.upper()}",
        "bbox": {"xmin": min(lng), "ymin": min(lat), "xmax": max(lng), "ymax": max(lat)},
        "assets": {"data": {"href": f"./{name}.tif", "roles": ["data"]}, "thumbnail": {"href": f"./{name}.png", "roles": ["thumbnail"]}},
        "geometry": struct.pack("<BIII", 1, 3, 1, len(ring)) + b"".join(struct.pack("<dd", *p) for p in ring),
    })
table = pa.Table.from_pylist(rows)
geo = {"version": "1.1.0", "primary_column": "geometry", "columns": {"geometry": {"encoding": "WKB", "geometry_types": ["Polygon"]}}}
pq.write_table(table.replace_schema_metadata({"geo": json.dumps(geo)}), Path(__file__).with_name("mosaic-items.parquet"), compression="snappy")
