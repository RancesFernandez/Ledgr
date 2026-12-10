// Lógica pura (sin Firebase) para calcular cómo un movimiento afecta al
// inventario y a los clientes/proveedores. Se usa al crear, editar y eliminar
// movimientos para que stock, costo promedio y estadísticas queden coherentes.
import { isCountUnit } from "./recipe";

const EPS = 1e-9;

/** Normaliza un texto para usarlo como ID de documento (sin tildes, minúsculas). */
export function slugify(value, max = 80) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, max);
}

/** Clave de comparación de nombres (ignora mayúsculas, tildes y espacios extra). */
export const nameKey = (value) => slugify(value, 200);

/** Redondeo de cantidades de stock según la unidad. */
export function roundQty(value, unit) {
  if (isCountUnit(unit)) return Math.round(value);
  return Math.round((Number(value) + Number.EPSILON) * 1e8) / 1e8;
}

export const roundMoney = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

/** Tipo funcional del movimiento. */
export function movementKind(m) {
  if (!m) return "plain";
  if (m.inventoryPurchase) return "purchase";
  if (m.recipeId || (m.category === "Ventas" && Number(m.quantity) > 0 && m.inventoryConsumption?.length && String(m.concept || "").startsWith("Venta:")))
    return "sale";
  return "plain";
}

/** ID real del insumo de una compra (compatibilidad con registros antiguos). */
export function purchaseIngredientId(purchase) {
  if (!purchase) return "";
  return purchase.ingredientId || purchase.normalizedName || "";
}

/**
 * Efectos de un movimiento sobre el inventario, agrupados por insumo.
 * stock: variación de stock. value: variación del valor de inventario
 * proveniente de compras (para el costo promedio ponderado). consumed: parte de
 * la variación de stock que corresponde a consumos (se valoriza al costo actual).
 */
export function movementEffects(m) {
  const effects = {};
  const touch = (id, meta) => {
    if (!effects[id])
      effects[id] = { ingredientId: id, name: meta.name || "Insumo", unit: meta.unit || "un", stock: 0, value: 0, consumed: 0 };
    return effects[id];
  };
  if (!m) return effects;
  for (const line of Array.isArray(m.inventoryConsumption) ? m.inventoryConsumption : []) {
    const qty = Number(line?.quantity || 0);
    if (!line?.ingredientId || !(qty > 0)) continue;
    const e = touch(line.ingredientId, { name: line.ingredientName, unit: line.unit });
    e.stock -= qty;
    e.consumed -= qty;
  }
  const p = m.inventoryPurchase;
  const pid = purchaseIngredientId(p);
  if (p && pid && Number(p.quantity) > 0) {
    const e = touch(pid, { name: p.name, unit: p.unit });
    e.stock += Number(p.quantity);
    e.value += Number(p.totalCost ?? Number(p.quantity) * Number(p.unitCost || 0));
    e.unitCost = Number(p.unitCost || 0) || Number(p.totalCost || 0) / Number(p.quantity);
  }
  return effects;
}

/** Diferencia neta entre el estado nuevo y el anterior (nuevo − anterior). */
export function netEffects(oldMovement, newMovement) {
  const before = movementEffects(oldMovement);
  const after = movementEffects(newMovement);
  const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out = [];
  for (const id of ids) {
    const a = after[id] || { stock: 0, value: 0, consumed: 0 };
    const b = before[id] || { stock: 0, value: 0, consumed: 0 };
    const meta = after[id] || before[id];
    const delta = {
      ingredientId: id,
      name: meta.name,
      unit: meta.unit,
      stock: a.stock - b.stock,
      value: a.value - b.value,
      consumed: a.consumed - b.consumed,
      // Costo unitario de la compra en su versión nueva (si la hay).
      newUnitCost: after[id]?.unitCost,
    };
    if (Math.abs(delta.stock) > EPS || Math.abs(delta.value) > EPS) out.push(delta);
  }
  return out;
}

/**
 * Aplica una variación neta sobre un insumo. Devuelve { stock, cost } o lanza un
 * error descriptivo si el stock quedaría negativo o fraccionado en unidades.
 */
export function applyEffect(ingredient, delta) {
  const stock = Number(ingredient.stock || 0);
  const cost = Number(ingredient.cost || 0);
  const unit = ingredient.unit || delta.unit;
  let nextStock = roundQty(stock + delta.stock, unit);
  if (nextStock < 0 && nextStock > -1e-6) nextStock = 0;
  if (nextStock < 0) {
    const name = ingredient.name || delta.name;
    throw new Error(
      `Stock insuficiente de ${name}: hay ${stock} ${unit} y el cambio requiere ${roundQty(-delta.stock, unit)} ${unit}.`,
    );
  }
  if (isCountUnit(unit) && !Number.isInteger(nextStock))
    throw new Error(`El stock de ${ingredient.name || delta.name} debe quedar en unidades enteras.`);
  // Valor de inventario: compras al costo real, consumos al costo promedio vigente.
  const purchasedQty = delta.stock - delta.consumed;
  let nextCost = cost;
  if (Math.abs(purchasedQty) > EPS || Math.abs(delta.value) > EPS) {
    const nextValue = stock * cost + delta.consumed * cost + delta.value;
    if (nextStock > EPS && nextValue > EPS) nextCost = nextValue / nextStock;
    // Al editar una compra, el costo promedio no puede quedar fuera del rango
    // entre el costo vigente y el nuevo costo unitario de esa compra (evita
    // distorsiones cuando parte de lo comprado ya se consumió).
    if (Number(delta.newUnitCost) > 0) {
      const lo = Math.min(cost || delta.newUnitCost, delta.newUnitCost);
      const hi = Math.max(cost || delta.newUnitCost, delta.newUnitCost);
      nextCost = Math.min(hi, Math.max(lo, nextCost));
    }
  }
  nextCost = Math.round(nextCost * 1e8) / 1e8;
  return { stock: nextStock, cost: nextCost };
}

/** Insignia de cliente según volumen (mismo criterio que el alta original). */
export function partyBadge(role, totalAmount, purchaseCount) {
  if (role !== "customer") return "";
  if (Number(totalAmount) >= 20000) return "Cliente destacado";
  if (Number(purchaseCount) >= 5) return "Frecuente";
  return "";
}

/**
 * Busca un cliente/proveedor existente por nombre (ignorando mayúsculas y
 * tildes) para no duplicarlo. Devuelve su ID real o uno nuevo y estable.
 */
export function resolvePartyId(parties, party) {
  const role = party?.role === "supplier" ? "supplier" : "customer";
  const name = String(party?.name || "").trim();
  if (!name) return "";
  if (party.id && parties.some((p) => p.id === party.id && p.role === role)) return party.id;
  const key = nameKey(name);
  const existing = parties.find((p) => p.role === role && nameKey(p.name) === key);
  if (existing) return existing.id;
  const slug = slugify(name, 70);
  return slug ? `${role}-${slug}` : "";
}

/** Contribución de un movimiento a las estadísticas de su cliente/proveedor. */
export function partyContribution(m) {
  if (!m?.partyId) return null;
  const role = m.partyRole || m.party?.role || "customer";
  return {
    partyId: m.partyId,
    role,
    amount: Number(m.amount || 0),
    purchases: role === "customer" ? 1 : 0,
    operations: 1,
  };
}

/** Variación neta de estadísticas por cliente/proveedor entre dos versiones. */
export function partyDeltas(oldMovement, newMovement) {
  const map = {};
  const add = (c, sign) => {
    if (!c) return;
    const d = (map[c.partyId] ||= { partyId: c.partyId, role: c.role, amount: 0, purchases: 0, operations: 0 });
    d.amount += sign * c.amount;
    d.purchases += sign * c.purchases;
    d.operations += sign * c.operations;
  };
  add(partyContribution(oldMovement), -1);
  add(partyContribution(newMovement), 1);
  return Object.values(map).filter(
    (d) => Math.abs(d.amount) > EPS || d.purchases !== 0 || d.operations !== 0,
  );
}

/** Aplica una variación a un documento de cliente/proveedor. */
export function applyPartyDelta(party, delta) {
  const totalAmount = roundMoney(Math.max(0, Number(party.totalAmount || 0) + delta.amount));
  const purchaseCount = Math.max(0, Number(party.purchaseCount || 0) + delta.purchases);
  const operationCount = Math.max(0, Number(party.operationCount || 0) + delta.operations);
  return {
    totalAmount,
    purchaseCount,
    operationCount,
    badge: partyBadge(party.role, totalAmount, purchaseCount),
  };
}

/** Quita valores undefined (Firestore no los admite). */
export function clean(obj) {
  if (Array.isArray(obj)) return obj.map(clean);
  if (obj && typeof obj === "object" && obj.constructor === Object) {
    const out = {};
    for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = clean(v);
    return out;
  }
  return obj;
}

/** Campos de movimiento permitidos por las reglas de Firestore. */
export const MOVEMENT_FIELDS = [
  "type", "concept", "category", "amount", "date", "invoice", "method", "notes",
  "recipeId", "quantity", "estimatedCost", "estimatedProfit", "channel", "party",
  "partyId", "partyRole", "inventoryPurchase", "inventoryConsumption",
];

export function pickMovementFields(data) {
  const out = {};
  for (const k of MOVEMENT_FIELDS) if (data[k] !== undefined) out[k] = data[k];
  return clean(out);
}

/** Texto de método de pago (admite string o lista). */
export const methodText = (method) =>
  Array.isArray(method) ? method.filter(Boolean).join(", ") : method || "";

/** Fecha de un Timestamp de Firestore, Date o string. */
export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** ¿El movimiento fue editado después de crearse? */
export function wasEdited(m) {
  const c = toDate(m?.createdAt), u = toDate(m?.updatedAt);
  return !!(c && u && u.getTime() - c.getTime() > 5000);
}
