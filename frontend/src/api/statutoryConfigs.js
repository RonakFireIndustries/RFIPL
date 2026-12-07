import apiClient from './client';

export function getStatutoryConfigs(token, componentCode) {
  const qs = componentCode ? `?componentCode=${componentCode}` : '';
  return apiClient('GET', `/statutory-configs${qs}`, null, token);
}

export function getStatutoryConfig(token, id) {
  return apiClient('GET', `/statutory-configs/${id}`, null, token);
}

export function createStatutoryConfig(data, token) {
  return apiClient('POST', '/statutory-configs', data, token);
}

export function updateStatutoryConfig(id, data, token) {
  return apiClient('PUT', `/statutory-configs/${id}`, data, token);
}

export function deleteStatutoryConfig(id, token) {
  return apiClient('DELETE', `/statutory-configs/${id}`, null, token);
}