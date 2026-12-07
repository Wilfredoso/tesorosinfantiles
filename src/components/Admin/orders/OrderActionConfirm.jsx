import React from 'react'
import ConfirmDialog from '../../UI/ConfirmDialog.jsx'
import { groupItemsByProduct } from '../../../lib/orderStatus.js'

function StockList({ order }) {
  return (
    <ul className="list-disc space-y-0.5 pl-5">
      {groupItemsByProduct(order.items).map((g) => (
        <li key={g.key}>
          {g.name} × {g.quantity}
        </li>
      ))}
    </ul>
  )
}

// Texto de confirmación según la acción y su efecto real sobre el stock.
export default function OrderActionConfirm({ order, action, onExecute, onClose }) {
  const name = order.customer_name
  let title
  let confirmLabel
  let body

  switch (action.key) {
    case 'accept':
      title = `Aceptar pedido de ${name}`
      confirmLabel = 'Aceptar pedido'
      body = (
        <>
          <p>Se verificará el stock actual y se descontará:</p>
          <StockList order={order} />
          <p>Si algún producto no tiene stock suficiente, el pedido no se acepta y no se modifica ningún producto.</p>
        </>
      )
      break
    case 'recover':
      title = `Recuperar pedido de ${name}`
      confirmLabel = 'Recuperar y aceptar'
      body = (
        <>
          <p>El pedido volverá a estado Aceptado. Se verificará nuevamente el stock y se descontará:</p>
          <StockList order={order} />
        </>
      )
      break
    case 'cancel':
      title = `Cancelar pedido de ${name}`
      confirmLabel = 'Cancelar pedido'
      body = order.stock_deducted ? (
        <>
          <p>Este pedido ya descontó stock. Al cancelarlo se restaurará:</p>
          <StockList order={order} />
        </>
      ) : (
        <p>Este pedido no tiene stock descontado: el inventario no cambia.</p>
      )
      break
    default:
      title = `Eliminar pedido de ${name}`
      confirmLabel = 'Eliminar pedido'
      body = (
        <p>
          Se eliminará el pedido de forma definitiva. El inventario no cambia. Esta acción no se puede deshacer.
        </p>
      )
  }

  return (
    <ConfirmDialog title={title} confirmLabel={confirmLabel} onConfirm={() => onExecute(order, action)} onClose={onClose}>
      {body}
    </ConfirmDialog>
  )
}
