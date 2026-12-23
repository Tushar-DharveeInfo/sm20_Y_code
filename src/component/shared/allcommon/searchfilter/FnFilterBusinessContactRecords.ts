// Apply explorer filter json to businesses/contacts; skip ANY and empty values.
import { IBusinessDoc, IContactDoc } from "@n20a/libfsdb";
import { IDCFilterControlValues } from "../../allinterface/searchfilter/IFilterFormContainer";
import { FILTER_ANY } from "./FnGetDistinctDatasetValues";
import { ProspectEnums } from "../../../constants/Feature";

function isTruthyFlag(value: unknown): boolean {
    const raw = String(value ?? "").trim().toLowerCase();
    return raw === "true" || raw === "1";
}

function parseVerified(value: string | undefined): boolean | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (isTruthyFlag(value)) return true;
    const raw = String(value).trim().toLowerCase();
    if (raw === "false" || raw === "0") return false;
    return undefined;
}

function isAnyValue(value: unknown): boolean {
    return String(value ?? "").trim().toUpperCase() === FILTER_ANY;
}

function isAppliedValue(value: unknown): boolean {
    if (value === undefined || value === null || value === "") return false;
    if (typeof value === "boolean") return value === true;
    if (isAnyValue(value)) return false;
    return true;
}

function normalizeCountryKey(value: unknown): string {
    const raw = String(value ?? "").trim().toLowerCase();
    if (!raw) return "";
    const aliases: Record<string, string> = {
        usa: "usa",
        us: "usa",
        "united states": "usa",
        "united states of america": "usa",
        uk: "uk",
        gb: "uk",
        "united kingdom": "uk",
        "great britain": "uk",
        india: "india",
        australia: "australia",
        canada: "canada",
        singapore: "singapore",
    };
    return aliases[raw] ?? raw;
}

function normalizeStateKey(value: unknown): string {
    const raw = String(value ?? "").trim().toLowerCase();
    if (!raw) return "";
    const aliases: Record<string, string> = {
        ca: "california",
        california: "california",
        tx: "texas",
        texas: "texas",
        ny: "new york",
        "new york": "new york",
        fl: "florida",
        florida: "florida",
        eng: "england",
        england: "england",
        mh: "maharashtra",
        maharashtra: "maharashtra",
        vic: "victoria",
        victoria: "victoria",
        on: "ontario",
        ontario: "ontario",
    };
    return aliases[raw] ?? raw;
}

export const BUSINESS_DATE_FILTER_FIELDS = [
    "contactsupdated",
    "notesupdated",
    "ticketsupdated",
    "ticketnotesupdated",
    "activitiesupdated",
    "ordersupdated",
    "subsupdated",
    "downloadupdated",
    "amcexpirydate",
    "mcsexpirydate",
    "saasexpirydate",
    "onpremexpirydate",
    "datecreated",
    "dateupdated",
    "lastupdated",
] as const;

const KNOWN_FILTER_FIELDS = [
    "bname",
    "status",
    "verified",
    "country",
    "state",
    "daysnoticeperiod",
    "mmfinyear",
    "StartDate",
    "EndDate",
    "dateRange",
    "btype",
    "DataReady",
    "ShapeReady",
    "isReleased",
    "ApprovedDate",
    "ApprovedDate_StartDate",
    "ApprovedDate_EndDate",
    "ApprovedDateStartDate",
    "ApprovedDateEndDate",
    "ReleasedDate",
    "ReleasedDate_StartDate",
    "ReleasedDate_EndDate",
    "ReleasedDateStartDate",
    "ReleasedDateEndDate",
    "salesexec",
    "tag",
    "selectdatetype",
    "cverified",
    "contacttype",
    "cstatus",
    "ctags",
    "noticePeriod",
    "finYearMonth",
    "assignedTo",
    "contactType",
    "contactStatus",
    "contactVerified",
    "contactTag",
    "contactsupdated",
    "contactsupdated_StartDate",
    "contactsupdated_EndDate",
    "contactsupdatedStartDate",
    "contactsupdatedEndDate",
    "notesupdated",
    "notesupdated_StartDate",
    "notesupdated_EndDate",
    "notesupdatedStartDate",
    "notesupdatedEndDate",
    "ticketsupdated",
    "ticketsupdated_StartDate",
    "ticketsupdated_EndDate",
    "ticketsupdatedStartDate",
    "ticketsupdatedEndDate",
    "ticketnotesupdated",
    "ticketnotesupdated_StartDate",
    "ticketnotesupdated_EndDate",
    "ticketnotesupdatedStartDate",
    "ticketnotesupdatedEndDate",
    "activitiesupdated",
    "activitiesupdated_StartDate",
    "activitiesupdated_EndDate",
    "activitiesupdatedStartDate",
    "activitiesupdatedEndDate",
    "ordersupdated",
    "ordersupdated_StartDate",
    "ordersupdated_EndDate",
    "ordersupdatedStartDate",
    "ordersupdatedEndDate",
    "subsupdated",
    "subsupdated_StartDate",
    "subsupdated_EndDate",
    "subsupdatedStartDate",
    "subsupdatedEndDate",
    "downloadupdated",
    "downloadupdated_StartDate",
    "downloadupdated_EndDate",
    "downloadupdatedStartDate",
    "downloadupdatedEndDate",
    "amcexpirydate",
    "amcexpirydate_StartDate",
    "amcexpirydate_EndDate",
    "amcexpirydateStartDate",
    "amcexpirydateEndDate",
    "mcsexpirydate",
    "mcsexpirydate_StartDate",
    "mcsexpirydate_EndDate",
    "mcsexpirydateStartDate",
    "mcsexpirydateEndDate",
    "saasexpirydate",
    "saasexpirydate_StartDate",
    "saasexpirydate_EndDate",
    "saasexpirydateStartDate",
    "saasexpirydateEndDate",
    "onpremexpirydate",
    "onpremexpirydate_StartDate",
    "onpremexpirydate_EndDate",
    "onpremexpirydateStartDate",
    "onpremexpirydateEndDate",
    "datecreated",
    "datecreated_StartDate",
    "datecreated_EndDate",
    "datecreatedStartDate",
    "datecreatedEndDate",
    "dateupdated",
    "dateupdated_StartDate",
    "dateupdated_EndDate",
    "dateupdatedStartDate",
    "dateupdatedEndDate",
    "lastupdated",
    "lastupdated_StartDate",
    "lastupdated_EndDate",
    "lastupdatedStartDate",
    "lastupdatedEndDate",
] as const;

// Map libform keys like "Filter Business_status_0" to the control name ("status").
export function normalizeFilterFieldName(key: string): string | null {
    const lowerKey = key.toLowerCase();
    const exact = (KNOWN_FILTER_FIELDS as readonly string[]).find(
        (field) => field.toLowerCase() === lowerKey
    );
    if (exact) {
        return exact;
    }
    const sorted = [...KNOWN_FILTER_FIELDS].sort((a, b) => b.length - a.length);
    for (const field of sorted) {
        const lowerField = field.toLowerCase();
        if (
            lowerKey.includes(`_${lowerField}_`) ||
            lowerKey.endsWith(`_${lowerField}`) ||
            key.includes(`_${field}_`) ||
            key.endsWith(`_${field}`)
        ) {
            return field;
        }
    }
    return null;
}

// Saved filter json: only keys whose value is not ANY / empty / unchecked.
export function getAppliedFilterJson(
    form: IDCFilterControlValues
): IDCFilterControlValues {
    const applied: IDCFilterControlValues = {};
    Object.entries(form).forEach(([key, value]) => {
        if (!isAppliedValue(value)) return;
        const field = normalizeFilterFieldName(key) ?? key;
        if (field === "verified" || field === "cverified" || field === "DataReady" || field === "ShapeReady" || field === "isReleased") {
            const parsed = parseVerified(String(value));
            if (parsed === true) {
                applied[field] = "true";
            } else if (parsed === false) {
                applied[field] = "false";
            }
            return;
        }
        applied[field] = String(value);
    });
    return applied;
}

function quarterNumber(value: string): number | undefined {
    const upper = value.trim().toUpperCase();
    if (upper === "Q1") return 1;
    if (upper === "Q2") return 2;
    if (upper === "Q3") return 3;
    if (upper === "Q4") return 4;
    return undefined;
}

function recordQuarter(mmfinyear: number, datecreated: string): number | undefined {
    if (mmfinyear >= 1 && mmfinyear <= 4) {
        return mmfinyear;
    }
    if (mmfinyear >= 1 && mmfinyear <= 12) {
        return Math.ceil(mmfinyear / 3);
    }
    const created = new Date(datecreated);
    if (Number.isNaN(created.getTime())) {
        return undefined;
    }
    return Math.ceil((created.getUTCMonth() + 1) / 3);
}

// Map form fields onto business document properties.
export function buildBusinessRecordFilter(
    form: IDCFilterControlValues
): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (isAppliedValue(form.bname)) filter.bname = form.bname;
    if (isAppliedValue(form.status)) filter.status = form.status;
    const parsedVerified = parseVerified(form.verified);
    if (parsedVerified !== undefined) filter.verified = parsedVerified;
    if (isAppliedValue(form.country)) filter.country = form.country;
    if (isAppliedValue(form.state)) filter.state = form.state;
    if (isAppliedValue(form.daysnoticeperiod)) filter.daysnoticeperiod = Number(form.daysnoticeperiod);
    if (isAppliedValue(form.noticePeriod)) filter.daysnoticeperiod = Number(form.noticePeriod);
    if (isAppliedValue(form.mmfinyear)) filter.mmfinyear = form.mmfinyear;
    if (isAppliedValue(form.btype)) filter.btype = form.btype;
    if (isAppliedValue(form.salesexec)) filter.salesexec = form.salesexec;
    if (isAppliedValue(form.assignedTo)) filter.salesexec = form.assignedTo;
    if (isAppliedValue(form.tag)) filter.tag = form.tag;
    return filter;
}

// Map form fields onto contact document properties.
export function buildContactRecordFilter(
    form: IDCFilterControlValues
): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    const contactType = form.contacttype ?? form.contactType;
    if (isAppliedValue(contactType)) {
        filter.contacttype = String(contactType).toLowerCase();
    }
    const contactStatus = form.cstatus ?? form.contactStatus;
    if (isAppliedValue(contactStatus)) filter.status = contactStatus;
    const verified = parseVerified(form.cverified ?? form.contactVerified);
    if (verified === true) filter.monitor = true;
    if (isAppliedValue(form.ctags ?? form.contactTag)) {
        filter.ctag = form.ctags ?? form.contactTag;
    }
    return filter;
}

function matchesDateInRange(
    dateValue: string,
    startDate?: string,
    endDate?: string
): boolean {
    if (!startDate && !endDate) return true;
    const recordTime = new Date(dateValue).getTime();
    if (Number.isNaN(recordTime)) return false;
    if (startDate) {
        const startTime = new Date(startDate).getTime();
        if (!Number.isNaN(startTime) && recordTime < startTime) return false;
    }
    if (endDate) {
        let endTime = new Date(endDate).getTime();
        if (!endDate.includes("T")) {
            const endOfDay = new Date(endDate);
            endOfDay.setHours(23, 59, 59, 999);
            endTime = endOfDay.getTime();
        }
        if (!Number.isNaN(endTime) && recordTime > endTime) return false;
    }
    return true;
}

function getDateFieldRange(form: IDCFilterControlValues, field: string): { start?: string; end?: string } {
    let start = form[`${field}_StartDate`] ?? form[`${field}StartDate`];
    let end = form[`${field}_EndDate`] ?? form[`${field}EndDate`];

    if (!start && (field === "dateupdated" || field === "lastupdated")) {
        start = form.dateupdated_StartDate ?? form.dateupdatedStartDate ?? form.lastupdated_StartDate ?? form.lastupdatedStartDate;
    }
    if (!end && (field === "dateupdated" || field === "lastupdated")) {
        end = form.dateupdated_EndDate ?? form.dateupdatedEndDate ?? form.lastupdated_EndDate ?? form.lastupdatedEndDate;
    }

    if (!start && !end && form[field]) {
        const val = form[field];
        if (typeof val === "object" && val !== null) {
            start = (val as any).startDate;
            end = (val as any).endDate;
        } else if (typeof val === "string" && val.startsWith("{")) {
            try {
                const parsed = JSON.parse(val);
                start = parsed.startDate;
                end = parsed.endDate;
            } catch {
                // ignore
            }
        }
    }
    return {
        start: isAppliedValue(start) ? String(start) : undefined,
        end: isAppliedValue(end) ? String(end) : undefined,
    };
}

function hasActiveFilter(filter: Record<string, unknown>): boolean {
    return Object.keys(filter).length > 0;
}

function matchesBusinessFilters(
    business: IBusinessDoc,
    filter: Record<string, unknown>
): boolean {
    for (const key of Object.keys(filter)) {
        const filterVal = filter[key];
        // Handle verified explicitly — boolean false is a valid filter value but
        // isAppliedValue(false) returns false, so it must be checked before the guard.
        if (key === "verified" && typeof filterVal === "boolean") {
            const recordVal = (business as unknown as Record<string, unknown>)[key];
            if (Boolean(recordVal) !== filterVal) return false;
            continue;
        }
        if (!isAppliedValue(filterVal)) continue;
        const recordVal = (business as unknown as Record<string, unknown>)[key];
        if (key === "bname") {
            if (!String(recordVal ?? "").trim().toLowerCase().startsWith(String(filterVal).trim().toLowerCase())) {
                return false;
            }
            continue;
        }
        if (key === "country") {
            if (normalizeCountryKey(recordVal) !== normalizeCountryKey(filterVal)) return false;
            continue;
        }
        if (key === "state") {
            if (normalizeStateKey(recordVal) !== normalizeStateKey(filterVal)) return false;
            continue;
        }
        if (key === "btype") {
            const normalizeBtype = (val: unknown): string => {
                const lower = String(val ?? "").trim().toLowerCase();
                if (lower === "pastclient" || lower === "pastclients" || lower === "past clients") {
                    return "pastclients";
                }
                return lower;
            };
            if (normalizeBtype(recordVal) !== normalizeBtype(filterVal)) {
                return false;
            }
            continue;
        }
        if (key === "tag") {
            const tags = String(recordVal ?? "")
                .split(",")
                .map((item) => item.trim().toLowerCase())
                .filter(Boolean);
            const wanted = String(filterVal).trim().toLowerCase();
            if (!wanted || !tags.includes(wanted)) return false;
            continue;
        }
        if (key === "mmfinyear") {
            const wantedQuarter = quarterNumber(String(filterVal));
            const actualQuarter = recordQuarter(Number(business.mmfinyear), business.datecreated ?? "");
            if (wantedQuarter === undefined || actualQuarter !== wantedQuarter) return false;
            continue;
        }
        if (recordVal !== filterVal) return false;
    }
    return true;
}

function matchesContactFilters(
    contact: IContactDoc,
    filter: Record<string, unknown>
): boolean {
    for (const key of Object.keys(filter)) {
        const filterVal = filter[key];
        if (!isAppliedValue(filterVal)) continue;
        const recordVal = (contact as unknown as Record<string, unknown>)[key];
        if (key === "contacttype") {
            if (String(recordVal ?? "").trim().toLowerCase() !== String(filterVal).trim().toLowerCase()) return false;
            continue;
        }
        if (key === "ctag") {
            const tags = String(recordVal ?? "")
                .split(",")
                .map((item) => item.trim().toLowerCase())
                .filter(Boolean);
            const wanted = String(filterVal).trim().toLowerCase();
            if (!wanted || !tags.includes(wanted)) return false;
            continue;
        }
        if (key === "status") {
            const recStatus = String(recordVal ?? "").trim().toLowerCase();
            const filStatus = String(filterVal ?? "").trim().toLowerCase();
            if (filStatus === "deleted") {
                if (recStatus !== "deleted" && recStatus !== "tobedeleted") return false;
            } else if (recStatus !== filStatus) {
                return false;
            }
            continue;
        }
        if (recordVal !== filterVal) return false;
    }
    return true;
}

/**
 * Resolves the latest date (Date object) from cached businesses based on lastupdated (or dateupdated / datecreated).
 */
export function FnGetLatestDateFromDataset(businesses: IBusinessDoc[]): Date | undefined {
    let latestTime: number | undefined;
    for (const b of businesses) {
        const rawDate = (b as any).lastupdated || b.dateupdated || b.datecreated;
        if (rawDate) {
            const time = new Date(rawDate).getTime();
            if (!Number.isNaN(time)) {
                if (latestTime === undefined || time > latestTime) {
                    latestTime = time;
                }
            }
        }
    }
    return latestTime !== undefined ? new Date(latestTime) : undefined;
}

// Filter cached businesses by applied json, including optional date-type range and Prospect feature rules.
export function filterBusinessRecords(
    businesses: IBusinessDoc[],
    form: IDCFilterControlValues,
    featureId?: string
): IBusinessDoc[] {
    const filter = buildBusinessRecordFilter(form);
    const dateField = isAppliedValue(form.selectdatetype) ? form.selectdatetype : undefined;

    const isFollowup = featureId === ProspectEnums.Followup || String(featureId).toLowerCase() === "followup";
    const isRecent = featureId === ProspectEnums.Recent || String(featureId).toLowerCase() === "recent";
    const isPast = featureId === ProspectEnums.Past || String(featureId).toLowerCase() === "past";
    ;

    let latestTime: number | undefined;
    let cutoffTime: number | undefined;
    if (isRecent || isPast) {
        const latestDate = FnGetLatestDateFromDataset(businesses);
        if (latestDate) {
            latestTime = latestDate.getTime();
            cutoffTime = latestTime - 120 * 24 * 60 * 60 * 1000;
        }
    }

    return businesses.filter((business) => {
        // Feature: Followup, where verified === true
        if (isFollowup) {
            if (!isTruthyFlag(business.bverified || (business as unknown as Record<string, unknown>).verified)) {
                return false;
            }
        } else if (isRecent) {
            if (latestTime === undefined || cutoffTime === undefined) {
                return false;
            }
            const rawDate = (business as any).lastupdated || business.dateupdated || business.datecreated;
            const recordTime = rawDate ? new Date(rawDate).getTime() : NaN;
            if (Number.isNaN(recordTime) || recordTime < cutoffTime || recordTime > latestTime) {
                return false;
            }
        } else if (isPast) {
            if (cutoffTime === undefined) {
                return false;
            }
            const rawDate = (business as any).lastupdated || business.dateupdated || business.datecreated;
            const recordTime = rawDate ? new Date(rawDate).getTime() : NaN;
            if (Number.isNaN(recordTime) || recordTime >= cutoffTime) {
                return false;
            }
        }

        if (!matchesBusinessFilters(business, filter)) {
            return false;
        }

        // Apply dedicated date-range filters for business date fields
        for (const field of BUSINESS_DATE_FILTER_FIELDS) {
            const { start, end } = getDateFieldRange(form, field);
            if (start || end) {
                const rawVal =
                    field === "dateupdated" || field === "lastupdated"
                        ? ((business as any).lastupdated || business.dateupdated || business.datecreated || "")
                        : (business as unknown as Record<string, unknown>)[field] ?? "";
                const dateValue = String(rawVal);
                if (!matchesDateInRange(dateValue, start, end)) {
                    return false;
                }
            }
        }

        // Backward compatibility for generic StartDate / EndDate with optional selectdatetype
        if (dateField && (form.StartDate || form.EndDate)) {
            const dateValue = String((business as unknown as Record<string, unknown>)[dateField] ?? "");
            if (!matchesDateInRange(dateValue, form.StartDate, form.EndDate)) {
                return false;
            }
        }

        return true;
    });
}

// Filter cached contacts by applied json, optionally scoped to a bid.
export function filterContactRecords(
    contacts: IContactDoc[],
    form: IDCFilterControlValues,
    bid?: string
): IContactDoc[] {
    const filter = buildContactRecordFilter(form);
    if (bid) {
        filter.bid = bid;
    }
    return contacts.filter((contact) => matchesContactFilters(contact, filter));
}

// True when any contact-side filter is active (tree shows only matching businesses).
export function hasActiveContactFilters(form: IDCFilterControlValues): boolean {
    return hasActiveFilter(buildContactRecordFilter(form));
}
