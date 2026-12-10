import React, { useMemo, useState } from "react";
import { CalendarDays, ArrowDownRight, ArrowUpRight, TrendingUp, TriangleAlert, Download, PieChart, Users, ShoppingBag, Radio } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { exportStyledWorkbook } from "../utils/exportExcel";
import { movementKind } from "../utils/movementEffects";

const money = (n) => new Intl.NumberFormat("es-UY", { style: "currency", currency: "UYU", maximumFractionDigits: 0 }).format(n || 0);
const currentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (key) => {
  if (!/^\d{4}-\d{2}$/.test(key || "")) return "Mes seleccionado";
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("es-UY", { month: "long", year: "numeric" });
};
const monthStats = (movements, key) => {
  const selected = movements.filter((m) => String(m.date || "").startsWith(key));
  const income = selected.filter((m) => m.type === "income").reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const expense = selected.filter((m) => m.type === "expense").reduce((sum, m) => sum + Number(m.amount || 0), 0);
  return { income, expense, net: income - expense, count: selected.length, movements: selected };
};
const percentChange = (current, previous) => {
  if (!previous) return current === 0 ? "Sin variación" : "No hay base para comparar";
  const value = ((current - previous) / Math.abs(previous)) * 100;
  return `${value > 0 ? "+" : ""}${value.toLocaleString("es-UY", { maximumFractionDigits: 1 })}%`;
};

const shortMonth = (key) => {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("es-UY", { month: "short", year: "2-digit" });
};
const shiftMonth = (key, delta) => {
  const [year, month] = key.split("-").map(Number);
  const d = new Date(year, month - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const groupSum = (rows, keyFn) => {
  const map = new Map();
  for (const m of rows) {
    const k = keyFn(m) || "Sin especificar";
    const g = map.get(k) || { name: k, total: 0, count: 0, extra: 0 };
    g.total += Number(m.amount || 0);
    g.count += 1;
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
};

function Breakdown({ rows, total, tone, empty, suffix }) {
  if (!rows.length) return <p className="muted empty-inline">{empty}</p>;
  return (
    <div className="breakdown-list">
      {rows.slice(0, 6).map((r) => {
        const pct = total > 0 ? (r.total / total) * 100 : 0;
        return (
          <div className="breakdown-row" key={r.name}>
            <div className="breakdown-top">
              <b title={r.name}>{r.name}</b>
              <span>
                {money(r.total)} <small>{pct.toFixed(1)}%</small>
              </span>
            </div>
            <div className="breakdown-bar">
              <i className={tone} style={{ width: `${Math.max(2, pct)}%` }} />
            </div>
            <small className="muted">
              {r.count} {r.count === 1 ? "movimiento" : "movimientos"}
              {suffix ? suffix(r) : ""}
            </small>
          </div>
        );
      })}
    </div>
  );
}

export default function Reports({ movements = [] }) {
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [compareEnabled, setCompareEnabled] = useState(true);
  const [compareMonth, setCompareMonth] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const selected = useMemo(() => monthStats(movements, selectedMonth), [movements, selectedMonth]);
  const compared = useMemo(() => monthStats(movements, compareMonth), [movements, compareMonth]);
  const chartData = [
    { name: monthLabel(selectedMonth), ingresos: selected.income, egresos: selected.expense, resultado: selected.net },
    ...(compareEnabled && compareMonth !== selectedMonth
      ? [{ name: monthLabel(compareMonth), ingresos: compared.income, egresos: compared.expense, resultado: compared.net }]
      : []),
  ];
  const trend = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => shiftMonth(selectedMonth, i - 5)).map((key) => {
        const st = monthStats(movements, key);
        return { name: shortMonth(key), ingresos: st.income, egresos: st.expense, resultado: st.net };
      }),
    [movements, selectedMonth],
  );
  const expenseByCategory = useMemo(
    () => groupSum(selected.movements.filter((m) => m.type === "expense"), (m) => String(m.category || "").split(":")[0]),
    [selected],
  );
  const incomeByChannel = useMemo(
    () => groupSum(selected.movements.filter((m) => m.type === "income"), (m) => m.channel),
    [selected],
  );
  const topCustomers = useMemo(
    () => groupSum(selected.movements.filter((m) => m.type === "income" && m.party?.name), (m) => m.party.name),
    [selected],
  );
  const topProducts = useMemo(() => {
    const map = new Map();
    for (const m of selected.movements.filter((x) => x.type === "income" && movementKind(x) === "sale")) {
      const name = (String(m.concept || "").match(/^Venta: (.*) × \d+$/) || [])[1] || m.concept;
      const g = map.get(name) || { name, total: 0, count: 0, units: 0, profit: 0 };
      g.total += Number(m.amount || 0);
      g.count += 1;
      g.units += Number(m.quantity || 0);
      g.profit += Number(m.estimatedProfit || 0);
      map.set(name, g);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [selected]);
  const exportReport = () => {
    const header = (cols) => cols.map((value) => ({ value, style: "header" }));
    const title = (t) => [{ value: t, style: "title", mergeAcross: 3 }];
    const sub = [{ value: `${monthLabel(selectedMonth)} · Exportado el ${new Date().toLocaleDateString("es-UY")}`, style: "subtitle", mergeAcross: 3 }];
    exportStyledWorkbook(`ledgr-reporte-${selectedMonth}`, [
      {
        name: "Resumen",
        widths: [180, 120, 120, 120],
        rows: [
          title("LEDGR · REPORTE MENSUAL"),
          sub,
          header(["Mes", "Ingresos", "Gastos", "Resultado"]),
          ...trend.map((t) => [{ value: t.name, style: "text" }, { value: t.ingresos, style: "money" }, { value: t.egresos, style: "money" }, { value: t.resultado, style: "money" }]),
        ],
      },
      {
        name: "Gastos por categoría",
        widths: [200, 120, 90, 90],
        rows: [
          title("GASTOS POR CATEGORÍA"),
          sub,
          header(["Categoría", "Total", "Movimientos", "% del gasto"]),
          ...expenseByCategory.map((r) => [{ value: r.name, style: "text" }, { value: r.total, style: "money" }, { value: r.count, style: "number" }, { value: selected.expense ? r.total / selected.expense : 0, style: "percent" }]),
        ],
      },
      {
        name: "Ventas por producto",
        widths: [200, 120, 90, 120],
        rows: [
          title("VENTAS POR PRODUCTO"),
          sub,
          header(["Producto", "Ingresos", "Unidades", "Ganancia estimada"]),
          ...topProducts.map((r) => [{ value: r.name, style: "text" }, { value: r.total, style: "money" }, { value: r.units, style: "number" }, { value: r.profit, style: "money" }]),
        ],
      },
      {
        name: "Clientes",
        widths: [200, 120, 90, 90],
        rows: [
          title("MEJORES CLIENTES"),
          sub,
          header(["Cliente", "Total comprado", "Compras", "% de ingresos"]),
          ...topCustomers.map((r) => [{ value: r.name, style: "text" }, { value: r.total, style: "money" }, { value: r.count, style: "number" }, { value: selected.income ? r.total / selected.income : 0, style: "percent" }]),
        ],
      },
    ]);
  };
  const losses = selected.movements.filter((m) => m.category === "Merma").reduce((sum, m) => sum + Number(m.amount || 0), 0);
  const stats = [
    { label: "Ingresos", value: selected.income, previous: compared.income },
    { label: "Gastos", value: selected.expense, previous: compared.expense },
    { label: "Resultado", value: selected.net, previous: compared.net },
  ];

  return (
    <div className="page-content report-page">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">ANÁLISIS DEL NEGOCIO</p>
          <h1>Estadísticas y comparación</h1>
          <p className="muted">Elegí cualquier mes para consultar sus números o compararlo con otro.</p>
        </div>
        <div className="welcome-actions">
          <button className="btn-secondary" onClick={exportReport}>
            <Download size={16} /> Exportar reporte
          </button>
        </div>
      </div>

      <section className="panel report-chart-panel">
        <div className="panel-heading">
          <div>
            <h2>Consultar un mes</h2>
            <p className="muted">Seleccioná el mes que querés analizar. También podés revisar meses anteriores.</p>
          </div>
          <CalendarDays size={20} />
        </div>
        <div className="report-controls report-month-controls">
          <label>
            Mes a consultar
            <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
          </label>
          <label className="report-compare-toggle">
            <input type="checkbox" checked={compareEnabled} onChange={(e) => setCompareEnabled(e.target.checked)} />
            Comparar con otro mes
          </label>
          {compareEnabled && (
            <label>
              Comparar contra
              <input type="month" value={compareMonth} onChange={(e) => setCompareMonth(e.target.value)} />
            </label>
          )}
        </div>
        {compareEnabled && compareMonth === selectedMonth && (
          <p className="report-inline-note">Elegí dos meses diferentes para que la comparación tenga sentido.</p>
        )}

        <div className="report-selected-heading">
          <div>
            <span className="report-overline">RESUMEN DEL MES</span>
            <h3>{monthLabel(selectedMonth)}</h3>
            <p>{selected.count} {selected.count === 1 ? "movimiento registrado" : "movimientos registrados"}</p>
          </div>
          <span className="report-month-icon"><CalendarDays size={20} /></span>
        </div>

        <div className="report-kpis">
          {stats.map((item, index) => (
            <div className={`report-kpi ${index === 0 ? "report-income" : index === 1 ? "report-expense" : "report-result"}`} key={item.label}>
              <span>{item.label}</span>
              <b>{money(item.value)}</b>
              {compareEnabled && compareMonth !== selectedMonth && (
                <small>
                  {item.value >= item.previous ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                  Frente a {monthLabel(compareMonth)}: {percentChange(item.value, item.previous)}
                </small>
              )}
            </div>
          ))}
        </div>
        {compareEnabled && compareMonth !== selectedMonth && (
          <div className="report-comparison-caption">
            <span>Comparación directa</span>
            <p>{monthLabel(selectedMonth)} <b>vs.</b> {monthLabel(compareMonth)}. Los meses sin movimientos se muestran con valor $ 0.</p>
          </div>
        )}
        <div className="report-chart" style={{ height: 320 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 14, right: 10, left: -12, bottom: 4 }}>
              <CartesianGrid stroke="#eeece6" vertical={false} />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `${v / 1000}k`} tick={{ fontSize: 10 }} />
              <Tooltip formatter={(value) => money(value)} />
              <Bar dataKey="ingresos" name="Ingresos" fill="#4c9477" radius={[5, 5, 0, 0]} />
              <Bar dataKey="egresos" name="Gastos" fill="#d3a098" radius={[5, 5, 0, 0]} />
              <Bar dataKey="resultado" name="Resultado" fill="#8298b7" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="report-chart-help">El resultado es la diferencia entre ingresos y gastos. Un valor positivo indica ganancia; uno negativo, que los gastos superaron los ingresos.</p>
      </section>

      <section className="panel report-trend-panel">
        <div className="panel-heading">
          <div>
            <h2>Tendencia de 6 meses</h2>
            <p className="muted">Hasta {monthLabel(selectedMonth)}. Barras: ingresos y gastos · línea: resultado.</p>
          </div>
          <TrendingUp size={19} />
        </div>
        <div className="report-chart" style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={trend} margin={{ top: 14, right: 10, left: -12, bottom: 4 }}>
              <CartesianGrid stroke="#eeece6" vertical={false} />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `${v / 1000}k`} tick={{ fontSize: 10 }} />
              <Tooltip formatter={(value) => money(value)} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="ingresos" name="Ingresos" fill="#4c9477" radius={[5, 5, 0, 0]} />
              <Bar dataKey="egresos" name="Gastos" fill="#d3a098" radius={[5, 5, 0, 0]} />
              <Line type="monotone" dataKey="resultado" name="Resultado" stroke="#4d6999" strokeWidth={2.5} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="report-insights-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Gastos por categoría</h2>
              <p className="muted">{monthLabel(selectedMonth)} · {money(selected.expense)}</p>
            </div>
            <PieChart size={19} />
          </div>
          <Breakdown rows={expenseByCategory} total={selected.expense} tone="tone-expense" empty="Sin gastos registrados en este mes." />
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Ingresos por canal</h2>
              <p className="muted">{monthLabel(selectedMonth)} · {money(selected.income)}</p>
            </div>
            <Radio size={19} />
          </div>
          <Breakdown rows={incomeByChannel} total={selected.income} tone="tone-income" empty="Sin ingresos registrados en este mes." />
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Productos más vendidos</h2>
              <p className="muted">Ventas registradas desde Productos y costos.</p>
            </div>
            <ShoppingBag size={19} />
          </div>
          <Breakdown
            rows={topProducts}
            total={selected.income}
            tone="tone-brand"
            empty="Todavía no hay ventas de productos en este mes."
            suffix={(r) => ` · ${r.units} u. · ganancia est. ${money(r.profit)}`}
          />
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Mejores clientes</h2>
              <p className="muted">Según ingresos asociados a un cliente.</p>
            </div>
            <Users size={19} />
          </div>
          <Breakdown rows={topCustomers} total={selected.income} tone="tone-brand" empty="Asociá clientes a tus ingresos para ver este ranking." />
        </section>
      </div>

      <div className="report-bottom-grid">
        <section className="panel report-profitability-panel">
          <div className="panel-heading">
            <div><h2>Resultado de cada mes</h2><p className="muted">Ingresos menos gastos del mes consultado.</p></div>
            <TrendingUp size={19} />
          </div>
          <div className="rank-row"><b>{monthLabel(selectedMonth)}</b><span>{money(selected.net)}</span></div>
          {compareEnabled && compareMonth !== selectedMonth && (
            <div className="rank-row"><b>{monthLabel(compareMonth)}</b><span>{money(compared.net)}</span></div>
          )}
        </section>
        <section className="panel losses-panel">
          <div className="panel-heading"><div><h2>Pérdidas por mermas</h2><p className="muted">{monthLabel(selectedMonth)}</p></div><TriangleAlert size={19} /></div>
          <b className="loss-total">{money(losses)}</b>
          <span className="muted">Total de movimientos registrados como merma en este mes.</span>
        </section>
      </div>
    </div>
  );
}
