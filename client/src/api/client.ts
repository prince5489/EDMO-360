import type {
  AppConfig,
  AuditLogRecord,
  CampaignDetailPayload,
  CampaignListItem,
  ChannelKey,
  EventBrief,
  PublicUser,
  RegistrationFormContent,
  ValidationIssue,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'edmo360_session_token';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: ValidationIssue[] | Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function setAuthToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

function getAuthToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'Cannot reach the EDMO API. Check your connection and try again.');
  }

  if (res.status === 401 && !path.startsWith('/api/auth/') && token === getAuthToken()) {
    setAuthToken(null);
    window.dispatchEvent(new Event('edmo:session-expired'));
  }
  const data = await res.json().catch(() => {
    throw new ApiError(res.status, 'EDMO API unavailable. Check that the backend is running and the API URL is correct.');
  });
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`,
      data?.details
    );
  }
  return data as T;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<{ user: PublicUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => request<{ user: PublicUser }>('/api/auth/me'),

  // Config
  getConfig: () => request<AppConfig>('/api/config'),

  // Campaigns
  listCampaigns: () => request<{ campaigns: CampaignListItem[] }>('/api/campaigns'),
  getCampaign: (id: string) => request<CampaignDetailPayload>(`/api/campaigns/${id}`),
  createCampaign: (brief: EventBrief) =>
    request<CampaignDetailPayload>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(brief),
    }),
  parseBriefPrompt: (prompt: string) =>
    request<{ draftBrief: Partial<EventBrief>; disclaimer: string }>('/api/campaigns/parse-brief', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
  updateBrief: (id: string, brief: EventBrief) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/brief`, {
      method: 'PATCH',
      body: JSON.stringify(brief),
    }),
  generateRecommendations: (id: string) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/recommendations`, {
      method: 'POST',
    }),
  updatePlan: (
    id: string,
    channels: Array<{ channel: ChannelKey; selected: boolean; allocatedBudgetInr: number }>
  ) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/plan`, {
      method: 'PATCH',
      body: JSON.stringify({ channels }),
    }),
  approvePlan: (id: string) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/plan/approve`, {
      method: 'POST',
    }),
  generateAssets: (id: string) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/assets/generate`, {
      method: 'POST',
    }),
  updateAsset: (
    id: string,
    assetId: string,
    content: Record<string, string> | RegistrationFormContent
  ) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/assets/${assetId}`, {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    }),
  regenerateAsset: (id: string, assetId: string) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/assets/${assetId}/regenerate`, {
      method: 'POST',
    }),
  approveAsset: (id: string, assetId: string) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/assets/${assetId}/approve`, {
      method: 'POST',
    }),
  launchCampaign: (id: string, confirmed: boolean, idempotencyKey: string) =>
    request<CampaignDetailPayload>(`/api/campaigns/${id}/launch`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ confirmed, idempotencyKey }),
    }),
  getAuditLogs: (id: string) => request<{ logs: AuditLogRecord[] }>(`/api/campaigns/${id}/audit`),
};
