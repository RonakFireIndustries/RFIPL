import apiClient from './client';

export function getProductionOrders(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/production-orders${qs ? '?' + qs : ''}`, null, token);
}

export function getProductionOrder(token, id) {
  return apiClient('GET', `/production-orders/${id}`, null, token);
}

export function createProductionOrder(data, token) {
  return apiClient('POST', '/production-orders', data, token);
}

export function updateProductionOrder(id, data, token) {
  return apiClient('PUT', `/production-orders/${id}`, data, token);
}

export function startProductionOrder(id, token) {
  return apiClient('PATCH', `/production-orders/${id}/start`, {}, token);
}

export function cancelProductionOrder(id, token) {
  return apiClient('PATCH', `/production-orders/${id}/cancel`, {}, token);
}

export function completeProductionOrder(id, token) {
  return apiClient('POST', `/production-orders/${id}/complete`, {}, token);
}

export function getProductionConsumptions(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/production-consumptions${qs ? '?' + qs : ''}`, null, token);
}

export function getProductionOutputs(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/production-outputs${qs ? '?' + qs : ''}`, null, token);
}

export function getProductionWastage(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/production-wastage${qs ? '?' + qs : ''}`, null, token);
}

export function getQualityInspections(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/quality-inspections${qs ? '?' + qs : ''}`, null, token);
}

export function createQualityInspection(data, token) {
  return apiClient('POST', '/quality-inspections', data, token);
}

export function getBillsOfMaterials(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/bills-of-materials${qs ? '?' + qs : ''}`, null, token);
}

export function getBillOfMaterials(token, id) {
  return apiClient('GET', `/bills-of-materials/${id}`, null, token);
}

export function createBillOfMaterials(data, token) {
  return apiClient('POST', '/bills-of-materials', data, token);
}

export function getFinishedProducts(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/finished-products${qs ? '?' + qs : ''}`, null, token);
}

export function getFinishedProduct(token, id) {
  return apiClient('GET', `/finished-products/${id}`, null, token);
}