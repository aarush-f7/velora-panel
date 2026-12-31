# Velora Panel

MERN operations panel for Velora skincare and perfume inventory, customers, and orders.

## Currency & Money Storage (Important)

- **All monetary fields in the database and API are integer paise** (`1 INR = 100 paise`).
  - Example: `₹1,200.00` is sent and stored as `120000`.
  - Applies to: `Product.variants[].price`, `Customer.totalSpent`, `Order.items[].unitPrice`, `Order.items[].lineTotal`, `Order.subtotal`, `Order.discount`, `Order.shippingFee`, and `Order.total`.
- **The frontend must divide by `100` only for display** (e.g., `(amountPaise / 100).toFixed(2)`).
- Always send integer paise values to write APIs (floats are rejected with `400`).

## Data Safety & Audit Rules

- **Soft Delete:** `DELETE /api/products/:id` and `DELETE /api/customers/:id` (Admin only) mark records with `isDeleted: true`, `deletedAt`, and `deletedBy` instead of hard-deleting them, preserving historical order references.
- **Strict SKU Uniqueness:** `variants.sku` is uniquely indexed across all products, **including soft-deleted products**.
- **Audit Logs:** `GET /api/audit-logs` (Admin only, paginated max 50) tracks who did what and when. IP addresses are never stored or returned, and email addresses are masked because the demo admin login is public.
- **Demo Mode:** When `DEMO_MODE=true`, all delete endpoints are blocked on the server with `403`.
