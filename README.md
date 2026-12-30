# InvoiceIQ — AI-Powered Invoice Processing & Verification

InvoiceIQ is an invoice intelligence and verification platform designed for accounts payable teams, with a focus on improving the accuracy, transparency, and efficiency of invoice processing.

The application extracts information from PDF invoices, validates financial details, identifies potential duplicates, checks invoices against purchase orders, and assigns rule-based risk scores. It also provides a human-in-the-loop verification workflow so that users can review extracted information, correct errors, and maintain an audit trail of verification activity.

## Table of Contents

- [Overview](#overview)
- [Problem Statement](#problem-statement)
- [Key Features](#key-features)
- [Application Workflow](#application-workflow)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Installation and Setup](#installation-and-setup)
- [Using the Application](#using-the-application)
- [Validation and Risk Assessment](#validation-and-risk-assessment)
- [Current Limitations](#current-limitations)
- [Future Enhancements](#future-enhancements)

## Overview

Accounts payable teams handle large numbers of invoices from different vendors. Manually reviewing each invoice can be time-consuming and may lead to data-entry errors, duplicate payments, incorrect totals, and delays in processing.

InvoiceIQ addresses these challenges by combining PDF text extraction, structured data processing, validation rules, duplicate detection, purchase order matching, and manual verification in one interface.

The application is built around a human-review model: extracted information and risk indicators support the reviewer, while final verification remains under human control.

## Problem Statement

Traditional invoice processing often involves:

- Manually entering invoice and vendor information.
- Checking invoice totals and tax calculations.
- Comparing invoices with purchase orders.
- Identifying duplicate submissions.
- Tracking corrections and verification activity.
- Maintaining records for accountability and auditing.

These tasks can become difficult to manage as invoice volume increases.

**Objective:** Build a centralized system that automates initial invoice analysis, highlights potential inconsistencies, and supports reliable human verification before further processing.

## Key Features

### 1. PDF Invoice Upload and Data Extraction

- Upload PDF invoices through the web interface.
- Extract selectable text from PDF documents.
- Identify important invoice fields, including:
  - Vendor name
  - Invoice number
  - Invoice date
  - Due date
  - Purchase order number
  - Subtotal
  - Tax amounts
  - Grand total
- Extract available invoice line items.
- Store processed invoice information for later review.

### 2. Financial Validation

InvoiceIQ checks whether the extracted financial information is internally consistent.

- Compares subtotal and tax amounts against the invoice total.
- Identifies mismatches between calculated and stated totals.
- Displays validation results to support manual review.

### 3. Duplicate Invoice Detection

The system checks for potential duplicate invoices using file and invoice-identification information.

- Detects previously submitted identical files.
- Checks for matching invoice identity details.
- Identifies the previously stored invoice when a duplicate is detected.
- Assigns additional risk to duplicate submissions.

### 4. Purchase Order Matching

InvoiceIQ includes a purchase order register.

- View stored purchase orders.
- Add purchase order information through the application.
- Compare an invoice's purchase order reference against stored records.
- Identify purchase order references that cannot be matched.

### 5. Rule-Based Risk Assessment

The system calculates a risk score based on detected invoice issues.

Potential risk factors include:

- Duplicate invoice detection.
- Financial validation failures.
- Missing required invoice information.
- Missing or unextractable line items.

Invoices are assigned a risk level to help reviewers prioritize their attention.

Risk assessment is rule-based and is intended to support human decision-making, not replace it.

### 6. Human-in-the-Loop Verification

Reviewers can inspect extracted invoice fields and verify their correctness.

- Mark extracted fields as correct.
- Enter corrected values when information is inaccurate.
- Save corrections to the system.
- Review the invoice's original PDF alongside its extracted information.

No automatic invoice approval or payment is performed.

### 7. Accuracy Tracking

The application tracks verification activity and provides accuracy-related metrics, including:

- Number of verified fields.
- Correctly verified fields.
- Incorrect fields.
- Error rate.
- Calculated accuracy rate.

These metrics help demonstrate the quality of extracted information based on human verification.

### 8. Audit Trail

Verification activity is recorded to support traceability.

The audit trail helps reviewers understand which invoice fields were reviewed and what corrections were made.

### 9. Invoice Dashboard and Register

The frontend provides a centralized interface for:

- Viewing invoice processing information.
- Reviewing extracted invoice details.
- Accessing previously processed invoices.
- Managing purchase orders.
- Monitoring verification accuracy.
- Reviewing risk indicators and audit activity.

## Application Workflow

1. **Upload:** The user selects and uploads a PDF invoice.
2. **Extract:** The backend extracts selectable text from the PDF.
3. **Structure:** Invoice fields and available line items are identified.
4. **Validate:** Financial values are checked for consistency.
5. **Detect:** The system checks for duplicate invoices and purchase order references.
6. **Assess:** A rule-based risk score is calculated.
7. **Review:** The user examines the extracted fields and original PDF.
8. **Verify:** The user confirms correct fields or submits corrections.
9. **Track:** Verification metrics and audit records are updated.

## System Architecture

InvoiceIQ uses a frontend-backend architecture.

### Frontend

The React application provides the user interface for invoice upload, invoice review, purchase order management, and accuracy monitoring.

It communicates with the backend through HTTP API requests.

### Backend

The FastAPI backend handles:

- PDF upload and text extraction.
- Invoice information extraction.
- Financial validation.
- Duplicate detection.
- Purchase order matching.
- Risk scoring.
- Field verification and correction.
- Accuracy calculations.
- Audit logging.

### Database

SQLite is used to store application information, including invoice records, purchase orders, verification records, and audit logs.

### Architecture Overview

```text
             USER
               |
               v
       REACT FRONTEND
               |
        HTTP API Requests
               |
               v
        FASTAPI BACKEND
               |
       +-------+--------+
       |       |        |
       v       v        v
     PDF    Validation  Risk &
   Extraction  Rules   Duplicate
       |       |        Detection
       +-------+--------+
               |
               v
        SQLITE DATABASE
               |
       +-------+--------+
       |       |        |
       v       v        v
    Invoices  Purchase  Verification
              Orders    & Audit Logs
               |
               v
        REVIEW DASHBOARD
```

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Frontend tooling | Vite |
| Backend | Python, FastAPI |
| API communication | HTTP / REST |
| Database | SQLite |
| PDF processing | PyPDF |
| Interface icons | Lucide React |
| Styling | CSS |

## Project Structure

```text
InvoiceIQ/
│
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

## Installation and Setup

### Prerequisites

Make sure the following are installed:

- Python 3
- Node.js and npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/pranavirajuk/InvoiceIQ.git
cd InvoiceIQ
```

### 2. Set Up the Backend

Navigate to the backend directory:

```bash
cd backend
```

Create a virtual environment:

```bash
python3 -m venv .venv
```

Activate it on macOS/Linux:

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the FastAPI server:

```bash
uvicorn app.main:app --reload
```

The backend will be available at:

`http://127.0.0.1:8000`

Interactive API documentation:

`http://127.0.0.1:8000/docs`

### 3. Set Up the Frontend

Open a second terminal window and navigate to the frontend directory:

```bash
cd InvoiceIQ/frontend
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

The frontend will be available at:

`http://127.0.0.1:5173`

### 4. Run the Application

Keep both backend and frontend servers running.

Open `http://127.0.0.1:5173` in your browser to access InvoiceIQ.

## Using the Application

1. Open the InvoiceIQ dashboard.
2. Upload a PDF invoice.
3. Wait for invoice analysis to complete.
4. Review the extracted invoice information.
5. Check financial validation and risk indicators.
6. Compare the invoice against the purchase order register.
7. Verify extracted fields or enter corrections.
8. Review the invoice register and audit information.
9. Use the accuracy dashboard to monitor verification results.

## Validation and Risk Assessment

InvoiceIQ uses deterministic validation and risk rules.

The risk assessment considers duplicate detection, financial inconsistencies, missing information, and unavailable line items.

The risk score is capped at 100.

| Risk factor | Risk contribution |
|---|---:|
| Duplicate detected | +50 |
| Financial total mismatch | +30 |
| Missing required fields | +10 per field, capped at +30 |
| No line items extracted | +10 |

The final score is capped at 100. The backend assigns risk levels based on the resulting score.

The purpose of these checks is to identify invoices that may require additional attention.

## Current Limitations

- PDF extraction currently relies on selectable text. Scanned image-only invoices are not supported because OCR has not yet been implemented.
- Invoice field extraction depends on the text and layout of the uploaded document.
- Risk assessment uses predefined rules rather than a trained fraud-detection model.
- Purchase order matching depends on purchase order information available in the application's database.
- Human review is required; the application does not automatically approve invoices or initiate payments.
- The application is currently configured as a local demonstration using SQLite.

## Future Enhancements

Potential improvements include:

- OCR support for scanned invoices.
- More robust extraction for invoices with different layouts.
- AI-assisted invoice classification and anomaly detection.
- Advanced vendor validation.
- More comprehensive purchase order and line-item matching.
- Role-based access control for accounts payable teams.
- Exportable reports and analytics.
- Production database integration and secure cloud deployment.
- Automated notifications for invoices requiring review.

## Project Goal

InvoiceIQ demonstrates how document processing, validation rules, risk indicators, and human verification can work together to improve invoice review workflows.

The goal is not simply to extract invoice information, but to make the review process more structured, transparent, and accountable.

---

**Repository:** [https://github.com/pranavirajuk/InvoiceIQ](https://github.com/pranavirajuk/InvoiceIQ)
