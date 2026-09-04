import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { EventContentItem } from "../lib/types";
import { LANGUAGES } from "../../shared/constants";

export default function EventContentPage() {
  const [items, setItems] = useState<EventContentItem[]>([]);
  const [form, setForm] = useState({ name: "", language: LANGUAGES[0] as (typeof LANGUAGES)[number] });

  function load() {
    api.get<EventContentItem[]>("/event-content").then(setItems);
  }

  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name) return;
    await api.post("/event-content", form);
    setForm({ name: "", language: LANGUAGES[0] });
    load();
  }

  async function handleDelete(id: number) {
    await api.delete(`/event-content/${id}`);
    load();
  }

  return (
    <div>
      <h1>Event Content</h1>
      <p className="muted">Reusable content options that events can pick from.</p>

      <form className="card inline-form" onSubmit={handleCreate}>
        <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as any })}>
          {LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <button type="submit">Add</button>
      </form>

      <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th className="row-num">#</th>
            <th>Name</th>
            <th>Language</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id}>
              <td className="row-num">{idx + 1}</td>
              <td>{item.name}</td>
              <td>{item.language}</td>
              <td>
                <button className="link-button danger" onClick={() => handleDelete(item.id)}>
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
