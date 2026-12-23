import axios from 'axios';

export const NZ_UNAUTHORIZED_EVENT = 'nz-unauthorized-401';

let pendingUnauthorizedDetail: string | null = null;
let isGlobalInterceptorInstalled = false;

export function consumePendingUnauthorizedDetail(): string | null {
    const detail = pendingUnauthorizedDetail;
    pendingUnauthorizedDetail = null;
    return detail;
}

export function isUnauthorizedText(text: unknown): boolean {
    const lower = String(text ?? '').toLowerCase();
    return (
        lower.includes('invalid or expired token') ||
        lower.includes('token is expired') ||
        lower.includes('token expired') ||
        lower.includes('unauthorized') ||
        /\b401\b/.test(lower)
    );
}

export function extractUnauthorizedDetail(errOrRes: unknown): string | null {
    if (!errOrRes) return null;
    if (typeof errOrRes === 'string') {
        return isUnauthorizedText(errOrRes) ? errOrRes.trim() : null;
    }
    if (typeof errOrRes !== 'object') return null;

    const obj = errOrRes as Record<string, unknown>;
    const resp = obj.response as Record<string, unknown> | undefined;
    const respData = resp?.data as Record<string, unknown> | undefined;
    const respResult = respData?.result as Record<string, unknown> | undefined;
    const objResult = obj.result as Record<string, unknown> | undefined;

    const status = Number(resp?.status ?? obj.status ?? obj.statusCode ?? 0);
    const candidates = [
        respResult?.message,
        respResult?.error,
        respData?.message,
        respData?.error,
        objResult?.message,
        objResult?.error,
        obj.message,
        obj.error,
    ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim());

    if (status === 401) {
        return candidates[0] || 'Your session has expired (401 Unauthorized)';
    }

    const matchedText = candidates.find((c) => isUnauthorizedText(c));
    return matchedText ?? null;
}

function dispatchUnauthorizedEvent(detail: string): void {
    pendingUnauthorizedDetail = detail;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent<string>(NZ_UNAUTHORIZED_EVENT, { detail }));
    }
}

export function notifyUnauthorizedIf401(errOrRes: unknown): boolean {
    const detail = extractUnauthorizedDetail(errOrRes);
    if (!detail) return false;
    dispatchUnauthorizedEvent(detail);
    return true;
}

function isFailedResultPayload(parsed: unknown): boolean {
    if (!parsed || typeof parsed !== 'object') return false;
    const obj = parsed as Record<string, unknown>;
    const res = obj.result as Record<string, unknown> | undefined;
    return obj.success === false || res?.success === false;
}

function attachAxiosUnauthorizedInterceptor(instance: typeof axios): void {
    instance.interceptors.response.use(
        (response) => {
            try {
                if (isFailedResultPayload(response.data)) {
                    const detail = extractUnauthorizedDetail(response.data);
                    if (detail) {
                        dispatchUnauthorizedEvent(detail);
                    }
                }
            } catch {
                // Ignore inspection errors
            }
            return response;
        },
        (error) => {
            try {
                notifyUnauthorizedIf401(error);
            } catch {
                // Ignore inspection errors
            }
            return Promise.reject(error);
        }
    );
}

export function installGlobalUnauthorizedInterceptor(): void {
    if (isGlobalInterceptorInstalled || typeof window === 'undefined') return;
    isGlobalInterceptorInstalled = true;

    if (typeof window.fetch === 'function') {
        const originalFetch = window.fetch.bind(window);
        window.fetch = async (...args: Parameters<typeof fetch>) => {
            const response = await originalFetch(...args);
            try {
                if (response.status === 401) {
                    let detail = 'Your session has expired (401 Unauthorized)';
                    const bodyText = await response.clone().text().catch(() => '');
                    if (bodyText) {
                        try {
                            const parsed = JSON.parse(bodyText);
                            detail = extractUnauthorizedDetail(parsed) || detail;
                        } catch {
                            if (isUnauthorizedText(bodyText)) {
                                detail = bodyText.trim();
                            }
                        }
                    }
                    dispatchUnauthorizedEvent(detail);
                } else if (!response.ok) {
                    const bodyText = await response.clone().text().catch(() => '');
                    if (bodyText && isUnauthorizedText(bodyText)) {
                        let detail = 'Your session has expired (Invalid or expired token)';
                        try {
                            const parsed = JSON.parse(bodyText);
                            detail = extractUnauthorizedDetail(parsed) || detail;
                        } catch {
                            // Keep default detail
                        }
                        dispatchUnauthorizedEvent(detail);
                    }
                } else {
                    const contentType = response.headers.get('content-type') || '';
                    if (contentType.toLowerCase().includes('application/json')) {
                        const bodyText = await response.clone().text().catch(() => '');
                        if (bodyText && isUnauthorizedText(bodyText)) {
                            try {
                                const parsed = JSON.parse(bodyText);
                                if (isFailedResultPayload(parsed)) {
                                    const detail = extractUnauthorizedDetail(parsed);
                                    if (detail) {
                                        dispatchUnauthorizedEvent(detail);
                                    }
                                }
                            } catch {
                                // Ignore non-JSON bodies
                            }
                        }
                    }
                }
            } catch {
                // Never break fetch callers if inspection fails
            }
            return response;
        };
    }

    attachAxiosUnauthorizedInterceptor(axios);
    const originalAxiosCreate = axios.create.bind(axios);
    axios.create = ((...args: Parameters<typeof axios.create>) => {
        const instance = originalAxiosCreate(...args);
        attachAxiosUnauthorizedInterceptor(instance as typeof axios);
        return instance;
    }) as typeof axios.create;
}
