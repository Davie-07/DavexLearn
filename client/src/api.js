export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "";
let refreshRequest;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(
  path,
  { method = "GET", body, rawBody, headers, responseType = "json", signal } = {},
  alreadyRefreshed = false,
) {
  if (!apiBaseUrl) {
    throw new ApiError(503, "API_NOT_CONFIGURED", "The API endpoint is not configured for this deployment.");
  }
  if (body !== undefined && rawBody !== undefined) {
    throw new ApiError(400, "INVALID_REQUEST", "A request cannot contain both JSON and raw bodies.");
  }

  const requestHeaders = {
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    ...headers,
  };

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: "include",
    headers: Object.keys(requestHeaders).length ? requestHeaders : undefined,
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    signal,
  });

  const canRefresh = !["/auth/login", "/auth/activate", "/auth/refresh", "/auth/logout"].includes(path);
  if (response.status === 401 && canRefresh && !alreadyRefreshed) {
    if (!refreshRequest) {
      refreshRequest = fetch(`${apiBaseUrl}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).then((refreshResponse) => refreshResponse.ok)
        .finally(() => { refreshRequest = undefined; });
    }

    if (await refreshRequest) {
      return apiRequest(path, { method, body, rawBody, headers, responseType, signal }, true);
    }
  }

  if (response.ok && responseType === "blob") {
    return response.blob();
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(response.status, "INVALID_RESPONSE", "The service returned an invalid response.");
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? "REQUEST_FAILED",
      payload?.error?.message ?? "The request could not be completed.",
    );
  }

  return payload.data;
}
