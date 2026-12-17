import { DEFAULT_TENANT } from '../constants/tenant.js';
import { supabase } from './supabaseClient.js';
import { getAppUrl } from '../../shared/config/appConfig.js';
import { createT } from '../../shared/i18n/index.js';

const API_BASE = '/api';
const HTTP_LOCKED = 423;
export const MONTH_CLOSED = 'MONTH_CLOSED';

export const DEFAULT_USER = {
  id: 'user-igor-matos',
  name: 'Igor Matos',
  email: 'igor.matos@timeline.app',
  avatarInitials: 'IM',
  tenantId: DEFAULT_TENANT.id,
  tenantName: DEFAULT_TENANT.name
};

export function getActiveTenantId() {
  return localStorage.getItem('chrono_active_tenant_id') || DEFAULT_TENANT.id;
}

// Session token issued by the API on login (signed JWT: header.payload.signature)
const AUTH_TOKEN_KEY = 'chrono_auth_token';
const isSessionToken = (token) => typeof token === 'string' && token.split('.').length === 3;

export function getAuthToken() {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  return isSessionToken(token) ? token : null;
}

// Event fired when the API rejects the session (expired / invalid token): the app returns to the login
export const SESSION_EXPIRED_EVENT = 'chrono:session-expired';

function clearSession() {
  localStorage.removeItem('chrono_active_user');
  localStorage.removeItem(AUTH_TOKEN_KEY);
}

export function isUserLoggedIn() {
  return Boolean(getAuthToken() && localStorage.getItem('chrono_active_user'));
}

export function getCurrentUser() {
  // Sessions from before the API tokens (no valid token) must log in again
  if (!getAuthToken()) {
    clearSession();
    return null;
  }
  const customUser = localStorage.getItem('chrono_active_user');
  if (customUser) {
    try {
      return JSON.parse(customUser);
    } catch { }
  }
  return null;
}

export function setCurrentUser(user, token = null) {
  if (!user) {
    clearSession();
    return;
  }
  localStorage.setItem('chrono_active_user', JSON.stringify(user));
  if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
}

/** fetch with the session headers; a 401 outside the auth routes ends the session. */
export async function apiFetch(url, options = {}) {
  const hadSession = Boolean(getAuthToken());
  const res = await fetch(url, { ...options, headers: { ...getHeaders(), ...(options.headers || {}) } });
  if (res.status === 401 && hadSession && !String(url).includes('/auth/')) {
    clearSession();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  // Refused because it would change a closed month: the reason in the user's language, wherever the call was made
  if (res.status === HTTP_LOCKED) {
    const error = createT(localStorage.getItem('timeline_language') || 'pt')('backend.validation.monthClosed');
    return new Response(JSON.stringify({ error, code: MONTH_CLOSED }), { status: HTTP_LOCKED, headers: { 'Content-Type': 'application/json' } });
  }
  return res;
}

export async function loginWithEmail(email, password) {
  if (!email || !password) {
    throw new Error('Email e palavra-passe são obrigatórios.');
  }

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Falha ao iniciar sessão.');
    }

    const name = data.name || email.split('@')[0];
    const initials = name.substring(0, 2).toUpperCase();

    const user = {
      id: data.id,
      name: name,
      email: data.email || email,
      avatarInitials: initials,
      avatarUrl: data.avatarUrl || null,
      googleId: data.googleId || null,
      tenantId: DEFAULT_TENANT.id,
      tenantName: DEFAULT_TENANT.name
    };

    setCurrentUser(user, data.token);
    return user;
  } catch (err) {
    console.error('[api.loginWithEmail] Error:', err);
    throw err;
  }
}

export async function registerWithEmail(name, email, password) {
  if (!email || !password) {
    throw new Error('Email e palavra-passe são obrigatórios.');
  }

  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name, email, password })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Falha ao criar conta.');
    }

    const userName = data.name || name || email.split('@')[0];
    const initials = userName.substring(0, 2).toUpperCase();

    const user = {
      id: data.id,
      name: userName,
      email: data.email || email,
      avatarInitials: initials,
      avatarUrl: data.avatarUrl || null,
      googleId: null,
      tenantId: DEFAULT_TENANT.id,
      tenantName: DEFAULT_TENANT.name
    };

    setCurrentUser(user, data.token);
    return user;
  } catch (err) {
    console.error('[api.registerWithEmail] Error:', err);
    throw err;
  }
}

export async function loginWithGoogle(pendingInvite = null) {
  const baseUrl = getAppUrl();
  // Back to the page the login started from (the platform or a product: /condoflow, /myfinance)
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  let redirectUrl = `${baseUrl}${currentPath === '/' ? '' : currentPath}`;
  if (pendingInvite?.timeboardId) {
    const params = new URLSearchParams();
    params.set('inviteTimeboardId', pendingInvite.timeboardId);
    if (pendingInvite.email) params.set('email', pendingInvite.email);
    redirectUrl = `${baseUrl}${currentPath}?${params.toString()}`;
  }

  // Google sign-in through Supabase Auth; the session is exchanged for an API session in syncGoogleSession
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirectUrl }
  });
  if (error) {
    console.error('[api.loginWithGoogle] Error:', error);
    throw new Error(error.message);
  }
  return data;
}

/** Exchanges the Supabase session of a Google sign-in (web OAuth or native app) for an API session. */
export async function syncGoogleSession(accessToken) {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ accessToken })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);

  const userName = data.name || (data.email ? data.email.split('@')[0] : '');
  const user = {
    id: data.id,
    name: userName,
    email: data.email,
    avatarInitials: userName.substring(0, 2).toUpperCase(),
    avatarUrl: data.avatarUrl || null,
    googleId: data.googleId || null,
    tenantId: DEFAULT_TENANT.id,
    tenantName: DEFAULT_TENANT.name
  };
  setCurrentUser(user, data.token);
  return user;
}

/** Deletes the logged-in user's account (the session is cleared by the caller). */
export async function deleteAccount() {
  const res = await apiFetch(`${API_BASE}/auth/account`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error);
  return data;
}

export async function logoutUser() {
  clearSession();
  try {
    await supabase.auth.signOut();
  } catch (e) {}
}

function getHeaders(custom = {}) {
  const token = getAuthToken();
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': getActiveTenantId(),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...custom
  };
}

// Timeboards
export async function fetchTimeboards(userId = null) {
  const current = getCurrentUser();
  const targetUserId = userId || (current ? current.id : null);
  const url = targetUserId
    ? `${API_BASE}/timeboards?userId=${encodeURIComponent(targetUserId)}`
    : `${API_BASE}/timeboards`;

  const res = await apiFetch(url, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`Failed to fetch timeboards: ${res.statusText}`);
  return res.json();
}

export async function createTimeboard(timeboardData, locale) {
  const current = getCurrentUser();
  const res = await apiFetch(`${API_BASE}/timeboards`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      tenantId: getActiveTenantId(),
      ownerId: current ? current.id : null,
      locale: locale || 'en',
      ...timeboardData
    })
  });
  if (!res.ok) throw await serverRefusal(res, 'Failed to create timeboard');
  return res.json();
}

export async function updateTimeboard(id, updates) {
  const res = await apiFetch(`${API_BASE}/timeboards/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update timeboard');
  return res.json();
}

export async function deleteTimeboard(id) {
  const res = await apiFetch(`${API_BASE}/timeboards/${id}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Failed to delete timeboard');
  return res.json();
}

export async function fetchTimeboard(timeboardId) {
  if (!timeboardId) return null;
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}`, {
    headers: getHeaders()
  });
  if (!res.ok) return null;
  return res.json();
}

// Real balances of a month (month closing): { wallet, account }, or null when the month was not checked
async function monthCheckRequest(timeboardId, month, options) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/month-checks/${month}`, { ...options, headers: getHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || res.statusText);
  }
  return res.json();
}
export const fetchMonthCheck = (timeboardId, month) => monthCheckRequest(timeboardId, month);
export const saveMonthCheck = (timeboardId, month, values) => monthCheckRequest(timeboardId, month, { method: 'PUT', body: JSON.stringify(values) });

// Months are closed in order, one at a time (the first time, also the earlier ones), and the last one can be reopened
// with a reason. → { closedUntil }
async function closedMonthRequest(timeboardId, month, options) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/closed-months/${month}`, { ...options, headers: getHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || res.statusText);
  }
  return res.json();
}
export const closeMonth = (timeboardId, month) => closedMonthRequest(timeboardId, month, { method: 'POST' });
export const reopenMonth = (timeboardId, month, reason) => closedMonthRequest(timeboardId, month, { method: 'DELETE', body: JSON.stringify({ reason }) });

// Audit log of a timeboard (admins): changes to money already recorded, newest first
export async function fetchAuditLog(timeboardId, filters = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/audit?${query}`, { headers: getHeaders() });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || res.statusText);
  }
  return res.json();
}

// Timeboard Members (Shared Dashboards)
export async function fetchTimeboardMembers(timeboardId) {
  if (!timeboardId) return [];
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/members`, {
    headers: getHeaders()
  });
  if (!res.ok) return [];
  return res.json();
}

export async function addTimeboardMember(timeboardId, memberUserId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/members`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ userId: memberUserId })
  });
  if (!res.ok) throw new Error('Failed to add member to timeboard');
  return res.json();
}

export async function removeTimeboardMember(timeboardId, memberUserId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/members/${memberUserId}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Failed to remove member from timeboard');
  return res.json();
}

// CondoFlow license of a condominium: plan in force, end date, limits (null = unlimited) and usage
// The account's license in a product (plan in force, limits, condominiums used)
export async function fetchMyLicense(productId) {
  const res = await apiFetch(`${API_BASE}/me/licenses/${encodeURIComponent(productId)}`, { headers: getHeaders() });
  if (!res.ok) return null;
  return res.json();
}

// Asks the provider for another plan (e-mail; the license is set by hand until online payments)
export async function requestPlanUpgrade(productId, { planId, message }) {
  const res = await apiFetch(`${API_BASE}/me/licenses/${encodeURIComponent(productId)}/upgrade-request`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ planId, message })
  });
  if (!res.ok) throw await serverRefusal(res, 'Failed to send the request');
  return res.json();
}

export async function fetchTimeboardPlan(timeboardId, { withFirstSteps = false } = {}) {
  const query = withFirstSteps ? '?withFirstSteps=1' : '';
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/plan${query}`, { headers: getHeaders() });
  if (!res.ok) return null;
  return res.json();
}

// Downloads every record of a timeboard (ZIP with CSV sheets and data.json)
export async function exportTimeboardData(timeboardId, language) {
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/export?language=${encodeURIComponent(language || '')}`, { headers: getHeaders() });
  if (!res.ok) throw await serverRefusal(res, 'Failed to export the data');
  const fileName = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'timeboard.zip';
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

// Next free receipt number of the event, in its own series (wallet / account, in / out)
export async function fetchReceiptNumber(eventId) {
  const res = await apiFetch(`${API_BASE}/events/${encodeURIComponent(eventId)}/receipt-number`, { headers: getHeaders() });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body.number;
}

// Receipt code of a received condominium obligation (created when missing) and its receipt number
export async function fetchReceiptCode(eventId, date) {
  const res = await apiFetch(`${API_BASE}/events/${encodeURIComponent(eventId)}/receipt-code?date=${encodeURIComponent(date || '')}`, { headers: getHeaders() });
  if (!res.ok) return null;
  return res.json();
}

// Valid receipt codes of a timeboard between two dates (register of receipts report)
export async function fetchReceiptCodes(timeboardId, { from, to }) {
  const query = new URLSearchParams(Object.entries({ from, to }).filter(([, value]) => value)).toString();
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/receipt-codes${query ? `?${query}` : ''}`, { headers: getHeaders() });
  if (!res.ok) return [];
  return res.json();
}

// Public: whether a receipt code is valid (timeboard.pt/recibo/<code>)
export async function verifyReceiptCode(code, language) {
  const res = await fetch(`${API_BASE}/receipts/verify/${encodeURIComponent(code)}?lang=${encodeURIComponent(language || 'pt')}`);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

// "Enviar por email" of a receipt (condominium fees): { sent } now, or { queued } for tomorrow
export async function sendReceiptEmail(eventId, { date, personId, email }) {
  const res = await apiFetch(`${API_BASE}/events/${encodeURIComponent(eventId)}/send-receipt`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ date, personId, email })
  });
  if (!res.ok) throw await serverRefusal(res, 'Failed to send the receipt');
  return res.json();
}

// Owners' notices of a condominium: e-mails sent this month
export async function fetchCondoNoticeStats(timeboardId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/notifications`, { headers: getHeaders() });
  if (!res.ok) return null;
  return res.json();
}

// A condominium unit's monthly fee (value set, parts, where it is received)
export async function fetchUnitFee(timeboardId, personId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/units/${encodeURIComponent(personId)}/fee`, { headers: getHeaders() });
  if (!res.ok) return null;
  return res.json();
}

// "Atualizar lançamentos": creates the unit's fee from the start date or changes it from next month on
export async function applyUnitFee(timeboardId, personId, { amount, parts, channel, language }) {
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/units/${encodeURIComponent(personId)}/fee`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ amount, parts, channel, language })
  });
  if (!res.ok) throw await serverRefusal(res, 'Failed to update the fee');
  return res.json();
}

// Imports a condominium's units (frações) and monthly fees from spreadsheet rows
export async function importUnits(timeboardId, { rows, feeStartDate, feeChannel, language }) {
  const res = await apiFetch(`${API_BASE}/timeboards/${encodeURIComponent(timeboardId)}/import-units`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ rows, feeStartDate, feeChannel, language })
  });
  if (!res.ok) throw await serverRefusal(res, 'Failed to import the units');
  return res.json();
}

export async function sendTimeboardInvitation({ timeboardId, personId, email, role, inviterName, invitedBy }) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/invite`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ personId, email, role, inviterName, invitedBy })
  });
  if (!res.ok) throw await serverRefusal(res, 'Failed to send the invitation');
  return res.json();
}

export async function fetchTimeboardInvitations(timeboardId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/invitations`, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Falha ao obter lista de convites.');
  return res.json();
}

export async function revokeTimeboardInvitation(timeboardId, invitationId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/invitations/${invitationId}/revoke`, {
    method: 'POST',
    headers: getHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Falha ao revogar convite.');
  return data;
}

export async function unlinkPersonMember(timeboardId, personId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/persons/${personId}/unlink`, {
    method: 'POST',
    headers: getHeaders()
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Falha ao desvincular membro.');
  return data;
}

export async function acceptTimeboardInvite(timeboardId) {
  const res = await apiFetch(`${API_BASE}/timeboards/${timeboardId}/accept-invite`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

// Invitation codes (typed in the app or on the web to identify an invitation)
export async function lookupInviteCode(code) {
  const res = await fetch(`${API_BASE}/invitations/code/${encodeURIComponent(code)}`, { headers: getHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

export async function acceptInviteByCode(code) {
  const res = await apiFetch(`${API_BASE}/invitations/accept`, { method: 'POST', body: JSON.stringify({ code }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

// Invitation code waiting for the login / registration to finish (kept across the Google redirect)
const PENDING_INVITE_CODE_KEY = 'chrono_pending_invite_code';
export const getPendingInviteCode = () => localStorage.getItem(PENDING_INVITE_CODE_KEY);
export const setPendingInviteCode = (code) => (code ? localStorage.setItem(PENDING_INVITE_CODE_KEY, code) : localStorage.removeItem(PENDING_INVITE_CODE_KEY));

// Persons & Organizations (Entities) Cache Helpers
export function getLocalPersons(timeboardId) {
  try {
    const key = `chrono_persons_${timeboardId}`;
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

function setLocalPersons(timeboardId, list) {
  try {
    const key = `chrono_persons_${timeboardId}`;
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to save persons to localStorage:', e);
  }
}

export async function fetchPersons(params = {}) {
  let tbId = '';
  if (typeof params === 'string') {
    tbId = params;
  } else if (params && typeof params === 'object') {
    tbId = params.timeboardId || params.timeboard_id || '';
  }
  if (!tbId) return [];

  try {
    const res = await apiFetch(`${API_BASE}/persons?timeboardId=${encodeURIComponent(tbId)}`, {
      headers: getHeaders()
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        const sorted = [...data].sort((a, b) => {
          const typeComp = (a.type || '').toLowerCase().localeCompare((b.type || '').toLowerCase());
          if (typeComp !== 0) return typeComp;
          return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
        });
        setLocalPersons(tbId, sorted);
        return sorted;
      }
    }
  } catch (err) {
    console.warn(`[api.fetchPersons] Network error, loading from local cache:`, err);
  }

  // Fallback to local cache
  const cached = getLocalPersons(tbId);
  return [...cached].sort((a, b) => {
    const typeComp = (a.type || '').toLowerCase().localeCompare((b.type || '').toLowerCase());
    if (typeComp !== 0) return typeComp;
    return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  });
}

// Error of a request the server answered with a refusal (e.g. a plan limit, code PLAN_LIMIT): keeps its message and code
async function serverRefusal(res, fallbackMessage) {
  const body = await res.json().catch(() => ({}));
  const error = new Error(body.error || fallbackMessage);
  error.code = body.code;
  error.isServerRefusal = true;
  return error;
}

export async function createPerson(personData) {
  const tbId = personData.timeboardId || personData.timeboard_id;
  try {
    const res = await apiFetch(`${API_BASE}/persons`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(personData)
    });
    if (res.ok) {
      const created = await res.json();
      if (tbId) {
        const current = getLocalPersons(tbId);
        setLocalPersons(tbId, [...current.filter(p => p.id !== created.id), created]);
      }
      return created;
    }
    // Refused by the server (validation, plan limit): never saved locally as if it had worked
    throw await serverRefusal(res, 'Failed to create person');
  } catch (err) {
    if (err?.isServerRefusal) throw err;
    console.warn(`[api.createPerson] Network error, saving locally:`, err);
  }

  // Local fallback creation
  const localCreated = {
    ...personData,
    id: personData.id || `person_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (tbId) {
    const current = getLocalPersons(tbId);
    setLocalPersons(tbId, [...current, localCreated]);
  }
  return localCreated;
}

export async function updatePerson(id, updates) {
  const tbId = updates.timeboardId || updates.timeboard_id;
  try {
    const res = await apiFetch(`${API_BASE}/persons/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(updates)
    });
    if (res.ok) {
      const updated = await res.json();
      if (tbId) {
        const current = getLocalPersons(tbId);
        setLocalPersons(tbId, current.map(p => (p.id === id ? { ...p, ...updated } : p)));
      }
      return updated;
    }
    // Refused by the server (validation, plan limit): never updated locally as if it had worked
    throw await serverRefusal(res, 'Failed to update person');
  } catch (err) {
    if (err?.isServerRefusal) throw err;
    console.warn(`[api.updatePerson] Network error, updating locally:`, err);
  }

  // Local fallback update
  if (tbId) {
    const current = getLocalPersons(tbId);
    const existing = current.find(p => p.id === id);
    const updated = { ...existing, ...updates, id, updatedAt: new Date().toISOString() };
    setLocalPersons(tbId, current.map(p => (p.id === id ? updated : p)));
    return updated;
  }
  return { id, ...updates };
}

export async function deletePerson(id, timeboardId = null) {
  try {
    const res = await apiFetch(`${API_BASE}/persons/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (res.ok) {
      if (timeboardId) {
        const current = getLocalPersons(timeboardId);
        setLocalPersons(timeboardId, current.filter(p => p.id !== id));
      }
      return res.json();
    }
  } catch (err) {
    console.warn(`[api.deletePerson] Network error, removing locally:`, err);
  }

  if (timeboardId) {
    const current = getLocalPersons(timeboardId);
    setLocalPersons(timeboardId, current.filter(p => p.id !== id));
  }
  return { success: true };
}

// Timelines
export async function fetchTimelines(params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(
      ([_, v]) => v !== undefined && v !== null && v !== ''
    )
  ).toString();

  const res = await apiFetch(
    `${API_BASE}/timelines${query ? `?${query}` : ''}`,
    {
      headers: getHeaders()
    }
  );

  if (!res.ok) {
    throw new Error(`Failed to fetch timelines: ${res.statusText}`);
  }

  return res.json();
}

export async function fetchTimelineById(id, params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([_, v]) => v !== undefined && v !== null && v !== '')
  ).toString();
  const res = await apiFetch(`${API_BASE}/timelines/${id}${query ? `?${query}` : ''}`, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`Failed to fetch timeline ${id}`);
  return res.json();
}

export async function createTimeline(timelineData) {
  const res = await apiFetch(`${API_BASE}/timelines`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      tenantId: getActiveTenantId(),
      ...timelineData
    })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create timeline');
  }
  return res.json();
}

export async function updateTimeline(id, updates) {
  const res = await apiFetch(`${API_BASE}/timelines/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(updates)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.error || res.statusText);
    error.code = err.code;
    throw error;
  }
  return res.json();
}

export async function deleteTimeline(id) {
  const res = await apiFetch(`${API_BASE}/timelines/${id}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || 'Failed to delete timeline');
  }
  return res.json();
}

export async function resetTimeline(id) {
  const res = await apiFetch(`${API_BASE}/timelines/${id}/reset`, {
    method: 'POST',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Failed to reset timeline');
  return res.json();
}

// Events
export async function fetchEvents(params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([_, v]) => v !== undefined && v !== null && v !== '')
  ).toString();
  const res = await apiFetch(`${API_BASE}/events${query ? `?${query}` : ''}`, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`Failed to fetch events: ${res.statusText}`);
  return res.json();
}

/** Sums of the ledger for the balances up to today; null = calculate them from the events (also when it fails). */
export async function fetchLedger(timeboardId) {
  try {
    const res = await apiFetch(`${API_BASE}/events/ledger?timeboardId=${encodeURIComponent(timeboardId)}`, { headers: getHeaders() });
    return res.ok ? (await res.json()).rows : null;
  } catch (err) {
    console.warn('Ledger not loaded:', err.message);
    return null;
  }
}

export async function fetchEventById(id) {
  const res = await apiFetch(`${API_BASE}/events/${id}`, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error(`Failed to fetch event ${id}: ${res.statusText}`);
  return res.json();
}

export async function createEvent(eventData) {
  const res = await apiFetch(`${API_BASE}/events`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      tenantId: getActiveTenantId(),
      ...eventData
    })
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || 'Failed to create event');
  }
  return res.json();
}

export async function updateEvent(id, updates) {
  const res = await apiFetch(`${API_BASE}/events/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(updates)
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw Object.assign(new Error(errorData.error || errorData.message || 'Failed to update event'), { code: errorData.code, key: errorData.key, params: errorData.params });
  }
  return res.json();
}

export async function toggleEventPayment(id, status = null) {
  const res = await apiFetch(`${API_BASE}/events/${id}/toggle-payment`, {
    method: 'POST',
    headers: getHeaders(),
    ...(status ? { body: JSON.stringify({ status }) } : {})
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new Error(body.error || res.statusText);
    error.code = body.code;
    throw error;
  }
  return res.json();
}

export async function setEventStatus(id, payload = {}) {
  const res = await apiFetch(`${API_BASE}/events/${id}/status`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    // Keep the server error code (e.g. RECEIPT_NUMBER_TAKEN) so the UI can show a translated message
    const body = await res.json().catch(() => ({}));
    const error = new Error(body.error || 'Failed to update event status');
    error.code = body.code;
    throw error;
  }
  return res.json();
}

// Comments of a single occurrence (year / month of payload.date) of an event
export async function addEventNote(id, payload = {}) {
  const res = await apiFetch(`${API_BASE}/events/${encodeURIComponent(id)}/notes`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Failed to add event note');
  }
  return res.json();
}

export async function deleteEventNote(noteId) {
  const res = await apiFetch(`${API_BASE}/events/notes/${encodeURIComponent(noteId)}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Failed to delete event note');
  return true;
}

const eventError = async (res) => {
  const body = await res.json().catch(() => ({}));
  return Object.assign(new Error(body.error || res.statusText), { code: body.code });
};

/** Corrects a movement already done, in place: { date, reason, updates }. */
export async function correctEvent(id, payload) {
  const res = await apiFetch(`${API_BASE}/events/${id}/correct`, { method: 'POST', headers: getHeaders(), body: JSON.stringify(payload) });
  if (!res.ok) throw await eventError(res);
  return res.json();
}

/** Months already done that a deletion would take away: { doneCount, doneTotal, receiptCount }. */
export async function fetchDeletionImpact(id, { date, deletionMode }) {
  const query = new URLSearchParams({ date: date || '', deletionMode });
  const res = await apiFetch(`${API_BASE}/events/${id}/deletion-impact?${query}`, { headers: getHeaders() });
  if (!res.ok) throw await eventError(res);
  return res.json();
}

export async function deleteEvent(id, options = {}) {
  const res = await apiFetch(`${API_BASE}/events/${id}`, {
    method: 'DELETE',
    headers: getHeaders(),
    body: JSON.stringify(options)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || res.statusText);
  }
  return res.json();
}

// To Do Items
export async function fetchTodos(filter = {}) {
  const query = new URLSearchParams();
  if (filter.timeboardId) query.set('timeboardId', filter.timeboardId);
  if (filter.timelineId) query.set('timelineId', filter.timelineId);
  if (filter.status) query.set('status', filter.status);

  const res = await apiFetch(`${API_BASE}/todos?${query.toString()}`, {
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Failed to fetch todos');
  return res.json();
}

export async function createTodo(todoData) {
  const res = await apiFetch(`${API_BASE}/todos`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      tenantId: getActiveTenantId(),
      ...todoData
    })
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || 'Failed to create todo');
  }
  return res.json();
}

export async function updateTodo(id, updates) {
  const res = await apiFetch(`${API_BASE}/todos/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(updates)
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || 'Failed to update todo');
  }
  return res.json();
}

export async function toggleTodoStatus(id, status = null) {
  const res = await apiFetch(`${API_BASE}/todos/${id}/toggle-status`, {
    method: 'POST',
    headers: getHeaders(),
    ...(status ? { body: JSON.stringify({ status }) } : {})
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || 'Failed to toggle todo status');
  }
  return res.json();
}

export async function deleteTodo(id) {
  const res = await apiFetch(`${API_BASE}/todos/${id}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || errorData.message || 'Failed to delete todo');
  }
  return res.json();
}

// Loans
export async function fetchLoanContract(timelineId) {
  const res = await apiFetch(`${API_BASE}/loans/timeline/${timelineId}`, {
    headers: getHeaders()
  });
  if (!res.ok) return null;
  return res.json();
}

export async function createLoanContract(contractData) {
  const res = await apiFetch(`${API_BASE}/loans`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      tenantId: getActiveTenantId(),
      ...contractData
    })
  });
  if (!res.ok) throw new Error('Failed to create loan contract');
  return res.json();
}

export async function updateLoanContract(id, updates) {
  const res = await apiFetch(`${API_BASE}/loans/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update loan contract');
  return res.json();
}

export async function amortizeLoan(payload) {
  const res = await apiFetch(`${API_BASE}/loans/amortize`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Failed to process amortization');
  return res.json();
}

export async function payUpTo(payload) {
  const res = await apiFetch(`${API_BASE}/events/pay-up-to`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new Error(body.error || res.statusText);
    error.code = body.code;
    throw error;
  }
  return res.json();
}

// ==========================================
// Pockets API
// ==========================================

export async function getPockets(params = {}) {
  const query = new URLSearchParams(params).toString();
  const url = query ? `${API_BASE}/pockets?${query}` : `${API_BASE}/pockets`;
  const res = await apiFetch(url, { headers: getHeaders() });
  if (!res.ok) throw new Error('Failed to fetch pockets');
  return res.json();
}

export async function getPocketById(id) {
  const res = await apiFetch(`${API_BASE}/pockets/${id}`, { headers: getHeaders() });
  if (!res.ok) throw new Error('Failed to fetch pocket');
  return res.json();
}

export async function createPocket(pocketData) {
  const res = await apiFetch(`${API_BASE}/pockets`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      tenantId: getActiveTenantId(),
      ...pocketData
    })
  });
  if (!res.ok) throw new Error('Failed to create pocket');
  return res.json();
}

export async function updatePocket(id, updates) {
  const res = await apiFetch(`${API_BASE}/pockets/${id}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(updates)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const error = new Error(body.error || res.statusText);
    error.code = body.code;
    throw error;
  }
  return res.json();
}

export async function deletePocket(id) {
  const res = await apiFetch(`${API_BASE}/pockets/${id}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  if (!res.ok) throw new Error('Failed to delete pocket');
  return res.json();
}

