import apiClient from './client';

export function getExpenseClaims(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/expense-claims${qs ? '?' + qs : ''}`, null, token);
}

export function getExpenseClaim(id, token) {
  return apiClient('GET', `/expense-claims/${id}`, null, token);
}

export function createExpenseClaim(data, token) {
  return apiClient('POST', '/expense-claims', data, token);
}

export function updateExpenseClaim(id, data, token) {
  return apiClient('PUT', `/expense-claims/${id}`, data, token);
}

export function deleteExpenseClaim(id, token) {
  return apiClient('DELETE', `/expense-claims/${id}`, null, token);
}

export function reviewExpenseClaim(id, data, token) {
  return apiClient('PATCH', `/expense-claims/${id}/review`, data, token);
}