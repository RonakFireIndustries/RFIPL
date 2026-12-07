import apiClient from './client';

function toQuery(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.append(key, value);
    }
  });
  const text = query.toString();
  return text ? `?${text}` : '';
}

// ------------------------------------------------------------
// Customers
// ------------------------------------------------------------

export function getCustomers(token, params = {}) {
  return apiClient('GET', `/customers${toQuery(params)}`, null, token);
}

// ------------------------------------------------------------
// Sales orders (manual and Ronakfire webhook imports)
// ------------------------------------------------------------

export function getSalesOrders(token, params = {}) {
  return apiClient('GET', `/sales-orders${toQuery(params)}`, null, token);
}

export function getSalesOrder(id, token) {
  return apiClient('GET', `/sales-orders/${id}`, null, token);
}
