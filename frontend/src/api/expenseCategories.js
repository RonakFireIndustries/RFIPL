import apiClient from './client';

export function getExpenseCategories(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/expense-categories${qs ? '?' + qs : ''}`, null, token);
}

export function getExpenseCategory(id, token) {
  return apiClient('GET', `/expense-categories/${id}`, null, token);
}

export function createExpenseCategory(data, token) {
  return apiClient('POST', '/expense-categories', data, token);
}

export function updateExpenseCategory(id, data, token) {
  return apiClient('PUT', `/expense-categories/${id}`, data, token);
}

export function deleteExpenseCategory(id, token) {
  return apiClient('DELETE', `/expense-categories/${id}`, null, token);
}