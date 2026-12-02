import React, { useMemo, useState } from "react";
import { CalendarDays, ArrowDownRight, ArrowUpRight, TrendingUp, TriangleAlert } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const money = (n) => new Intl.NumberFormat("es-UY", { style: "currency", currency: "UYU", maximumFractionDigits: 0 }).format(n || 0);
const currentMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (key) => {
  if (!/^\\d{4}-\\d{2}$/.test(key || "")) return "Mes seleccionado";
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
