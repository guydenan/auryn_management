import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { User } from "../lib/types";
import { USER_ROLES } from "../../shared/constants";

const emptyForm = { name: "", email: "", phone: "", password: "", role: "staff" as (typeof USER_ROLES)[number] };

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const [resetId, setResetId] = useState<number | null>(null);
  const [resetValue, setResetValue] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  function load() {
    api.get<User[]>("/users").then(setUsers);
  }

  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/users", { ...form, phone: form.phone || undefined });
      setForm(emptyForm);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create user");
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("Delete this user?")) return;
    await api.delete(`/users/${id}`);
    load();
  }

  async function handleRoleChange(id: number, role: string) {
    await api.patch(`/users/${id}`, { role });
    load();
  }

  function startReset(id: number) {
    setResetId(id);
    setResetValue("");
    setResetError(null);
  }

  function cancelReset() {
    setResetId(null);
    setResetValue("");
    setResetError(null);
  }

  async function submitReset(id: number) {
    setResetError(null);
    if (resetValue.length < 8) {
      setResetError("Password must be at least 8 characters");
      return;
    }
    setResetting(true);
    try {
      await api.patch(`/users/${id}`, { password: resetValue });
      cancelReset();
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : "Failed to reset password");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div>
      <h1>Users</h1>
      <p className="muted">Internal staff accounts. Not visible to customers.</p>

      <form className="card form-grid" onSubmit={handleCreate}>
        <label>
          Name *
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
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
          Password *
          <input type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </label>
        <label>
          Role *
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as any })}>
            {USER_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        {error && <div className="error-text">{error}</div>}
        <button type="submit">Add user</button>
      </form>

      <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th className="row-num">#</th>
            <th>Name</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Role</th>
            <th>Password</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {users.map((u, idx) => (
            <tr key={u.id}>
              <td className="row-num">{idx + 1}</td>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{u.phone ?? "—"}</td>
              <td>
                <select value={u.role} onChange={(e) => handleRoleChange(u.id, e.target.value)}>
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                {resetId === u.id ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", minWidth: "180px" }}>
                    <input
                      type="password"
                      placeholder="New password"
                      minLength={8}
                      autoFocus
                      value={resetValue}
                      onChange={(e) => setResetValue(e.target.value)}
                    />
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <button type="button" onClick={() => submitReset(u.id)} disabled={resetting}>
                        {resetting ? "Saving…" : "Set"}
                      </button>
                      <button type="button" className="link-button" onClick={cancelReset}>
                        Cancel
                      </button>
                    </div>
                    {resetError && <div className="error-text">{resetError}</div>}
                  </div>
                ) : (
                  <button type="button" className="link-button" onClick={() => startReset(u.id)}>
                    Reset password
                  </button>
                )}
              </td>
              <td>
                <button className="link-button danger" onClick={() => handleDelete(u.id)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
