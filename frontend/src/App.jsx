import React, { useEffect, useState } from "react";
import {
  FileUp, FileText, LayoutDashboard, Files, ShieldCheck,
  Settings, Search, Bell, CheckCircle2, AlertTriangle,
  Clock3, ArrowUpRight, ShieldAlert, ClipboardCheck,
  History, RefreshCw, Database, Eye, BookOpen, Building2
} from "lucide-react";

const API = "http://127.0.0.1:8000";

const fields = [
  ["Vendor", "vendor"],
  ["Invoice number", "invoice_number"],
  ["Invoice date", "invoice_date"],
  ["Due date", "due_date"],
  ["PO number", "po_number"],
  ["Subtotal", "subtotal"],
  ["CGST", "cgst"],
  ["SGST", "sgst"],
  ["Total tax", "tax"],
  ["Grand total", "total"]
];

const money = value =>
  value === null || value === undefined || value === ""
    ? "—"
    : `₹${Number(value).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`;

export default function App() {
  const [page, setPage] = useState("dashboard");
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState({});
  const [verified, setVerified] = useState({});
  const [accuracy, setAccuracy] = useState(null);
  const [audit, setAudit] = useState([]);
  const [savingField, setSavingField] = useState("");
  const [notice, setNotice] = useState("");
  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [registerError, setRegisterError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [poLoading, setPoLoading] = useState(false);
  const [poError, setPoError] = useState("");
  const [poForm, setPoForm] = useState({
    po_number: "",
    vendor: "",
    total: ""
  });

  const invoiceId = result?.invoice_id ?? result?.id;
  const risk = result?.risk;
  const lineItems = result?.line_items || [];

  const riskColor =
    risk?.level === "High"
      ? "#a34538"
      : risk?.level === "Medium"
      ? "#986b16"
      : "#397b59";

  async function loadAccuracy() {
    try {
      const response = await fetch(`${API}/api/accuracy`);
      if (response.ok) setAccuracy(await response.json());
    } catch (err) {
      console.error(err);
    }
  }

  async function loadReviewData(id) {
    if (!id) return;

    try {
      const [a, h] = await Promise.all([
        fetch(`${API}/api/accuracy`),
        fetch(`${API}/api/invoices/${id}/audit`)
      ]);

      if (a.ok) setAccuracy(await a.json());

      if (h.ok) {
        const data = await h.json();
        setAudit(data.audit_trail || data.events || []);
      }
    } catch (err) {
      console.error("Could not load review data:", err);
    }
  }

  async function loadInvoices() {
    setLoadingInvoices(true);
    setRegisterError("");

    try {
      const response = await fetch(`${API}/api/invoices`);

      if (!response.ok) {
        throw new Error("Could not load the invoice register.");
      }

      const data = await response.json();

      setInvoices(
        Array.isArray(data) ? data : data.invoices || []
      );
    } catch (err) {
      setRegisterError(err.message);
    } finally {
      setLoadingInvoices(false);
    }
  }

  async function loadPurchaseOrders() {
    setPoLoading(true);
    setPoError("");

    try {
      const response = await fetch(`${API}/api/purchase-orders`);

      if (!response.ok) {
        throw new Error("Could not load purchase orders.");
      }

      const data = await response.json();
      setPurchaseOrders(data.purchase_orders || []);
    } catch (err) {
      setPoError(err.message);
    } finally {
      setPoLoading(false);
    }
  }

  function navigate(destination) {
    setPage(destination);

    if (destination === "register") loadInvoices();
    if (destination === "accuracy") loadAccuracy();

    if (destination === "purchase-orders") {
      loadPurchaseOrders();
    }
  }

  function makeDrafts(invoice) {
    const next = {};

    fields.forEach(([, key]) => {
      next[key] = invoice[key] ?? "";
    });

    setDrafts(next);
  }

  async function openInvoice(id) {
    try {
      const response = await fetch(`${API}/api/invoices/${id}`);

      if (!response.ok) {
        throw new Error("Could not open this invoice.");
      }

      const data = await response.json();
      const invoice = data.invoice || data;

      setResult(invoice);
      makeDrafts(invoice);
      setVerified({});
      setNotice("");
      setError("");

      await loadReviewData(invoice.invoice_id ?? invoice.id ?? id);

      setPage("dashboard");
    } catch (err) {
      setRegisterError(err.message);
    }
  }

  async function analyze() {
    if (!file) return;

    setBusy(true);
    setError("");
    setNotice("");
    setResult(null);
    setVerified({});
    setAudit([]);

    const fd = new FormData();
    fd.append("file", file);

    try {
      const response = await fetch(`${API}/api/invoices/analyze`, {
        method: "POST",
        body: fd
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Invoice analysis failed.");
      }

      setResult(data);
      makeDrafts(data);

      await loadReviewData(data.invoice_id ?? data.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyField(key, isCorrect) {
    if (!invoiceId) {
      setNotice("Invoice ID is missing. Please upload the invoice again.");
      return;
    }

    const original = result[key] ?? "";
    const corrected = drafts[key] ?? "";

    if (!isCorrect && !String(corrected).trim()) {
      setNotice("Please enter the corrected value first.");
      return;
    }

    setSavingField(key);
    setNotice("");

    try {
      const response = await fetch(
        `${API}/api/invoices/${invoiceId}/verify`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            field_name: key,
            verified_value: String(
              isCorrect ? original : corrected
            ),
            correct: isCorrect
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Verification failed.");
      }

      const updated =
        data.updated_value ?? (isCorrect ? original : corrected);

      if (!isCorrect) {
        setResult(prev => ({
          ...prev,
          [key]: updated
        }));

        setDrafts(prev => ({
          ...prev,
          [key]: updated
        }));
      }

      setVerified(prev => ({
        ...prev,
        [key]: true
      }));

      setNotice(`${key.replaceAll("_", " ")} verification recorded.`);

      await loadReviewData(invoiceId);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setSavingField("");
    }
  }

  async function createPurchaseOrder(event) {
    event.preventDefault();
    setPoError("");

    try {
      const response = await fetch(`${API}/api/purchase-orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...poForm,
          line_items: []
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Could not save purchase order."
        );
      }

      setPoForm({
        po_number: "",
        vendor: "",
        total: ""
      });

      setNotice("Purchase order saved.");

      await loadPurchaseOrders();
    } catch (err) {
      setPoError(err.message);
    }
  }

  useEffect(() => {
    loadAccuracy();
  }, []);

  const verifiedCount = accuracy?.verified_fields ?? 0;
  const incorrectCount = accuracy?.incorrect_fields ?? 0;
  const errorRate = accuracy?.error_rate;
  const accuracyRate = accuracy?.accuracy_rate;

  const filteredInvoices = invoices.filter(invoice => {
    const term = searchTerm.toLowerCase();

    return [
      invoice.vendor,
      invoice.invoice_number,
      invoice.id
    ].some(value =>
      String(value ?? "").toLowerCase().includes(term)
    );
  });

  function Sidebar() {
    const links = [
      ["dashboard", "Dashboard", LayoutDashboard],
      ["register", "Invoice register", Files],
      ["purchase-orders", "Purchase orders", Database],
      ["accuracy", "Accuracy guide", ShieldCheck],
      ["settings", "Settings", Settings]
    ];

    return (
      <aside>
        <div className="brand">
          <i>i</i>Invoice<span>IQ</span>
        </div>

        <small>WORKSPACE</small>

        <nav>
          {links.map(([id, label, Icon]) => (
            <a
              key={id}
              href="#"
              className={page === id ? "active" : ""}
              onClick={e => {
                e.preventDefault();
                navigate(id);
              }}
            >
              <Icon />
              {label}
            </a>
          ))}
        </nav>

        <div className="profile">
          <b>AC</b>
          <div>
            Accounts team
            <small>City Council Workspace</small>
          </div>
        </div>
      </aside>
    );
  }

  function Header({ title, subtitle }) {
    return (
      <header>
        <div>
          <label>ACCOUNTS PAYABLE</label>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>

        <div className="tools">
          <Search />
          <Bell />
          <b>AC</b>
        </div>
      </header>
    );
  }

  function AccuracyCards() {
    return (
      <section className="stats">
        <article>
          <small>Verified fields</small>
          <strong>{verifiedCount}</strong>
          <small>Manually checked</small>
        </article>

        <article>
          <small>Incorrect fields</small>
          <strong>{incorrectCount}</strong>
          <small>Corrections identified</small>
        </article>

        <article>
          <small>Error rate</small>
          <strong>
            {errorRate === undefined ? "—" : `${errorRate}%`}
          </strong>
          <small>Incorrect / verified</small>
        </article>

        <article>
          <small>Accuracy rate</small>
          <strong>
            {accuracyRate === undefined ? "—" : `${accuracyRate}%`}
          </strong>
          <small>Correct / verified</small>
        </article>
      </section>
    );
  }

  function DashboardPage() {
    return (
      <>
        <Header
          title="Dashboard"
          subtitle="Review and verify supplier invoices in one place."
        />

        <section className="stats">
          {[
            [
              "Invoices processed",
              result ? "1" : "—",
              "Current session"
            ],
            [
              "Awaiting review",
              result
                ? String(fields.length - Object.keys(verified).length)
                : "—",
              "Fields not yet verified"
            ],
            [
              "Duplicate detected",
              result?.duplicate ? "1" : "—",
              "Matching uploads"
            ],
            [
              "Extraction status",
              result ? "Ready" : "—",
              "PDF text extraction"
            ]
          ].map((item, i) => (
            <article key={i}>
              <small>{item[0]}</small>
              <strong>{item[1]}</strong>
              <small>{item[2]}</small>
            </article>
          ))}
        </section>

        <div className="section">
          <div>
            <h2>Invoice review</h2>
            <p>
              Upload a PDF to extract key details and check for issues.
            </p>
          </div>

          <em>● Human review enabled</em>
        </div>

        <section className="grid">
          <article className="panel">
            <div className="panelhead">
              <div>
                <h3>Original invoice</h3>
                <p>Source document</p>
              </div>
              <FileText />
            </div>

            <label className="drop">
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={e => {
                  setFile(e.target.files?.[0] || null);
                  setResult(null);
                  setError("");
                  setNotice("");
                  setVerified({});
                  setAudit([]);
                }}
              />

              <FileUp />

              <b>
                {file ? file.name : "Drop your invoice here"}
              </b>

              <span>
                {file
                  ? "PDF selected"
                  : "or click to browse your files"}
              </span>

              <small>PDF only · Maximum 12 MB</small>
            </label>

            <button
              disabled={!file || busy}
              onClick={analyze}
            >
              {busy ? "Analyzing…" : "Analyze invoice"}
              <ArrowUpRight />
            </button>

            {error && (
              <p className="error">
                <AlertTriangle /> {error}
              </p>
            )}

            {notice && (
              <p className="success">
                <CheckCircle2 /> {notice}
              </p>
            )}

            {result && (
              <p className="success">
                <CheckCircle2 /> Document text extracted.
              </p>
            )}

            {result?.invoice_id && (
              <div style={{ marginTop: 16 }}>
                <h3 style={{ marginBottom: 10 }}>
                  Original PDF preview
                </h3>

                <iframe
                  title="Original invoice PDF"
                  src={`${API}/api/invoices/${result.invoice_id}/source#page=1`}
                  width="100%"
                  height="480"
                  style={{
                    border: "1px solid #e5e9e3",
                    borderRadius: 8,
                    background: "#fff"
                  }}
                />

                <p className="privacy">
                  Use the PDF viewer controls to navigate pages.
                  Field-level text is shown alongside the source document.
                </p>
              </div>
            )}

            <p className="privacy">
              <ShieldCheck />
              Documents are processed by this local demo API.
            </p>
          </article>

          <article className="panel">
            <div className="panelhead">
              <div>
                <h3>Extracted information</h3>
                <p>
                  Edit values and verify them against the original invoice
                </p>
              </div>

              <em className={result?.review_required ? "warning" : ""}>
                {result
                  ? result.review_required
                    ? "Needs review"
                    : "Extracted"
                  : "Awaiting upload"}
              </em>
            </div>

            {!result ? (
              <div className="empty">
                <FileText />
                <b>Your extracted fields will appear here</b>
                <span>Upload an invoice to get started.</span>
              </div>
            ) : (
              <>
                <div className="fields">
                  {fields.map(([label, key]) => {
                    const missing =
                      result[key] === null ||
                      result[key] === undefined ||
                      result[key] === "";

                    return (
                      <div
                        key={key}
                        style={{
                          gridTemplateColumns: "0.8fr 1.2fr auto",
                          gap: 8
                        }}
                      >
                        <span>{label}</span>

                        <input
                          value={drafts[key] ?? ""}
                          onChange={e =>
                            setDrafts(prev => ({
                              ...prev,
                              [key]: e.target.value
                            }))
                          }
                          aria-label={`Edit ${label}`}
                          style={{
                            minWidth: 0,
                            width: "100%",
                            border: "1px solid #e8ece5",
                            borderRadius: 5,
                            padding: 7,
                            fontSize: 11,
                            color: "#29312b",
                            background: "#fafbf9"
                          }}
                        />

                        {verified[key] ? (
                          <small style={{ color: "#397b59" }}>
                            <CheckCircle2 size={13} /> Verified
                          </small>
                        ) : (
                          <small
                            style={{
                              color: missing ? "#986b16" : "#899288"
                            }}
                          >
                            {missing ? "Review" : "Pending"}
                          </small>
                        )}

                        {!verified[key] && (
                          <div
                            style={{
                              gridColumn: "2 / 4",
                              display: "flex",
                              gap: 7,
                              marginBottom: 5
                            }}
                          >
                            <button
                              disabled={savingField === key}
                              onClick={() => verifyField(key, true)}
                              style={{
                                width: "auto",
                                margin: 0,
                                padding: "6px 10px",
                                background: "#edf4ed",
                                color: "#397252",
                                fontSize: 10
                              }}
                            >
                              Correct
                            </button>

                            <button
                              disabled={savingField === key}
                              onClick={() => verifyField(key, false)}
                              style={{
                                width: "auto",
                                margin: 0,
                                padding: "6px 10px",
                                background: "#fff0ed",
                                color: "#a34538",
                                fontSize: 10
                              }}
                            >
                              Save correction
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {result.duplicate && (
                  <div className="notice">
                    <AlertTriangle />
                    <div>
                      <b>Possible duplicate invoice</b>
                      <p>
                        {result.duplicate_reason ||
                          "A matching invoice was found."}
                        {result.duplicate_of_id
                          ? ` Existing invoice ID: ${result.duplicate_of_id}.`
                          : ""}
                      </p>
                    </div>
                  </div>
                )}

                <div className="notice">
                  <AlertTriangle />
                  <div>
                    <b>
                      {result.amount_validation?.message ||
                        "Verify invoice values"}
                    </b>
                    <p>
                      {result.missing_fields?.length
                        ? "Missing: " +
                          result.missing_fields.join(", ")
                        : "Compare every field with the source invoice."}
                    </p>
                  </div>
                </div>

                <div className="notice" style={{ marginTop: 12 }}>
                  <Database />
                  <div>
                    <b>Purchase order matching</b>
                    <p>
                      {result.po_matching?.message ||
                        "PO matching information unavailable."}
                    </p>

                    {result.po_matching?.issues?.map((issue, i) => (
                      <p key={i}>• {issue}</p>
                    ))}
                  </div>
                </div>

                <p className="privacy">
                  <Clock3 />
                  Human verification is required. No invoice is approved
                  or paid automatically.
                </p>
              </>
            )}
          </article>
        </section>

        {result && (
          <>
            <section className="panel" style={{ marginTop: 20 }}>
              <div className="panelhead">
                <div>
                  <h3>Invoice risk assessment</h3>
                  <p>
                    Rule-based checks identify invoices requiring attention
                  </p>
                </div>
                <ShieldAlert style={{ color: riskColor }} />
              </div>

              {risk ? (
                <>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 20,
                      marginBottom: 20
                    }}
                  >
                    <strong
                      style={{
                        fontSize: 38,
                        fontFamily: "Manrope",
                        color: riskColor
                      }}
                    >
                      {risk.score}/100
                    </strong>

                    <span
                      style={{
                        background: riskColor + "18",
                        color: riskColor,
                        borderRadius: 30,
                        padding: "8px 13px",
                        fontSize: 12,
                        fontWeight: 700
                      }}
                    >
                      {risk.level} risk
                    </span>
                  </div>

                  <div
                    style={{
                      height: 8,
                      borderRadius: 10,
                      background: "#edf0eb",
                      overflow: "hidden",
                      marginBottom: 20
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${risk.score}%`,
                        background: riskColor
                      }}
                    />
                  </div>

                  <h3 style={{ fontSize: 12, marginBottom: 12 }}>
                    Risk explanations
                  </h3>

                  {risk.reasons?.length ? (
                    risk.reasons.map((reason, i) => (
                      <div
                        key={i}
                        style={{
                          display: "flex",
                          gap: 9,
                          padding: "10px 0",
                          borderTop: "1px solid #f0f2ef",
                          fontSize: 11,
                          color: "#59645a"
                        }}
                      >
                        <AlertTriangle
                          size={15}
                          style={{ color: riskColor }}
                        />
                        {reason}
                      </div>
                    ))
                  ) : (
                    <p className="privacy">
                      No risk indicators detected by the configured checks.
                    </p>
                  )}

                  <p className="privacy">
                    Rule-based risk score, not a prediction of fraud.
                    Human review is required.
                  </p>
                </>
              ) : (
                <p className="privacy">
                  Risk assessment unavailable.
                </p>
              )}
            </section>

            <section className="panel" style={{ marginTop: 20 }}>
              <div className="panelhead">
                <div>
                  <h3>Invoice line items</h3>
                  <p>Extracted products and service details</p>
                </div>
                <FileText />
              </div>

              {lineItems.length ? (
                <div style={{ overflowX: "auto" }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      textAlign: "left"
                    }}
                  >
                    <thead>
                      <tr>
                        {[
                          "Description",
                          "Quantity",
                          "Unit price",
                          "Amount"
                        ].map(h => (
                          <th
                            key={h}
                            style={{
                              padding: 12,
                              borderBottom: "1px solid #e5e7e2",
                              fontSize: 12
                            }}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {lineItems.map((item, i) => (
                        <tr key={i}>
                          {[
                            item.description,
                            item.quantity,
                            money(item.unit_price),
                            money(item.amount)
                          ].map((value, j) => (
                            <td
                              key={j}
                              style={{
                                padding: 12,
                                borderBottom: "1px solid #f0f2ef",
                                fontSize: 12
                              }}
                            >
                              {value ?? "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty">
                  <FileText />
                  <b>No line items extracted</b>
                </div>
              )}
            </section>

            <section className="panel" style={{ marginTop: 20 }}>
              <div className="panelhead">
                <div>
                  <h3>Accuracy and verification</h3>
                  <p>Calculated from manually verified fields only</p>
                </div>
                <ClipboardCheck />
              </div>

              {accuracy ? (
                <>
                  <AccuracyCards />
                  <p className="privacy">
                    Statistics are based on manually verified fields.
                  </p>
                </>
              ) : (
                <p className="privacy">
                  Loading verification statistics…
                </p>
              )}

              <button
                style={{ width: "auto" }}
                onClick={() => loadReviewData(invoiceId)}
              >
                <RefreshCw size={14} /> Refresh statistics
              </button>
            </section>

            <section className="panel" style={{ marginTop: 20 }}>
              <div className="panelhead">
                <div>
                  <h3>Audit trail</h3>
                  <p>Recorded actions for this invoice</p>
                </div>
                <History />
              </div>

              {audit.length ? (
                audit.map((event, index) => (
                  <div
                    key={event.id ?? index}
                    style={{
                      padding: "12px 0",
                      borderTop: "1px solid #f0f2ef",
                      fontSize: 11
                    }}
                  >
                    <b>
                      {String(
                        event.action ||
                        event.event_type ||
                        "Invoice activity"
                      ).replaceAll("_", " ")}
                    </b>

                    <p
                      style={{
                        color: "#899288",
                        marginTop: 5
                      }}
                    >
                      {event.created_at
                        ? new Date(event.created_at).toLocaleString()
                        : event.timestamp
                        ? new Date(event.timestamp).toLocaleString()
                        : "Timestamp unavailable"}
                    </p>

                    {event.details && (
                      <p
                        style={{
                          color: "#59645a",
                          marginTop: 4
                        }}
                      >
                        {typeof event.details === "string"
                          ? event.details
                          : event.details.field
                          ? `Field: ${event.details.field} · ${
                              event.details.correct
                                ? "Verified"
                                : "Correction recorded"
                            }`
                          : JSON.stringify(event.details)}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <p className="privacy">
                  No audit events available yet.
                </p>
              )}
            </section>
          </>
        )}
      </>
    );
  }

  function RegisterPage() {
    return (
      <>
        <Header
          title="Invoice register"
          subtitle="View invoices previously uploaded and processed."
        />

        <section className="panel">
          <div className="panelhead">
            <div>
              <h3>Processed invoices</h3>
              <p>
                Invoice records stored in the InvoiceIQ database.
              </p>
            </div>
            <Database />
          </div>

          <div
            style={{
              display: "flex",
              gap: 10,
              alignItems: "center",
              marginBottom: 18
            }}
          >
            <input
              placeholder="Search vendor or invoice number..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              style={{
                flex: 1,
                padding: 12,
                border: "1px solid #e5e9e3",
                borderRadius: 7
              }}
            />

            <button
              style={{ width: "auto", margin: 0 }}
              onClick={loadInvoices}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          {loadingInvoices ? (
            <p className="privacy">Loading invoices...</p>
          ) : registerError ? (
            <p className="error">
              <AlertTriangle /> {registerError}
            </p>
          ) : filteredInvoices.length ? (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  textAlign: "left"
                }}
              >
                <thead>
                  <tr>
                    {[
                      "Invoice number",
                      "Vendor",
                      "Date",
                      "Total",
                      "Status",
                      "Action"
                    ].map(h => (
                      <th
                        key={h}
                        style={{
                          padding: 13,
                          borderBottom: "1px solid #e5e7e2",
                          fontSize: 12
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {filteredInvoices.map((invoice, index) => {
                    const id = invoice.id ?? invoice.invoice_id;

                    return (
                      <tr key={id ?? index}>
                        <td style={{ padding: 13, fontSize: 12 }}>
                          {invoice.invoice_number || "—"}
                        </td>

                        <td style={{ padding: 13, fontSize: 12 }}>
                          {invoice.vendor || "—"}
                        </td>

                        <td style={{ padding: 13, fontSize: 12 }}>
                          {invoice.invoice_date || "—"}
                        </td>

                        <td style={{ padding: 13, fontSize: 12 }}>
                          {money(invoice.total)}
                        </td>

                        <td style={{ padding: 13, fontSize: 12 }}>
                          {invoice.duplicate
                            ? "Possible duplicate"
                            : invoice.status || "—"}
                        </td>

                        <td style={{ padding: 13 }}>
                          <button
                            style={{
                              width: "auto",
                              margin: 0,
                              padding: "7px 10px",
                              fontSize: 11
                            }}
                            onClick={() => openInvoice(id)}
                          >
                            <Eye size={13} /> Open
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              <Files />
              <b>No invoices found</b>
              <span>
                Upload an invoice from the Dashboard to get started.
              </span>
            </div>
          )}
        </section>
      </>
    );
  }

  function PurchaseOrdersPage() {
    return (
      <>
        <Header
          title="Purchase orders"
          subtitle="Register purchase orders for invoice matching."
        />

        <section className="panel">
          <div className="panelhead">
            <div>
              <h3>Add purchase order</h3>
              <p>
                Enter the PO details that should be checked against supplier invoices.
              </p>
            </div>
            <Database />
          </div>

          <form
            onSubmit={createPurchaseOrder}
            style={{
              display: "grid",
              gap: 12,
              maxWidth: 620
            }}
          >
            <label>
              PO number
              <input
                required
                value={poForm.po_number}
                onChange={e =>
                  setPoForm(p => ({
                    ...p,
                    po_number: e.target.value
                  }))
                }
                placeholder="e.g. PO-CC-7712"
              />
            </label>

            <label>
              Vendor
              <input
                required
                value={poForm.vendor}
                onChange={e =>
                  setPoForm(p => ({
                    ...p,
                    vendor: e.target.value
                  }))
                }
                placeholder="Supplier name"
              />
            </label>

            <label>
              PO total
              <input
                required
                type="number"
                step="0.01"
                value={poForm.total}
                onChange={e =>
                  setPoForm(p => ({
                    ...p,
                    total: e.target.value
                  }))
                }
                placeholder="0.00"
              />
            </label>

            <button type="submit" style={{ width: "auto" }}>
              Save purchase order
            </button>
          </form>

          {poError && (
            <p className="error">
              <AlertTriangle /> {poError}
            </p>
          )}

          {notice && (
            <p className="success">
              <CheckCircle2 /> {notice}
            </p>
          )}
        </section>

        <section className="panel" style={{ marginTop: 20 }}>
          <div className="panelhead">
            <div>
              <h3>Saved purchase orders</h3>
              <p>Orders available for invoice matching.</p>
            </div>
            <RefreshCw />
          </div>

          {poLoading ? (
            <p className="privacy">Loading purchase orders…</p>
          ) : purchaseOrders.length ? (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                textAlign: "left"
              }}
            >
              <thead>
                <tr>
                  {["PO number", "Vendor", "Total"].map(h => (
                    <th
                      key={h}
                      style={{
                        padding: 12,
                        borderBottom: "1px solid #e5e7e2"
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {purchaseOrders.map(po => (
                  <tr key={po.id}>
                    <td style={{ padding: 12 }}>{po.po_number}</td>
                    <td style={{ padding: 12 }}>{po.vendor}</td>
                    <td style={{ padding: 12 }}>{money(po.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="privacy">
              No purchase orders saved yet.
            </p>
          )}

          <button
            style={{ width: "auto", marginTop: 12 }}
            onClick={loadPurchaseOrders}
          >
            <RefreshCw size={14} /> Refresh orders
          </button>
        </section>
      </>
    );
  }

  function AccuracyPage() {
    return (
      <>
        <Header
          title="Accuracy guide"
          subtitle="Understand how InvoiceIQ measures extraction quality."
        />

        <section className="panel">
          <div className="panelhead">
            <div>
              <h3>Verification statistics</h3>
              <p>Statistics from manually checked invoice fields.</p>
            </div>
            <ClipboardCheck />
          </div>

          <AccuracyCards />

          <button
            style={{ width: "auto" }}
            onClick={loadAccuracy}
          >
            <RefreshCw size={14} /> Refresh statistics
          </button>
        </section>

        <section className="panel" style={{ marginTop: 20 }}>
          <div className="panelhead">
            <div>
              <h3>How accuracy is calculated</h3>
              <p>Only manually verified fields are included.</p>
            </div>
            <BookOpen />
          </div>

          <div
            style={{
              padding: 15,
              background: "#f7f9f5",
              borderRadius: 8,
              marginBottom: 15
            }}
          >
            <b>Error rate</b>
            <p style={{ marginTop: 8, fontSize: 13 }}>
              (Incorrect manually verified fields ÷ Total manually verified fields) × 100
            </p>
          </div>

          <div
            style={{
              padding: 15,
              background: "#f7f9f5",
              borderRadius: 8
            }}
          >
            <b>Accuracy rate</b>
            <p style={{ marginTop: 8, fontSize: 13 }}>
              (Correct manually verified fields ÷ Total manually verified fields) × 100
            </p>
          </div>

          <p className="privacy" style={{ marginTop: 15 }}>
            Model confidence is not the same as actual accuracy.
            InvoiceIQ calculates these statistics using human verification records.
          </p>
        </section>
      </>
    );
  }

  function SettingsPage() {
    return (
      <>
        <Header
          title="Settings"
          subtitle="Workspace information and invoice review configuration."
        />

        <section className="panel">
          <div className="panelhead">
            <div>
              <h3>Workspace information</h3>
              <p>Current InvoiceIQ workspace.</p>
            </div>
            <Building2 />
          </div>

          {[
            ["Workspace", "City Council Workspace"],
            ["Department", "Accounts Payable"],
            ["Application", "InvoiceIQ"],
            ["Processing mode", "Local PDF text extraction"],
            ["Database", "SQLite"],
            ["Review workflow", "Manual verification required"]
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 15,
                padding: 15,
                borderBottom: "1px solid #f0f2ef",
                fontSize: 12
              }}
            >
              <span style={{ color: "#788176" }}>{label}</span>
              <b>{value}</b>
            </div>
          ))}
        </section>

        <section className="panel" style={{ marginTop: 20 }}>
          <div className="panelhead">
            <div>
              <h3>Review and security</h3>
              <p>Current application behaviour.</p>
            </div>
            <ShieldCheck />
          </div>

          {[
            ["Human verification", "Required"],
            ["Automatic payment", "Disabled"],
            ["Automatic approval", "Disabled"],
            ["Risk assessment", "Rule-based"],
            ["Duplicate detection", "Enabled"],
            ["Audit logging", "Enabled"]
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: 14,
                borderBottom: "1px solid #f0f2ef",
                fontSize: 12
              }}
            >
              <span>{label}</span>
              <b style={{ color: "#397b59" }}>{value}</b>
            </div>
          ))}

          <p className="privacy" style={{ marginTop: 15 }}>
            These are informational settings for this demo workspace.
            They do not change backend configuration.
          </p>
        </section>
      </>
    );
  }

  return (
    <div className="app">
      <Sidebar />

      <main>
        {page === "dashboard" && <DashboardPage />}
        {page === "register" && <RegisterPage />}
        {page === "purchase-orders" && <PurchaseOrdersPage />}
        {page === "accuracy" && <AccuracyPage />}
        {page === "settings" && <SettingsPage />}

        <footer>
          InvoiceIQ · Invoice intelligence for public finance teams
          <span>Secure review workflow</span>
        </footer>
      </main>
    </div>
  );
}