# Edición de movimientos y mejoras (diciembre 2026)

## Edición de movimientos
Cada movimiento se puede **editar**, **duplicar** y **eliminar** desde la tabla (íconos de acción) o desde el detalle.
Al guardar, una **única transacción de Firestore** revierte el efecto anterior y aplica el nuevo, así nunca queda nada a medias:

| Tipo de movimiento | Qué se puede editar | Qué se recalcula |
|---|---|---|
| Ingreso / gasto común | Tipo, concepto, monto, fecha, categoría, pago, canal, comprobante, notas, cliente/proveedor, insumos usados | Stock de los insumos (solo la diferencia), cliente/proveedor |
| Venta de producto | Unidades, monto (sugerido con el precio unitario registrado), fecha, canal, pago, cliente, notas | Insumos consumidos (en proporción), costo y ganancia estimados, nota automática, stock, cliente |
| Compra de inventario | Insumo, cantidad, costo unitario, fecha, pago, proveedor, notas | Stock, **costo promedio ponderado** del insumo, monto del gasto, proveedor |

- Si un cambio deja algún insumo con stock negativo, no se guarda y se muestra el motivo dentro del formulario.
- Antes de guardar se ve una **vista previa del impacto en inventario** (por ejemplo, “Harina +2 kg”).
- Cada ajuste deja un registro en el historial de stock (`stockMovements`) con el motivo “Edición de movimiento…” o “Eliminación de movimiento…”.
- Los totales del cliente o proveedor (`totalAmount`, compras, operaciones, insignia) se ajustan. Si se cambia de cliente, se le resta al anterior y se le suma al nuevo.
- Los movimientos editados muestran la etiqueta “Editado” y la fecha de la última edición.

## Compatibilidad con los datos existentes
- **No se agregaron campos nuevos** a los movimientos: todo usa campos que las reglas actuales ya permiten (`inventoryConsumption`, `inventoryPurchase`, `party`, etc.). Los datos guardados se leen igual que antes.
- Las compras antiguas de “insumo nuevo” tenían `ingredientId: null`. Ahora se usa `normalizedName` como respaldo, por lo que también se revierten bien al editarlas o eliminarlas. Antes, eliminar esas compras no descontaba el stock.
- Los movimientos viejos sin vínculo con el inventario (por ejemplo, una merma registrada antes de esta versión) se pueden editar, pero solo se cambian sus datos financieros.
- Los clientes y proveedores existentes se reconocen por nombre (sin distinguir mayúsculas ni tildes), así que no se duplican aunque sus IDs antiguos se hayan generado con la normalización anterior.

## Errores corregidos
- **Normalización de nombres**: la expresión regular `[\\u0300-\\u036f]` eliminaba letras mayúsculas, dígitos y las letras “u” y “f”. Así, “Harina 0000” se guardaba con el ID `arina`. Ahora se usa la normalización correcta y se reutiliza el registro existente por nombre.
- **Mermas y compras desde Inventario**: ahora quedan vinculadas al movimiento financiero, así que eliminarlas o editarlas revierte el stock.
- **Compras desde Inventario**: ahora usan costo promedio ponderado, igual que las compras desde Movimientos. Antes reemplazaban el costo.
- **Reportes**: el nombre del mes siempre mostraba “Mes seleccionado” por un `\\d` mal escapado.
- **`firestore.rules`**: tenía un `\n` literal que podía impedir publicar las reglas.
- Los gastos ya no guardan un canal de venta.
- Se quitó una clave `channel` duplicada en la venta.
- El aviso emergente ya no se cierra antes de tiempo cuando se muestran varios seguidos.
- Las ventas en modo demo ahora guardan el costo y la ganancia estimados.
- En el panel Resumen, el ranking de margen usa el precio y el costo reales del producto.

## Mejoras de la página
- **Movimientos**:
  - Cuatro indicadores: ingresos, egresos, balance con margen y ticket promedio.
  - Filtros por período (este mes, mes anterior, últimos 30 días, año o rango personalizado), categoría y forma de pago.
  - Orden por fecha o monto.
  - Búsqueda también por cliente, notas y método.
  - Columna de cliente o proveedor y etiquetas Venta, Compra de stock, Usa inventario y Editado.
  - Se puede hacer clic en una fila para ver el detalle.
  - La exportación a Excel incluye cliente, notas y totales.
- **Reportes**:
  - Tendencia de 6 meses.
  - Gastos por categoría e ingresos por canal.
  - Productos más vendidos, con unidades y ganancia estimada.
  - Mejores clientes.
  - Exportación del reporte a Excel en varias hojas.
- **Resumen**: comparación de ingresos, gastos y resultado contra el mes anterior. Los movimientos recientes se ordenan por fecha.

## Archivos principales
- `src/utils/movementEffects.js` (nuevo): lógica pura del impacto en stock, costo y clientes.
- `src/App.jsx`: `updateMovement`, `deleteMovement` y `commitMovementChange` (transaccional), más las correcciones.
- `src/components/MovementModal.jsx`: modos nuevo, editar y duplicar.
- `src/components/Movements.jsx`, `Reports.jsx`, `Dashboard.jsx`, `styles.css`.

## Nota sobre el costo promedio
Si se edita el precio de una compra cuyo stock ya se consumió en parte, el costo promedio se ajusta de forma aproximada. Siempre queda entre el costo vigente y el nuevo costo unitario de la compra, porque no hay un historial completo de valuación para recalcularlo exactamente.

## Publicación
No hace falta cambiar las reglas para que esta versión funcione. Sí conviene volver a publicar `firestore.rules`, que ahora no tiene el `\n` literal.
