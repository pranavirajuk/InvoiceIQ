# InvoiceIQ — Fresh Starter

This is a clean starter. It does not change or delete your existing projects.

## Start backend
Open Terminal and run (adjust the folder path if you moved it):
```bash
cd ~/Downloads/InvoiceIQ_Fresh/backend
chmod +x start.sh
./start.sh
```
Keep that Terminal open.

## Start frontend
Open a second Terminal:
```bash
cd ~/Downloads/InvoiceIQ_Fresh/frontend
chmod +x start.sh
./start.sh
```
Open http://localhost:5173

If you saved the folder somewhere other than Downloads, change the `cd` path accordingly. Requires Python 3.10+ and Node.js/npm. The backend extracts text from text-based PDFs; scanned PDFs need OCR. It flags missing fields and duplicate uploads for human review. It never approves or pays invoices.
