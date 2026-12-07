import apiClient from './client';

export function getRolePermissions(token, roleId) {
  return apiClient('GET', `/role/${roleId}`, null, token);
}

export function assignPermissionToRole(data, token) {
  return apiClient('POST', '/role-permissions', data, token);
}

export function removePermissionFromRole(data, token) {
  return apiClient('DELETE', '/role-permissions', data, token);
}