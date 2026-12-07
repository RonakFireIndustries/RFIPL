import apiClient from './client';

export function getBonusIncentives(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/bonus-incentives${qs ? '?' + qs : ''}`, null, token);
}

export function getBonusIncentive(id, token) {
  return apiClient('GET', `/bonus-incentives/${id}`, null, token);
}

export function createBonusIncentive(data, token) {
  return apiClient('POST', '/bonus-incentives', data, token);
}

export function updateBonusIncentive(id, data, token) {
  return apiClient('PUT', `/bonus-incentives/${id}`, data, token);
}

export function deleteBonusIncentive(id, token) {
  return apiClient('DELETE', `/bonus-incentives/${id}`, null, token);
}

export function approveBonusIncentive(id, data, token) {
  return apiClient('PATCH', `/bonus-incentives/${id}/approve`, data, token);
}