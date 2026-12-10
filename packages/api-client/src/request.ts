type ApiRequestOptions = RequestInit & {baseUrl?: string};

export async function request<Result>(path: string, options: ApiRequestOptions = {}): Promise<Result> {
  const {baseUrl, ...init} = options;
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || /[\t\n\r]/.test(path)) {
    throw new TypeError('Expected an absolute API path on the configured origin');
  }
  let destination: string | URL = path;
  if (baseUrl) {
    const base = new URL(baseUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
      throw new TypeError('Expected an HTTP API origin without credentials');
    }
    const url = new URL(path, base.origin);
    if (url.origin !== base.origin) {
      throw new TypeError('API path resolved outside the configured origin');
    }
    destination = url;
  }
  const response = await fetch(destination, {...init, redirect: 'error'});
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
