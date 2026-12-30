import hashlib
import json
import re
import sqlite3
from decimal import Decimal, InvalidOperation
from datetime import datetime
from io import BytesIO
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pypdf import PdfReader


# =========================================================
# CONFIGURATION
# =========================================================

app = FastAPI(title="InvoiceIQ API", version="4.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

MAX_BYTES = 12 * 1024 * 1024

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "invoiceiq.db"
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)


# =========================================================
# DATABASE
# =========================================================

def get_db():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    return db


def init_db():
    with get_db() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS invoices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT,
                file_hash TEXT,
                vendor TEXT,
                invoice_number TEXT,
                invoice_date TEXT,
                due_date TEXT,
                po_number TEXT,
                subtotal TEXT,
                cgst TEXT,
                sgst TEXT,
                tax TEXT,
                total TEXT,
                line_items TEXT,
                duplicate INTEGER DEFAULT 0,
                risk_score INTEGER DEFAULT 0,
                risk_reasons TEXT,
                status TEXT,
                created_at TEXT
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS purchase_orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                po_number TEXT UNIQUE,
                vendor TEXT,
                total TEXT,
                line_items TEXT,
                created_at TEXT
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS verifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_id INTEGER,
                field_name TEXT,
                extracted_value TEXT,
                verified_value TEXT,
                correct INTEGER,
                created_at TEXT
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_id INTEGER,
                action TEXT,
                details TEXT,
                created_at TEXT
            )
        """)

        # Safe additive migration: existing invoice rows are preserved.
        columns = {
            row["name"]
            for row in db.execute("PRAGMA table_info(invoices)")
        }

        if "file_path" not in columns:
            db.execute("ALTER TABLE invoices ADD COLUMN file_path TEXT")

        if "source_locations" not in columns:
            db.execute(
                "ALTER TABLE invoices ADD COLUMN source_locations TEXT"
            )

        if "duplicate_of_id" not in columns:
            db.execute(
                "ALTER TABLE invoices ADD COLUMN duplicate_of_id INTEGER"
            )


init_db()


# =========================================================
# HELPERS
# =========================================================

def money(value):
    if value is None or value == "":
        return None

    try:
        cleaned = re.sub(
            r"[^0-9.\-]",
            "",
            str(value).replace(",", "")
        )

        if not cleaned:
            return None

        return str(Decimal(cleaned).quantize(Decimal("0.01")))

    except (InvalidOperation, ValueError, TypeError):
        return None


def add_audit(invoice_id, action, details=None):
    if not isinstance(details, str):
        details = json.dumps(details or {}, ensure_ascii=False)

    with get_db() as db:
        db.execute("""
            INSERT INTO audit_logs
            (invoice_id, action, details, created_at)
            VALUES (?, ?, ?, ?)
        """, (
            invoice_id,
            action,
            details,
            datetime.now().isoformat()
        ))


def parse_json(value, fallback):
    try:
        return json.loads(value) if value else fallback
    except (TypeError, ValueError):
        return fallback


def find_value(text, patterns):
    for pattern in patterns:
        match = re.search(
            pattern,
            text,
            re.IGNORECASE | re.MULTILINE
        )

        if match:
            return match.group(1).strip(" \t:.-")

    return None


def find_label_value(text, label_patterns):
    """
    Handles PDFs where a label and its value are on separate lines.
    """
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    for index, line in enumerate(lines):
        if any(re.search(pattern, line, re.I) for pattern in label_patterns):
            remainder = re.sub(
                r"^(.*?)(?:No\.?|Number|#)?\s*[:\-]\s*",
                "",
                line,
                flags=re.I
            ).strip()

            if remainder and not any(
                re.search(pattern, remainder, re.I)
                for pattern in label_patterns
            ):
                return remainder

            if index + 1 < len(lines):
                return lines[index + 1]

    return None


# =========================================================
# PDF EXTRACTION
# =========================================================

def extract_pdf(data):
    try:
        reader = PdfReader(BytesIO(data))
        pages = []

        for page_number, page in enumerate(reader.pages, start=1):
            page_text = page.extract_text() or ""
            pages.append({
                "page": page_number,
                "text": page_text
            })

        return pages

    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Could not read PDF: {exc}"
        )


# =========================================================
# LINE ITEMS
# =========================================================

def extract_line_items(text):
    items = []
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    start = None

    for index, line in enumerate(lines):
        if re.search(r"^Description$", line, re.I):
            start = index + 1
            break

    if start is None:
        return items

    def is_number(value):
        return bool(re.fullmatch(
            r"₹?\s*[\d,]+(?:\.\d{1,2})?",
            value.strip()
        ))

    index = start

    while index < len(lines):
        if re.search(
            r"^(Qty|Quantity|Unit price.*|Amount.*)$",
            lines[index],
            re.I
        ):
            index += 1
        else:
            break

    while index < len(lines):
        description = lines[index]

        if re.search(
            r"^(Subtotal|CGST|SGST|IGST|Grand total|Total)",
            description,
            re.I
        ):
            break

        if (
            index + 3 < len(lines)
            and all(is_number(lines[j]) for j in (
                index + 1, index + 2, index + 3
            ))
        ):
            quantity = lines[index + 1].replace(",", "")
            unit_price = money(lines[index + 2])
            amount = money(lines[index + 3])

            if unit_price and amount:
                calculated = Decimal(quantity) * Decimal(unit_price)

                if abs(calculated - Decimal(amount)) <= Decimal("0.02"):
                    items.append({
                        "description": description,
                        "quantity": quantity,
                        "unit_price": unit_price,
                        "amount": amount
                    })

            index += 4
        else:
            index += 1

    return items


# =========================================================
# TAX EXTRACTION
# =========================================================

def extract_tax_components(text):
    cgst = None
    sgst = None

    lines = [line.strip() for line in text.splitlines() if line.strip()]

    for index, line in enumerate(lines):
        if re.search(r"\bCGST\b|Central GST", line, re.I):
            target = "cgst"
        elif re.search(r"\bSGST\b|State GST", line, re.I):
            target = "sgst"
        else:
            continue

        search_lines = [line] + lines[index + 1:index + 3]

        for candidate in search_lines:
            candidate = re.sub(
                r"\d+(?:\.\d+)?\s*%",
                "",
                candidate
            )

            numbers = re.findall(
                r"\d[\d,]*(?:\.\d{1,2})?",
                candidate
            )

            if numbers:
                value = money(numbers[-1])

                if target == "cgst":
                    cgst = value
                else:
                    sgst = value

                break

    return cgst, sgst


# =========================================================
# MAIN INVOICE EXTRACTION
# =========================================================

def extract(text):
    text = text.replace("\u00a0", " ")

    vendor = None

    for line in text.splitlines():
        line = line.strip()

        if line and not re.search(
            r"invoice|date|bill to|ship to|gstin|phone|email|address",
            line,
            re.I
        ):
            vendor = line
            break

    invoice_number = find_value(text, [
        r"Invoice\s*(?:No\.?|Number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9/_-]*)",
        r"Inv\.?\s*(?:No\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9/_-]*)",
    ])

    if not invoice_number:
        invoice_number = find_label_value(
            text,
            [r"^Invoice number$", r"^Invoice No\.?$"]
        )

    po_number = find_value(text, [
        r"Purchase\s*Order\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9/_-]*)",
        r"\bPO\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9/_-]*)",
    ])

    if not po_number:
        po_number = find_label_value(
            text,
            [r"^Purchase order$", r"^PO number$"]
        )

    invoice_date = find_value(text, [
        r"Invoice\s*Date\s*[:\-]?\s*([^\n]+)",
        r"Date\s*of\s*Invoice\s*[:\-]?\s*([^\n]+)",
    ])

    if not invoice_date:
        invoice_date = find_label_value(
            text,
            [r"^Invoice date$"]
        )

    due_date = find_value(text, [
        r"Due\s*Date\s*[:\-]?\s*([^\n]+)",
        r"Payment\s*Due\s*[:\-]?\s*([^\n]+)",
    ])

    if not due_date:
        due_date = find_label_value(text, [r"^Due date$"])

    subtotal_raw = find_value(text, [
        r"Sub[\s-]*Total\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Taxable\s*Value\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Net\s*Amount\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
    ])

    total_raw = find_value(text, [
        r"Grand\s*Total\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Total\s*Amount\s*Due\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Amount\s*Payable\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Amount\s*Due\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Invoice\s*Total\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
        r"Total\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)",
    ])

    cgst, sgst = extract_tax_components(text)

    tax = None

    if cgst is not None and sgst is not None:
        tax = money(Decimal(cgst) + Decimal(sgst))

    return {
        "vendor": vendor,
        "invoice_number": invoice_number,
        "invoice_date": invoice_date,
        "due_date": due_date,
        "po_number": po_number,
        "subtotal": money(subtotal_raw),
        "cgst": cgst,
        "sgst": sgst,
        "tax": tax,
        "total": money(total_raw),
        "line_items": extract_line_items(text)
    }


# =========================================================
# VALIDATION
# =========================================================

def validate_amounts(result):
    try:
        subtotal = Decimal(result["subtotal"])
        tax = Decimal(result["tax"])
        total = Decimal(result["total"])

        valid = abs(subtotal + tax - total) <= Decimal("0.02")

        return {
            "valid": valid,
            "message": (
                "Subtotal plus tax matches total."
                if valid
                else "Subtotal plus tax does not match total."
            )
        }

    except (InvalidOperation, TypeError, KeyError):
        return {
            "valid": None,
            "message": "Not enough amounts to validate."
        }


# =========================================================
# SOURCE LOCATIONS
# =========================================================

def locate_fields(result, pages):
    locations = {}

    for field, value in result.items():
        if not value or not isinstance(value, str):
            continue

        for page in pages:
            position = page["text"].lower().find(value.lower())

            if position >= 0:
                locations[field] = {
                    "page": page["page"],
                    "text": value,
                    "character_position": position
                }
                break

    return locations


# =========================================================
# DUPLICATE DETECTION
# =========================================================

def detect_duplicate(file_hash, result):
    with get_db() as db:
        exact = db.execute("""
            SELECT id, filename, invoice_number
            FROM invoices
            WHERE file_hash = ?
            LIMIT 1
        """, (file_hash,)).fetchone()

        if exact:
            return {
                "duplicate": True,
                "duplicate_of_id": exact["id"],
                "reason": "Identical invoice file uploaded previously."
            }

        if result.get("vendor") and result.get("invoice_number"):
            match = db.execute("""
                SELECT id, filename, invoice_number
                FROM invoices
                WHERE LOWER(TRIM(vendor)) = LOWER(TRIM(?))
                AND LOWER(TRIM(invoice_number)) = LOWER(TRIM(?))
                LIMIT 1
            """, (
                result["vendor"],
                result["invoice_number"]
            )).fetchone()

            if match:
                return {
                    "duplicate": True,
                    "duplicate_of_id": match["id"],
                    "reason": "Same vendor and invoice number already exist."
                }

    return {
        "duplicate": False,
        "duplicate_of_id": None,
        "reason": None
    }


# =========================================================
# PURCHASE ORDERS
# =========================================================

@app.post("/api/purchase-orders")
def create_purchase_order(data: dict):
    po_number = data.get("po_number")
    vendor = data.get("vendor")
    total = money(data.get("total"))
    line_items = data.get("line_items", [])

    if not po_number or not vendor or total is None:
        raise HTTPException(
            status_code=400,
            detail="PO number, vendor and total are required."
        )

    with get_db() as db:
        try:
            db.execute("""
                INSERT INTO purchase_orders
                (po_number, vendor, total, line_items, created_at)
                VALUES (?, ?, ?, ?, ?)
            """, (
                po_number,
                vendor,
                total,
                json.dumps(line_items),
                datetime.now().isoformat()
            ))
        except sqlite3.IntegrityError:
            raise HTTPException(
                status_code=409,
                detail="Purchase order already exists."
            )

    return {"message": "Purchase order saved.", "po_number": po_number}


@app.get("/api/purchase-orders")
def list_purchase_orders():
    with get_db() as db:
        rows = db.execute("""
            SELECT * FROM purchase_orders ORDER BY id DESC
        """).fetchall()

    orders = []

    for row in rows:
        order = dict(row)
        order["line_items"] = parse_json(order["line_items"], [])
        orders.append(order)

    return {"purchase_orders": orders}


def match_purchase_order(result):
    po_number = result.get("po_number")

    if not po_number:
        return {
            "matched": False,
            "message": "No purchase order number detected.",
            "issues": ["Missing PO number."]
        }

    with get_db() as db:
        po = db.execute("""
            SELECT * FROM purchase_orders
            WHERE LOWER(po_number) = LOWER(?)
        """, (po_number,)).fetchone()

    if not po:
        return {
            "matched": False,
            "message": "Purchase order not found.",
            "issues": ["No matching purchase order exists."]
        }

    po = dict(po)
    issues = []

    if (po["vendor"] or "").strip().lower() != (
        result.get("vendor") or ""
    ).strip().lower():
        issues.append("Vendor does not match the purchase order.")

    invoice_total = money(result.get("total"))
    po_total = money(po.get("total"))

    if invoice_total and po_total:
        if abs(Decimal(invoice_total) - Decimal(po_total)) > Decimal("0.02"):
            issues.append("Invoice total differs from PO total.")

    po_items = parse_json(po.get("line_items"), [])
    invoice_items = result.get("line_items", [])

    if po_items:
        if len(po_items) != len(invoice_items):
            issues.append("Number of line items differs from PO.")

        for invoice_item in invoice_items:
            matched = next(
                (
                    item for item in po_items
                    if item.get("description", "").strip().lower()
                    == invoice_item.get("description", "").strip().lower()
                ),
                None
            )

            if not matched:
                issues.append(
                    "Item not found in PO: " + invoice_item["description"]
                )
                continue

            for field in ["quantity", "unit_price", "amount"]:
                try:
                    if Decimal(str(matched[field])) != Decimal(
                        str(invoice_item[field])
                    ):
                        issues.append(
                            f"{field} mismatch for "
                            f"{invoice_item['description']}."
                        )
                except (KeyError, InvalidOperation, TypeError):
                    issues.append(f"Could not compare {field}.")

    return {
        "matched": len(issues) == 0,
        "message": (
            "Purchase order matched."
            if not issues
            else "Purchase order requires review."
        ),
        "issues": issues
    }


# =========================================================
# RISK SCORING
# =========================================================

def calculate_risk(result, duplicate):
    score = 0
    reasons = []

    if duplicate:
        score += 50
        reasons.append("Possible duplicate invoice detected.")

    if result.get("amount_validation", {}).get("valid") is False:
        score += 30
        reasons.append("Subtotal, tax and total do not match.")

    if result.get("missing_fields"):
        score += 10
        reasons.append(
            "Missing information: " + ", ".join(result["missing_fields"])
        )

    if not result.get("po_number"):
        score += 10
        reasons.append("Purchase order number not detected.")

    score = min(score, 100)

    level = "High" if score >= 70 else "Medium" if score >= 30 else "Low"

    return {
        "score": score,
        "level": level,
        "reasons": reasons
    }


# =========================================================
# ANALYZE INVOICE
# =========================================================

@app.post("/api/invoices/analyze")
async def analyze_invoice(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF invoice."
        )

    data = await file.read()

    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 12 MB.")

    if not data.startswith(b"%PDF"):
        raise HTTPException(status_code=422, detail="Invalid PDF file.")

    file_hash = hashlib.sha256(data).hexdigest()
    pages = extract_pdf(data)
    full_text = "\n".join(page["text"] for page in pages)

    if not full_text.strip():
        raise HTTPException(
            status_code=422,
            detail="No selectable text found. OCR is not enabled yet."
        )

    result = extract(full_text)

    result["filename"] = file.filename
    result["file_hash"] = file_hash
    result["source_locations"] = locate_fields(result, pages)

    required_fields = [
        "vendor",
        "invoice_number",
        "invoice_date",
        "subtotal",
        "tax",
        "total"
    ]

    result["missing_fields"] = [
        field for field in required_fields if not result.get(field)
    ]

    result["amount_validation"] = validate_amounts(result)

    duplicate_info = detect_duplicate(file_hash, result)

    result["duplicate"] = duplicate_info["duplicate"]
    result["duplicate_reason"] = duplicate_info["reason"]
    result["duplicate_of_id"] = duplicate_info["duplicate_of_id"]

    result["po_matching"] = match_purchase_order(result)
    result["risk"] = calculate_risk(result, result["duplicate"])

    result["review_required"] = (
        bool(result["missing_fields"])
        or result["duplicate"]
        or result["amount_validation"]["valid"] is False
        or not result["po_matching"]["matched"]
        or result["risk"]["score"] >= 30
    )

    result["status"] = (
        "needs_review" if result["review_required"] else "extracted"
    )

    with get_db() as db:
        cursor = db.execute("""
            INSERT INTO invoices (
                filename, file_hash, vendor, invoice_number,
                invoice_date, due_date, po_number, subtotal,
                cgst, sgst, tax, total, line_items,
                duplicate, risk_score, risk_reasons,
                status, created_at, source_locations, duplicate_of_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            file.filename,
            file_hash,
            result.get("vendor"),
            result.get("invoice_number"),
            result.get("invoice_date"),
            result.get("due_date"),
            result.get("po_number"),
            result.get("subtotal"),
            result.get("cgst"),
            result.get("sgst"),
            result.get("tax"),
            result.get("total"),
            json.dumps(result.get("line_items", [])),
            int(result["duplicate"]),
            result["risk"]["score"],
            json.dumps(result["risk"]["reasons"]),
            result["status"],
            datetime.now().isoformat(),
            json.dumps(result["source_locations"]),
            result["duplicate_of_id"]
        ))

        invoice_id = cursor.lastrowid

    pdf_path = UPLOAD_DIR / f"{invoice_id}.pdf"
    pdf_path.write_bytes(data)

    with get_db() as db:
        db.execute(
            "UPDATE invoices SET file_path = ? WHERE id = ?",
            (str(pdf_path), invoice_id)
        )

    result["invoice_id"] = invoice_id

    add_audit(invoice_id, "Invoice uploaded and analyzed", {
        "filename": file.filename,
        "status": result["status"],
        "duplicate": result["duplicate"],
        "risk_score": result["risk"]["score"]
    })

    return result


# =========================================================
# INVOICE REGISTER
# =========================================================

def format_invoice(row):
    invoice = dict(row)
    invoice["line_items"] = parse_json(invoice.get("line_items"), [])
    invoice["risk_reasons"] = parse_json(invoice.get("risk_reasons"), [])
    invoice["source_locations"] = parse_json(
        invoice.get("source_locations"), {}
    )
    return invoice


@app.get("/api/invoices")
def list_invoices():
    with get_db() as db:
        rows = db.execute("""
            SELECT * FROM invoices ORDER BY id DESC
        """).fetchall()

    return {"invoices": [format_invoice(row) for row in rows]}


@app.get("/api/invoices/{invoice_id}")
def get_invoice(invoice_id: int):
    with get_db() as db:
        row = db.execute(
            "SELECT * FROM invoices WHERE id = ?",
            (invoice_id,)
        ).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    return format_invoice(row)


# =========================================================
# PDF SOURCE ENDPOINT
# =========================================================

@app.get("/api/invoices/{invoice_id}/source")
def get_invoice_source(invoice_id: int):
    with get_db() as db:
        row = db.execute(
            "SELECT file_path, filename FROM invoices WHERE id = ?",
            (invoice_id,)
        ).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    path = row["file_path"]

    if not path or not Path(path).exists():
        raise HTTPException(
            status_code=404,
            detail="Original PDF is not available for this invoice."
        )

    return FileResponse(
    path,
    media_type="application/pdf",
    headers={
        "Content-Disposition": "inline"
    }
)

@app.get("/api/invoices/{invoice_id}/source-info")
def get_source_info(invoice_id: int):
    with get_db() as db:
        row = db.execute("""
            SELECT source_locations
            FROM invoices
            WHERE id = ?
        """, (invoice_id,)).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    return {
        "source_locations": parse_json(row["source_locations"], {})
    }


# =========================================================
# FIELD VERIFICATION
# =========================================================

@app.post("/api/invoices/{invoice_id}/verify")
def verify_field(invoice_id: int, data: dict):
    field_name = data.get("field_name")
    verified_value = data.get("verified_value")
    correct = bool(data.get("correct"))

    allowed_fields = [
        "vendor",
        "invoice_number",
        "invoice_date",
        "due_date",
        "po_number",
        "subtotal",
        "cgst",
        "sgst",
        "tax",
        "total"
    ]

    if field_name not in allowed_fields:
        raise HTTPException(status_code=400, detail="Invalid field name.")

    with get_db() as db:
        row = db.execute(
            "SELECT * FROM invoices WHERE id = ?",
            (invoice_id,)
        ).fetchone()

        if not row:
            raise HTTPException(status_code=404, detail="Invoice not found.")

        extracted_value = row[field_name]
        final_value = extracted_value if correct else verified_value

        if not correct:
            if field_name in [
                "subtotal", "cgst", "sgst", "tax", "total"
            ]:
                final_value = money(final_value)

            db.execute(
                f"UPDATE invoices SET {field_name} = ? WHERE id = ?",
                (final_value, invoice_id)
            )

        db.execute("""
            INSERT INTO verifications (
                invoice_id, field_name, extracted_value,
                verified_value, correct, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
        """, (
            invoice_id,
            field_name,
            extracted_value,
            final_value,
            int(correct),
            datetime.now().isoformat()
        ))

    add_audit(invoice_id, "Field verified", {
        "field": field_name,
        "extracted_value": extracted_value,
        "verified_value": final_value,
        "correct": correct
    })

    return {
        "message": "Field verification saved.",
        "field_name": field_name,
        "correct": correct,
        "updated_value": final_value
    }


# =========================================================
# AUDIT TRAIL
# =========================================================

@app.get("/api/invoices/{invoice_id}/audit")
def get_audit(invoice_id: int):
    with get_db() as db:
        rows = db.execute("""
            SELECT * FROM audit_logs
            WHERE invoice_id = ?
            ORDER BY id DESC
        """, (invoice_id,)).fetchall()

    events = []

    for row in rows:
        event = dict(row)
        event["details"] = parse_json(event["details"], event["details"])
        events.append(event)

    return {"audit_trail": events}


# =========================================================
# ACCURACY METRICS
# =========================================================

@app.get("/api/accuracy")
def get_accuracy():
    with get_db() as db:
        row = db.execute("""
            SELECT
                COUNT(*) AS verified_fields,
                SUM(CASE WHEN correct = 0 THEN 1 ELSE 0 END)
                    AS incorrect_fields,
                SUM(CASE WHEN correct = 1 THEN 1 ELSE 0 END)
                    AS correct_fields
            FROM verifications
        """).fetchone()

    total = row["verified_fields"] or 0
    incorrect = row["incorrect_fields"] or 0
    correct = row["correct_fields"] or 0

    error_rate = (incorrect / total * 100) if total else 0
    accuracy_rate = (correct / total * 100) if total else 0

    return {
        "verified_fields": total,
        "incorrect_fields": incorrect,
        "correct_fields": correct,
        "error_rate": round(error_rate, 2),
        "accuracy_rate": round(accuracy_rate, 2)
    }


# =========================================================
# RISK ENDPOINT
# =========================================================

@app.get("/api/invoices/{invoice_id}/risk")
def get_invoice_risk(invoice_id: int):
    with get_db() as db:
        row = db.execute("""
            SELECT risk_score, risk_reasons
            FROM invoices WHERE id = ?
        """, (invoice_id,)).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    score = row["risk_score"] or 0

    return {
        "score": score,
        "level": "High" if score >= 70 else "Medium" if score >= 30 else "Low",
        "reasons": parse_json(row["risk_reasons"], [])
    }


# =========================================================
# HEALTH CHECK
# =========================================================

@app.get("/")
def root():
    return {"message": "InvoiceIQ API is running."}


@app.get("/health")
def health():
    return {"status": "healthy"}