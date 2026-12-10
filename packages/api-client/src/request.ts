type ApiRequestOptions = RequestInit & {baseUrl?: string};

export async function request<Result>(path: string, options: ApiRequestOptions = {}): Promise<Result> {
  const {baseUrl, ...init} = options;
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || /[\t\n\r]/.test(path)) {
    throw new TypeError('Expected an absolute API path on the configured origin');
  }
  const origin = baseUrl ?? globalThis.location?.origin;
  if (!origin) {
    throw new TypeError('Expected a configured API origin');
  }
  const destination = new URL(origin);
  if (!['http:', 'https:'].includes(destination.protocol) || destination.username || destination.password) {
    throw new TypeError('Expected an HTTP API origin without credentials');
  }
  const queryStart = path.indexOf('?');
  // Keep route data out of the authority fields of the outgoing URL.
  destination.pathname = queryStart === -1 ? path : path.slice(0, queryStart);
  destination.search = queryStart === -1 ? '' : path.slice(queryStart);
  destination.hash = '';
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
