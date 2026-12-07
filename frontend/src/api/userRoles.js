import apiClient from './client';

export function getUserRoles(token, userId) {
  return apiClient('GET', `/user/${userId}`, null, token);
}

export function assignRoleToUser(data, token) {
  return apiClient('POST', '/user-roles', data, token);
}

export function removeRoleFromUser(data, token) {
  return apiClient('DELETE', '/user-roles', data, token);
}