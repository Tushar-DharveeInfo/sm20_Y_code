export const NZ_UNAUTHORIZED_EVENT = 'nz-unauthorized-401';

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

    const status = Number(resp?.status ?? obj.status ?? obj.statusCode ?? 0);
    const candidates = [
        respResult?.error,
        respResult?.message,
        respData?.error,
        respData?.message,
        obj.error,
        obj.message,
    ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim());

    if (status === 401) {
        return candidates[0] || 'Your session has expired (401 Unauthorized)';
    }

    const matchedText = candidates.find((c) => isUnauthorizedText(c));
    return matchedText ?? null;
}

export function notifyUnauthorizedIf401(errOrRes: unknown): boolean {
    const detail = extractUnauthorizedDetail(errOrRes);
    if (!detail) return false;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent<string>(NZ_UNAUTHORIZED_EVENT, { detail }));
    }
    return true;
}
