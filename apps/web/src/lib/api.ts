const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
  orgId?: string
): Promise<{ success: boolean; data?: T; error?: { message: string } }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (orgId) {
    headers['x-organization-id'] = orgId;
  }

  // Retrieve token from localStorage in browser environment
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('elvora_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  try {
    const res = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: 'omit',
    });

    const json = await res.json();
    return json;
  } catch (err: any) {
    return {
      success: false,
      error: { message: err.message || 'Network request failed' }
    };
  }
}
