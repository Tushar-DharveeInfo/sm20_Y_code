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

const inFlightEqidDetails = new Map<string, Promise<RmsRecord[]>>();
const cachedEqidDetails = new Map<string, RmsRecord[]>();

/* 5. RMS_spGetEQIDDetails */
export async function getEQIDDetails(EQID: string, forceRefresh = false): Promise<RmsRecord[]> {
    const key = EQID.trim().toUpperCase();
    if (!key) return [];
    if (!forceRefresh && cachedEqidDetails.has(key)) {
        return cachedEqidDetails.get(key)!;
    }
    if (!forceRefresh && inFlightEqidDetails.has(key)) {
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
