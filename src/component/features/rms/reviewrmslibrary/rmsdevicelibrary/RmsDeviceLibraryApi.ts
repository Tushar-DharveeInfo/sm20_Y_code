import type { IRmsEqid } from '@n20a/libform';
import { rmsdbapiService, IApiResponse } from '../../eqmart/RmsDbApi';
import { fileServerApi } from '../../eqmart/fileServerApi';

export type RmsRecord = Record<string, unknown>;

const SP_OUTPUT_PARAMS = {
    OutputJson: 'NVARCHAR',
    ErrorMsg: 'nvarchar',
};

/* Reads a string field from a record using a list of candidate keys. */
const pickString = (row: RmsRecord, keys: string[]): string => {
    for (const key of keys) {
        const val = row[key];
        if (typeof val === 'string' && val.trim().length > 0) {
            return val.trim();
        }
        if (typeof val === 'number') {
            return String(val);
        }
    }
    return '';
};

export const extractMfgName = (row: RmsRecord): string =>
    pickString(row, ['Manufacturer', 'manufacturer', 'mfg', 'Name']);

export const extractMfgAcronym = (row: RmsRecord): string =>
    pickString(row, ['Acronym', 'acronym', 'ma']);

export const extractProdLine = (row: RmsRecord): string =>
    pickString(row, ['MfgProdLine', 'mfgProdLine', 'ProductLine', 'Product_Line', 'ProdLine', 'prodLine', 'Name']);

export const extractEqType = (row: RmsRecord): string =>
    pickString(row, ['MfgEQType', 'mfgEQType', 'EquipmentType', 'Equipment_Type', 'EqType', 'EQType', 'mty', 'ty', 'Name']);

export const extractProdNo = (row: RmsRecord): string =>
    pickString(row, ['MfgProdNo', 'mfgProdNo', 'Product_Number', 'ProdNo', 'pno', 'Name']);

export const extractEqid = (row: RmsRecord): string =>
    pickString(row, ['EQID', 'eqid', 'id']);

export const extractRelatedEqid = (row: RmsRecord): string =>
    pickString(row, ['RelatedEQID', 'relatedEQID', 'relatedEqid', 'EQID', 'eqid', 'id']);

export const extractMfgDesc = (row: RmsRecord): string =>
    pickString(row, ['MfgDesc', 'Product_Description', 'ProductDescription', 'Description', 'md']);

export const extractAttributes = (row: RmsRecord): string =>
    pickString(row, ['Attributes', 'Attrib']);

export interface ISetEqidParams {
    EQID: string;
    Manufacturer: string;
    MfgProdLine: string;
    MfgEQType: string;
    MfgProdNo: string;
    MfgDesc: string;
    Attributes: string;
}

export interface ISetEqidResult {
    success: boolean;
    id?: string | number | null;
    errorMsg?: string;
}

/* Extracts the output parameter dictionary from an MSSQL stored procedure response. */
function extractSpOutputObject(response: IApiResponse): RmsRecord | null {
    const dataObj = (response.data && typeof response.data === 'object' ? response.data : null) as RmsRecord | null;
    const rawObj = response as unknown as RmsRecord;
    return (
        (dataObj?.output as RmsRecord | undefined) ??
        (dataObj?.outputParams as RmsRecord | undefined) ??
        (rawObj?.output as RmsRecord | undefined) ??
        dataObj ??
        (rawObj && (rawObj.OutputJson !== undefined || rawObj.outputJson !== undefined) ? rawObj : null)
    );
}

/* Parses OutputJson (string or object/array) from an MSSQL stored procedure response. */
export function parseSpOutputJson<T = RmsRecord>(response: IApiResponse): T[] {
    if (!response) {
        return [];
    }

    const outputObj = extractSpOutputObject(response);

    const errorMsg = outputObj?.ErrorMsg ?? outputObj?.errorMsg ?? response.error;
    if (typeof errorMsg === 'string' && errorMsg.trim()) {
        console.warn('RMS SP ErrorMsg:', errorMsg);
    }

    if (response.success === false) {
        return [];
    }

    const rawOutputJson =
        outputObj?.OutputJson ??
        outputObj?.outputJson ??
        (Array.isArray(response.recordsets) && response.recordsets[0]?.[0]
            ? (response.recordsets[0][0] as RmsRecord)?.OutputJson
            : undefined);

    let parsed: unknown = rawOutputJson;

    if (typeof rawOutputJson === 'string') {
        const trimmed = rawOutputJson.trim();
        if (!trimmed) {
            return [];
        }
        try {
            parsed = JSON.parse(trimmed);
        } catch (err) {
            // Handle server-side NVARCHAR(4000) truncation by recovering complete array items
            const arrayStart = trimmed.indexOf('[');
            if (arrayStart !== -1) {
                const lastCompleteObjEnd = trimmed.lastIndexOf('}');
                if (lastCompleteObjEnd > arrayStart) {
                    const candidate = `${trimmed.slice(arrayStart, lastCompleteObjEnd + 1)}]`;
                    try {
                        parsed = JSON.parse(candidate);
                        console.warn(
                            `RmsDeviceLibraryApi: OutputJson was truncated at ${trimmed.length} chars; recovered ${(parsed as unknown[]).length} complete item(s).`
                        );
                    } catch {
                        // Try stepping back one object if the last '}' was inside an incomplete nested object
                        const prevObjEnd = trimmed.lastIndexOf('},{');
                        if (prevObjEnd > arrayStart) {
                            try {
                                parsed = JSON.parse(`${trimmed.slice(arrayStart, prevObjEnd + 1)}]`);
                                console.warn(
                                    `RmsDeviceLibraryApi: OutputJson was truncated at ${trimmed.length} chars; recovered ${(parsed as unknown[]).length} complete item(s).`
                                );
                            } catch {
                                console.error('RmsDeviceLibraryApi: failed to parse OutputJson', err);
                                return [];
                            }
                        } else {
                            console.error('RmsDeviceLibraryApi: failed to parse OutputJson', err);
                            return [];
                        }
                    }
                } else {
                    console.error('RmsDeviceLibraryApi: failed to parse OutputJson', err);
                    return [];
                }
            } else {
                console.error('RmsDeviceLibraryApi: failed to parse OutputJson', err);
                return [];
            }
        }
    } else if (parsed === undefined) {
        if (Array.isArray(response.data)) {
            parsed = response.data;
        } else if (typeof response.data === 'string' && response.data.trim()) {
            try {
                parsed = JSON.parse(response.data);
            } catch {
                return [];
            }
        } else if (Array.isArray(response.recordsets) && Array.isArray(response.recordsets[0])) {
            parsed = response.recordsets[0];
        }
    }

    if (Array.isArray(parsed)) {
        return parsed as T[];
    }
    if (parsed && typeof parsed === 'object') {
        const obj = parsed as RmsRecord;
        const arrayKey = Object.keys(obj).find((k) => Array.isArray(obj[k]));
        if (arrayKey && Object.keys(obj).length === 1) {
            return obj[arrayKey] as T[];
        }
        return [parsed as T];
    }
    return [];
}

let inFlightAllMfg: Promise<RmsRecord[]> | null = null;
let cachedAllMfg: RmsRecord[] | null = null;

/* 1. RMS_spGetAllMfg */
export async function getAllMfg(forceRefresh = false): Promise<RmsRecord[]> {
    if (!forceRefresh && cachedAllMfg) {
        return cachedAllMfg;
    }
    if (!forceRefresh && inFlightAllMfg) {
        return inFlightAllMfg;
    }
    inFlightAllMfg = rmsdbapiService
        .executeStoredProcedure(
            'RMS_spGetAllMfg',
            {},
            SP_OUTPUT_PARAMS
        )
        .then((res) => {
            const parsed = parseSpOutputJson(res);

            cachedAllMfg = parsed;
            return parsed;
        })
        .finally(() => {
            inFlightAllMfg = null;
        });
    return inFlightAllMfg;
}

/* 2. RMS_spGetMfgProductLine */
export async function getMfgProductLine(manufacturer: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetMfgProductLine',
        { manufacturer },
        SP_OUTPUT_PARAMS
    );
    return parseSpOutputJson(res);
}

/* 3. RMS_spGetMfgEQTypes */
export async function getMfgEQTypes(manufacturer: string, MfgProdLine: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetMfgEQTypes',
        { manufacturer, MfgProdLine },
        SP_OUTPUT_PARAMS
    );
    return parseSpOutputJson(res);
}

/* 4. RMS_spGetMfgProdNo */
export async function getMfgProdNo(
    manufacturer: string,
    MfgProdLine: string,
    MfgEQType: string
): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetMfgProdNo',
        { manufacturer, MfgProdLine, MfgEQType },
        SP_OUTPUT_PARAMS
    );
    return parseSpOutputJson(res);
}

/* RMS_spGetUnassignedEQIDs */
export async function getUnassignedEQIDs(MfgAcronym: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetUnassignedEQIDs',
        { MfgAcronym },
        SP_OUTPUT_PARAMS
    );
    return parseSpOutputJson(res);
}

/* 5b. RMS_spGetProgressForEQIDs */
export async function getProgressForEQIDs(eqidList: string[]): Promise<RmsRecord[]> {
    const cleanIds = Array.from(
        new Set(eqidList.map((e) => String(e ?? '').trim()).filter(Boolean))
    );
    if (cleanIds.length === 0) {
        return [];
    }
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetProgressForEQIDs',
        { EQIDList: cleanIds.join(',') },
        SP_OUTPUT_PARAMS
    );
    const rows = parseSpOutputJson(res);
    if (rows.length === 1 && Array.isArray((rows[0] as Record<string, unknown>)?.ProgressForEQIDs)) {
        return (rows[0] as Record<string, unknown>).ProgressForEQIDs as RmsRecord[];
    }
    return rows;
}

const inFlightEqidDetails = new Map<string, Promise<RmsRecord[]>>();
const cachedEqidDetails = new Map<string, RmsRecord[]>();

/* 5. RMS_spGetEQIDDetails */
export async function getEQIDDetails(EQID: string, forceRefresh = false): Promise<RmsRecord[]> {
    const key = EQID.trim().toUpperCase();
    if (!key) return [];
    if (!forceRefresh && cachedEqidDetails.has(key)) {
        return cachedEqidDetails.get(key)!;
    }
    if (inFlightEqidDetails.has(key)) {
        return inFlightEqidDetails.get(key)!;
    }
    const promise = rmsdbapiService
        .executeStoredProcedure(
            'RMS_spGetEQIDDetails',
            { EQID },
            { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
        )
        .then((res) => {
            const parsed = parseSpOutputJson(res);
            cachedEqidDetails.set(key, parsed);
            return parsed;
        })
        .finally(() => {
            inFlightEqidDetails.delete(key);
        });
    inFlightEqidDetails.set(key, promise);
    return promise;
}

export interface ISpSetResult {
    success: boolean;
    id?: string | number | null;
    errorMsg?: string;
}

export interface ISpDeleteResult {
    success: boolean;
    isDeleted: boolean;
    errorMsg?: string;
}

export interface ISetMfgParams {
    Manufacturer: string;
    Description?: string;
    Acronym: string;
    MfgShow?: string | boolean;
    AV?: string | boolean;
    MCS?: string | boolean;
    Blocked?: string | boolean;
    Archived?: string | boolean;
    MfgURL?: string;
    Address1?: string;
    Address2?: string;
    City?: string;
    State?: string;
    Country?: string;
    Zip?: string;
}

export interface ISetMfgProdLineParams {
    Manufacturer: string;
    MfgProdLine: string;
    Archived?: string | boolean;
    LibCode?: number;
    isNZDC?: string | boolean;
    ProductionReady?: string | boolean;
    UserID?: number;
    DataManager?: string;
    GraphicsManager?: string;
    ReleaseManager?: string;
}

export interface ISetMfgRelationParams {
    MfgAcronym: string;
    LinkToMfg: string;
    MfgRelationType?: string;
    Remarks?: string;
}

export interface ISetMfgEqTypeParams {
    Name: string;
    Description?: string;
    zType?: string | null;
}

function parseSpSetResult(res: IApiResponse, defaultError: string): ISpSetResult {
    const outputObj = extractSpOutputObject(res);
    const rawError = outputObj?.ErrorMsg ?? outputObj?.errorMsg ?? res?.error;
    const errorMsg = typeof rawError === 'string' ? rawError.trim() : '';
    const idVal = (outputObj?.ID ?? outputObj?.id ?? null) as string | number | null;
    const ok = res?.success !== false && !errorMsg;
    return {
        success: ok,
        id: idVal,
        errorMsg: errorMsg || (res?.success === false ? (res?.message || defaultError) : ''),
    };
}

function parseSpDeleteResult(res: IApiResponse, defaultError: string): ISpDeleteResult {
    const outputObj = extractSpOutputObject(res);
    const rawError = outputObj?.ErrorMsg ?? outputObj?.errorMsg ?? res?.error;
    const errorMsg = typeof rawError === 'string' ? rawError.trim() : '';
    const rawIsDeleted = outputObj?.IsDeleted ?? outputObj?.isDeleted;
    const normalizedIsDeleted = String(rawIsDeleted ?? '').trim().toLowerCase();
    const isDeleted =
        rawIsDeleted === undefined
            ? res?.success !== false && !errorMsg
            : rawIsDeleted === true || rawIsDeleted === 1 || normalizedIsDeleted === 'true' || normalizedIsDeleted === '1';
    const ok = res?.success !== false && !errorMsg && isDeleted;
    return {
        success: ok,
        isDeleted,
        errorMsg: errorMsg || (!ok ? (res?.message || defaultError) : ''),
    };
}

/* 6. RMS_spSetMfg */
export async function setMfg(params: ISetMfgParams): Promise<ISpSetResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetMfg',
        {
            Manufacturer: params.Manufacturer,
            Description: params.Description ?? params.Manufacturer,
            Acronym: params.Acronym,
            MfgShow: String(params.MfgShow ?? 'true'),
            AV: String(params.AV ?? 'false'),
            MCS: String(params.MCS ?? 'false'),
            Blocked: String(params.Blocked ?? 'false'),
            Archived: String(params.Archived ?? 'false'),
            MfgURL: params.MfgURL ?? '',
            Address1: params.Address1 ?? '',
            Address2: params.Address2 ?? '',
            City: params.City ?? '',
            State: params.State ?? '',
            Country: params.Country ?? '',
            Zip: params.Zip ?? '',
        },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    const parsed = parseSpSetResult(res, 'Failed to save manufacturer.');
    if (parsed.success) {
        cachedAllMfg = null;
    }
    return parsed;
}

/* 7. RMS_spSetMfgProdLine */
export async function setMfgProdLine(params: ISetMfgProdLineParams): Promise<ISpSetResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetMfgProdLine',
        {
            Manufacturer: params.Manufacturer,
            MfgProdLine: params.MfgProdLine,
            Archived: String(params.Archived ?? 'false'),
            LibCode: params.LibCode ?? 0,
            isNZDC: String(params.isNZDC ?? 'false'),
            ProductionReady: String(params.ProductionReady ?? 'false'),
            UserID: params.UserID ?? 0,
            DataManager: params.DataManager ?? '',
            GraphicsManager: params.GraphicsManager ?? '',
            ReleaseManager: params.ReleaseManager ?? '',
        },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save product line.');
}

/* 8. RMS_spSetEQID */
export async function setEQID(params: ISetEqidParams): Promise<ISetEqidResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetEQID',
        { ...params },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    const parsed = parseSpSetResult(res, 'Failed to save EQID details.');
    if (parsed.success && params.EQID) {
        cachedEqidDetails.delete(params.EQID.trim().toUpperCase());
    }
    return parsed;
}

const toNum = (val: unknown, fallback = 0): number => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
    if (val === null || val === undefined || val === '') return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
};

const toBit = (val: unknown): number => {
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (typeof val === 'number') return val ? 1 : 0;
    const s = String(val ?? '').trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes' ? 1 : 0;
};

const toBool = (val: unknown): boolean => toBit(val) === 1;

const toStr = (val: unknown, fallback = ''): string =>
    val === null || val === undefined ? fallback : String(val).trim();

const DEVICE_ATTRIBUTES_ORDER = [
    'Card',
    'Module',
    'Chassis',
    'RackMountable',
    'Slot',
    'Stackable',
    'Rack',
    'zModule',
    'zLogical',
    'zAccessory',
    'zRackAccessory',
    'PDU',
    'PatchPanel',
    'Server',
    'Cooling',
    'NoAttributes',
    'BladeServer',
    'Enclosure',
    'Switch',
    'Storage',
] as const;

function encodeDeviceAttributeBitmask(val: unknown): string {
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (/^[01]{20}$/.test(trimmed)) return trimmed;
    }
    let names: string[] = [];
    if (Array.isArray(val)) {
        names = val.map((v) => String(v ?? '').trim()).filter(Boolean);
    } else if (typeof val === 'string' && val.trim()) {
        const trimmed = val.trim();
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    names = parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
                }
            } catch {
                // fallback to comma split
            }
        }
        if (names.length === 0) {
            names = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
        }
    }
    const selected = new Set(names.map((n) => n.toLowerCase()));
    return DEVICE_ATTRIBUTES_ORDER.map((attr) => (selected.has(attr.toLowerCase()) ? '1' : '0')).join('');
}

function decodeDeviceAttributeToJson(val: unknown, attrObj?: Record<string, unknown>): string {
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (/^[01]{20}$/.test(trimmed)) {
            const matched = DEVICE_ATTRIBUTES_ORDER.filter((_, idx) => trimmed[idx] === '1');
            return JSON.stringify(matched);
        }
        if (trimmed.startsWith('[')) {
            return trimmed;
        }
        if (trimmed) {
            const parts = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
            return JSON.stringify(parts);
        }
    } else if (Array.isArray(val)) {
        return JSON.stringify(val.map((v) => String(v ?? '').trim()).filter(Boolean));
    }

    if (attrObj) {
        const matched = DEVICE_ATTRIBUTES_ORDER.filter((attr) => {
            const foundKey = Object.keys(attrObj).find((k) => k.toLowerCase() === attr.toLowerCase());
            return foundKey ? toBool(attrObj[foundKey]) : false;
        });
        if (matched.length > 0) {
            return JSON.stringify(matched);
        }
    }
    return '[]';
}

function pickFieldCI(obj: Record<string, unknown>, ...keys: string[]): unknown {
    for (const key of keys) {
        if (obj[key] !== undefined && obj[key] !== null) return obj[key];
        const lower = key.toLowerCase();
        const found = Object.keys(obj).find((k) => k.toLowerCase() === lower);
        if (found && obj[found] !== undefined && obj[found] !== null) return obj[found];
    }
    return undefined;
}

const formatSpDateTime = (val: unknown): string => {
    if (!val) return '';
    if (val instanceof Date) {
        if (Number.isNaN(val.getTime())) return '';
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${val.getFullYear()}-${pad(val.getMonth() + 1)}-${pad(val.getDate())} ${pad(val.getHours())}:${pad(val.getMinutes())}:${pad(val.getSeconds())}`;
    }
    const raw = String(val).trim();
    if (!raw) return '';
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime()) && raw.includes('T')) {
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
    return raw;
};

function parseJsonSection(raw: unknown): RmsRecord | null {
    if (!raw) return null;
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        try {
            return parseJsonSection(JSON.parse(trimmed));
        } catch {
            return null;
        }
    }
    if (Array.isArray(raw)) {
        const first = raw[0];
        return first && typeof first === 'object' ? (first as RmsRecord) : null;
    }
    if (typeof raw === 'object') {
        return raw as RmsRecord;
    }
    return null;
}

export interface IRmsUrlItem {
    URL: string;
    Remarks: string;
    isDeleted: number;
}

export function parseJsonArray(raw: unknown): Record<string, unknown>[] {
    if (!raw) return [];
    let list: unknown[] = [];
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return [];
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) list = parsed;
            else if (parsed && typeof parsed === 'object') list = [parsed];
        } catch {
            return [];
        }
    } else if (Array.isArray(raw)) {
        list = raw;
    } else if (typeof raw === 'object') {
        list = [raw];
    }
    return list.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
}

export function parseUrlJsonArray(raw: unknown): IRmsUrlItem[] {
    return parseJsonArray(raw).map((item) => ({
        URL: toStr(pickFieldCI(item, 'URL', 'url')),
        Remarks: toStr(pickFieldCI(item, 'Remarks', 'remarks')),
        isDeleted: toBit(pickFieldCI(item, 'isDeleted', 'isdeleted')),
    }));
}

/**
 * Converts a flat record (such as from mapEqidDetailsRowsToFullRecord or IEqidDoc)
 * into a complete IRmsEqid object required by EqidRmsEditForm.
 */
export function buildRmsEqidFromRecord(
    source: Record<string, unknown> = {},
    fallbackEqid = ''
): IRmsEqid {
    const eqid = toStr(pickFieldCI(source, 'EQID', 'eqid'), fallbackEqid);
    const basicSrc = (parseJsonSection(source.Basic) ?? source) as Record<string, unknown>;
    const dimSrc = (parseJsonSection(source.Dimensions) ?? source) as Record<string, unknown>;
    const wtSrc = (parseJsonSection(source.Weight) ?? source) as Record<string, unknown>;
    const pwrSrc = (parseJsonSection(source.Power) ?? source) as Record<string, unknown>;
    const thermSrc = (parseJsonSection(source.Thermal) ?? source) as Record<string, unknown>;
    const tempSrc = (parseJsonSection(source.Temperature) ?? source) as Record<string, unknown>;
    const rackSrc = (parseJsonSection(source.Rack) ?? source) as Record<string, unknown>;
    const progSrc = (parseJsonSection(source.Progress) ?? source) as Record<string, unknown>;

    const eqTypeVal = toStr(
        pickFieldCI(basicSrc, 'MfgEQType', 'MfgEqtype', 'Eqtype') ??
            pickFieldCI(source, 'MfgEQType', 'MfgEqtype', 'Eqtype')
    );
    const acronymVal = toStr(
        pickFieldCI(basicSrc, 'Acronym') ?? pickFieldCI(source, 'Acronym'),
        eqid.length > 3 ? eqid.slice(0, -3) : ''
    );
    const attrRaw = pickFieldCI(progSrc, 'DeviceAttribute', 'Attributes') ?? pickFieldCI(source, 'DeviceAttribute', 'Attributes');
    const deviceAttr = decodeDeviceAttributeToJson(attrRaw, source);

    return {
        Readonly: toBool(pickFieldCI(source, 'Readonly', 'readonly')),
        EQID: eqid,
        Basic: {
            Acronym: acronymVal,
            Manufacturer: toStr(pickFieldCI(basicSrc, 'Manufacturer') ?? pickFieldCI(source, 'Manufacturer')),
            MfgProdLine: toStr(pickFieldCI(basicSrc, 'MfgProdLine') ?? pickFieldCI(source, 'MfgProdLine')),
            MfgEQType: eqTypeVal,
            MfgEqtype: eqTypeVal,
            MfgProdNo: toStr(pickFieldCI(basicSrc, 'MfgProdNo') ?? pickFieldCI(source, 'MfgProdNo')),
            MfgDesc: toStr(pickFieldCI(basicSrc, 'MfgDesc') ?? pickFieldCI(source, 'MfgDesc')),
        },
        URL: parseUrlJsonArray(source.URL ?? source.URLJson),
        Shape: parseJsonArray(source.Shape ?? source.ShapeJson) as unknown as IRmsEqid['Shape'],
        Connector: parseJsonArray(source.Connector ?? source.ConnectorJson) as unknown as IRmsEqid['Connector'],
        Dimensions: {
            DimUnits: toStr(pickFieldCI(dimSrc, 'DimUnits') ?? pickFieldCI(source, 'DimUnits'), 'Inch'),
            Ht: toNum(pickFieldCI(dimSrc, 'Ht') ?? pickFieldCI(source, 'Ht'), 0),
            Wd: toNum(pickFieldCI(dimSrc, 'Wd') ?? pickFieldCI(source, 'Wd'), 0),
            Dp: toNum(pickFieldCI(dimSrc, 'Dp') ?? pickFieldCI(source, 'Dp'), 0),
            isEstimatedDimension: toBit(pickFieldCI(dimSrc, 'isEstimatedDimension') ?? pickFieldCI(source, 'isEstimatedDimension')),
            RU: toNum(pickFieldCI(dimSrc, 'RU', 'RUNeeded') ?? pickFieldCI(source, 'RU', 'RUNeeded'), 0),
            Scale: toNum(pickFieldCI(dimSrc, 'Scale') ?? pickFieldCI(source, 'Scale'), 16),
        },
        Weight: {
            WtUnits: toStr(pickFieldCI(wtSrc, 'WtUnits') ?? pickFieldCI(source, 'WtUnits'), 'lb'),
            Wt: toNum(pickFieldCI(wtSrc, 'Wt', 'Weight') ?? pickFieldCI(source, 'Wt', 'Weight'), 0),
            isEstimatedWt: toBit(pickFieldCI(wtSrc, 'isEstimatedWt') ?? pickFieldCI(source, 'isEstimatedWt')),
        },
        Power: {
            PowerUnits: toStr(pickFieldCI(pwrSrc, 'PowerUnits') ?? pickFieldCI(source, 'PowerUnits'), 'W'),
            PowerMin: toNum(pickFieldCI(pwrSrc, 'PowerMin') ?? pickFieldCI(source, 'PowerMin'), 0),
            PowerMax: toNum(pickFieldCI(pwrSrc, 'PowerMax') ?? pickFieldCI(source, 'PowerMax'), 0),
            PowerAvg: toNum(pickFieldCI(pwrSrc, 'PowerAvg') ?? pickFieldCI(source, 'PowerAvg'), 0),
            isEstimatedPower: toBit(pickFieldCI(pwrSrc, 'isEstimatedPower') ?? pickFieldCI(source, 'isEstimatedPower')),
            VoltUnits: toStr(pickFieldCI(pwrSrc, 'VoltUnits', 'IVoltUnits') ?? pickFieldCI(source, 'VoltUnits', 'IVoltUnits'), 'V'),
            VoltMin: toNum(pickFieldCI(pwrSrc, 'VoltMin') ?? pickFieldCI(source, 'VoltMin'), 0),
            VoltMax: toNum(pickFieldCI(pwrSrc, 'VoltMax') ?? pickFieldCI(source, 'VoltMax'), 0),
            AmpUnits: toStr(pickFieldCI(pwrSrc, 'AmpUnits') ?? pickFieldCI(source, 'AmpUnits'), 'A'),
            AmpMin: toNum(pickFieldCI(pwrSrc, 'AmpMin', 'Amp') ?? pickFieldCI(source, 'AmpMin', 'Amp'), 0),
            PowerLoadCapacity: toNum(pickFieldCI(pwrSrc, 'PowerLoadCapacity') ?? pickFieldCI(source, 'PowerLoadCapacity'), 0),
            isEstimatedPowerLoad: toBit(pickFieldCI(pwrSrc, 'isEstimatedPowerLoad') ?? pickFieldCI(source, 'isEstimatedPowerLoad')),
        },
        Thermal: {
            HeatUnits: toStr(pickFieldCI(thermSrc, 'HeatUnits', 'HDUnits') ?? pickFieldCI(source, 'HeatUnits', 'HDUnits'), 'BTU/Hr'),
            HeatMin: toNum(pickFieldCI(thermSrc, 'HeatMin') ?? pickFieldCI(source, 'HeatMin'), 0),
            HeatMax: toNum(pickFieldCI(thermSrc, 'HeatMax') ?? pickFieldCI(source, 'HeatMax'), 0),
            HeatAvg: toNum(pickFieldCI(thermSrc, 'HeatAvg') ?? pickFieldCI(source, 'HeatAvg'), 0),
            isEstimatedHeat: toBit(pickFieldCI(thermSrc, 'isEstimatedHeat') ?? pickFieldCI(source, 'isEstimatedHeat')),
        },
        Temperature: {
            TemperatureUnits: toStr(pickFieldCI(tempSrc, 'TemperatureUnits') ?? pickFieldCI(source, 'TemperatureUnits'), 'F'),
            TemperatureMin: toNum(pickFieldCI(tempSrc, 'TemperatureMin') ?? pickFieldCI(source, 'TemperatureMin'), 0),
            TemperatureMax: toNum(pickFieldCI(tempSrc, 'TemperatureMax') ?? pickFieldCI(source, 'TemperatureMax'), 0),
            TemperatureAvg: toNum(pickFieldCI(tempSrc, 'TemperatureAvg') ?? pickFieldCI(source, 'TemperatureAvg'), 0),
        },
        Rack: {
            RackType: toStr(pickFieldCI(rackSrc, 'RackType') ?? pickFieldCI(source, 'RackType')),
            TotalRU: toNum(pickFieldCI(rackSrc, 'TotalRU') ?? pickFieldCI(source, 'TotalRU'), 0),
            InsideWidth: toNum(pickFieldCI(rackSrc, 'InsideWidth') ?? pickFieldCI(source, 'InsideWidth'), 0),
            Color: toStr(pickFieldCI(rackSrc, 'Color', 'AVLColor') ?? pickFieldCI(source, 'Color', 'AVLColor')),
            DimA: toNum(pickFieldCI(rackSrc, 'DimA', 'A') ?? pickFieldCI(source, 'DimA', 'A'), 0),
            DimB: toNum(pickFieldCI(rackSrc, 'DimB', 'B') ?? pickFieldCI(source, 'DimB', 'B'), 0),
            DimC: toNum(pickFieldCI(rackSrc, 'DimC', 'C') ?? pickFieldCI(source, 'DimC', 'C'), 0),
            DimD: toNum(pickFieldCI(rackSrc, 'DimD', 'D') ?? pickFieldCI(source, 'DimD', 'D'), 0),
            DimE: toNum(pickFieldCI(rackSrc, 'DimE', 'E') ?? pickFieldCI(source, 'DimE', 'E'), 0),
            DimF: toNum(pickFieldCI(rackSrc, 'DimF', 'F') ?? pickFieldCI(source, 'DimF', 'F'), 0),
            DimFService: toNum(pickFieldCI(rackSrc, 'DimFService', 'F_Services') ?? pickFieldCI(source, 'DimFService', 'F_Services'), 0),
            DimG: toNum(pickFieldCI(rackSrc, 'DimG', 'G') ?? pickFieldCI(source, 'DimG', 'G'), 0),
            DimH: toNum(pickFieldCI(rackSrc, 'DimH', 'H') ?? pickFieldCI(source, 'DimH', 'H'), 0),
            DimI: toNum(pickFieldCI(rackSrc, 'DimI', 'I') ?? pickFieldCI(source, 'DimI', 'I'), 0),
            DimJ: toNum(pickFieldCI(rackSrc, 'DimJ', 'J') ?? pickFieldCI(source, 'DimJ', 'J'), 0),
            DimR: toNum(pickFieldCI(rackSrc, 'DimR', 'R') ?? pickFieldCI(source, 'DimR', 'R'), 0),
            DimRService: toNum(pickFieldCI(rackSrc, 'DimRService', 'R_Services') ?? pickFieldCI(source, 'DimRService', 'R_Services'), 0),
            RackLoadUnits: toStr(pickFieldCI(rackSrc, 'RackLoadUnits', 'LoadCapacityUnits') ?? pickFieldCI(source, 'RackLoadUnits', 'LoadCapacityUnits')),
            LoadCapacity: toNum(pickFieldCI(rackSrc, 'LoadCapacity') ?? pickFieldCI(source, 'LoadCapacity'), 0),
            isEstimatedRack: toBit(pickFieldCI(rackSrc, 'isEstimatedRack') ?? pickFieldCI(source, 'isEstimatedRack')),
            FirstRU: toNum(pickFieldCI(rackSrc, 'FirstRU') ?? pickFieldCI(source, 'FirstRU'), 0),
            RUSpacing: toNum(pickFieldCI(rackSrc, 'RUSpacing') ?? pickFieldCI(source, 'RUSpacing'), 0),
            RU: toNum(pickFieldCI(rackSrc, 'RU') ?? pickFieldCI(source, 'RU'), 0),
            CableCapacity: toStr(pickFieldCI(rackSrc, 'CableCapacity') ?? pickFieldCI(source, 'CableCapacity')),
        },
        Progress: {
            ApprovedStatus: toStr(pickFieldCI(progSrc, 'ApprovedStatus') ?? pickFieldCI(source, 'ApprovedStatus')),
            ApprovedBy: toStr(pickFieldCI(progSrc, 'ApprovedBy') ?? pickFieldCI(source, 'ApprovedBy')),
            ApprovedDate: toStr(pickFieldCI(progSrc, 'ApprovedDate') ?? pickFieldCI(source, 'ApprovedDate')),
            DataReady: toBit(pickFieldCI(progSrc, 'DataReady') ?? pickFieldCI(source, 'DataReady')),
            DataApprovedBy: toStr(pickFieldCI(progSrc, 'DataApprovedBy') ?? pickFieldCI(source, 'DataApprovedBy')),
            DataApprovedDate: toStr(pickFieldCI(progSrc, 'DataApprovedDate') ?? pickFieldCI(source, 'DataApprovedDate')),
            ShapeReady: toBit(pickFieldCI(progSrc, 'ShapeReady') ?? pickFieldCI(source, 'ShapeReady')),
            ShapeApprovedBy: toStr(pickFieldCI(progSrc, 'ShapeApprovedBy') ?? pickFieldCI(source, 'ShapeApprovedBy')),
            ShapeApprovedDate: toStr(pickFieldCI(progSrc, 'ShapeApprovedDate') ?? pickFieldCI(source, 'ShapeApprovedDate')),
            isReleased: toBit(pickFieldCI(progSrc, 'isReleased') ?? pickFieldCI(source, 'isReleased')),
            ReleasedDate: toStr(pickFieldCI(progSrc, 'ReleasedDate') ?? pickFieldCI(source, 'ReleasedDate')),
            Archived: toBit(pickFieldCI(progSrc, 'Archived') ?? pickFieldCI(source, 'Archived')),
            Source: toStr(pickFieldCI(progSrc, 'Source') ?? pickFieldCI(source, 'Source')),
            DeviceAttribute: deviceAttr,
            isIntel: toBit(pickFieldCI(progSrc, 'isIntel') ?? pickFieldCI(source, 'isIntel')),
            isFacility: toBit(pickFieldCI(progSrc, 'isFacility') ?? pickFieldCI(source, 'isFacility')),
            isIT: toBit(pickFieldCI(progSrc, 'isIT') ?? pickFieldCI(source, 'isIT')),
            PrivateDevice: toBit(pickFieldCI(progSrc, 'PrivateDevice') ?? pickFieldCI(source, 'PrivateDevice')),
            LoginOwner: toStr(pickFieldCI(progSrc, 'LoginOwner') ?? pickFieldCI(source, 'LoginOwner')),
        },
    };
}

/**
 * Maps RMS_spGetEQIDDetails rows directly into IRmsEqid.
 */
export function mapEqidDetailsRowsToRmsEqid(
    rows: RmsRecord[],
    fallbackEqid = '',
    acronymByMfgName: Record<string, string> = {}
): IRmsEqid {
    const flat = mapEqidDetailsRowsToFullRecord(rows, fallbackEqid, acronymByMfgName);
    const firstDetail = rows[0] ? (parseJsonSection(rows[0].Details) ?? rows[0]) : {};
    const urlItems = parseUrlJsonArray(
        (firstDetail as Record<string, unknown>).URLJson ??
            (firstDetail as Record<string, unknown>).URL ??
            flat.URLJson ??
            flat.URL
    );
    const rmsEqid = buildRmsEqidFromRecord(flat, fallbackEqid);
    return {
        ...rmsEqid,
        URL: urlItems.length > 0 ? urlItems : rmsEqid.URL,
    };
}

/**
 * Maps RMS_spGetEQIDDetails rows into a flat IEqidDoc-compatible record
 * covering BASIC, DIMENSION, WEIGHT, POWER, THERMAL, RACK, CABLE, PROGRESSS, OTHER, and OWNER.
 */
export function mapEqidDetailsRowsToFullRecord(
    rows: RmsRecord[],
    fallbackEqid = '',
    acronymByMfgName: Record<string, string> = {}
): Record<string, unknown> {
    if (!rows.length) {
        return {
            EntID: '',
            eqid: fallbackEqid,
            EQID: fallbackEqid,
            Acronym: fallbackEqid.length > 3 ? fallbackEqid.slice(0, -3) : '',
            Manufacturer: '',
            Eqtype: '',
            MfgEqtype: '',
            MfgEQType: '',
            MfgProdNo: '',
            MfgProdLine: '',
            MfgDesc: '',
            Attributes: '',
        };
    }

    let firstDetail = rows[0];
    const nestedDetails = parseJsonSection(firstDetail.Details);
    if (nestedDetails) {
        firstDetail = nestedDetails;
    }

    const deviceObj = parseJsonSection(firstDetail.DeviceJson) ?? parseJsonSection(firstDetail.BasicJson) ?? firstDetail;
    const attrObj = parseJsonSection(firstDetail.AttrJson) ?? parseJsonSection(firstDetail.OtherJson) ?? {};
    const dimSection = parseJsonSection(firstDetail.DimJson) ?? parseJsonSection(firstDetail.DimensionsJson) ?? {};
    const dimInner = parseJsonSection(dimSection.Dimension) ?? {};
    const weightInner = parseJsonSection(dimSection.Weight) ?? parseJsonSection(firstDetail.WeightJson) ?? parseJsonSection(firstDetail.Weight) ?? {};
    const pwrSection = parseJsonSection(firstDetail.PwrHeatTempJson) ?? parseJsonSection(firstDetail.PowerJson) ?? {};
    const pwrInner = parseJsonSection(pwrSection.Power) ?? {};
    const pwrLoadInner = parseJsonSection(pwrSection.PowerLoad) ?? {};
    const thermalObj = parseJsonSection(firstDetail.ThermalJson) ?? parseJsonSection(firstDetail.Thermal) ?? {};
    const tempObj = parseJsonSection(firstDetail.TemperatureJson) ?? parseJsonSection(firstDetail.Temperature) ?? {};
    const rackObj = parseJsonSection(firstDetail.RackDimJson) ?? parseJsonSection(firstDetail.RackJson) ?? parseJsonSection(firstDetail.Rack) ?? {};
    const cableObj = parseJsonSection(firstDetail.CableJson) ?? parseJsonSection(firstDetail.Cable) ?? {};
    const rawProgress = firstDetail.ProgressJson ?? firstDetail.Progress;
    const progressObj = (Array.isArray(rawProgress)
        ? (rawProgress.find((p) => p && typeof p === 'object' && pickFieldCI(p as Record<string, unknown>, 'EQID')) ?? rawProgress[0])
        : parseJsonSection(rawProgress)) ?? {};
    const ownerObj = parseJsonSection(firstDetail.OwnerJson) ?? parseJsonSection(firstDetail.Owner) ?? {};
    const urlItems = parseUrlJsonArray(firstDetail.URLJson ?? firstDetail.URL);

    const merged: Record<string, unknown> = {
        ...firstDetail,
        ...ownerObj,
        ...progressObj,
        ...cableObj,
        ...rackObj,
        ...tempObj,
        ...thermalObj,
        ...pwrSection,
        ...pwrLoadInner,
        ...pwrInner,
        ...dimSection,
        ...weightInner,
        ...dimInner,
        ...attrObj,
        ...deviceObj,
        URL: urlItems,
        URLJson: firstDetail.URLJson ?? urlItems,
    };

    const rawEntId = merged.EntID ?? merged.entid ?? '';
    const eqidVal = extractEqid(deviceObj) || extractEqid(firstDetail) || fallbackEqid;
    const mfgVal = extractMfgName(deviceObj) || extractMfgName(firstDetail);
    const eqTypeVal = extractEqType(deviceObj) || extractEqType(firstDetail);
    const prodLineVal = extractProdLine(deviceObj) || extractProdLine(firstDetail);
    const prodNoVal = extractProdNo(deviceObj) || extractProdNo(firstDetail);
    const descVal = extractMfgDesc(deviceObj) || extractMfgDesc(firstDetail);
    const attrVal = extractAttributes(attrObj) || extractAttributes(deviceObj) || extractAttributes(firstDetail);
    const acronymVal =
        extractMfgAcronym(deviceObj) ||
        extractMfgAcronym(firstDetail) ||
        (mfgVal ? (acronymByMfgName[mfgVal.trim().toLowerCase()] ?? '') : '') ||
        (eqidVal.length > 3 ? eqidVal.slice(0, -3) : '');

    return {
        ...merged,
        EntID: rawEntId == null ? '' : String(rawEntId).trim(),
        eqid: eqidVal,
        EQID: eqidVal,
        Acronym: acronymVal,
        Manufacturer: mfgVal,
        Eqtype: eqTypeVal,
        MfgEqtype: eqTypeVal,
        MfgEQType: eqTypeVal,
        MfgProdNo: prodNoVal,
        MfgProdLine: prodLineVal,
        MfgDesc: descVal,
        Attributes: attrVal,
        Amp: merged.Amp ?? merged.AmpMin,
        RU: merged.RU ?? merged.RUNeeded,
        isEstimatedDimension: toBool(pickFieldCI(merged, 'isEstimatedDimension')),
        isEstimatedWt: toBool(pickFieldCI(merged, 'isEstimatedWt')),
        isEstimatedPower: toBool(pickFieldCI(merged, 'isEstimatedPower')),
        isEstimatedPowerLoad: toBool(pickFieldCI(merged, 'isEstimatedPowerLoad')),
        isEstimatedHeat: toBool(pickFieldCI(merged, 'isEstimatedHeat')),
        isEstimatedRack: toBool(pickFieldCI(merged, 'isEstimatedRack')),
        DataReady: toBool(pickFieldCI(merged, 'DataReady')),
        ShapeReady: toBool(pickFieldCI(merged, 'ShapeReady')),
        isReleased: toBool(pickFieldCI(merged, 'isReleased')),
        Archived: toBool(pickFieldCI(merged, 'Archived')),
        Source: toStr(pickFieldCI(merged, 'Source')),
        DeviceAttribute: decodeDeviceAttributeToJson(
            pickFieldCI(merged, 'DeviceAttribute', 'Attributes'),
            attrObj
        ),
        isIntel: toBool(pickFieldCI(merged, 'isIntel')),
        isFacility: toBool(pickFieldCI(merged, 'isFacility')),
        isIT: toBool(pickFieldCI(merged, 'isIT')),
        PrivateDevice: toBool(pickFieldCI(merged, 'PrivateDevice')),
        LoginOwner: toStr(pickFieldCI(merged, 'LoginOwner')),
    };
}

/* 8b. RMS_spAddUpdateEQID */
export async function addUpdateEQID(record: Record<string, unknown>): Promise<ISetEqidResult> {
    const basicSrc = (parseJsonSection(record.Basic) ?? record) as Record<string, unknown>;
    const dimSrc = (parseJsonSection(record.Dimensions) ?? record) as Record<string, unknown>;
    const wtSrc = (parseJsonSection(record.Weight) ?? record) as Record<string, unknown>;
    const pwrSrc = (parseJsonSection(record.Power) ?? record) as Record<string, unknown>;
    const thermalSrc = (parseJsonSection(record.Thermal) ?? record) as Record<string, unknown>;
    const tempSrc = (parseJsonSection(record.Temperature) ?? record) as Record<string, unknown>;
    const rackSrc = (parseJsonSection(record.Rack) ?? record) as Record<string, unknown>;
    const progSrc = (parseJsonSection(record.Progress) ?? record) as Record<string, unknown>;
    const otherSrc = (parseJsonSection(record.Other) ?? parseJsonSection(record.OtherJson) ?? progSrc) as Record<string, unknown>;

    const eqid = toStr(record.EQID ?? record.eqid);
    const mfgEqType = toStr(
        basicSrc.MfgEQType ?? basicSrc.MfgEqtype ?? record.MfgEQType ?? record.MfgEqtype ?? record.Eqtype
    );

    const rawMfgVal = toStr(record.Manufacturer ?? basicSrc.Manufacturer);
    const mfgSepIdx = rawMfgVal.indexOf(' - ');
    const cleanManufacturer = mfgSepIdx !== -1 ? rawMfgVal.slice(mfgSepIdx + 3).trim() : rawMfgVal;

    const basicJson = {
        Manufacturer: cleanManufacturer,
        MfgProdLine: toStr(basicSrc.MfgProdLine ?? record.MfgProdLine),
        MfgEQType: mfgEqType,
        MfgProdNo: toStr(basicSrc.MfgProdNo ?? record.MfgProdNo),
        MfgDesc: toStr(basicSrc.MfgDesc ?? record.MfgDesc),
    };

    const weightJson = {
        WtUnits: toStr(wtSrc.WtUnits ?? record.WtUnits, 'lb'),
        Wt: toNum(wtSrc.Wt ?? record.Wt, 0),
        isEstimatedWt: toBit(wtSrc.isEstimatedWt ?? record.isEstimatedWt),
    };

    const dimensionsJson = {
        Dimension: {
            DimUnits: toStr(dimSrc.DimUnits ?? record.DimUnits, 'Inch'),
            Ht: toNum(dimSrc.Ht ?? record.Ht, 0),
            Wd: toNum(dimSrc.Wd ?? record.Wd, 0),
            Dp: toNum(dimSrc.Dp ?? record.Dp, 0),
            isEstimatedDimension: toBit(dimSrc.isEstimatedDimension ?? record.isEstimatedDimension),
        },
        RU: toStr(dimSrc.RU ?? record.RU ?? record.RUNeeded, '1'),
        Scale: toStr(dimSrc.Scale ?? record.Scale, '16'),
        Weight: weightJson,
    };

    const powerUnits = toStr(pwrSrc.PowerUnits ?? record.PowerUnits, 'W');
    const powerJson = {
        Power: {
            PowerUnits: powerUnits,
            PowerMin: toNum(pwrSrc.PowerMin ?? record.PowerMin, 0),
            PowerMax: toNum(pwrSrc.PowerMax ?? record.PowerMax, 0),
            PowerAvg: toNum(pwrSrc.PowerAvg ?? record.PowerAvg, 0),
            isEstimatedPower: toBit(pwrSrc.isEstimatedPower ?? record.isEstimatedPower),
            VoltUnits: toStr(pwrSrc.VoltUnits ?? record.VoltUnits, 'V'),
            VoltMin: toNum(pwrSrc.VoltMin ?? record.VoltMin, 0),
            VoltMax: toNum(pwrSrc.VoltMax ?? record.VoltMax, 0),
            AmpUnits: toStr(pwrSrc.AmpUnits ?? record.AmpUnits, 'A'),
            AmpMin: toNum(pwrSrc.AmpMin ?? record.AmpMin ?? record.Amp, 0),
        },
        PowerLoad: {
            PowerUnits: powerUnits,
            PowerLoadCapacity: toNum(pwrSrc.PowerLoadCapacity ?? record.PowerLoadCapacity, 0),
            isEstimatedPowerLoad: toBit(pwrSrc.isEstimatedPowerLoad ?? record.isEstimatedPowerLoad),
        },
    };

    const thermalJson = {
        HeatUnits: toStr(thermalSrc.HeatUnits ?? record.HeatUnits, 'BTU/Hr'),
        HeatMin: toNum(thermalSrc.HeatMin ?? record.HeatMin, 0),
        HeatMax: toNum(thermalSrc.HeatMax ?? record.HeatMax, 0),
        HeatAvg: toNum(thermalSrc.HeatAvg ?? record.HeatAvg, 0),
        isEstimatedHeat: toBit(thermalSrc.isEstimatedHeat ?? record.isEstimatedHeat),
    };

    const temperatureJson = {
        TemperatureUnits: toStr(tempSrc.TemperatureUnits ?? record.TemperatureUnits, 'F'),
        TemperatureMin: toNum(tempSrc.TemperatureMin ?? record.TemperatureMin, 0),
        TemperatureMax: toNum(tempSrc.TemperatureMax ?? record.TemperatureMax, 0),
        TemperatureAvg: toNum(tempSrc.TemperatureAvg ?? record.TemperatureAvg, 0),
    };

    const rackJson = {
        RackType: toStr(rackSrc.RackType ?? record.RackType),
        TotalRU: toNum(rackSrc.TotalRU ?? record.TotalRU, 0),
        InsideWidth: toNum(rackSrc.InsideWidth ?? record.InsideWidth, 0),
        Color: toStr(rackSrc.Color ?? record.Color),
        DimA: toNum(rackSrc.DimA ?? record.DimA, 0),
        DimB: toNum(rackSrc.DimB ?? record.DimB, 0),
        DimC: toNum(rackSrc.DimC ?? record.DimC, 0),
        DimD: toNum(rackSrc.DimD ?? record.DimD, 0),
        DimE: toNum(rackSrc.DimE ?? record.DimE, 0),
        DimF: toNum(rackSrc.DimF ?? record.DimF, 0),
        DimFService: toNum(rackSrc.DimFService ?? record.DimFService, 0),
        DimG: toNum(rackSrc.DimG ?? record.DimG, 0),
        DimH: toNum(rackSrc.DimH ?? record.DimH, 0),
        DimI: toNum(rackSrc.DimI ?? record.DimI, 0),
        DimJ: toNum(rackSrc.DimJ ?? record.DimJ, 0),
        DimR: toNum(rackSrc.DimR ?? record.DimR, 0),
        DimRService: toNum(rackSrc.DimRService ?? record.DimRService, 0),
        RackLoadUnits: toStr(rackSrc.RackLoadUnits ?? record.RackLoadUnits),
        LoadCapacity: toNum(rackSrc.LoadCapacity ?? record.LoadCapacity, 0),
        isEstimatedRack: toBit(rackSrc.isEstimatedRack ?? record.isEstimatedRack),
        FirstRU: toNum(rackSrc.FirstRU ?? record.FirstRU, 0),
        RUSpacing: toNum(rackSrc.RUSpacing ?? record.RUSpacing, 0),
        RU: toNum(rackSrc.RU ?? record.RU, 0),
        CableCapacity: toStr(rackSrc.CableCapacity ?? record.CableCapacity),
    };

    const progressJson = {
        ApprovedStatus: toStr(progSrc.ApprovedStatus ?? record.ApprovedStatus),
        ApprovedBy: toStr(progSrc.ApprovedBy ?? record.ApprovedBy),
        ApprovedDate: formatSpDateTime(progSrc.ApprovedDate ?? record.ApprovedDate),
        DataReady: toBit(progSrc.DataReady ?? record.DataReady),
        DataApprovedBy: toStr(progSrc.DataApprovedBy ?? record.DataApprovedBy),
        DataApprovedDate: formatSpDateTime(progSrc.DataApprovedDate ?? record.DataApprovedDate),
        ShapeReady: toBit(progSrc.ShapeReady ?? record.ShapeReady),
        ShapeApprovedBy: toStr(progSrc.ShapeApprovedBy ?? record.ShapeApprovedBy),
        ShapeApprovedDate: formatSpDateTime(progSrc.ShapeApprovedDate ?? record.ShapeApprovedDate),
        isReleased: toBit(progSrc.isReleased ?? record.isReleased),
        ReleasedDate: formatSpDateTime(progSrc.ReleasedDate ?? record.ReleasedDate),
        Archived: toBit(progSrc.Archived ?? record.Archived),
        Source: toStr(progSrc.Source ?? record.Source),
        DeviceAttribute: encodeDeviceAttributeBitmask(progSrc.DeviceAttribute ?? record.DeviceAttribute),
        isIntel: toBit(progSrc.isIntel ?? record.isIntel),
        isFacility: toBit(progSrc.isFacility ?? record.isFacility),
        isIT: toBit(progSrc.isIT ?? record.isIT),
        PrivateDevice: toBit(progSrc.PrivateDevice ?? record.PrivateDevice),
        LoginOwner: toStr(progSrc.LoginOwner ?? record.LoginOwner),
    };

    const otherJson = {
        Archived: toBit(otherSrc.Archived ?? record.Archived),
        Source: toStr(otherSrc.Source ?? record.Source),
        DeviceAttribute: encodeDeviceAttributeBitmask(otherSrc.DeviceAttribute ?? record.DeviceAttribute),
        isIntel: toBit(otherSrc.isIntel ?? record.isIntel),
        isFacility: toBit(otherSrc.isFacility ?? record.isFacility),
        isIT: toBit(otherSrc.isIT ?? record.isIT),
        PrivateDevice: toBit(otherSrc.PrivateDevice ?? record.PrivateDevice),
        LoginOwner: toStr(otherSrc.LoginOwner ?? record.LoginOwner),
    };

    const shapeJson = parseJsonArray(record.Shape ?? record.ShapeJson);
    const urlJson = parseUrlJsonArray(record.URL ?? record.URLJson);

    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spAddUpdateEQID',
        {
            EQID: eqid,
            BasicJson: JSON.stringify(basicJson),
            DimensionsJson: JSON.stringify(dimensionsJson),
            WeightJson: JSON.stringify(weightJson),
            PowerJson: JSON.stringify(powerJson),
            ThermalJson: JSON.stringify(thermalJson),
            TemperatureJson: JSON.stringify(temperatureJson),
            RackJson: JSON.stringify(rackJson),
            ProgressJson: JSON.stringify(progressJson),
            OtherJson: JSON.stringify(otherJson),
            ShapeJson: JSON.stringify(shapeJson),
            URLJson: JSON.stringify(urlJson),
        },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    const parsed = parseSpSetResult(res, 'Failed to save EQID details.');
    if (parsed.success && eqid) {
        if (record.URL !== undefined || record.URLJson !== undefined) {
            await setURLs(eqid, urlJson);
        }
        cachedEqidDetails.delete(eqid.toUpperCase());
    }
    return parsed;
}

/* 9. RMS_spDeleteEQID */
export async function deleteEQID(EQID: string): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteEQID',
        { EQID },
        { IsDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete EQID.');
}

/* 10. RMS_spDeleteMfgProdLine */
export async function deleteMfgProdLine(Manufacturer: string, MfgProdLine: string): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteMfgProdLine',
        { Manufacturer, MfgProdLine },
        { IsDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete product line.');
}

/* 11. RMS_spDeleteMfg */
export async function deleteMfg(Manufacturer: string): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteMfg',
        { Manufacturer },
        { IsDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    const parsed = parseSpDeleteResult(res, 'Failed to delete manufacturer.');
    if (parsed.success) {
        cachedAllMfg = null;
    }
    return parsed;
}

/* 12. RMS_spGetRelatedEQID */
export async function getRelatedEQID(EQID: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetRelatedEQID',
        { EQID },
        { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
    );
    return parseSpOutputJson(res);
}

export interface ISetRelatedEqidParams {
    EQID: string;
    RelatedEQID: string;
    RelationType?: string;
    Remarks?: string;
}

/* RMS_spSetRelatedEQID */
export async function setRelatedEQID(params: ISetRelatedEqidParams): Promise<ISpSetResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetRelatedEQID',
        {
            EQID: params.EQID,
            RelatedEQID: params.RelatedEQID,
            RelationType: params.RelationType ?? '',
            Remarks: params.Remarks ?? '',
        },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save EQID relation.');
}

/* 13. RMS_spGetShape */
export async function getShape(EQID: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetShape',
        { EQID },
        { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
    );
    return parseSpOutputJson(res);
}

/* 14. RMS_spGetMfgRelations */
export async function getMfgRelations(MfgAcronym: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetMfgRelations',
        { MfgAcronym },
        { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
    );
    return parseSpOutputJson(res);
}

/* 15. RMS_spDeleteMfgRelation */
export async function deleteMfgRelation(MfgAcronym: string, LinkToMfg: string): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteMfgRelation',
        { MfgAcronym, LinkToMfg },
        { IsDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete manufacturer relation.');
}

/* 16. RMS_spSetMfgRelation */
export async function setMfgRelation(params: ISetMfgRelationParams): Promise<ISpSetResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetMfgRelation',
        {
            MfgAcronym: params.MfgAcronym,
            LinkToMfg: params.LinkToMfg,
            MfgRelationType: params.MfgRelationType ?? '0',
            Remarks: params.Remarks ?? '',
        },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save manufacturer relation.');
}

/* 17. RMS_spSearchKeyword */
export async function searchKeyword(SearchFilter: string, Name = '', Type = ''): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSearchKeyword',
        { SearchFilter, Name, Type },
        { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
    );
    return parseSpOutputJson(res);
}

/* 18. RMS_spSetMfgEQType */
export async function setMfgEQType(params: ISetMfgEqTypeParams): Promise<ISpSetResult> {
    const cleanZType = typeof params.zType === 'string' ? params.zType.trim() : '';
    const zTypeValue = !cleanZType || cleanZType.toUpperCase() === 'NULL' ? null : cleanZType;
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetMfgEQType',
        {
            Name: params.Name,
            Description: params.Description ?? params.Name,
            zType: zTypeValue,
        },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save MfgEqType.');
}

/* 19. RMS_spDeleteMfgEQType */
export async function deleteMfgEQType(MfgEQType: string): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteMfgEQType',
        { MfgEQType },
        { IsDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete MfgEqType.');
}

/* 20. RMS_spSetShapeStyles */
export interface IShapeStyleSpItem {
    style: string;
    styleAcronym: string;
    description: string;
    selected: 0 | 1;
}

export async function setShapeStyles(
    EQID: string,
    shapeStyles: IShapeStyleSpItem[] | string
): Promise<ISpSetResult> {
    const ShapeStyleJson = typeof shapeStyles === 'string' ? shapeStyles : JSON.stringify(shapeStyles);
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetShapeStyles',
        { EQID, ShapeStyleJson },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save shape styles.');
}

/* 21. RMS_spSetURLs */
export interface IUrlSpItem {
    URL: string;
}

export async function setURLs(
    EQID: string,
    urls: IUrlSpItem[] | string
): Promise<ISpSetResult> {
    const URLJson = typeof urls === 'string' ? urls : JSON.stringify(urls);
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetURLs',
        { EQID, URLJson },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save URLs.');
}

/* 22. RMS_spSetNetworkPorts */
export interface INetworkPortSpItem {
    ShapeID: string;
    PortName: string;
    PortIndex: number;
    Gender: string;
    PortType: string;
    isFiber: 0 | 1;
}

export async function setNetworkPorts(
    EQID: string,
    networkPorts: INetworkPortSpItem[] | string
): Promise<ISpSetResult> {
    const NetworkPortJson = typeof networkPorts === 'string' ? networkPorts : JSON.stringify(networkPorts);
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetNetworkPorts',
        { EQID, NetworkPortJson },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save network ports.');
}

/* 23. RMS_spSetPowerPorts */
export interface IPowerPortSpItem {
    ShapeID: string;
    PortName: string;
    PortIndex: number;
    Gender: string;
}

export async function setPowerPorts(
    EQID: string,
    powerPorts: IPowerPortSpItem[] | string
): Promise<ISpSetResult> {
    const PowerPortJson = typeof powerPorts === 'string' ? powerPorts : JSON.stringify(powerPorts);
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spSetPowerPorts',
        { EQID, PowerPortJson },
        { ID: 'BIGINT', ErrorMsg: 'nvarchar' }
    );
    return parseSpSetResult(res, 'Failed to save power ports.');
}

/* RMS_spGetPowerPorts */
export async function getPowerPorts(EQID: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetPowerPorts',
        { EQID },
        { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
    );
    return parseSpOutputJson(res);
}

/* RMS_spGetNetworkPorts */
export async function getNetworkPorts(EQID: string): Promise<RmsRecord[]> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spGetNetworkPorts',
        { EQID },
        { OutputJson: 'nvarchar', ErrorMsg: 'nvarchar' }
    );
    return parseSpOutputJson(res);
}

/* 24. RMS_spDeleteShapeStyle */
export async function deleteShapeStyle(ShapeID: string): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteShapeStyle',
        { ShapeID },
        { isDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete shape style.');
}

/* 25. RMS_spDeleteDataPort */
export async function deleteDataPort(
    ShapeID: string,
    DataPortName: string
): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeleteDataPort',
        { ShapeID, DataPortName },
        { isDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete network port.');
}

/* 26. RMS_spDeletePowerPort */
export async function deletePowerPort(
    ShapeID: string,
    PowerPortName: string
): Promise<ISpDeleteResult> {
    const res = await rmsdbapiService.executeStoredProcedure(
        'RMS_spDeletePowerPort',
        { ShapeID, PowerPortName },
        { isDeleted: 'BIT', ErrorMsg: 'nvarchar' }
    );
    return parseSpDeleteResult(res, 'Failed to delete power port.');
}

/* Downloads a raw text/SVG file from sm20-fileserver-bridge. */
export async function downloadRmsFileText(fileName: string): Promise<string | null> {
    if (!fileName?.trim()) {
        return null;
    }
    try {
        const res = await fileServerApi.downloadFile(fileName.trim());
        if (!res?.content) {
            return null;
        }
        const raw = res.content.trim();
        if (raw.startsWith('<')) {
            return raw;
        }
        try {
            const decoded = atob(raw);
            if (decoded.trim().startsWith('<')) {
                return decoded;
            }
        } catch {
            // Not base64; return raw content
        }
        return raw;
    } catch (err) {
        console.error(`RmsDeviceLibraryApi: failed to download file "${fileName}"`, err);
        return null;
    }
}

/* Builds "<prefix>/<shapeId>.svg" by removing the last 4 characters for the folder name (e.g. "3com0012" -> "3com/3com0012.svg"). */
export function buildShapeSvgPath(shapeId: string): string {
    const trimmed = shapeId?.trim() ?? '';
    if (!trimmed) {
        return '';
    }
    const folder = trimmed.length > 4 ? trimmed.slice(0, -4) : trimmed;
    return `${folder}/${trimmed}.svg`;
}

/* Downloads and parses a JSON file from sm20-fileserver-bridge. */
export async function downloadRmsFileJson<T = unknown>(fileName: string): Promise<T | null> {
    if (!fileName?.trim()) {
        return null;
    }
    try {
        const res = await fileServerApi.downloadFile(fileName.trim());
        if (!res?.content) {
            return null;
        }
        const raw = res.content.trim();
        try {
            return JSON.parse(raw) as T;
        } catch {
            const decoded = atob(raw);
            return JSON.parse(decoded) as T;
        }
    } catch (err) {
        console.error(`RmsDeviceLibraryApi: failed to download file "${fileName}"`, err);
        return null;
    }
}
