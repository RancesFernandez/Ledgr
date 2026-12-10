import { usePagination } from "./Pagination";
import { exportStyledWorkbook } from "../utils/exportExcel";
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Download,
  Eye,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
  History,
  Boxes,
} from "lucide-react";
import {
  methodText,
  movementKind,
  toDate,
  wasEdited,
} from "../utils/movementEffects";

const money = (n) =>
  new Intl.NumberFormat("es-UY", { style: "currency", currency: "UYU", maximumFractionDigits: 2 }).format(n || 0);
const fmtDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return iso || "—";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-UY", { day: "2-digit", month: "short", year: "numeric" });
};
const fmtDateTime = (v) => {
  const d = toDate(v);
  return d ? d.toLocaleString("es-UY", { dateStyle: "medium", timeStyle: "short" }) : "—";
};
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function periodRange(period, from, to) {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  switch (period) {
    case "month":
      return [isoDay(new Date(y, m, 1)), isoDay(new Date(y, m + 1, 0))];
    case "prev":
      return [isoDay(new Date(y, m - 1, 1)), isoDay(new Date(y, m, 0))];
    case "30":
      return [isoDay(new Date(Date.now() - 29 * 86400000)), isoDay(now)];
    case "year":
      return [`${y}-01-01`, `${y}-12-31`];
    case "custom":
      return [from || "0000-00-00", to || "9999-99-99"];
    default:
      return null;
  }
}
const PERIODS = [
  ["all", "Todo el historial"],
  ["month", "Este mes"],
  ["prev", "Mes anterior"],
  ["30", "Últimos 30 días"],
  ["year", "Este año"],
  ["custom", "Personalizado"],
];
const SORTS = [
  ["date-desc", "Fecha: más recientes"],
  ["date-asc", "Fecha: más antiguos"],
  ["amount-desc", "Monto: mayor a menor"],
  ["amount-asc", "Monto: menor a mayor"],
  ["created-desc", "Último registrado"],
];
const createdMs = (m) => toDate(m.createdAt)?.getTime() || 0;

function KindBadges({ m }) {
  const kind = movementKind(m);
  return (
    <span className="movement-badges">
      {kind === "sale" && (
        <em className="mv-badge sale">
          <ShoppingBag size={10} /> Venta
        </em>
      )}
      {kind === "purchase" && (
        <em className="mv-badge purchase">
          <Package size={10} /> Compra de stock
        </em>
      )}
      {kind === "plain" && m.inventoryConsumption?.length > 0 && (
        <em className="mv-badge stock">
          <Boxes size={10} /> Usa inventario
        </em>
      )}
      {wasEdited(m) && (
        <em className="mv-badge edited" title={`Editado: ${fmtDateTime(m.updatedAt)}`}>
          <History size={10} /> Editado
        </em>
      )}
    </span>
  );
}

export default function Movements({ movements, onAdd, onDelete, onEdit, onDuplicate }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filter, setFilter] = useState("all");
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("");
  const [sort, setSort] = useState("date-desc");
  const [selectedId, setSelectedId] = useState(null);
  const selectedMovement = movements.find((m) => m.id === selectedId) || null;

  useEffect(() => setPage(1), [search, filter, period, from, to, category, method, sort]);
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e) => e.key === "Escape" && setSelectedId(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const categories = useMemo(
    () => [...new Set(movements.map((m) => m.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")),
    [movements],
  );
  const methods = useMemo(
    () =>
      [...new Set(movements.flatMap((m) => (Array.isArray(m.method) ? m.method : [m.method])).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "es"),
      ),
    [movements],
  );

  const filtered = useMemo(() => {
    const range = periodRange(period, from, to);
    const q = search.trim().toLowerCase();
    const rows = movements.filter((m) => {
      if (filter !== "all" && m.type !== filter) return false;
      if (range && !(String(m.date || "") >= range[0] && String(m.date || "") <= range[1])) return false;
      if (category && m.category !== category) return false;
      if (method && !(Array.isArray(m.method) ? m.method : [m.method]).includes(method)) return false;
      if (!q) return true;
      return `${m.concept} ${m.category} ${m.invoice || ""} ${m.party?.name || ""} ${m.notes || ""} ${methodText(m.method)} ${m.channel || ""}`
        .toLowerCase()
        .includes(q);
    });
    const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || "")) || createdMs(a) - createdMs(b);
    const sorters = {
      "date-desc": (a, b) => -byDate(a, b),
      "date-asc": byDate,
      "amount-desc": (a, b) => Number(b.amount || 0) - Number(a.amount || 0),
      "amount-asc": (a, b) => Number(a.amount || 0) - Number(b.amount || 0),
      "created-desc": (a, b) => createdMs(b) - createdMs(a),
    };
    return sort === "created-desc" ? rows : [...rows].sort(sorters[sort]);
  }, [movements, search, filter, period, from, to, category, method, sort]);

  const incomeRows = filtered.filter((m) => m.type === "income");
  const expenseRows = filtered.filter((m) => m.type === "expense");
  const incomeTotal = incomeRows.reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const expenseTotal = expenseRows.reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const filtering = filter !== "all" || search || period !== "all" || category || method;
  const clearFilters = () => {
    setSearch("");
    setFilter("all");
    setPeriod("all");
    setFrom("");
    setTo("");
    setCategory("");
    setMethod("");
  };

  const exportExcel = () => {
    const cols = 10;
    const rows = [
      [{ value: "LEDGR · MOVIMIENTOS", style: "title", mergeAcross: cols - 1 }],
      [
        {
          value: `Exportado el ${new Date().toLocaleDateString("es-UY")} · ${PERIODS.find((p) => p[0] === period)?.[1]} · ${filtered.length} movimientos · Importes en UYU`,
          style: "subtitle",
          mergeAcross: cols - 1,
        },
      ],
      ["Fecha", "Tipo", "Concepto", "Categoría", "Monto (UYU)", "Cliente / Proveedor", "Comprobante", "Método", "Canal", "Notas"].map((value) => ({
        value,
        style: "header",
      })),
      ...filtered.map((m) =>
        [
          m.date || "",
          m.type === "income" ? "Ingreso" : "Egreso",
          m.concept || "",
          m.category || "",
          { value: (m.type === "income" ? 1 : -1) * Number(m.amount || 0), style: "money" },
          m.party?.name || "",
          m.invoice || "",
          methodText(m.method),
          m.channel || "",
          m.notes || "",
        ].map((v) => (typeof v === "object" ? v : { value: v, style: "text" })),
      ),
      [],
      [{ value: "Total ingresos", style: "total" }, ...Array(3).fill({ value: "", style: "total" }), { value: incomeTotal, style: "money" }],
      [{ value: "Total egresos", style: "total" }, ...Array(3).fill({ value: "", style: "total" }), { value: -expenseTotal, style: "money" }],
      [{ value: "Resultado", style: "total" }, ...Array(3).fill({ value: "", style: "total" }), { value: incomeTotal - expenseTotal, style: "money" }],
    ];
    exportStyledWorkbook("ledgr-movimientos", [
      { name: "Movimientos", rows, widths: [80, 60, 220, 120, 100, 150, 110, 120, 90, 260] },
    ]);
  };

  const pagination = usePagination(filtered, page, setPage, pageSize, setPageSize);
  const sm = selectedMovement;
  const smKind = sm ? movementKind(sm) : "plain";

  return (
    <div className="page-content">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">CONTROL FINANCIERO</p>
          <h1>Movimientos</h1>
          <p className="muted">Cada entrada y salida, en su lugar. Editá cualquier registro y el inventario se ajusta solo.</p>
        </div>
        <div className="welcome-actions">
          <button className="btn-secondary" onClick={exportExcel} disabled={!filtered.length}>
            <Download size={16} /> Exportar Excel
          </button>
          <button className="btn-primary" onClick={onAdd}>
            <Plus size={17} /> Nuevo movimiento
          </button>
        </div>
      </div>
      <div className="movement-totals movement-totals-4">
        <div className="movement-total-card income">
          <span>Ingresos {filtering ? "del filtro" : "totales"}</span>
          <b>{money(incomeTotal)}</b>
          <small>{incomeRows.length} registros</small>
        </div>
        <div className="movement-total-card expense">
          <span>Egresos {filtering ? "del filtro" : "totales"}</span>
          <b>{money(expenseTotal)}</b>
          <small>{expenseRows.length} registros</small>
        </div>
        <div className={`movement-total-card balance ${incomeTotal - expenseTotal < 0 ? "negative" : ""}`}>
          <span>Balance del listado</span>
          <b>{money(incomeTotal - expenseTotal)}</b>
          <small>{incomeTotal > 0 ? `Margen ${(((incomeTotal - expenseTotal) / incomeTotal) * 100).toFixed(1)}%` : "Sin ingresos"}</small>
        </div>
        <div className="movement-total-card ticket">
          <span>Ticket promedio</span>
          <b>{money(incomeRows.length ? incomeTotal / incomeRows.length : 0)}</b>
          <small>por ingreso registrado</small>
        </div>
      </div>
      <div className="panel movement-panel">
        <div className="movement-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar concepto, cliente, factura, notas…" />
            {search && (
              <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Borrar búsqueda">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="filter-tabs">
            {[
              ["all", "Todos"],
              ["income", "Ingresos"],
              ["expense", "Gastos"],
            ].map(([k, l]) => (
              <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
                {l}
              </button>
            ))}
          </div>
          <button className="btn-secondary filter-button" onClick={clearFilters} disabled={!filtering}>
            <SlidersHorizontal size={16} /> Limpiar filtros
          </button>
        </div>
        <div className="movement-filters">
          <label>
            Período
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              {PERIODS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {period === "custom" && (
            <>
              <label>
                Desde
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                Hasta
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </>
          )}
          <label>
            Categoría
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Todas</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Forma de pago
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">Todas</option>
              {methods.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Ordenar por
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="table-scroll movement-table-wrap">
          <table className="data-table wide-table movement-table">
            <thead>
              <tr>
                <th>CONCEPTO</th>
                <th>CLIENTE / PROVEEDOR</th>
                <th>CATEGORÍA</th>
                <th>FECHA</th>
                <th>COMPROBANTE</th>
                <th>MÉTODO</th>
                <th className="align-right">MONTO</th>
                <th className="align-right">ACCIONES</th>
              </tr>
            </thead>
            <tbody>
              {pagination.items.map((m) => (
                <tr key={m.id} className="clickable-row" onClick={() => setSelectedId(m.id)}>
                  <td>
                    <div className="transaction-name">
                      <span className={`transaction-icon ${m.type}`}>
                        {m.type === "income" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                      </span>
                      <div className="movement-concept-copy">
                        <b title={m.concept || "Movimiento"}>{m.concept || "Movimiento"}</b>
                        <KindBadges m={m} />
                      </div>
                    </div>
                  </td>
                  <td className="party-cell">{m.party?.name || <span className="muted">—</span>}</td>
                  <td>
                    <span className="category-pill">{m.category}</span>
                  </td>
                  <td className="date-cell">{fmtDate(m.date)}</td>
                  <td>{m.invoice || "—"}</td>
                  <td>{methodText(m.method) || "—"}</td>
                  <td className={`amount-cell align-right ${m.type}`}>
                    {m.type === "income" ? "+" : "−"}
                    {money(m.amount)}
                  </td>
                  <td className="movement-action-cell" onClick={(e) => e.stopPropagation()}>
                    <div className="row-actions">
                      <button type="button" className="row-action" onClick={() => setSelectedId(m.id)} title="Ver detalles" aria-label={`Ver detalles de ${m.concept || "movimiento"}`}>
                        <Eye size={15} />
                      </button>
                      <button type="button" className="row-action" onClick={() => onEdit(m)} title="Editar" aria-label={`Editar ${m.concept || "movimiento"}`}>
                        <Pencil size={15} />
                      </button>
                      <button type="button" className="row-action danger" onClick={() => onDelete(m)} title="Eliminar" aria-label={`Eliminar ${m.concept || "movimiento"}`}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && (
          <div className="empty-state">
            <Search size={24} />
            <b>{movements.length ? "No encontramos movimientos" : "Todavía no hay movimientos"}</b>
            <span>{movements.length ? "Probá con otro término o cambiá los filtros." : "Registrá tu primer ingreso o gasto para empezar."}</span>
            {filtering && movements.length > 0 && (
              <button className="btn-secondary" onClick={clearFilters}>
                Limpiar filtros
              </button>
            )}
          </div>
        )}
        <div className="table-bottom">
          <span>
            {filtered.length} de {movements.length} movimientos
          </span>
          <span>Importes en pesos uruguayos (UYU)</span>
        </div>
      </div>
      {pagination.controls}
      {sm && (
        <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && setSelectedId(null)}>
          <section className="modal movement-detail-modal" role="dialog" aria-modal="true">
            <div className="modal-head">
              <div>
                <p className="eyebrow">DETALLE DEL MOVIMIENTO</p>
                <h2>{sm.concept || "Movimiento"}</h2>
                <p className="muted">
                  {fmtDate(sm.date)} · {sm.type === "income" ? "Ingreso" : "Egreso"}
                </p>
                <KindBadges m={sm} />
              </div>
              <button className="icon-button" onClick={() => setSelectedId(null)} aria-label="Cerrar">
                <X />
              </button>
            </div>
            <div className="movement-detail-amount">
              <span>{sm.type === "income" ? "Ingreso registrado" : "Egreso registrado"}</span>
              <b className={sm.type}>
                {sm.type === "income" ? "+" : "−"}
                {money(sm.amount)}
              </b>
            </div>
            <div className="movement-detail-grid">
              <div>
                <span>Categoría</span>
                <b>{sm.category || "—"}</b>
              </div>
              <div>
                <span>Canal de venta</span>
                <b>{sm.channel || (sm.type === "income" ? "No especificado" : "No aplica")}</b>
              </div>
              <div>
                <span>Medio de pago</span>
                <b>{methodText(sm.method) || "—"}</b>
              </div>
              <div>
                <span>Comprobante</span>
                <b>{sm.invoice || "—"}</b>
              </div>
              {sm.quantity != null && (
                <div>
                  <span>Cantidad</span>
                  <b>{sm.quantity} unidad(es)</b>
                </div>
              )}
              {sm.estimatedCost != null && (
                <div>
                  <span>Costo estimado</span>
                  <b>{money(sm.estimatedCost)}</b>
                </div>
              )}
              {sm.estimatedProfit != null && (
                <div>
                  <span>Ganancia estimada</span>
                  <b className={Number(sm.estimatedProfit) >= 0 ? "income" : "expense"}>{money(sm.estimatedProfit)}</b>
                </div>
              )}
              {sm.inventoryConsumption?.length > 0 && (
                <div className="span-2">
                  <span>Insumos descontados del inventario</span>
                  <b>{sm.inventoryConsumption.map((x) => `${x.ingredientName}: ${x.quantity} ${x.unit}`).join(" · ")}</b>
                </div>
              )}
              {sm.inventoryPurchase?.name && (
                <div>
                  <span>Insumo comprado</span>
                  <b>{sm.inventoryPurchase.name}</b>
                </div>
              )}
              {sm.inventoryPurchase?.quantity != null && (
                <div>
                  <span>Cantidad comprada</span>
                  <b>
                    {sm.inventoryPurchase.quantity} {sm.inventoryPurchase.unit || "unidad(es)"}
                  </b>
                </div>
              )}
              {sm.inventoryPurchase?.unitCost != null && (
                <div>
                  <span>Costo por unidad</span>
                  <b>{money(sm.inventoryPurchase.unitCost)}</b>
                </div>
              )}
              {sm.inventoryPurchase?.totalCost != null && (
                <div>
                  <span>Total de compra</span>
                  <b>{money(sm.inventoryPurchase.totalCost)}</b>
                </div>
              )}
            </div>
            {sm.party?.name && (
              <section className="movement-party-detail">
                <div className="movement-party-heading">
                  <b>{sm.partyRole === "supplier" || sm.party.role === "supplier" ? "Proveedor asociado" : "Cliente asociado"}</b>
                  {sm.party.badge && (
                    <span className="party-badge">
                      <Star size={12} />
                      {sm.party.badge}
                    </span>
                  )}
                </div>
                <div className="movement-detail-grid">
                  <div>
                    <span>Nombre</span>
                    <b>{sm.party.name}</b>
                  </div>
                  <div>
                    <span>Teléfono</span>
                    <b>{sm.party.phone || "—"}</b>
                  </div>
                  <div>
                    <span>Correo</span>
                    <b>{sm.party.email || "—"}</b>
                  </div>
                  <div>
                    <span>Documento / RUT</span>
                    <b>{sm.party.taxId || "—"}</b>
                  </div>
                  <div className="span-2">
                    <span>Dirección</span>
                    <b>{sm.party.address || "—"}</b>
                  </div>
                  <div className="span-2">
                    <span>Observaciones de la persona</span>
                    <b>{sm.party.notes || "—"}</b>
                  </div>
                </div>
              </section>
            )}
            <div className="movement-detail-notes">
              <span>Descripción y observaciones</span>
              <p>{sm.notes || "No se agregaron observaciones."}</p>
            </div>
            {toDate(sm.createdAt) && (
              <p className="movement-audit">
                <History size={13} /> Registrado: {fmtDateTime(sm.createdAt)}
                {wasEdited(sm) && <> · Última edición: {fmtDateTime(sm.updatedAt)}</>}
              </p>
            )}
            <div className="modal-actions detail-actions">
              <button
                className="btn-danger"
                onClick={async () => {
                  if (await onDelete(sm)) setSelectedId(null);
                }}
              >
                <Trash2 size={15} /> Eliminar
              </button>
              <span className="spacer" />
              {smKind !== "sale" && (
                <button
                  className="btn-secondary"
                  onClick={() => {
                    setSelectedId(null);
                    onDuplicate(sm);
                  }}
                >
                  <Copy size={15} /> Duplicar
                </button>
              )}
              <button
                className="btn-primary"
                onClick={() => {
                  setSelectedId(null);
                  onEdit(sm);
                }}
              >
                <Pencil size={15} /> Editar
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
