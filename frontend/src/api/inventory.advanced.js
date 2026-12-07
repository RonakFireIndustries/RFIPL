import apiClient from './client';

export function getInventoryUnits(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/inventory-units${qs ? '?' + qs : ''}`, null, token);
}

export function getInventoryUnit(id, token) {
  return apiClient('GET', `/inventory-units/${id}`, null, token);
}

export function createInventoryUnit(data, token) {
  return apiClient('POST', '/inventory-units', data, token);
}

export function updateInventoryUnit(id, data, token) {
  return apiClient('PUT', `/inventory-units/${id}`, data, token);
}

export function deleteInventoryUnit(id, token) {
  return apiClient('DELETE', `/inventory-units/${id}`, null, token);
}

export function getInventoryUnitConversions(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/inventory-units/${params.unitId || ''}/conversions${qs}`, null, token);
}

export function createInventoryUnitConversion(unitId, data, token) {
  return apiClient('POST', `/inventory-units/${unitId}/conversions`, data, token);
}

export function getInventoryCategories(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/inventory-categories${qs ? '?' + qs : ''}`, null, token);
}

export function getInventoryCategory(id, token) {
  return apiClient('GET', `/inventory-categories/${id}`, null, token);
}

export function createInventoryCategory(data, token) {
  return apiClient('POST', '/inventory-categories', data, token);
}

export function updateInventoryCategory(id, data, token) {
  return apiClient('PUT', `/inventory-categories/${id}`, data, token);
}

export function deleteInventoryCategory(id, token) {
  return apiClient('DELETE', `/inventory-categories/${id}`, null, token);
}

export function getRawMaterials(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/raw-materials${qs ? '?' + qs : ''}`, null, token);
}

export function getRawMaterial(id, token) {
  return apiClient('GET', `/raw-materials/${id}`, null, token);
}

export function createRawMaterial(data, token) {
  return apiClient('POST', '/raw-materials', data, token);
}

export function updateRawMaterial(id, data, token) {
  return apiClient('PUT', `/raw-materials/${id}`, data, token);
}

export function deleteRawMaterial(id, token) {
  return apiClient('DELETE', `/raw-materials/${id}`, null, token);
}

export function getRawMaterialSuppliers(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/raw-materials/${params.materialId || ''}/suppliers${qs}`, null, token);
}

export function linkRawMaterialSupplier(materialId, linkId, data, token) {
  return apiClient('POST', `/raw-materials/${materialId}/suppliers/${linkId}`, data, token);
}

export function unlinkRawMaterialSupplier(materialId, linkId, token) {
  return apiClient('DELETE', `/raw-materials/${materialId}/suppliers/${linkId}`, null, token);
}

export function getRawMaterialStock(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/raw-material-stock${qs ? '?' + qs : ''}`, null, token);
}

export function getRawMaterialStockSummary(token) {
  return apiClient('GET', '/raw-material-stock/summary', null, token);
}

export function getRawMaterialStockLowStock(token) {
  return apiClient('GET', '/raw-material-stock/low-stock', null, token);
}

export function createRawMaterialStockBatch(data, token) {
  return apiClient('POST', '/raw-material-stock/batches', data, token);
}

export function getRawMaterialStockBatches(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/raw-material-stock/batches${qs ? '?' + qs : ''}`, null, token);
}

export function getRawMaterialStockBatch(id, token) {
  return apiClient('GET', `/raw-material-stock/batches/${id}`, null, token);
}

export function updateRawMaterialStockBatch(id, data, token) {
  return apiClient('PUT', `/raw-material-stock/batches/${id}`, data, token);
}

export function getInventoryLedger(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/inventory${qs ? '?' + qs : ''}`, null, token);
}

// Purchase Requests
export function getPurchaseRequests(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/purchase-requests${qs ? '?' + qs : ''}`, null, token);
}

export function getPurchaseRequest(id, token) {
  return apiClient('GET', `/purchase-requests/${id}`, null, token);
}

export function createPurchaseRequest(data, token) {
  return apiClient('POST', '/purchase-requests', data, token);
}

export function updatePurchaseRequest(id, data, token) {
  return apiClient('PUT', `/purchase-requests/${id}`, data, token);
}

export function deletePurchaseRequest(id, token) {
  return apiClient('DELETE', `/purchase-requests/${id}`, null, token);
}

export function patchPurchaseRequestSubmit(id, token) {
  return apiClient('PATCH', `/purchase-requests/${id}/submit`, {}, token);
}

export function patchPurchaseRequestApprove(id, data, token) {
  return apiClient('PATCH', `/purchase-requests/${id}/approve`, data, token);
}

export function patchPurchaseRequestReject(id, data, token) {
  return apiClient('PATCH', `/purchase-requests/${id}/reject`, data, token);
}