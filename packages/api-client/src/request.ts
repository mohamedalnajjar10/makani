type ApiRequestOptions = RequestInit & {baseUrl?: string};

export async function request<Result>(path: string, options: ApiRequestOptions = {}): Promise<Result> {
  const {baseUrl, ...init} = options;
  const response = await fetch(baseUrl ? new URL(path, baseUrl).toString() : path, init);
  const contentType = response.headers.get('content-type');
  const data = contentType?.startsWith('image/')
    ? await response.blob()
    : await response.text().then(body => contentType?.startsWith('text/plain') ? body : body ? JSON.parse(body) : {});
  return {
    data,
    status: response.status,
    headers: response.headers,
  } as Result;
}
