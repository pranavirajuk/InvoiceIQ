# InvoiceIQ: AI-Powered Invoice Processing and Verification
### Built by Pranavi

## The problem, in my words

Accounts payable teams receive invoices from multiple vendors and need to check whether the information is accurate before processing them.

This involves extracting invoice details, checking totals and taxes, comparing invoices against purchase orders, identifying duplicate submissions, and maintaining records of corrections.

Doing these checks manually can be time-consuming and increases the possibility of data-entry errors and missed inconsistencies.

I understood the problem as more than just extracting text from a PDF. The system also needs to help a reviewer decide which information can be trusted, identify potential issues, and keep a record of what was checked.

My goal was to build a system that automates the initial analysis while keeping a human reviewer involved in the final verification process.

## Questions I asked (and the answers), and questions I'd still ask

### Questions I worked through

**1. What information does an accounts payable reviewer need from an invoice?**

The system needs to identify the vendor, invoice number, invoice date, due date, purchase order number, subtotal, tax amounts, grand total, and available line items.

**2. How can the system identify an incorrect invoice?**

I implemented financial validation to compare the subtotal and tax amounts against the stated grand total. I also added checks for duplicate invoices and missing information.

**3. How should duplicate invoices be handled?**

The system checks for matching invoice information and identical uploaded files. A potential duplicate is flagged and assigned additional risk rather than silently discarded.

**4. Should the system automatically approve invoices?**

No. I chose a human-in-the-loop workflow because incorrect extraction or validation decisions could affect financial processing. Reviewers can verify fields and save corrections.

**5. How can purchase order consistency be checked?**

The application maintains a purchase order register and checks whether an invoice's purchase order reference exists in the stored records.

### Questions I would still ask

- What invoice formats and vendor-specific layouts are most common in the actual accounts payable workflow?
- Are there additional tax rules or financial approval policies that need to be enforced?
- Should purchase order matching also compare quantities, unit prices, and individual line items?
- What access permissions and audit requirements apply to different employees?
- What level of extraction accuracy is required before the system can be used in a real financial environment?

These answers would help determine how the system should be adapted for a real organisation.

## Assumptions I made

- The initial users are accounts payable employees who review vendor invoices.
- Uploaded invoices are PDF documents.
- The initial version processes PDFs containing selectable text.
- Purchase order information is available in the application's purchase order register.
- Financial validation can initially be performed using deterministic rules.
- A duplicate invoice should be flagged for review rather than automatically rejected.
- Human verification is required before invoice information is considered reviewed.
- The application is a demonstration system, not a production payment platform.

I deliberately kept the first version focused on invoice extraction, validation, review, and traceability instead of attempting to build a complete accounts payable or payment system.

## What I built and how to run it

### What I built

InvoiceIQ is a web-based invoice processing and verification application.

**1. Invoice upload and extraction**
- Upload PDF invoices.
- Extract selectable text from the documents.
- Identify invoice details and available line items.
- Store extracted information for subsequent review.

**2. Financial validation**
- Check whether subtotal plus tax matches the stated invoice total.
- Identify financial inconsistencies.

**3. Duplicate detection**
- Detect identical uploaded files and matching invoice identity information.
- Flag potential duplicates for human review.

**4. Purchase order management**
- Maintain a purchase order register.
- Add and view purchase order records.
- Check invoice purchase order references against stored records.

**5. Risk assessment**
- Calculate a rule-based risk score.
- Consider duplicate invoices, financial mismatches, missing fields, and missing line items.
- Display risk levels to help prioritise review.

**6. Human verification**
- Review extracted invoice fields.
- Mark fields as correct.
- Enter and save corrected values.
- View the original PDF alongside the extracted information.

**7. Accuracy tracking and audit trail**
- Track verified and incorrect fields.
- Calculate accuracy and error-rate metrics.
- Record verification and correction activity.

### Technology stack

| Component | Technology |
|---|---|
| Frontend | React |
| Frontend tooling | Vite |
| Backend | Python, FastAPI |
| Database | SQLite |
| PDF processing | PyPDF |
| API communication | HTTP / REST |
| Icons | Lucide React |

### Architecture

```text
                 User
                  |
                  v
            React Frontend
                  |
             HTTP Requests
                  |
                  v
            FastAPI Backend
                  |
       +----------+-----------+
       |          |           |
       v          v           v
   PDF Text   Validation   Duplicate &
  Extraction    Rules       PO Checks
       |          |           |
       +----------+-----------+
                  |
                  v
             SQLite Database
                  |
       +----------+-----------+
       |          |           |
       v          v           v
    Invoices  Verification   Audit Logs
                  |
                  v
             Review Dashboard
```

### Project structure

```text
InvoiceIQ/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   └── main.py
│   ├── requirements.txt
│   └── start.sh
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── style.css
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   └── start.sh
│
├── .gitignore
└── README.md
```

### Installation and setup

**Prerequisites**
- Python 3
- Node.js and npm
- Git

**1. Clone the repository**

```bash
git clone https://github.com/pranavirajuk/InvoiceIQ.git
cd InvoiceIQ
```

**2. Start the backend**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Backend URL: `http://127.0.0.1:8000`

API documentation: `http://127.0.0.1:8000/docs`

**3. Start the frontend**

Open a second terminal:

```bash
cd InvoiceIQ/frontend
npm install
npm run dev
```

Frontend URL: `http://127.0.0.1:5173`

Keep both servers running and open the frontend URL in your browser.

## How I checked it works

I tested the application using sample PDF invoices and checked the results through the frontend and backend.

### 1. Invoice extraction

Uploaded a sample invoice and checked whether the system extracted the vendor, invoice number, purchase order reference, subtotal, taxes, grand total, and line items.

The sample invoice contained:

| Field | Extracted value |
|---|---:|
| Vendor | NORTHSTAR OFFICE SUPPLIES |
| Invoice number | NS-2026-1048 |
| Purchase order | PO-CC-7712 |
| Subtotal | ₹50,300 |
| CGST | ₹4,527 |
| SGST | ₹4,527 |
| Total | ₹59,354 |

The extracted financial values were consistent:

₹50,300 + ₹4,527 + ₹4,527 = ₹59,354.

### 2. Duplicate detection

Uploaded the same invoice again.

**Observed result:** The system detected a duplicate and identified the previously stored invoice. The duplicate contributed 50 points to the risk score.

### 3. Purchase order matching

Tested an invoice containing the existing purchase order reference `PO-CC-7712`.

Then tested another invoice containing `PO-CC-9999`, which was not present in the purchase order register.

**Observed result:** The first reference matched the stored purchase order, while the second was displayed as a purchase order not found warning.

### 4. Human verification and corrections

Tested the correction workflow by changing the extracted vendor name to:

`NORTHSTAR OFFICE SUPPLIES LTD`

Saved the correction and checked the invoice register.

**Observed result:** The corrected vendor information appeared in the invoice register.

### 5. Accuracy tracking

Tested the verification metrics by marking fields as correct and incorrect.

**Observed result:** The dashboard updated the verified-field count and error-rate metrics based on the recorded verification activity.

### 6. PDF preview and audit activity

Opened an invoice from the application and checked the original PDF preview. Also checked that verification activity was recorded in the audit trail.

**Observed result:** The original PDF could be viewed within the application, and audit activity was available for review.

These tests demonstrate the implemented workflows. They do not establish production-level extraction accuracy or guarantee detection of every possible fraudulent invoice.

## How I used AI tools

I used AI assistance during development as a supporting tool for problem-solving and implementation.

AI tools helped me:

- Explore approaches for structuring the invoice processing workflow.
- Understand and troubleshoot Python, FastAPI, React, and SQL-related issues.
- Refine parts of the frontend and backend implementation.
- Identify possible validation and duplicate-detection scenarios.
- Review implementation decisions and improve the project documentation.

I used the tools iteratively: I reviewed suggested code, integrated changes, ran the application, tested different invoice scenarios, and corrected issues when the observed behaviour did not match expectations.

The implementation was not treated as correct simply because an AI tool suggested it. I checked important workflows using sample invoices and actual application behaviour.

## What I'd do next with more time

If I had additional development time, I would prioritise:

**1. OCR support**

Add OCR so that scanned invoices and image-based PDFs can also be processed.

**2. Improved extraction accuracy**

Support different invoice layouts and improve extraction reliability across vendors.

**3. Advanced purchase order matching**

Compare invoice line items, quantities, unit prices, and totals against purchase orders rather than checking only the purchase order reference.

**4. Stronger anomaly detection**

Introduce more advanced checks for unusual invoice amounts, vendor inconsistencies, and suspicious patterns.

**5. Security and access control**

Add authentication, role-based permissions, and stronger protection for financial documents.

**6. Production-ready storage**

Move from the local SQLite demonstration setup to a production database and secure document storage.

**7. More comprehensive testing**

Build an evaluation dataset and measure extraction accuracy, duplicate-detection performance, and validation reliability across different invoice formats.

## Demo

**Repository:** https://github.com/pranavirajuk/InvoiceIQ


