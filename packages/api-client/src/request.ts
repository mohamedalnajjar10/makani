type ApiRequestOptions = RequestInit & {baseUrl?: string};

export async function request<Result>(path: string, options: ApiRequestOptions = {}): Promise<Result> {
  const {baseUrl, ...init} = options;
  const response = await fetch(baseUrl ? new URL(path, baseUrl).toString() : path, init);
  const body = await response.text();
  return {
    data: response.headers.get('content-type')?.startsWith('text/plain') ? body : body ? JSON.parse(body) : {},
    status: response.status,
    headers: response.headers,
  } as Result;
}
