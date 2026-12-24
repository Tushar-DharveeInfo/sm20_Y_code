export const TICKET_TYPE_OPTIONS: Array<{ label: string; value: string }> = [
    { label: 'Request Device Models', value: 'Request Device Models' },
    { label: 'Request Support', value: 'Request Support' },
];

export const REQUEST_SUPPORT_HIDDEN_FIELDS = new Set<string>([
    'EQID',
    'Manufacturer',
    'MfgProdLine',
    'MfgEqtype',
    'MfgProdNo',
]);

export function isRequestSupportTicketType(ticketType?: string | null): boolean {
    return String(ticketType ?? '').trim().toLowerCase() === 'request support';
}

export function extractControlString(val: unknown): string {
    if (val && typeof val === 'object' && 'value' in val) {
        return String((val as { value?: unknown }).value ?? '').trim();
    }
    return String(val ?? '').trim();
}

export function extractFormFieldValue(
    values: Record<string, unknown>,
    formName: string
): string | undefined {
    const targetLower = formName.toLowerCase();
    for (const [key, rawVal] of Object.entries(values)) {
        const keyLower = key.toLowerCase();
        if (
            keyLower === targetLower ||
            keyLower.startsWith(`ticket details_${targetLower}_`) ||
            keyLower.startsWith(`ticketdetails_${targetLower}_`)
        ) {
            return extractControlString(rawVal);
        }
    }
    return undefined;
}
