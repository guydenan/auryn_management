import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { CustomerDetail, Contact } from "../lib/types";
import { CUSTOMER_TYPES, DOCUMENT_TYPES } from "../../shared/constants";

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [newContact, setNewContact] = useState({ name: "", phone: "", email: "" });

  async function load() {
    const data = await api.get<CustomerDetail>(`/customers/${id}`);
    setCustomer(data);
  }

  useEffect(() => {
    load();
  }, [id]);

  if (!customer) return <div className="page-loading">Loading…</div>;

  function set<K extends keyof CustomerDetail>(key: K, value: CustomerDetail[K]) {
    setCustomer((c) => (c ? { ...c, [key]: value } : c));
  }

  async function handleSave() {
    if (!customer) return;
    setSaving(true);
    try {
      await api.patch(`/customers/${id}`, {
        displayName: customer.displayName,
        invoiceName: customer.invoiceName || null,
        taxId: customer.taxId || null,
        type: customer.type,
        documentType: customer.documentType || null,
        streetAddress: customer.streetAddress || null,
        city: customer.city || null,
        zip: customer.zip || null,
        phone: customer.phone || null,
        email: customer.email,
        commissionRate: customer.commissionRate ?? null,
      });
      load();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm("Delete this customer? This also removes their contacts and cannot be undone.")) return;
    await api.delete(`/customers/${id}`);
    navigate("/customers");
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!newContact.name) return;
    await api.post(`/customers/${id}/contacts`, {
      name: newContact.name,
      phone: newContact.phone || undefined,
      email: newContact.email || undefined,
    });
    setNewContact({ name: "", phone: "", email: "" });
    load();
  }

  async function updateContact(contact: Contact, patch: Partial<Contact>) {
    await api.patch(`/contacts/${contact.id}`, patch);
    load();
  }

  async function deleteContact(contactId: number) {
    await api.delete(`/contacts/${contactId}`);
    load();
  }

  return (
    <div>
      <div className="page-header">
        <h1>{customer.displayName}</h1>
        <button className="danger" onClick={handleDelete}>
          Delete customer
        </button>
      </div>

      <div className="card form-grid">
        <label>
          Display name *
          <input value={customer.displayName} onChange={(e) => set("displayName", e.target.value)} />
        </label>
        <label>
          Invoice name
          <input value={customer.invoiceName ?? ""} onChange={(e) => set("invoiceName", e.target.value)} />
        </label>
        <label>
          Tax ID
          <input value={customer.taxId ?? ""} onChange={(e) => set("taxId", e.target.value)} />
        </label>
        <label>
          Type *
          <select value={customer.type} onChange={(e) => set("type", e.target.value as any)}>
            {CUSTOMER_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Document type
          <select value={customer.documentType ?? ""} onChange={(e) => set("documentType", (e.target.value || null) as any)}>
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
          <input type="email" value={customer.email} onChange={(e) => set("email", e.target.value)} />
        </label>
        <label>
          Phone
          <input value={customer.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
        </label>
        <label>
          Street address
          <input value={customer.streetAddress ?? ""} onChange={(e) => set("streetAddress", e.target.value)} />
        </label>
        <label>
          City
          <input value={customer.city ?? ""} onChange={(e) => set("city", e.target.value)} />
        </label>
        <label>
          Zip
          <input value={customer.zip ?? ""} onChange={(e) => set("zip", e.target.value)} />
        </label>
        <label>
          Commission rate (%)
          <input
            type="number"
            step="0.01"
            value={customer.commissionRate ?? ""}
            onChange={(e) => set("commissionRate", e.target.value ? Number(e.target.value) : null)}
          />
        </label>
        <button onClick={handleSave} disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>

      <h2>Contacts</h2>
      <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th className="row-num">#</th>
            <th>Name</th>
            <th>Phone</th>
            <th>Email</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {customer.contacts.map((contact, idx) => (
            <tr key={contact.id}>
              <td className="row-num">{idx + 1}</td>
              <td>
                <input
                  value={contact.name}
                  onChange={(e) => set("contacts", customer.contacts.map((c) => (c.id === contact.id ? { ...c, name: e.target.value } : c)))}
                  onBlur={() => updateContact(contact, { name: contact.name })}
                />
              </td>
              <td>
                <input
                  value={contact.phone ?? ""}
                  onChange={(e) => set("contacts", customer.contacts.map((c) => (c.id === contact.id ? { ...c, phone: e.target.value } : c)))}
                  onBlur={() => updateContact(contact, { phone: contact.phone || null })}
                />
              </td>
              <td>
                <input
                  value={contact.email ?? ""}
                  onChange={(e) => set("contacts", customer.contacts.map((c) => (c.id === contact.id ? { ...c, email: e.target.value } : c)))}
                  onBlur={() => updateContact(contact, { email: contact.email || null })}
                />
              </td>
              <td>
                <button className="link-button danger" onClick={() => deleteContact(contact.id)}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
          <tr>
            <td className="row-num"></td>
            <td>
              <input placeholder="New contact name" value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} />
            </td>
            <td>
              <input placeholder="Phone" value={newContact.phone} onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })} />
            </td>
            <td>
              <input placeholder="Email" value={newContact.email} onChange={(e) => setNewContact({ ...newContact, email: e.target.value })} />
            </td>
            <td>
              <button className="link-button" onClick={handleAddContact}>
                Add
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}
