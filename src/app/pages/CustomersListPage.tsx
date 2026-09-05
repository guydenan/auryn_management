import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { Customer } from "../lib/types";
import { CUSTOMER_TYPES, DOCUMENT_TYPES } from "../../shared/constants";

const emptyForm = {
  displayName: "",
  invoiceName: "",
  taxId: "",
  type: "Company" as (typeof CUSTOMER_TYPES)[number],
  documentType: "" as (typeof DOCUMENT_TYPES)[number] | "",
  streetAddress: "",
  city: "",
  zip: "",
  phone: "",
  email: "",
  commissionRate: "",
};

export default function CustomersListPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const rows = await api.get<Customer[]>("/customers");
    setCustomers(rows);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/customers", {
        ...form,
        invoiceName: form.invoiceName || undefined,
        taxId: form.taxId || undefined,
        documentType: form.documentType || undefined,
        streetAddress: form.streetAddress || undefined,
        city: form.city || undefined,
        zip: form.zip || undefined,
        phone: form.phone || undefined,
        commissionRate: form.commissionRate ? Number(form.commissionRate) : undefined,
      });
      setForm(emptyForm);
      setShowForm(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create customer");
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Customers</h1>
        <button onClick={() => setShowForm((v) => !v)}>{showForm ? "Cancel" : "New customer"}</button>
      </div>

      {showForm && (
        <form className="card form-grid" onSubmit={handleCreate}>
          <label>
            Display name *
            <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required />
          </label>
          <label>
            Invoice name
            <input value={form.invoiceName} onChange={(e) => setForm({ ...form, invoiceName: e.target.value })} />
          </label>
          <label>
            Tax ID
            <input value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
          </label>
          <label>
            Type *
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as any })}>
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Document type
            <select value={form.documentType} onChange={(e) => setForm({ ...form, documentType: e.target.value as any })}>
              <option value="">—</option>
              {DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Email *
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </label>
          <label>
            Phone
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>
            Street address
            <input value={form.streetAddress} onChange={(e) => setForm({ ...form, streetAddress: e.target.value })} />
          </label>
          <label>
            City
            <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </label>
          <label>
            Zip
            <input value={form.zip} onChange={(e) => setForm({ ...form, zip: e.target.value })} />
          </label>
          <label>
            Commission rate (%)
            <input type="number" step="0.01" value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: e.target.value })} />
          </label>
          {error && <div className="error-text">{error}</div>}
          <button type="submit">Save customer</button>
        </form>
      )}

      {loading ? (
        <div className="page-loading">Loading…</div>
      ) : (
        <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th className="row-num">#</th>
              <th>Display name</th>
              <th>Type</th>
              <th>Document type</th>
              <th>Tax ID</th>
              <th>Email</th>
              <th>Phone</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c, idx) => (
              <tr key={c.id}>
                <td className="row-num">{idx + 1}</td>
                <td>
                  <Link to={`/customers/${c.id}`} className="order-name-chip">
                    {c.displayName}
                  </Link>
                </td>
                <td>{c.type}</td>
                <td>{c.documentType ?? "—"}</td>
                <td>{c.taxId}</td>
                <td>{c.email}</td>
                <td>{c.phone ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}
