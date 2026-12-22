#!/usr/bin/env python3
"""
Precios Pico — Daily ETL for General Pico, La Pampa (CP 6360).

Aggregates:
  1. SEPA Minorista (ChangoMas, Cooperativa Obrera, La Anonima x2, Farmacity)
  2. SEPA Mayoristas (Diarco)
  3. Super Muy Barato Mayorista (sucursal ID 8 - Juan Domingo Peron 1286)
  4. La Anonima Plus public offers (Codigo-Postal=6360) + CloudFront packshots
  5. Persistent media cache (ean -> imageUrl) + optional MasOnline VTEX warmup

Outputs compact gzipped catalog + manifest.json for both GitHub Pages (docs/data/)
and the bundled Capacitor Android offline snapshot (app/public/data/).
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import sys
import time
import unicodedata
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / ".cache_sepa"
DOCS_DATA_DIR = ROOT / "docs" / "data"
APP_DATA_DIR = ROOT / "app" / "public" / "data"
MEDIA_CACHE_PATH = ROOT / "etl" / "ean_media_cache.json"
LAST_GOOD_DIR = ROOT / "etl" / "last_good"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

# Exact General Pico (CP 6360, AR-L) branch map verified from SEPA
SEPA_PICO_BRANCHES: dict[tuple[str, str, str], str] = {
    ("65", "1", "64"): "diarco",       # Diarco - Ruta Prov. N1 y Camino Aeropuerto
    ("11", "2", "1077"): "changomas",  # SuperChangoMas - Calle 319 N 352
    ("13", "1", "75"): "coope",        # Cooperativa Obrera - Calle 1 Oeste 698
    ("24", "2", "366"): "farmacity",   # Farmacity / Simplicity - Av. San Martin 659
    ("2", "1", "109"): "la",           # La Anonima Centro - Calle 7 N 1064
    ("2", "1", "196"): "la_stella",    # La Anonima Stella Maris - Calle 9 N 51
}

LA_SUPERMERCADO_CATS = [
    "https://www.laanonima.com.ar/supermercado/almacen/n1_512/",
    "https://www.laanonima.com.ar/supermercado/bebidas/n1_513/",
    "https://www.laanonima.com.ar/supermercado/limpieza/n1_514/",
    "https://www.laanonima.com.ar/supermercado/lacteos-y-frescos/n1_516/",
    "https://www.laanonima.com.ar/supermercado/congelados/n1_766/",
    "https://www.laanonima.com.ar/supermercado/perfumeria/n1_820/",
    "https://www.laanonima.com.ar/supermercado/mascotas/n1_877/",
]

# Category classifier rules (checked in priority order on normalized product name)
CATEGORY_RULES: list[tuple[str, list[str]]] = [
    ("atun", ["atun", "caballa", "sardina", "jurel", "merluza", "lomitos de atun"]),
    ("aceite", ["aceite ", "aceite de ", "ac.girasol", "ac.maiz", "ac.oliva", "rocio vegetal", "fritolim"]),
    ("arroz", ["arroz "]),
    ("fideos", ["fideo", "spaghetti", "tallarin", "mostachol", "tirabuzon", "penne", "raviol", "noqui", "capeletini", "moñito", "codito", "dedalito", "lasagna", "canelones"]),
    ("yerba", ["yerba", "mate cocido"]),
    ("pure", ["pure de tomate", "tomate triturado", "tomate perita", "extracto de tomate", "salsa de tomate", "pulpa de tomate", "pure instantaneo", "pure de papa"]),
    ("lacteos", ["leche ", "yogur", "queso ", "manteca", "crema de leche", "dulce de leche", "postre ", "ricota", "margarina", "flan "]),
    ("bebidas", ["gaseosa", "coca cola", "coca-cola", "pepsi", "sprite", "fanta", "7up", "seven up", "agua mineral", "agua saborizada", "jugo ", "cerveza", "vino ", "fernet", "soda ", "energis", "gatorade", "powerade", "aquarius", "levite", "cepita", "baggio", "pritty", "mana", "step"]),
    ("galletitas", ["galletit", "tostada", "bizcoch", "alfajor", "budin", "magdalena", "oblea", "cracker", "pepita", "chocolina", "oreo", "criollita", "traviat", "cereal", "avena", "barrita"]),
    ("limpieza", ["detergente", "lavandina", "jabon liquido", "jabon en polvo", "suavizante", "desinfectante", "limpiador", "limpiavidrio", "esponja", "trapo", "servilleta", "papel higienico", "rollo de cocina", "bolsa de residuo", "insecticida", "raid", "fuyi", "off ", "cif ", "ayudin", "skip", "ala ", "ariel", "ariel", "vivere", "comfort", "poett", "procenex", "lysoform", "harpic", "blemm", "blem", "mr musculo", "magistral"]),
    ("perfumeria", ["shampoo", "acondicionador", "desodorante", "antitranspirante", "jabon de tocador", "crema dental", "pasta dental", "cepillo dental", "enjuague bucal", "pañal", "panal", "toalla femenina", "protector diario", "algodon", "hisopo", "maquina de afeitar", "espuma de afeitar", "crema corporal", "protector solar", "perfume", "colonia", "tintura", "talco"]),
    ("almacen", ["azucar", "harina", "sal fina", "sal gruesa", "polenta", "lenteja", "poroto", "garbanzo", "arveja", "choclo", "conserva", "mermelada", "miel ", "cafe ", "te ", "cacao", "mayonesa", "ketchup", "mostaza", "vinagre", "caldo", "sopa", "gelatina", "pan rallado", "rebozador", "premezcla", "aceituna", "encurtido", "snack", "papas fritas", "palito", "mani"]),
]


def make_session() -> requests.Session:
    s = requests.Session()
    s.headers.update({"User-Agent": USER_AGENT})
    return s


def norm_text(text: str) -> str:
    t = unicodedata.normalize("NFD", (text or "").lower())
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    t = re.sub(r"[^a-z0-9]+", " ", t).strip()
    return t


def clean_ean(raw: Any) -> str:
    digits = re.sub(r"\D+", "", str(raw or ""))
    if not digits:
        return ""
    # Strip excessive leading zeros (SEPA sometimes pads 13/14 digits with leading 0s)
    if len(digits) > 13:
        trimmed = digits.lstrip("0")
        if 8 <= len(trimmed) <= 13:
            digits = trimmed
    if len(digits) < 7 or len(digits) > 14:
        return ""
    if set(digits) == {"0"}:
        return ""
    # Standardize 12-digit UPC / 13-digit EAN without breaking real barcodes
    if len(digits) == 13 and digits.startswith("0") and len(digits.lstrip("0")) in (8, 12):
        # keep canonical 13-digit if SEPA uses it, or normalize consistently via canonical_ean_key
        pass
    return digits


def canonical_ean_key(ean: str) -> str:
    """Canonical merge key across SEPA (often 13-digit zero-padded) and web catalogs."""
    d = clean_ean(ean)
    if not d:
        return ""
    if len(d) == 12:
        return "0" + d
    return d


def parse_float(val: Any) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s:
        return 0.0
    s = s.replace("$", "").replace(" ", "")
    # Handle Argentine format "$ 4.320,00" vs decimal dot "1502.19"
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


def clean_name(name: str) -> str:
    s = re.sub(r"\s+", " ", (name or "").strip())
    if not s:
        return ""
    # Convert ALL CAPS descriptions from SEPA into readable Title Case preserving units
    letters = [c for c in s if c.isalpha()]
    if letters and sum(1 for c in letters if c.isupper()) / len(letters) > 0.72:
        words = s.lower().split(" ")
        out = []
        small = {"de", "del", "la", "el", "los", "las", "en", "con", "sin", "al", "a", "y", "x", "por", "para"}
        for i, w in enumerate(words):
            if re.match(r"^\d+(?:[.,]\d+)?(?:g|gr|kg|ml|cc|l|lt|lts|u|un|unid|cm3)?$", w):
                out.append(w)
            elif i > 0 and w in small:
                out.append(w)
            else:
                out.append(w.capitalize())
        s = " ".join(out)
    return s


def classify_category(name: str, extra: str = "") -> str:
    hay = f" {norm_text(name)} {norm_text(extra)} "
    for cat, kws in CATEGORY_RULES:
        for kw in kws:
            if kw in hay:
                return cat
    return "otros"


def format_ref_unit(ref_price: float, ref_qty: float, ref_unit: str) -> str:
    if ref_price <= 0:
        return ""
    u = (ref_unit or "").strip().upper()
    unit_map = {
        "KG": "kg",
        "KGM": "kg",
        "GR": "kg",
        "GRM": "kg",
        "LT": "L",
        "LTR": "L",
        "L": "L",
        "ML": "L",
        "MLT": "L",
        "CC": "L",
        "UN": "u",
        "EA": "u",
        "U": "u",
        "MT": "m",
        "MTR": "m",
    }
    label = unit_map.get(u, "")
    if not label:
        return ""
    price_per = ref_price
    if u in ("GR", "GRM", "ML", "MLT", "CC") and ref_qty > 0:
        # Normalize to per kg / per L
        price_per = (ref_price / ref_qty) * 1000.0
    elif ref_qty and ref_qty != 1.0:
        price_per = ref_price / ref_qty
    if price_per <= 0 or price_per > 5_000_000:
        return ""
    rounded = int(round(price_per))
    return f"${rounded:,}/{label}".replace(",", ".")


def shorten_promo(leyenda: str) -> str:
    s = re.sub(r"\s+", " ", (leyenda or "").strip())
    if not s:
        return ""
    low = s.lower()
    m_pct = re.search(r"(\d{1,2})\s*%", low)
    m_nxm = re.search(r"(\d\s*x\s*\d)", low)
    if "2da" in low and m_pct:
        return f"2da -{m_pct.group(1)}%"
    if m_nxm:
        return m_nxm.group(1).replace(" ", "")
    if m_pct:
        return f"-{m_pct.group(1)}%"
    if "oferta" in low or "descuento" in low or "promo" in low:
        return "Oferta"
    return s[:18]


# ---------------------------------------------------------------------------
# 1. SEPA (Minorista + Mayoristas)
# ---------------------------------------------------------------------------
def fetch_sepa_zip(session: requests.Session, pkg_id: str, cache_name: str, use_cache: bool) -> tuple[Path, str]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    meta_path = CACHE_DIR / f"{cache_name}.meta.json"
    zip_path = CACHE_DIR / cache_name

    if use_cache and zip_path.exists() and zip_path.stat().st_size > 100_000:
        mod = ""
        if meta_path.exists():
            try:
                mod = json.loads(meta_path.read_text(encoding="utf-8")).get("last_modified", "")
            except Exception:
                pass
        if not mod:
            mod = datetime.fromtimestamp(zip_path.stat().st_mtime, tz=timezone.utc).isoformat()
        print(f"[SEPA] Using cached {zip_path.name} ({zip_path.stat().st_size:,} bytes)")
        return zip_path, mod

    r = session.get(
        f"https://datos.produccion.gob.ar/api/3/action/package_show?id={pkg_id}",
        timeout=35,
    )
    r.raise_for_status()
    resources = [
        x for x in r.json()["result"]["resources"]
        if (x.get("format") or "").upper() == "ZIP" and x.get("url")
    ]
    resources.sort(key=lambda x: x.get("last_modified") or "", reverse=True)
    top = resources[0]
    mod = top.get("last_modified") or datetime.now(timezone.utc).isoformat()
    print(f"[SEPA] Downloading {pkg_id} ({top.get('name')} / {mod[:10]})...")
    tmp = zip_path.with_suffix(".tmp")
    with session.get(top["url"], stream=True, timeout=180) as resp:
        resp.raise_for_status()
        with open(tmp, "wb") as f:
            for chunk in resp.iter_content(chunk_size=1024 * 512):
                if chunk:
                    f.write(chunk)
    tmp.replace(zip_path)
    meta_path.write_text(json.dumps({"last_modified": mod, "url": top["url"]}), encoding="utf-8")
    print(f"[SEPA] Saved {zip_path.name} ({zip_path.stat().st_size:,} bytes)")
    return zip_path, mod


def detect_pico_branches_in_inner_zip(inner: zipfile.ZipFile) -> dict[tuple[str, str, str], str]:
    """Identify General Pico (AR-L / CP 6360) branches dynamically + static fallback."""
    found: dict[tuple[str, str, str], str] = {}
    suc_file = next((x for x in inner.namelist() if "sucursales" in x.lower()), None)
    com_file = next((x for x in inner.namelist() if "comercio" in x.lower()), None)
    if not suc_file:
        return found

    com_name = ""
    if com_file:
        with inner.open(com_file) as f:
            txt = io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace")
            first = txt.readline()
            delim = "|" if "|" in first else ","
            txt.seek(0)
            for row in csv.DictReader(txt, delimiter=delim):
                com_name = (
                    (row.get("comercio_bandera_nombre") or "")
                    + " "
                    + (row.get("comercio_razon_social") or "")
                ).lower()
                break

    with inner.open(suc_file) as f:
        txt = io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace")
        first = txt.readline()
        delim = "|" if "|" in first else ","
        txt.seek(0)
        for row in csv.DictReader(txt, delimiter=delim):
            cp = str(row.get("sucursales_codigo_postal") or "").strip()
            loc = norm_text(row.get("sucursales_localidad") or "")
            prov = str(row.get("sucursales_provincia") or "").strip().upper()
            if "6360" not in cp and not ("general pico" in loc and prov in ("AR-L", "LP", "LA PAMPA", "")):
                continue
            if prov and prov not in ("AR-L", "LP", "LA PAMPA"):
                continue

            key = (
                str(row.get("id_comercio") or "").strip(),
                str(row.get("id_bandera") or "").strip(),
                str(row.get("id_sucursal") or "").strip(),
            )
            if key in SEPA_PICO_BRANCHES:
                found[key] = SEPA_PICO_BRANCHES[key]
                continue

            calle = norm_text(row.get("sucursales_calle") or "")
            suc_nom = norm_text(row.get("sucursales_nombre") or "")
            if "diarco" in com_name:
                found[key] = "diarco"
            elif "changomas" in com_name or "dorinka" in com_name:
                found[key] = "changomas"
            elif "cooperativa obrera" in com_name:
                found[key] = "coope"
            elif "farmacity" in com_name or "simplicity" in com_name:
                found[key] = "farmacity"
            elif "anonima" in com_name or "importadora y exportadora" in com_name:
                if "stella" in suc_nom or "calle 9" in calle:
                    found[key] = "la_stella"
                else:
                    found[key] = "la"
    return found


def parse_sepa_zip(zip_path: Path, is_wholesale: bool) -> dict[str, dict[str, Any]]:
    """Return dict keyed by canonical_ean_key -> product record with offers list."""
    records: dict[str, dict[str, Any]] = {}
    with zipfile.ZipFile(zip_path) as outer:
        for nm in outer.namelist():
            if not nm.lower().endswith(".zip"):
                continue
            with outer.open(nm) as zf_bytes:
                raw_bytes = zf_bytes.read()
            try:
                inner_zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
            except zipfile.BadZipFile:
                continue
            with inner_zf as inner:
                branches = detect_pico_branches_in_inner_zip(inner)
                if not branches:
                    continue
                prod_file = next((x for x in inner.namelist() if "productos" in x.lower()), None)
                if not prod_file:
                    continue
                print(f"  [SEPA {'May' if is_wholesale else 'Min'}] Parsing {nm} -> {list(set(branches.values()))}")
                with inner.open(prod_file) as pf:
                    txt = io.TextIOWrapper(pf, encoding="utf-8-sig", errors="replace")
                    first = txt.readline()
                    delim = "|" if "|" in first else ","
                    txt.seek(0)
                    reader = csv.DictReader(txt, delimiter=delim)
                    count = 0
                    for row in reader:
                        bkey = (
                            str(row.get("id_comercio") or "").strip(),
                            str(row.get("id_bandera") or "").strip(),
                            str(row.get("id_sucursal") or "").strip(),
                        )
                        store = branches.get(bkey)
                        if not store:
                            continue

                        ean_raw = row.get("id_producto") or ""
                        ean = canonical_ean_key(ean_raw)
                        if not ean:
                            continue

                        desc = clean_name(row.get("productos_descripcion") or "")
                        if not desc:
                            continue
                        brand = clean_name(row.get("productos_marca") or "")
                        if norm_text(brand) in ("sin marca", "s m", "sm", "generico"):
                            brand = ""

                        if is_wholesale:
                            unit_price = parse_float(
                                row.get("precio_unitario_bulto_por_unidad_venta_con_iva")
                            )
                            bulto_price = parse_float(row.get("precio_bulto_con_iva"))
                            unit_qty = int(round(parse_float(row.get("unidad_venta")) or 1))
                            if unit_qty < 1:
                                unit_qty = 1
                            if unit_price <= 0 and bulto_price > 0:
                                unit_price = bulto_price / unit_qty
                            if unit_price <= 0:
                                continue
                            promo_p = parse_float(row.get("productos_precio_unitario_con_iva_promo1"))
                            promo_lbl = shorten_promo(row.get("productos_leyenda_promo1") or "")
                            old_price = 0
                            final_price = unit_price
                            if 0 < promo_p < unit_price:
                                old_price = int(round(unit_price))
                                final_price = promo_p
                                if not promo_lbl:
                                    promo_lbl = "Oferta"
                            offer = {
                                "store": store,
                                "price": int(round(final_price)),
                                "oldPrice": old_price,
                                "plusPrice": 0,
                                "unitQty": unit_qty,
                                "bultoTotal": int(round(bulto_price)) if unit_qty > 1 and bulto_price > 0 else 0,
                                "promoTag": promo_lbl,
                            }
                            ref_str = ""
                        else:
                            list_price = parse_float(row.get("productos_precio_lista"))
                            if list_price <= 0:
                                continue
                            promo1 = parse_float(row.get("productos_precio_unitario_promo1"))
                            ley1 = row.get("productos_leyenda_promo1") or ""
                            promo2 = parse_float(row.get("productos_precio_unitario_promo2"))
                            ley2 = row.get("productos_leyenda_promo2") or ""

                            best_promo = 0.0
                            best_ley = ""
                            for pp, ll in ((promo1, ley1), (promo2, ley2)):
                                if 0 < pp < list_price:
                                    if best_promo == 0.0 or pp < best_promo:
                                        best_promo = pp
                                        best_ley = ll
                            old_price = 0
                            final_price = list_price
                            promo_lbl = ""
                            if best_promo > 0:
                                old_price = int(round(list_price))
                                final_price = best_promo
                                promo_lbl = shorten_promo(best_ley) or "Oferta"
                            elif ley1.strip():
                                promo_lbl = shorten_promo(ley1)

                            ref_str = format_ref_unit(
                                parse_float(row.get("productos_precio_referencia")),
                                parse_float(row.get("productos_cantidad_referencia")) or 1.0,
                                row.get("productos_unidad_medida_referencia") or "",
                            )
                            offer = {
                                "store": store,
                                "price": int(round(final_price)),
                                "oldPrice": old_price,
                                "plusPrice": 0,
                                "unitQty": 1,
                                "bultoTotal": 0,
                                "promoTag": promo_lbl,
                            }

                        if offer["price"] <= 0 or offer["price"] > 5_000_000:
                            continue

                        rec = records.get(ean)
                        if rec is None:
                            rec = {
                                "ean": ean,
                                "name": desc,
                                "brand": brand,
                                "cat": classify_category(desc),
                                "img": "",
                                "ref": ref_str,
                                "offers": {},
                            }
                            records[ean] = rec
                        else:
                            # Prefer longer/cleaner human description and fill missing metadata
                            if len(desc) > len(rec["name"]) and not desc.isupper():
                                rec["name"] = desc
                            if not rec["brand"] and brand:
                                rec["brand"] = brand
                            if not rec["ref"] and ref_str:
                                rec["ref"] = ref_str

                        # Key by (store, unitQty) so Diarco can hold both unit and bulto if present
                        okey = (offer["store"], offer["unitQty"])
                        prev = rec["offers"].get(okey)
                        if prev is None or offer["price"] < prev["price"]:
                            rec["offers"][okey] = offer
                        count += 1
                    print(f"    -> {count:,} rows")
    return records


# ---------------------------------------------------------------------------
# 2. Super Muy Barato Mayorista (Sucursal ID 8 - General Pico)
# ---------------------------------------------------------------------------
def fetch_muy_barato(session: requests.Session, max_pages: int = 250) -> list[dict[str, Any]]:
    print("[MuyBarato] Selecting sucursal 8 (General Pico)...")
    r0 = session.get("https://muybaratomayorista.com.ar/products", timeout=25)
    r0.raise_for_status()
    soup = BeautifulSoup(r0.text, "lxml")
    sel = soup.find("v-e-sucursal-selection")
    csrf = sel.get("csrf-token") if sel else ""
    if csrf:
        session.post(
            "https://muybaratomayorista.com.ar/seleccionar-sucursal",
            data={"_token": csrf, "sucursal": 8},
            timeout=20,
        )

    # Reload page 1 with sucursal 8 cookie
    r1 = session.get("https://muybaratomayorista.com.ar/products", timeout=25)
    r1.raise_for_status()
    soup1 = BeautifulSoup(r1.text, "lxml")
    sel1 = soup1.find("v-e-sucursal-selection")
    csrf = (sel1.get("csrf-token") if sel1 else csrf) or csrf
    plist_el = soup1.find("v-e-product-list")
    all_prods: list[dict[str, Any]] = []
    seen_ids: set[int] = set()

    if plist_el and plist_el.get(":products"):
        batch = json.loads(plist_el.get(":products"))
        for p in batch:
            pid = p.get("id")
            if pid not in seen_ids:
                seen_ids.add(pid)
                all_prods.append(p)

    offset = len(all_prods)
    headers = {
        "X-CSRF-TOKEN": csrf,
        "X-Requested-With": "XMLHttpRequest",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Referer": "https://muybaratomayorista.com.ar/products",
    }

    for page_idx in range(max_pages):
        try:
            resp = session.post(
                "https://muybaratomayorista.com.ar/products",
                json={"offset": offset},
                headers=headers,
                timeout=25,
            )
            if resp.status_code != 200:
                print(f"  [MuyBarato] stop at offset={offset}: HTTP {resp.status_code}")
                break
            payload = resp.json()
            batch = payload.get("products") or []
            if not batch:
                break
            added = 0
            for p in batch:
                pid = p.get("id")
                if pid not in seen_ids:
                    seen_ids.add(pid)
                    all_prods.append(p)
                    added += 1
            if added == 0:
                break
            offset = int(payload.get("offset", offset)) + len(batch)
            if page_idx > 0 and page_idx % 25 == 0:
                print(f"  [MuyBarato] fetched {len(all_prods)} items...")
        except Exception as e:
            print(f"  [MuyBarato] error at offset={offset}: {e}")
            break

    print(f"[MuyBarato] Total products fetched: {len(all_prods):,}")
    return all_prods


def parse_muy_barato_items(raw_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    parsed: list[dict[str, Any]] = []
    for p in raw_items:
        if p.get("noStock"):
            continue
        ean = canonical_ean_key(p.get("barcode") or "")
        if not ean:
            continue
        name = clean_name(p.get("name") or "")
        if not name:
            continue
        plists = p.get("priceLists") or []
        if not plists:
            continue
        pl = plists[0]
        base_price = parse_float(pl.get("price"))
        iva = parse_float(pl.get("iva"))
        if base_price <= 0:
            continue
        # Check if price already includes IVA (on Muy Barato LPPUBLICO price is final consumer price; iva is 0)
        if iva > 0:
            base_price = base_price * (1.0 + iva / 100.0)

        img = str(p.get("mainImage") or "").strip()
        if img.endswith("/0.jpg") or img.endswith("/0.jpeg"):
            img = ""

        offers = [
            {
                "store": "mb",
                "price": int(round(base_price)),
                "oldPrice": 0,
                "plusPrice": 0,
                "unitQty": 1,
                "bultoTotal": 0,
                "promoTag": "",
            }
        ]

        # Quantity discounts (e.g. a partir de 6 unidades -> 8% off)
        for d in pl.get("discounts") or []:
            qty = int(round(parse_float(d.get("quantity"))))
            dto = parse_float(d.get("dto1"))
            if qty > 1 and 0 < dto < 90:
                disc_unit = base_price * (1.0 - dto / 100.0)
                offers.append(
                    {
                        "store": "mb",
                        "price": int(round(disc_unit)),
                        "oldPrice": int(round(base_price)),
                        "plusPrice": 0,
                        "unitQty": qty,
                        "bultoTotal": int(round(disc_unit * qty)),
                        "promoTag": f"x{qty} -{int(round(dto))}%",
                    }
                )

        cat = classify_category(name, f"{p.get('category') or ''} {p.get('subcategory') or ''}")
        parsed.append(
            {
                "ean": ean,
                "name": name,
                "brand": "",
                "cat": cat,
                "img": img,
                "offers": offers,
            }
        )
    return parsed


# ---------------------------------------------------------------------------
# 3. La Anonima Plus (General Pico CP 6360)
# ---------------------------------------------------------------------------
def parse_la_promo_label(classes: list[str]) -> str:
    joined = " ".join(classes).lower()
    m_pct = re.search(r"promocion(\d{1,2})-?off", joined)
    if m_pct:
        return f"{m_pct.group(1)}% PLUS"
    m_nxm = re.search(r"promocion(\d)x(\d)", joined)
    if m_nxm:
        return f"{m_nxm.group(1)}x{m_nxm.group(2)} PLUS"
    if "2da" in joined:
        return "2da PLUS"
    return "PLUS"


def fetch_la_anonima_plus(session: requests.Session) -> list[dict[str, Any]]:
    print("[LaAnonima] Scraping public supermercado categories (CP 6360)...")
    session.cookies.set("Codigo-Postal", "6360", domain=".laanonima.com.ar")
    items: list[dict[str, Any]] = []
    seen_codes: set[str] = set()

    for url in LA_SUPERMERCADO_CATS:
        try:
            r = session.get(url, timeout=30)
            if r.status_code != 200:
                print(f"  [LaAnonima] {url} -> HTTP {r.status_code}")
                continue
            soup = BeautifulSoup(r.text, "lxml")
            cards = soup.select("div.producto-item")
            cat_plus = 0
            for card in cards:
                a = card.find("a", attrs={"data-nombre": True})
                if not a:
                    continue
                code = str(a.get("data-codigo") or "").strip()
                if code and code in seen_codes:
                    continue
                if code:
                    seen_codes.add(code)

                name = clean_name(a.get("data-nombre") or "")
                brand = clean_name(a.get("data-marca") or "")
                img_el = card.find("img")
                img = ""
                if img_el:
                    img = str(img_el.get("data-src") or img_el.get("src") or "").strip()
                    if img.startswith("//"):
                        img = "https:" + img
                    if "placeholder" in img.lower() or "sin-imagen" in img.lower():
                        img = ""

                plus_div = card.select_one("div.precio.plus")
                plus_price = parse_float(plus_div.get_text(" ", strip=True)) if plus_div else 0.0
                old_div = card.select_one(".precio-anterior")
                old_price = parse_float(old_div.get_text(" ", strip=True)) if old_div else 0.0
                reg_div = card.select_one("div.precio:not(.plus)")
                reg_price = parse_float(reg_div.get_text(" ", strip=True)) if reg_div else 0.0

                promo_el = card.select_one(".promocion-plus")
                promo_tag = parse_la_promo_label(promo_el.get("class") or []) if promo_el else ("PLUS" if plus_price > 0 else "")

                if plus_price > 0 or img:
                    if plus_price > 0:
                        cat_plus += 1
                    items.append(
                        {
                            "code": code,
                            "name": name,
                            "brand": brand,
                            "img": img,
                            "price": int(round(old_price or reg_price or plus_price)),
                            "plusPrice": int(round(plus_price)) if plus_price > 0 else 0,
                            "promoTag": promo_tag,
                        }
                    )
            print(f"  [LaAnonima] {url.split('/')[-3]}: {len(cards)} cards, {cat_plus} PLUS")
        except Exception as e:
            print(f"  [LaAnonima] error on {url}: {e}")
    return items


def extract_size_tokens(text: str) -> set[str]:
    t = norm_text(text)
    matches = re.findall(r"\b(\d+(?:\s*(?:g|gr|kg|ml|cc|l|lt|u|un)))\b", t)
    out = set()
    for m in matches:
        m = re.sub(r"\s+", "", m)
        m = re.sub(r"gr$", "g", m)
        m = re.sub(r"lt$", "l", m)
        m = re.sub(r"cc$", "ml", m)
        out.add(m)
    return out


def match_la_anonima_to_sepa(
    records: dict[str, dict[str, Any]],
    la_items: list[dict[str, Any]],
) -> tuple[int, int]:
    """Attach La Anonima PLUS prices & CloudFront images to matching SEPA La Anonima EANs."""
    # Build inverted token index over records that have a La Anonima offer
    STOP = {"de", "del", "la", "el", "los", "las", "en", "con", "sin", "al", "y", "x", "por", "para", "un", "una"}
    la_eans: list[str] = []
    ean_tokens: dict[str, set[str]] = {}
    ean_sizes: dict[str, set[str]] = {}
    token_to_eans: dict[str, list[str]] = {}

    for ean, rec in records.items():
        has_la = any(s in ("la", "la_stella") for (s, _) in rec["offers"].keys())
        if not has_la:
            continue
        la_eans.append(ean)
        toks = {w for w in norm_text(f"{rec['name']} {rec['brand']}").split() if len(w) > 1 and w not in STOP}
        ean_tokens[ean] = toks
        ean_sizes[ean] = extract_size_tokens(rec["name"])
        for t in toks:
            token_to_eans.setdefault(t, []).append(ean)

    matched_plus = 0
    matched_imgs = 0

    for item in la_items:
        itoks = {w for w in norm_text(f"{item['name']} {item['brand']}").split() if len(w) > 1 and w not in STOP}
        if not itoks:
            continue
        isizes = extract_size_tokens(item["name"])
        # Candidate scoring via inverted index
        cand_counts: dict[str, int] = {}
        for t in itoks:
            for ean in token_to_eans.get(t, ()):
                cand_counts[ean] = cand_counts.get(ean, 0) + 1

        best_ean = ""
        best_score = 0.0
        for ean, hits in cand_counts.items():
            if hits < 2:
                continue
            etoks = ean_tokens[ean]
            union = len(itoks | etoks)
            jaccard = hits / union if union else 0.0
            # Size check bonus/penalty
            esizes = ean_sizes[ean]
            if isizes and esizes:
                if isizes & esizes:
                    jaccard += 0.15
                else:
                    jaccard -= 0.25
            # Price sanity check if both have list prices
            if item["price"] > 0:
                la_off = records[ean]["offers"].get(("la", 1)) or records[ean]["offers"].get(("la_stella", 1))
                if la_off:
                    ratio = abs(la_off["price"] - item["price"]) / max(la_off["price"], 1)
                    if ratio < 0.08:
                        jaccard += 0.18
                    elif ratio > 0.35:
                        jaccard -= 0.20
            if jaccard > best_score:
                best_score = jaccard
                best_ean = ean

        if best_ean and best_score >= 0.56:
            rec = records[best_ean]
            if item["img"] and not rec["img"]:
                rec["img"] = item["img"]
                matched_imgs += 1
            if item["plusPrice"] > 0:
                for store_k in ("la", "la_stella"):
                    off = rec["offers"].get((store_k, 1))
                    if off and item["plusPrice"] < off["price"]:
                        off["plusPrice"] = item["plusPrice"]
                        if item["promoTag"]:
                            off["promoTag"] = item["promoTag"]
                matched_plus += 1
        elif item["plusPrice"] > 0 and item["code"]:
            # Keep standalone high-value PLUS product even if EAN wasn't in SEPA
            syn_ean = f"LA-{item['code']}"
            if syn_ean not in records:
                records[syn_ean] = {
                    "ean": syn_ean,
                    "name": item["name"],
                    "brand": item["brand"],
                    "cat": classify_category(item["name"]),
                    "img": item["img"],
                    "ref": "",
                    "offers": {
                        ("la", 1): {
                            "store": "la",
                            "price": item["price"] if item["price"] > item["plusPrice"] else int(round(item["plusPrice"] * 1.2)),
                            "oldPrice": 0,
                            "plusPrice": item["plusPrice"],
                            "unitQty": 1,
                            "bultoTotal": 0,
                            "promoTag": item["promoTag"] or "PLUS",
                        }
                    },
                }
                matched_plus += 1

    print(f"[LaAnonima] Matched {matched_plus} PLUS offers & {matched_imgs} images onto SEPA catalog")
    return matched_plus, matched_imgs


# ---------------------------------------------------------------------------
# 4. MasOnline VTEX Packshots & Public Offers (incremental warmup + media cache)
# ---------------------------------------------------------------------------
def load_media_cache() -> dict[str, str]:
    if MEDIA_CACHE_PATH.exists():
        try:
            return json.loads(MEDIA_CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_media_cache(cache: dict[str, str]) -> None:
    MEDIA_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    MEDIA_CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, sort_keys=True), encoding="utf-8")


def resize_vtex_image(url: str) -> str:
    """Use VTEX built-in CDN resize (/arquivos/ids/12345-180-180/...) for crisp fast mobile thumbnails."""
    if not url or "vteximg.com.br/arquivos/ids/" not in url:
        return url
    return re.sub(r"(/arquivos/ids/\d+)/", r"\1-220-220/", url, count=1)


def enrich_masonline_batch(
    records: dict[str, dict[str, Any]],
    media_cache: dict[str, str],
    max_lookups: int = 120,
) -> int:
    """Warm up packshots for top multi-store ChangoMas products not yet in media_cache."""
    candidates: list[tuple[int, str]] = []
    for ean, rec in records.items():
        if not ean.isdigit() or len(ean) < 8:
            continue
        if rec["img"] or ean in media_cache:
            continue
        has_cm = any(s == "changomas" for (s, _) in rec["offers"].keys())
        if not has_cm:
            continue
        # Prioritize products present in more stores & core grocery categories
        score = len(rec["offers"]) * 10 + (5 if rec["cat"] != "otros" else 0)
        candidates.append((score, ean))

    candidates.sort(reverse=True)
    to_fetch = [ean for _, ean in candidates[:max_lookups]]
    if not to_fetch:
        return 0

    print(f"[MasOnline] Warming packshots for {len(to_fetch)} top multi-store EANs...")
    found = 0

    def query_one(ean: str) -> tuple[str, str, int, int]:
        s = make_session()
        try:
            r = s.get(
                f"https://www.masonline.com.ar/api/catalog_system/pub/products/search?fq=alternateIds_Ean:{ean}",
                timeout=10,
            )
            if r.status_code not in (200, 206):
                return ean, "", 0, 0
            arr = r.json()
            if not arr:
                return ean, "", 0, 0
            it = (arr[0].get("items") or [{}])[0]
            img = resize_vtex_image((it.get("images") or [{}])[0].get("imageUrl") or "")
            co = ((it.get("sellers") or [{}])[0]).get("commertialOffer") or {}
            price = int(round(parse_float(co.get("Price"))))
            list_p = int(round(parse_float(co.get("ListPrice"))))
            return ean, img, price, list_p
        except Exception:
            return ean, "", 0, 0

    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(query_one, e) for e in to_fetch]
        for fut in as_completed(futs):
            ean, img, price, list_p = fut.result()
            if img:
                media_cache[ean] = img
                records[ean]["img"] = img
                found += 1
            if price > 0 and list_p > price:
                cm_off = records[ean]["offers"].get(("changomas", 1))
                if cm_off and price < cm_off["price"]:
                    cm_off["oldPrice"] = list_p
                    cm_off["price"] = price
                    if not cm_off["promoTag"]:
                        cm_off["promoTag"] = "Oferta"

    print(f"[MasOnline] Enriched {found}/{len(to_fetch)} packshots")
    return found


# ---------------------------------------------------------------------------
# Source Resilience Helpers
# ---------------------------------------------------------------------------
def save_last_good(name: str, payload: Any) -> None:
    LAST_GOOD_DIR.mkdir(parents=True, exist_ok=True)
    (LAST_GOOD_DIR / f"{name}.json.gz").write_bytes(
        gzip.compress(json.dumps(payload, ensure_ascii=False).encode("utf-8"), compresslevel=6)
    )


def load_last_good(name: str) -> Any:
    p = LAST_GOOD_DIR / f"{name}.json.gz"
    if not p.exists():
        return None
    try:
        return json.loads(gzip.decompress(p.read_bytes()).decode("utf-8"))
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def build(use_cache: bool = False, vtex_warmup: int = 120, mb_max_pages: int = 250) -> None:
    t0 = time.time()
    session = make_session()
    now_iso = datetime.now(timezone.utc).isoformat()
    source_dates: dict[str, str] = {}

    # 1) SEPA Minorista + Mayoristas
    records: dict[str, dict[str, Any]] = {}
    for pkg, cache_name, is_wh, src_key in [
        ("sepa-precios", "sepa_minorista.zip", False, "sepa_minorista"),
        ("precios-claros-sepa-mayoristas", "sepa_mayoristas.zip", True, "sepa_mayoristas"),
    ]:
        try:
            zp, mod_iso = fetch_sepa_zip(session, pkg, cache_name, use_cache=use_cache)
            part = parse_sepa_zip(zp, is_wholesale=is_wh)
            source_dates[src_key] = mod_iso[:10]
            # Merge into records
            for ean, rec in part.items():
                if ean not in records:
                    records[ean] = rec
                else:
                    dst = records[ean]
                    if len(rec["name"]) > len(dst["name"]) and not rec["name"].isupper():
                        dst["name"] = rec["name"]
                    if not dst["brand"] and rec["brand"]:
                        dst["brand"] = rec["brand"]
                    if not dst["ref"] and rec["ref"]:
                        dst["ref"] = rec["ref"]
                    for ok, off in rec["offers"].items():
                        prev = dst["offers"].get(ok)
                        if prev is None or off["price"] < prev["price"]:
                            dst["offers"][ok] = off
        except Exception as e:
            print(f"[WARN] {src_key} failed: {e}")

    print(f"[SEPA] Merged unique EANs: {len(records):,}")

    # 2) Super Muy Barato (with fallback to last good)
    mb_items: list[dict[str, Any]] = []
    try:
        mb_raw = fetch_muy_barato(make_session(), max_pages=mb_max_pages)
        mb_items = parse_muy_barato_items(mb_raw)
        if mb_items:
            save_last_good("muy_barato", {"date": now_iso[:10], "items": mb_items})
            source_dates["muy_barato"] = now_iso[:10]
    except Exception as e:
        print(f"[WARN] Muy Barato failed: {e}")

    if not mb_items:
        cached = load_last_good("muy_barato")
        if cached:
            mb_items = cached.get("items") or []
            source_dates["muy_barato"] = cached.get("date", "")
            print(f"[MuyBarato] Loaded fallback snapshot ({len(mb_items)} items from {source_dates['muy_barato']})")

    media_cache = load_media_cache()
    mb_merged = 0
    for item in mb_items:
        ean = item["ean"]
        if item["img"]:
            media_cache[ean] = item["img"]
        rec = records.get(ean)
        if rec is None:
            rec = {
                "ean": ean,
                "name": item["name"],
                "brand": item["brand"],
                "cat": item["cat"],
                "img": item["img"],
                "ref": "",
                "offers": {},
            }
            records[ean] = rec
        else:
            if item["img"] and not rec["img"]:
                rec["img"] = item["img"]
        for off in item["offers"]:
            ok = (off["store"], off["unitQty"])
            prev = rec["offers"].get(ok)
            if prev is None or off["price"] < prev["price"]:
                rec["offers"][ok] = off
        mb_merged += 1
    print(f"[MuyBarato] Merged {mb_merged:,} products into catalog")

    # 3) La Anonima Plus (with fallback to last good)
    la_items: list[dict[str, Any]] = []
    try:
        la_items = fetch_la_anonima_plus(make_session())
        if la_items:
            save_last_good("la_anonima_plus", {"date": now_iso[:10], "items": la_items})
            source_dates["la_anonima_plus"] = now_iso[:10]
    except Exception as e:
        print(f"[WARN] La Anonima Plus failed: {e}")

    if not la_items:
        cached = load_last_good("la_anonima_plus")
        if cached:
            la_items = cached.get("items") or []
            source_dates["la_anonima_plus"] = cached.get("date", "")
            print(f"[LaAnonima] Loaded fallback snapshot ({len(la_items)} items from {source_dates['la_anonima_plus']})")

    plus_matched, _ = match_la_anonima_to_sepa(records, la_items)

    # Apply media cache to all records
    for ean, rec in records.items():
        if not rec["img"] and ean in media_cache:
            rec["img"] = media_cache[ean]
        elif rec["img"] and ean not in media_cache:
            media_cache[ean] = rec["img"]

    # 4) Warm up top MasOnline packshots
    if vtex_warmup > 0:
        enrich_masonline_batch(records, media_cache, max_lookups=vtex_warmup)
    save_media_cache(media_cache)

    # 5) Sort records: multi-store & core categories first for snappy default Home view
    def rank_key(rec: dict[str, Any]) -> tuple[int, int, int, str]:
        store_cnt = len({s for (s, _) in rec["offers"].keys()})
        has_img = 1 if rec["img"] else 0
        has_plus = 1 if any(o["plusPrice"] > 0 for o in rec["offers"].values()) else 0
        core = 1 if rec["cat"] != "otros" else 0
        return (-(store_cnt * 10 + has_img * 4 + has_plus * 3 + core * 2), -store_cnt, rec["name"])

    ordered = sorted(records.values(), key=rank_key)

    compact_items = []
    plus_total = 0
    img_total = 0
    store_counts: dict[str, int] = {}

    for rec in ordered:
        offs = list(rec["offers"].values())
        if not offs:
            continue
        # Collapse identical la + la_stella only? Keep both so user can see both branches & open Maps for each!
        offs.sort(key=lambda o: (o["plusPrice"] if o["plusPrice"] > 0 else o["price"]))
        compact_offs = []
        has_plus = False
        for o in offs:
            if o["plusPrice"] > 0:
                has_plus = True
            store_counts[o["store"]] = store_counts.get(o["store"], 0) + 1
            compact_offs.append(
                [
                    o["store"],
                    o["price"],
                    o["oldPrice"],
                    o["plusPrice"],
                    o["unitQty"],
                    o["bultoTotal"],
                    o["promoTag"],
                ]
            )
        if has_plus:
            plus_total += 1
        if rec["img"]:
            img_total += 1
        compact_items.append(
            [
                rec["ean"],
                rec["name"],
                rec["brand"],
                rec["cat"],
                rec["img"],
                rec["ref"],
                compact_offs,
            ]
        )

    # Compute display date from newest SEPA date or today
    primary_date = (
        source_dates.get("sepa_minorista")
        or source_dates.get("sepa_mayoristas")
        or now_iso[:10]
    )
    parts = primary_date.split("-")
    display_date = f"{parts[2]}/{parts[1]}" if len(parts) == 3 else primary_date

    catalog_obj = {
        "v": 1,
        "date": primary_date,
        "displayDate": display_date,
        "generatedAt": now_iso,
        "sourceDates": source_dates,
        "items": compact_items,
    }

    raw_json = json.dumps(catalog_obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz_bytes = gzip.compress(raw_json, compresslevel=9)
    sha256 = hashlib.sha256(gz_bytes).hexdigest()[:16]

    manifest = {
        "version": 1,
        "hash": sha256,
        "date": primary_date,
        "displayDate": display_date,
        "generatedAt": now_iso,
        "sourceDates": source_dates,
        "productCount": len(compact_items),
        "plusCount": plus_total,
        "imageCount": img_total,
        "storeCounts": store_counts,
        "catalogFile": "catalog.json.gz",
        "catalogSizeBytes": len(gz_bytes),
    }

    for out_dir in (DOCS_DATA_DIR, APP_DATA_DIR):
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "catalog.json.gz").write_bytes(gz_bytes)
        (out_dir / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    elapsed = time.time() - t0
    print("\n=== ETL COMPLETE ===")
    print(f"Products:    {len(compact_items):,}")
    print(f"PLUS offers: {plus_total:,} (matched: {plus_matched})")
    print(f"Images:      {img_total:,}")
    print(f"Store rows:  {store_counts}")
    print(f"JSON size:   {len(raw_json)/1024/1024:.2f} MB -> GZIP: {len(gz_bytes)/1024/1024:.2f} MB")
    print(f"Hash:        {sha256} | Date: {primary_date} ({display_date})")
    print(f"Elapsed:     {elapsed:.1f}s")


def main() -> None:
    ap = argparse.ArgumentParser(description="Build Precios Pico daily catalog snapshot")
    ap.add_argument("--use-cache", action="store_true", help="Reuse cached SEPA zips in .cache_sepa")
    ap.add_argument("--vtex-warmup", type=int, default=120, help="Number of top EANs to enrich via MasOnline VTEX")
    ap.add_argument("--mb-max-pages", type=int, default=250, help="Max pagination pages for Super Muy Barato")
    args = ap.parse_args()
    build(use_cache=args.use_cache, vtex_warmup=args.vtex_warmup, mb_max_pages=args.mb_max_pages)


if __name__ == "__main__":
    main()
