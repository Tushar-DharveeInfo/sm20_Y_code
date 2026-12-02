/**
 * apiFn - Function-based dataset resolver for charts and reports in sm20.
 *
 * When a Profile (e.g., ChartProfile.json or reportprofile.json) specifies an api-name
 * starting with "fn" (e.g., "fnDeviceDistribution", "fnRackUtilization"), this module
 * dispatches the call to the corresponding local dataset generator instead of
 * performing an HTTP request to an API endpoint.
 */

import { IEqidDoc } from "@n20a/libfsdb";
import { IOrderDoc, ISmDatasetCache } from "../../context/allinterface/ISmData";

export type TJsonDataset = Record<string, unknown>[];

export interface IApiEndpointProfile {
    apiname: string;
    url: string;
    payload?: Record<string, unknown>;
    response?: unknown[];
    data?: unknown[];
}

function asBusinessRows(value: unknown): Record<string, unknown>[] {
    if (!Array.isArray(value)) return [];
    return value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object');
}

function numericTotal(rows: Record<string, unknown>[], field: string): number {
    return rows.reduce((total, row) => {
        const value = row[field];
        if (value === null || value === undefined || value === '') return total;
        const number = typeof value === 'number' ? value : Number(value);
        return total + (Number.isFinite(number) ? number : 0);
    }, 0);
}

const FnUserCount = (businessRows: Record<string, unknown>[]) => {
    return [{ Name: 'Users', Count: numericTotal(businessRows, 'estimatedusers'), Value: numericTotal(businessRows, 'estimatedusers') }]
}
const FnRacksCount = (businessRows: Record<string, unknown>[]) => {
    return [{ Name: 'Racks', Count: numericTotal(businessRows, 'estimatedracks'), Value: numericTotal(businessRows, 'estimatedracks') }]
}
const FnDcSiteCount = (businessRows: Record<string, unknown>[]) => {
    return [{ Name: 'DC Sites', Count: numericTotal(businessRows, 'estimateddcsites'), Value: numericTotal(businessRows, 'estimateddcsites') }]
}
const FnVssUsersCount = (businessRows: Record<string, unknown>[]) => {
    const count = businessRows.filter((business) => String(business.btype ?? '').trim().toLowerCase() === 'viso').length;
    return [{ Name: 'VSS Users', Count: count, Value: count }];
}
const FnQuoteCount = (orders: IOrderDoc[]) => {
    const count = orders.filter((order) => String((order as unknown as Record<string, unknown>).expirydate ?? '').trim() !== '').length;
    return [{ Name: 'Quotes', Count: count, Value: count }];
}
/**
 * Builds the business renewal and expiry bar chart dataset.
 * Not Contacted and Past Renewal measure days since last update. Expiry
 * categories measure the days from each record's last update to its expiry
 * date. Each category is returned in the day ranges used by its chart series.
 */
const FnBarChartBsCount = (businessRows: Record<string, unknown>[]) => {
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const buckets = [
        { label: '30', min: 0, max: 30 },
        { label: '60', min: 31, max: 60 },
        { label: '90', min: 61, max: 90 },
        { label: '> 90', min: 91, max: Number.POSITIVE_INFINITY },
    ];
    const notContactedBuckets = [
        { label: '30', min: 0, max: 30 },
        { label: '60', min: 31, max: 60 },
        { label: '90', min: 61, max: 90 },
        { label: '180', min: 91, max: 180 },
        { label: '>181', min: 181, max: Number.POSITIVE_INFINITY },
    ];
    const categories = [
        { name: 'Total Businesses Not Contacted', field: 'lastupdatedDate', aliases: ['dateupdated', 'lastupdateddate', 'lastupdated'], direction: 'past' as const, buckets: notContactedBuckets },
        { name: 'Past Renewal', field: 'lastupdatedDate', aliases: ['dateupdated', 'lastupdateddate', 'lastupdated'], direction: 'past' as const },
        { name: 'AMC Expiring', field: 'amcexpirydate', aliases: [], direction: 'future' as const },
        { name: 'MCS Expiring', field: 'mcsexpirydate', aliases: [], direction: 'future' as const },
        { name: 'SaaS Expiring', field: 'saasexpirydate', aliases: [], direction: 'future' as const },
        { name: 'On Premises Expiring', field: 'onpremexpirydate', aliases: [], direction: 'future' as const },
    ];

    return categories.flatMap(({ name, field, aliases, direction, buckets: categoryBuckets }) => (categoryBuckets ?? buckets).map(({ label, min, max }) => {
        const count = businessRows.filter((row) => {
            const rawDate = row[field] ?? aliases.map((alias) => row[alias]).find((value) => value !== undefined);
            if (typeof rawDate !== 'string' && typeof rawDate !== 'number' && !(rawDate instanceof Date)) return false;
            const timestamp = rawDate instanceof Date ? rawDate.getTime() : new Date(rawDate as string | number).getTime();
            if (!Number.isFinite(timestamp)) return false;
            const recordUtc = Date.UTC(new Date(timestamp).getUTCFullYear(), new Date(timestamp).getUTCMonth(), new Date(timestamp).getUTCDate());
            let days: number;
            if (direction === 'past') {
                days = Math.floor((todayUtc - recordUtc) / 86400000);
            } else {
                const lastUpdatedRaw = row.lastupdatedDate ?? row.lastupdateddate ?? row.lastupdated ?? row.dateupdated;
                if (
                    typeof lastUpdatedRaw !== 'string' &&
                    typeof lastUpdatedRaw !== 'number' &&
                    !(lastUpdatedRaw instanceof Date)
                ) return false;
                const lastUpdatedTimestamp = lastUpdatedRaw instanceof Date
                    ? lastUpdatedRaw.getTime()
                    : new Date(lastUpdatedRaw as string | number).getTime();
                if (!Number.isFinite(lastUpdatedTimestamp)) return false;
                const lastUpdatedUtc = Date.UTC(
                    new Date(lastUpdatedTimestamp).getUTCFullYear(),
                    new Date(lastUpdatedTimestamp).getUTCMonth(),
                    new Date(lastUpdatedTimestamp).getUTCDate()
                );
                days = Math.floor((recordUtc - lastUpdatedUtc) / 86400000);
            }
            return days >= min && days <= max;
        }).length;
        return { Name: `${name} ${label} Days`, Category: name, Period: label, Count: count, Value: count };
    }));
}
const FnOrderCount = (orders: IOrderDoc[]) => {
    return [{ Name: 'Orders', Count: orders.length, Value: orders.length }]
}
const FnEqidCount = (EQID: IEqidDoc[]) => {
    return [{ Name: 'EQID', Count: EQID.length, Value: EQID.length }]
}
const FnChartSMCount = (
    businessRows: Record<string, unknown>[],
    orders: IOrderDoc[],
    scopedOrders: IOrderDoc[],
    eqid: IEqidDoc[]
) => {
    const dcSitesCount = FnDcSiteCount(businessRows)[0]?.Count ?? 0;
    const usersCount = FnUserCount(businessRows)[0]?.Count ?? 0;
    const racksCount = FnRacksCount(businessRows)[0]?.Count ?? 0;
    const eqidCount = FnEqidCount(eqid)[0]?.Count ?? 0;
    const orderCount = FnOrderCount(orders)[0]?.Count ?? 0;
    const quoteCount = FnQuoteCount(scopedOrders)[0]?.Count ?? 0;

    return [
        { Name: 'DCIM Sites', Count: dcSitesCount, Value: dcSitesCount },
        { Name: 'DCIM Users', Count: usersCount, Value: usersCount },
        { Name: 'DCIM Racks', Count: racksCount, Value: racksCount },
        { Name: 'EQIDs', Count: eqidCount, Value: eqidCount },
        { Name: 'Orders', Count: orderCount, Value: orderCount },
        { Name: 'Quotes', Count: quoteCount, Value: quoteCount },
    ];
}

const EXPIRING_DAYS_BUCKETS = [
    { label: '30', min: 0, max: 30 },
    { label: '60', min: 31, max: 60 },
    { label: '90', min: 61, max: 90 },
    { label: '120', min: 91, max: 120 },
    { label: '>120', min: 121, max: Number.POSITIVE_INFINITY },
] as const;

const buildExpiringCountByDays = (
    businessRows: Record<string, unknown>[],
    field: string
) => {
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

    return EXPIRING_DAYS_BUCKETS.map(({ label, min, max }) => {
        const count = businessRows.filter((row) => {
            const rawDate = row[field];
            if (typeof rawDate !== 'string' && typeof rawDate !== 'number' && !(rawDate instanceof Date)) {
                return false;
            }
            if (typeof rawDate === 'string' && rawDate.trim() === '') {
                return false;
            }
            const timestamp = rawDate instanceof Date ? rawDate.getTime() : new Date(rawDate).getTime();
            if (!Number.isFinite(timestamp)) {
                return false;
            }
            const parsedDate = new Date(timestamp);
            const recordUtc = Date.UTC(
                parsedDate.getUTCFullYear(),
                parsedDate.getUTCMonth(),
                parsedDate.getUTCDate()
            );
            const days = Math.floor((recordUtc - todayUtc) / 86400000);
            return days >= min && days <= max;
        }).length;

        return { Days: label, Count: count, Value: count };
    });
};

const FnChartAMCExpiringCountByDays = (businessRows: Record<string, unknown>[]) => {
    return buildExpiringCountByDays(businessRows, 'amcexpirydate');
};

const FnChartMCSExpiringCountByDays = (businessRows: Record<string, unknown>[]) => {
    return buildExpiringCountByDays(businessRows, 'mcsexpirydate');
};

const FnChartSASSExpiringCountByDays = (businessRows: Record<string, unknown>[]) => {
    return buildExpiringCountByDays(businessRows, 'saasexpirydate');
};

const FnChartOnPremisesExpiringCountByDays = (businessRows: Record<string, unknown>[]) => {
    return buildExpiringCountByDays(businessRows, 'onpremexpirydate');
};

const FnChartRenewalCountByDays = (businessRows: Record<string, unknown>[]) => {
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const dateFields = ['lastupdatedDate', 'dateupdated', 'lastupdateddate', 'lastupdated'] as const;

    return EXPIRING_DAYS_BUCKETS.map(({ label, min, max }) => {
        const count = businessRows.filter((row) => {
            const rawDate = dateFields
                .map((field) => row[field])
                .find((value) => value !== undefined && value !== null && value !== '');
            if (typeof rawDate !== 'string' && typeof rawDate !== 'number' && !(rawDate instanceof Date)) {
                return false;
            }
            if (typeof rawDate === 'string' && rawDate.trim() === '') {
                return false;
            }
            const timestamp = rawDate instanceof Date ? rawDate.getTime() : new Date(rawDate).getTime();
            if (!Number.isFinite(timestamp)) {
                return false;
            }
            const parsedDate = new Date(timestamp);
            const recordUtc = Date.UTC(
                parsedDate.getUTCFullYear(),
                parsedDate.getUTCMonth(),
                parsedDate.getUTCDate()
            );
            const days = Math.floor((todayUtc - recordUtc) / 86400000);
            return days >= min && days <= max;
        }).length;

        return { Days: label, Count: count, Value: count };
    });
};
/**`
 * Returns an in-memory or computed dataset for a given function name (fnname).
 *
 * @param fnname - Function identifier from Profile.json (case-insensitive)
 * @param context - Optional context object containing business data or other relevant info
 * @returns Array of JSON objects representing the dataset
 */

export function apiFn(
    fnname: string,
    context?: Partial<ISmDatasetCache> & { userBid?: string }
): TJsonDataset {

    const normalizedName = (fnname || '').replaceAll('_', '').replaceAll(' ', '').trim().toLowerCase();
    const businessRows = asBusinessRows(context?.businesses)
    const userBid = String(context?.userBid ?? '').trim().toLowerCase();
    const scopedBusinessRows = userBid
        ? businessRows.filter((business) => String(business.bid ?? '').trim().toLowerCase() === userBid)
        : [];
    const scopedOrders = userBid
        ? (context?.orders ?? []).filter((order) => String(order.bid ?? '').trim().toLowerCase() === userBid)
        : [];
    if (normalizedName && normalizedName.includes('fnusercount')) {
        return FnUserCount(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnrackscount')) {
        return FnRacksCount(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fndcsitecount')) {
        return FnDcSiteCount(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnvssuserscount')) {
        return FnVssUsersCount(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnquotecount')) {
        return FnQuoteCount(scopedOrders) ?? [];
    } else if (normalizedName && normalizedName.includes('fnordercount')) {
        return FnOrderCount(context?.orders ?? []) ?? [];
    } else if (normalizedName && normalizedName.includes('fneqidcount')) {
        return FnEqidCount(context?.eqid ?? []) ?? [];
    } else if (normalizedName && normalizedName.includes('fnbarchartbscount')) {
        return FnBarChartBsCount(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnchartsmcount')) {
        return FnChartSMCount(
            scopedBusinessRows,
            context?.orders ?? [],
            scopedOrders,
            context?.eqid ?? []
        ) ?? [];
    } else if (normalizedName && normalizedName.includes('fnchartamcexpiringcountbydays')) {
        return FnChartAMCExpiringCountByDays(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnchartmcsexpiringcountbydays')) {
        return FnChartMCSExpiringCountByDays(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnchartsassexpiringcountbydays')) {
        return FnChartSASSExpiringCountByDays(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnchartonpremisesexpiringcountbydays')) {
        return FnChartOnPremisesExpiringCountByDays(scopedBusinessRows) ?? [];
    } else if (normalizedName && normalizedName.includes('fnchartrenewalcountbydays')) {
        return FnChartRenewalCountByDays(scopedBusinessRows) ?? [];
    }
    console.warn(
        `[apiFn] Unrecognized function name: "${fnname}". Returning empty dataset.`,
        context
    );
    return [];
}

/**
 * Normalizes an API key string for loose matching against apiprofile items.
 */
function normalizeApiKey(value: string): string {
    return value
        .toLowerCase()
        .replace(/^.*\//, '')
        .replace(/[^a-z0-9]/g, '');
}

/**
 * Resolves a dataset for a chart or report given an API name:
 *
 * - If apiName starts with "fn" -> Dispatches to apiFn(apiName)
 * - Else -> Locates the API in apiProfiles, fills payload, and retrieves dataset
 *
 * @param apiName - The API identifier from Profile.json (e.g. "fnRackUtilization" or "get_rack_status")
 * @param apiProfiles - List of API profile definitions containing url and payload template
 * @param payloadContext - Contextual values used to fill payload template (session vars, node IDs)
 * @returns Promise resolving to the JSON dataset array
 */
export async function getChartOrReportDataset(
    apiName: string,
    apiProfiles: IApiEndpointProfile[] = [],
    payloadContext: ISmDatasetCache
): Promise<TJsonDataset> {
    if (!apiName || typeof apiName !== 'string') {
        return [];
    }

    const trimmedApi = apiName.replaceAll('_', '').replaceAll(' ', '').trim();

    // 1. Function-based dataset
    if (trimmedApi.toLowerCase().startsWith('fn')) {
        return apiFn(trimmedApi, payloadContext);
    }

    // 2. Endpoint-based dataset
    const normalizedTarget = normalizeApiKey(trimmedApi);
    const matchedProfile = apiProfiles.find((item) => {
        const itemKey = normalizeApiKey(item.apiname ?? '');
        return (
            itemKey === normalizedTarget ||
            itemKey.includes(normalizedTarget) ||
            normalizedTarget.includes(itemKey)
        );
    });

    if (!matchedProfile) {
        console.warn(`[getChartOrReportDataset] No API profile found for "${apiName}".`);
        return [];
    }

    // If preloaded/static mock response or data is available
    if (Array.isArray(matchedProfile.response) && matchedProfile.response.length > 0) {
        return matchedProfile.response as TJsonDataset;
    }
    if (Array.isArray(matchedProfile.data) && matchedProfile.data.length > 0) {
        return matchedProfile.data as TJsonDataset;
    }

    // Fill payload template
    const filledPayload: Record<string, unknown> = {
        ...(matchedProfile.payload ?? {}),
        ...payloadContext,
    };

    if (matchedProfile.url) {
        try {
            const response = await fetch(matchedProfile.url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(filledPayload),
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const jsonResponse = (await response.json()) as unknown;
            if (Array.isArray(jsonResponse)) {
                return jsonResponse as TJsonDataset;
            }
            if (jsonResponse && typeof jsonResponse === 'object') {
                const record = jsonResponse as Record<string, unknown>;
                if (Array.isArray(record.data)) return record.data as TJsonDataset;
                if (Array.isArray(record.response)) return record.response as TJsonDataset;
                if (Array.isArray(record.dataset)) return record.dataset as TJsonDataset;
            }
        } catch (error) {
            console.error(`[getChartOrReportDataset] Failed to fetch from endpoint "${matchedProfile.url}":`, error);
        }
    }

    return [];
}
