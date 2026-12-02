#!/usr/bin/env python3
"""
Optimizes Morphius logo and Tiny Titan GLB assets for fast VST3 WebView2 loading.
Keeps original root files untouched and outputs to ui/public/.
"""

import io
import json
import os
import struct
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_LOGO = ROOT / "MORPHIUS LOGO 2012.png"
SRC_GLB = ROOT / "Meshy_AI_Tiny_Titan_20261201_texture_remesh_quad.glb"
OUT_DIR = ROOT / "ui" / "public"


def prepare_logo() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img = Image.open(SRC_LOGO).convert("RGBA")
    bbox = img.getbbox()
    if bbox:
        pad = 24
        x0 = max(0, bbox[0] - pad)
        y0 = max(0, bbox[1] - pad)
        x1 = min(img.width, bbox[2] + pad)
        y1 = min(img.height, bbox[3] + pad)
        img = img.crop((x0, y0, x1, y1))

    target_w = 640
    target_h = round(img.height * (target_w / img.width))
    resized = img.resize((target_w, target_h), Image.Resampling.LANCZOS)
    out_path = OUT_DIR / "morphius-logo.png"
    resized.save(out_path, format="PNG", optimize=True)
    print(f"Logo saved: {out_path} ({target_w}x{target_h}, {out_path.stat().st_size:,} bytes)")


def _pad4(data: bytes, pad_byte: bytes = b"\x00") -> bytes:
    rem = len(data) % 4
    if rem == 0:
        return data
    return data + pad_byte * (4 - rem)


def prepare_glb() -> None:
    with open(SRC_GLB, "rb") as f:
        magic, version, total_len = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF" or version != 2:
            raise ValueError(f"Unsupported GLB header: {magic} v{version}")
        c1_len, c1_type = struct.unpack("<I4s", f.read(8))
        if c1_type != b"JSON":
            raise ValueError("Expected JSON first chunk")
        gltf = json.loads(f.read(c1_len).decode("utf-8"))
        c2_len, c2_type = struct.unpack("<I4s", f.read(8))
        if c2_type != b"BIN\x00":
            raise ValueError("Expected BIN second chunk")
        bin_data = f.read(c2_len)

    # Identify which bufferViews belong to images
    image_bvs = {}
    for idx, img_info in enumerate(gltf.get("images", [])):
        if "bufferView" in img_info:
            image_bvs[img_info["bufferView"]] = idx

    # Rebuild binary buffer in bufferView order, keeping geometry intact and compressing textures
    new_bin_parts = []
    current_offset = 0

    for bv_idx, bv in enumerate(gltf.get("bufferViews", [])):
        orig_off = bv.get("byteOffset", 0)
        orig_len = bv["byteLength"]
        raw_slice = bin_data[orig_off : orig_off + orig_len]

        if bv_idx in image_bvs:
            img_idx = image_bvs[bv_idx]
            img_meta = gltf["images"][img_idx]
            img_name = (img_meta.get("name") or "").lower()
            pil_img = Image.open(io.BytesIO(raw_slice))
            pil_img = pil_img.resize((1024, 1024), Image.Resampling.LANCZOS)

            buf = io.BytesIO()
            if "normal" in img_name or img_idx == 0:
                # Keep normal map lossless PNG so surface shading stays exact
                pil_img.convert("RGB").save(buf, format="PNG", optimize=True)
                img_meta["mimeType"] = "image/png"
            else:
                # Base color and metallic/roughness compress very cleanly at high JPEG quality
                pil_img.convert("RGB").save(buf, format="JPEG", quality=93 if img_idx == 1 else 92, optimize=True)
                img_meta["mimeType"] = "image/jpeg"
            chunk = buf.getvalue()
        else:
            chunk = raw_slice

        bv["byteOffset"] = current_offset
        bv["byteLength"] = len(chunk)
        padded = _pad4(chunk, b"\x00")
        new_bin_parts.append(padded)
        current_offset += len(padded)

    new_bin = b"".join(new_bin_parts)
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)

    json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    new_total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)

    out_path = OUT_DIR / "tiny-titan.glb"
    with open(out_path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, new_total_len))
        f.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
        f.write(json_bytes)
        f.write(struct.pack("<I4s", len(new_bin), b"BIN\x00"))
        f.write(new_bin)

    orig_mb = SRC_GLB.stat().st_size / (1024 * 1024)
    new_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"GLB saved: {out_path} ({orig_mb:.2f} MB -> {new_mb:.2f} MB)")


if __name__ == "__main__":
    prepare_logo()
    prepare_glb()

