import apiClient from './client';

export function getUsers(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return apiClient('GET', `/users${qs ? '?' + qs : ''}`, null, token);
}

export function getUser(id, token) {
  return apiClient('GET', `/users/${id}`, null, token);
}

export function updateUser(id, data, token) {
  return apiClient('PUT', `/users/${id}`, data, token);
}