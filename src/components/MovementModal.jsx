import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  PackagePlus,
  Lock,
  ArrowDownRight,
  ArrowUpRight,
  Info,
  Boxes,
  ReceiptText,
} from "lucide-react";
import { incomeCategories, expenseCategories } from "../data/categories";
import PartyFields from "./PartyFields";
import { isCountUnit } from "../utils/recipe";
import {
  movementKind,
  netEffects,
  purchaseIngredientId,
  roundQty,
  roundMoney,
} from "../utils/movementEffects";

const PAYMENT_OPTIONS = ["Transferencia", "Efectivo", "Débito", "Crédito", "Mercado Pago", "Otro"];
const CHANNEL_OPTIONS = ["Instagram", "Web", "WhatsApp", "Presencial", "Otro"];
const money = (n) =>
  new Intl.NumberFormat("es-UY", { style: "currency", currency: "UYU" }).format(n || 0);
const today = () => new Date().toISOString().slice(0, 10);
const fmtQty = (n) => Number(n || 0).toLocaleString("es-UY", { maximumFractionDigits: 3 });

// Textos que la app agrega automáticamente a las notas; se regeneran al editar.
const SALE_AUTO_NOTE = /\s*Canal: [^.]*\. Costo estimado total: .*?Precio por unidad completa: -?[\d.,]+ UYU\./;
const PURCHASE_AUTO_NOTE = /\s*Compra de [\d.,]+ \S+; costo unitario [\d.,]+ UYU\./;

function splitCategory(type, category) {
  const list = type === "income" ? incomeCategories : expenseCategories;
  const value = String(category || "");
  if (!value) return { category: type === "income" ? "Ventas" : "Materia prima", other: "" };
  if (list.includes(value)) return { category: value, other: "" };
  const prefixed = list.find((c) => c.startsWith("Otros ") && value.startsWith(`${c}: `));
  if (prefixed) return { category: prefixed, other: value.slice(prefixed.length + 2) };
  return { category: "Otro", other: value };
}
function splitMethods(method) {
  const values = (Array.isArray(method) ? method : String(method || "").split(/,\s*/)).filter(Boolean);
  const known = values.filter((v) => PAYMENT_OPTIONS.includes(v) && v !== "Otro");
  const unknown = values.filter((v) => !PAYMENT_OPTIONS.includes(v) || v === "Otro");
  if (!values.length) return { methods: ["Transferencia"], other: "" };
  return { methods: unknown.length ? [...known, "Otro"] : known, other: unknown.filter((v) => v !== "Otro").join(", ") };
}
function splitChannel(channel, isNew) {
  if (!channel) return { channel: isNew ? "Instagram" : "", other: "" };
  if (CHANNEL_OPTIONS.includes(channel) && channel !== "Otro") return { channel, other: "" };
  return { channel: "Otro", other: channel === "Otro" ? "" : channel };
}

export default function MovementModal({
  onClose,
  onSave,
  ingredients = [],
  parties = [],
  initial = null,
  mode = "new",
}) {
  const editing = mode === "edit" && !!initial;
  const kind = initial ? movementKind(initial) : "plain";
  const isSale = editing && kind === "sale";
  const seed = useMemo(() => {
    const m = initial || {};
    const type = m.type === "expense" ? "expense" : "income";
    const cat = splitCategory(type, m.category);
    const pay = splitMethods(initial ? m.method : "Transferencia");
    const ch = splitChannel(initial ? m.channel : "", !initial || mode !== "edit");
    const notes = String(m.notes || "").replace(SALE_AUTO_NOTE, "").replace(PURCHASE_AUTO_NOTE, "").trim();
    return { type, cat, pay, ch, notes };
  }, [initial, mode]);

  const [type, setType] = useState(initial ? seed.type : "income");
  const [buyInventory, setBuyInventory] = useState(kind === "purchase");
  const [itemMode, setItemMode] = useState("existing");
  const [selectedId, setSelectedId] = useState(purchaseIngredientId(initial?.inventoryPurchase));
  const [newItem, setNewItem] = useState({ name: "", unit: "un", min: "0" });
  const [quantity, setQuantity] = useState(String(initial?.inventoryPurchase?.quantity ?? "1"));
  const [unitCost, setUnitCost] = useState(String(initial?.inventoryPurchase?.unitCost ?? ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [inventoryUse, setInventoryUse] = useState(
    kind === "plain" && Array.isArray(initial?.inventoryConsumption)
      ? initial.inventoryConsumption.map((x) => ({ ...x }))
      : [],
  );
  const [otherPayment, setOtherPayment] = useState(seed.pay.other);
  const [otherCategory, setOtherCategory] = useState(seed.cat.other);
  const [otherChannel, setOtherChannel] = useState(seed.ch.other);
  const [paymentMethods, setPaymentMethods] = useState(seed.pay.methods);
  const [party, setParty] = useState({
    name: "", phone: "", email: "", taxId: "", address: "", notes: "",
    ...(initial?.party || {}),
  });
  const [form, setForm] = useState({
    concept: initial?.concept || "",
    category: initial ? seed.cat.category : "Ventas",
    amount: initial?.amount != null ? String(initial.amount) : "",
    date: editing ? initial.date || today() : today(),
    invoice: mode === "edit" ? initial?.invoice || "" : "",
    channel: seed.ch.channel,
    notes: seed.notes,
  });
  // Venta: unidades vendidas y precio sugerido.
  const originalQty = Number(initial?.quantity || 1);
  const [saleQty, setSaleQty] = useState(String(initial?.quantity || 1));
  const [amountTouched, setAmountTouched] = useState(false);
  const unitPrice = isSale ? Number(initial.amount || 0) / originalQty : 0;

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const togglePayment = (value) =>
    setPaymentMethods((p) => (p.includes(value) ? p.filter((x) => x !== value) : [...p, value]));
  // Cantidad que este movimiento ya había consumido (se devuelve al editar).
  const originalUse = (id) =>
    editing
      ? (initial.inventoryConsumption || [])
          .filter((x) => x.ingredientId === id)
          .reduce((s, x) => s + Number(x.quantity || 0), 0)
      : 0;
  const available = (item) => Number(item.stock || 0) + originalUse(item.id);
  const toggleInventory = (item, checked) =>
    setInventoryUse((p) =>
      checked
        ? [...p, { ingredientId: item.id, ingredientName: item.name, unit: item.unit, quantity: isCountUnit(item.unit) ? 1 : Math.min(100, available(item)) }]
        : p.filter((x) => x.ingredientId !== item.id),
    );
  const selected = ingredients.find((i) => i.id === selectedId);
  const purchaseItem =
    selected ||
    (editing && kind === "purchase" && selectedId === purchaseIngredientId(initial.inventoryPurchase)
      ? { id: selectedId, name: initial.inventoryPurchase.name, unit: initial.inventoryPurchase.unit || "un", min: initial.inventoryPurchase.min || 0, missing: true }
      : null);
  const total = Number(quantity || 0) * Number(unitCost || 0);
  const categoryList = type === "income" ? incomeCategories : expenseCategories;
  const changeType = (next) => {
    setType(next);
    setBuyInventory(false);
    update("category", next === "income" ? "Ventas" : "Materia prima");
    if (next === "income" && !form.channel) update("channel", "Instagram");
  };
  const methodValue = () => paymentMethods.map((x) => (x === "Otro" ? otherPayment.trim() : x)).filter(Boolean);

  // Líneas de consumo de una venta, escaladas a las nuevas unidades.
  const saleLines = useMemo(() => {
    if (!isSale) return [];
    const q = Number(saleQty);
    return (initial.inventoryConsumption || []).map((line) => {
      const perUnit = Number(line.quantity || 0) / originalQty;
      return { ...line, quantity: q > 0 ? roundQty(perUnit * q, line.unit) : 0, exact: perUnit * q };
    });
  }, [isSale, saleQty, initial, originalQty]);
  const saleAmount = isSale && !amountTouched ? roundMoney(unitPrice * Number(saleQty || 0)) : Number(form.amount || 0);
  const saleCost =
    isSale && initial.estimatedCost != null
      ? roundMoney((Number(initial.estimatedCost) / originalQty) * Number(saleQty || 0))
      : null;

  /** Construye los datos a guardar; devuelve { data } o { error }. */
  function build() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date || "")) return { error: "Indicá una fecha válida." };
    if (paymentMethods.length === 0) return { error: "Elegí al menos una forma de pago." };
    if (paymentMethods.includes("Otro") && !otherPayment.trim()) return { error: "Indicá cuál es la otra forma de pago." };
    const partyData = { ...party, role: type === "income" && !buyInventory ? "customer" : "supplier" };
    if (isSale) {
      const q = Number(saleQty);
      if (!(q > 0) || !Number.isInteger(q)) return { error: "Las unidades vendidas deben ser un número entero mayor que cero." };
      const bad = saleLines.find((l) => isCountUnit(l.unit) && Math.abs(l.exact - Math.round(l.exact)) > 1e-9);
      if (bad) return { error: `Con ${q} unidad(es) se necesitarían ${fmtQty(bad.exact)} ${bad.unit} de ${bad.ingredientName}; las unidades no se pueden fraccionar.` };
      if (!(saleAmount > 0)) return { error: "El monto de la venta debe ser mayor que cero." };
      if (form.channel === "Otro" && !otherChannel.trim()) return { error: "Indicá el canal de venta." };
      const channel = form.channel === "Otro" ? otherChannel.trim() : form.channel;
      const productName = (String(initial.concept || "").match(/^Venta: (.*) × \d+$/) || [])[1] || String(initial.concept || "Producto").replace(/^Venta:\s*/, "");
      const est = saleCost;
      const autoNote =
        est != null
          ? `Canal: ${channel || "Otro"}. Costo estimado total: ${est.toFixed(2)} UYU · Ganancia estimada total: ${(saleAmount - est).toFixed(2)} UYU · Costo por unidad completa: ${(est / q).toFixed(2)} UYU · Precio por unidad completa: ${(saleAmount / q).toFixed(2)} UYU.`
          : "";
      return {
        data: {
          concept: `Venta: ${productName} × ${q}`,
          amount: roundMoney(saleAmount),
          quantity: q,
          date: form.date,
          invoice: form.invoice.trim(),
          method: methodValue(),
          channel,
          notes: [form.notes.trim(), autoNote].filter(Boolean).join(" "),
          inventoryConsumption: saleLines.map(({ exact: _e, ...l }) => l),
          ...(est != null ? { estimatedCost: est, estimatedProfit: roundMoney(saleAmount - est) } : {}),
          party: partyData,
        },
      };
    }
    if (buyInventory) {
      if (!(Number(quantity) > 0) || !(Number(unitCost) > 0)) return { error: "Completá la cantidad y el costo por unidad." };
      if (itemMode === "existing" && !purchaseItem) return { error: "Seleccioná el insumo comprado." };
      if (itemMode === "new" && !newItem.name.trim()) return { error: "Escribí el nombre del nuevo insumo." };
      const item = itemMode === "existing" ? purchaseItem : { id: null, name: newItem.name.trim(), unit: newItem.unit, min: Number(newItem.min || 0) };
      if (isCountUnit(item.unit) && !Number.isInteger(Number(quantity))) return { error: "Las compras por unidades requieren cantidades enteras." };
      const autoNote = `Compra de ${quantity} ${item.unit}; costo unitario ${unitCost} UYU.`;
      return {
        data: {
          ...form,
          channel: "",
          method: methodValue(),
          type: "expense",
          category: "Materia prima",
          concept: `Compra de inventario: ${item.name}`,
          amount: Number(total.toFixed(2)),
          notes: [form.notes.trim(), autoNote].filter(Boolean).join(" "),
          inventoryPurchase: {
            ...(editing ? initial.inventoryPurchase : {}),
            mode: itemMode,
            ingredientId: item.id,
            ...(item.id ? { normalizedName: item.id } : {}),
            name: item.name,
            unit: item.unit,
            min: Number(item.min || 0),
            quantity: Number(quantity),
            unitCost: Number(unitCost),
            totalCost: Number(total.toFixed(2)),
          },
          party: partyData,
        },
      };
    }
    if (!form.concept.trim()) return { error: "Escribí un concepto." };
    if (!(Number(form.amount) > 0)) return { error: "El monto debe ser mayor que cero." };
    if ((form.category === "Otro" || form.category.startsWith("Otros ")) && !otherCategory.trim()) return { error: "Indicá la categoría." };
    if (type === "income" && form.channel === "Otro" && !otherChannel.trim()) return { error: "Indicá el canal de venta." };
    for (const line of inventoryUse) {
      const q = Number(line.quantity);
      if (!(q > 0)) return { error: `Indicá una cantidad válida para ${line.ingredientName}.` };
      if (isCountUnit(line.unit) && !Number.isInteger(q)) return { error: `La cantidad de ${line.ingredientName} debe ser entera.` };
      const item = ingredients.find((i) => i.id === line.ingredientId);
      if (item && q > available(item) + 1e-9) return { error: `Stock insuficiente de ${item.name}: disponible ${fmtQty(available(item))} ${item.unit}.` };
    }
    return {
      data: {
        ...form,
        concept: form.concept.trim(),
        invoice: form.invoice.trim(),
        notes: form.notes.trim(),
        type,
        amount: Number(form.amount),
        method: methodValue(),
        category:
          form.category === "Otro"
            ? otherCategory.trim()
            : form.category.startsWith("Otros ")
              ? `${form.category}: ${otherCategory.trim()}`
              : form.category,
        channel: type === "income" ? (form.channel === "Otro" ? otherChannel.trim() : form.channel) : "",
        inventoryConsumption: inventoryUse.map((x) => ({ ...x, quantity: Number(x.quantity) })),
        party: partyData,
      },
    };
  }

  // Vista previa del impacto en inventario (nuevo vs. original).
  const impact = useMemo(() => {
    const res = build();
    if (!res.data) return [];
    const candidate = { ...res.data };
    if (candidate.inventoryPurchase && !candidate.inventoryPurchase.ingredientId)
      candidate.inventoryPurchase = { ...candidate.inventoryPurchase, ingredientId: `nuevo:${candidate.inventoryPurchase.name}` };
    try {
      return netEffects(editing ? initial : null, candidate).filter((d) => Math.abs(d.stock) > 1e-9);
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, type, buyInventory, itemMode, selectedId, newItem, quantity, unitCost, inventoryUse, saleQty, paymentMethods, otherPayment, otherCategory, otherChannel]);

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const res = build();
    if (res.error) {
      setError(res.error);
      return;
    }
    setError("");
    setSaving(true);
    try {
      const result = await onSave(res.data);
      if (result && result.error) setError(result.error);
      else if (result !== null && result !== false) onClose();
    } finally {
      setSaving(false);
    }
  };

  const title = editing ? "Editar movimiento" : mode === "duplicate" ? "Duplicar movimiento" : "Nuevo movimiento";
  const missingLines = inventoryUse.filter((l) => !ingredients.some((i) => i.id === l.ingredientId));

  const paymentField = (
    <label>
      Forma de pago
      <div className="multi-choice-list">
        {PAYMENT_OPTIONS.map((x) => (
          <label className="check-label" key={x}>
            <input type="checkbox" checked={paymentMethods.includes(x)} onChange={() => togglePayment(x)} />
            {x}
          </label>
        ))}
      </div>
      {paymentMethods.includes("Otro") && (
        <input required value={otherPayment} onChange={(e) => setOtherPayment(e.target.value)} placeholder="¿Cuál otra forma de pago?" />
      )}
      <small className="muted">Podés seleccionar más de una forma de pago.</small>
    </label>
  );
  const channelField = (
    <label>
      Canal de venta
      <select value={form.channel} onChange={(e) => update("channel", e.target.value)}>
        {editing && <option value="">Sin especificar</option>}
        {CHANNEL_OPTIONS.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      {form.channel === "Otro" && (
        <input required value={otherChannel} onChange={(e) => setOtherChannel(e.target.value)} placeholder="¿Cuál es el canal?" />
      )}
    </label>
  );
  const invoiceAndNotes = (
    <>
      <label className="span-2">
        N.º de factura / comprobante
        <input value={form.invoice} onChange={(e) => update("invoice", e.target.value)} placeholder="Ej. e-Factura A 000123" />
      </label>
      <label className="span-2">
        Notas (opcional)
        <textarea rows="2" value={form.notes} onChange={(e) => update("notes", e.target.value)} placeholder="Observaciones…" />
      </label>
    </>
  );

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal movement-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <p className="eyebrow">{editing ? "EDICIÓN CONTABLE" : "REGISTRO CONTABLE"}</p>
            <h2>{title}</h2>
            <p className="muted">
              {editing
                ? "Los cambios recalculan stock, costo promedio y estadísticas del cliente o proveedor."
                : "Ingresos, gastos y compras de inventario en un mismo lugar."}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} type="button" aria-label="Cerrar">
            <X />
          </button>
        </div>

        {editing && kind !== "plain" ? (
          <div className="edit-kind-banner">
            <Lock size={15} />
            <span>
              {kind === "sale" ? (
                <>
                  <b>Venta de producto.</b> Podés cambiar unidades, monto, fecha, pago y cliente. Los insumos se recalculan en proporción.
                </>
              ) : (
                <>
                  <b>Compra de inventario.</b> Podés cambiar insumo, cantidad y costo; el stock y el costo promedio se ajustan automáticamente.
                </>
              )}
            </span>
          </div>
        ) : (
          <>
            <div className="type-switch">
              <button type="button" className={type === "income" ? "selected income" : ""} onClick={() => changeType("income")}>
                ＋ {editing ? "Ingreso" : "Registrar ingreso"}
              </button>
              <button type="button" className={type === "expense" ? "selected expense" : ""} onClick={() => changeType("expense")}>
                − {editing ? "Gasto" : "Registrar gasto"}
              </button>
            </div>
            {type === "expense" && !editing && (
              <label className="inventory-purchase-toggle">
                <input
                  type="checkbox"
                  checked={buyInventory}
                  onChange={(e) => {
                    setBuyInventory(e.target.checked);
                    if (e.target.checked) update("category", "Materia prima");
                  }}
                />
                <PackagePlus size={17} />
                <span>
                  <b>Es una compra de inventario</b>
                  <small>Actualiza el stock y registra el gasto del período automáticamente.</small>
                </span>
              </label>
            )}
          </>
        )}

        <form onSubmit={submit} noValidate>
          {isSale ? (
            <div className="form-grid">
              <label>
                Unidades vendidas
                <input type="number" min="1" step="1" value={saleQty} onChange={(e) => setSaleQty(e.target.value)} />
              </label>
              <label>
                Monto total (UYU)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amountTouched ? form.amount : String(saleAmount)}
                  onChange={(e) => {
                    setAmountTouched(true);
                    update("amount", e.target.value);
                  }}
                />
                <small className="muted">Precio unitario registrado: {money(unitPrice)}</small>
              </label>
              <label>
                Fecha
                <input type="date" required value={form.date} onChange={(e) => update("date", e.target.value)} />
              </label>
              {channelField}
              {paymentField}
              <div className="sale-edit-summary">
                <div>
                  <span>Costo estimado</span>
                  <b>{saleCost != null ? money(saleCost) : "—"}</b>
                </div>
                <div>
                  <span>Ganancia estimada</span>
                  <b className={saleCost != null && saleAmount - saleCost < 0 ? "expense" : "income"}>
                    {saleCost != null ? money(saleAmount - saleCost) : "—"}
                  </b>
                </div>
              </div>
              {invoiceAndNotes}
            </div>
          ) : buyInventory ? (
            <div className="form-grid">
              {!editing && (
                <label className="span-2">
                  ¿Qué vas a comprar?
                  <div className="filter-tabs inventory-mode-tabs">
                    <button type="button" className={itemMode === "existing" ? "on" : ""} onClick={() => setItemMode("existing")}>
                      Insumo existente
                    </button>
                    <button type="button" className={itemMode === "new" ? "on" : ""} onClick={() => setItemMode("new")}>
                      Crear insumo
                    </button>
                  </div>
                </label>
              )}
              {itemMode === "existing" ? (
                <label className="span-2">
                  Artículo del inventario
                  <select required value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                    <option value="">Seleccioná un insumo existente…</option>
                    {purchaseItem?.missing && <option value={purchaseItem.id}>{purchaseItem.name} · (ya no existe en inventario)</option>}
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} · stock: {fmtQty(i.stock)} {i.unit}
                      </option>
                    ))}
                  </select>
                  {ingredients.length === 0 && <small className="muted">Todavía no hay insumos. Elegí “Crear insumo”.</small>}
                </label>
              ) : (
                <>
                  <label className="span-2">
                    Nombre del nuevo insumo
                    <input required value={newItem.name} onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))} placeholder="Ej. Harina 0000" />
                  </label>
                  <label>
                    Unidad
                    <select value={newItem.unit} onChange={(e) => setNewItem((p) => ({ ...p, unit: e.target.value }))}>
                      {["g", "kg", "ml", "l", "un"].map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Stock mínimo
                    <input type="number" min="0" value={newItem.min} onChange={(e) => setNewItem((p) => ({ ...p, min: e.target.value }))} />
                  </label>
                </>
              )}
              <label>
                Cantidad comprada
                <input type="number" required min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </label>
              <label>
                Costo por unidad (UYU)
                <input type="number" required min="0.01" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="0,00" />
              </label>
              <label>
                Fecha
                <input type="date" required value={form.date} onChange={(e) => update("date", e.target.value)} />
              </label>
              {paymentField}
              {invoiceAndNotes}
              <div className="span-2 inventory-purchase-total">
                <span>Total de la compra · se registrará como gasto</span>
                <b>{money(total)}</b>
              </div>
            </div>
          ) : (
            <div className="form-grid">
              <label className="span-2">
                Concepto
                <input
                  autoFocus
                  required
                  value={form.concept}
                  onChange={(e) => update("concept", e.target.value)}
                  placeholder={type === "income" ? "Ej. Venta torta de cumpleaños" : "Ej. Pago de servicios"}
                />
              </label>
              <label>
                Monto (UYU)
                <input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => update("amount", e.target.value)} placeholder="0,00" />
              </label>
              <label>
                Fecha
                <input required type="date" value={form.date} onChange={(e) => update("date", e.target.value)} />
              </label>
              <label>
                Categoría
                <select value={form.category} onChange={(e) => update("category", e.target.value)}>
                  {categoryList.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                  <option value="Otro">Otro</option>
                </select>
                {(form.category === "Otro" || form.category.startsWith("Otros ")) && (
                  <input required value={otherCategory} onChange={(e) => setOtherCategory(e.target.value)} placeholder="¿Cuál es la categoría?" />
                )}
              </label>
              {paymentField}
              {type === "income" && channelField}
              {invoiceAndNotes}
            </div>
          )}

          {!buyInventory && !isSale && (ingredients.length > 0 || inventoryUse.length > 0) && (
            <section className="span-2 inventory-consumption-picker">
              <div>
                <b>¿Utilizaste algo del inventario?</b>
                <p className="muted">
                  {editing
                    ? "Podés cambiar cantidades, agregar o quitar insumos. Solo se ajusta la diferencia con lo que ya se había descontado."
                    : "Seleccioná uno o varios insumos. Se descontarán al guardar este movimiento."}
                </p>
              </div>
              {missingLines.map((line) => (
                <div className="inventory-consumption-row" key={line.ingredientId}>
                  <label className="check-label">
                    <input type="checkbox" checked onChange={() => setInventoryUse((p) => p.filter((x) => x.ingredientId !== line.ingredientId))} />
                    {line.ingredientName} <small>· {fmtQty(line.quantity)} {line.unit} · el insumo ya no existe</small>
                  </label>
                </div>
              ))}
              {ingredients.map((item) => {
                const line = inventoryUse.find((x) => x.ingredientId === item.id);
                const avail = available(item);
                return (
                  <div className="inventory-consumption-row" key={item.id}>
                    <label className="check-label">
                      <input type="checkbox" checked={!!line} disabled={!line && avail <= 0} onChange={(e) => toggleInventory(item, e.target.checked)} />
                      {item.name} <small>· disponible: {fmtQty(avail)} {item.unit}</small>
                    </label>
                    {line && (
                      <label className="inventory-consumption-qty">
                        Cantidad ({item.unit})
                        <input
                          type="number"
                          min={isCountUnit(item.unit) ? "1" : "0.01"}
                          step={isCountUnit(item.unit) ? "1" : "0.01"}
                          max={avail}
                          value={line.quantity}
                          onChange={(e) => setInventoryUse((p) => p.map((x) => (x.ingredientId === item.id ? { ...x, quantity: e.target.value } : x)))}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {isSale && saleLines.length > 0 && (
            <section className="span-2 inventory-consumption-picker">
              <div>
                <b>
                  <Boxes size={15} /> Insumos de esta venta
                </b>
                <p className="muted">Se recalculan en proporción a las unidades vendidas.</p>
              </div>
              {saleLines.map((l) => (
                <div className="inventory-consumption-row" key={l.ingredientId}>
                  <span>{l.ingredientName}</span>
                  <b>
                    {fmtQty(l.quantity)} {l.unit}
                  </b>
                </div>
              ))}
            </section>
          )}

          <PartyFields role={type === "income" && !buyInventory ? "customer" : "supplier"} parties={parties} value={party} onChange={setParty} />

          {impact.length > 0 && (
            <div className="impact-preview">
              <div className="impact-title">
                <Info size={15} />
                <b>{editing ? "Ajustes de inventario al guardar" : "Impacto en inventario"}</b>
              </div>
              <ul>
                {impact.map((d) => (
                  <li key={d.ingredientId}>
                    {d.stock > 0 ? <ArrowUpRight size={14} className="income" /> : <ArrowDownRight size={14} className="expense" />}
                    <span>{d.name}</span>
                    <b className={d.stock > 0 ? "income" : "expense"}>
                      {d.stock > 0 ? "+" : "−"}
                      {fmtQty(Math.abs(d.stock))} {d.unit}
                    </b>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <div className="form-error" role="alert">
              <ReceiptText size={15} /> {error}
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn-primary" type="submit" disabled={saving}>
              {saving
                ? "Guardando…"
                : editing
                  ? "Guardar cambios"
                  : buyInventory
                    ? "Registrar compra y actualizar stock"
                    : "Guardar movimiento"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
