import { useCallback, useEffect, useRef, useState } from 'react';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import {
    deleteMfg as deleteMfgSp,
    deleteMfgProdLine as deleteMfgProdLineSp,
    deleteMfgRelation as deleteMfgRelationSp,
    extractEqType,
    extractMfgAcronym,
    extractMfgName,
    extractProdLine,
    getAllMfg,
    getMfgEQTypes,
    getMfgProdNo,
    getMfgProductLine,
    getMfgRelations,
    getShape,
    searchKeyword,
    setMfg as setMfgSp,
    setMfgProdLine as setMfgProdLineSp,
    setMfgRelation as setMfgRelationSp,
    type RmsRecord,
} from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import type { IMfgRecord } from '../../../shared/context/allinterface/IRms';
import { serializeMfgAddress } from './ManufacturerControls';

export function normalizeMfgKey(key: string): string {
    return (key || '').trim().toUpperCase();
}

export interface IManufacturerData {
    acronym: string;
    mfgName: string;
    address?: string;
    address1?: string;
    address2?: string;
    city?: string;
    state?: string;
    country?: string;
    zip?: string;
    mfgURL?: string;
    website?: string;
}

export interface IUseManufacturerResult {
    loading: boolean;
    startLoading: (label?: string) => void;
    stopLoading: () => void;
    error: string | null;
    statusMessage: string;
    setStatusMessage: (msg: string) => void;
    manufacturers: IMfgRecord[];
    findMfg: (acronym: string) => IMfgRecord | undefined;
    loadAllMfg: (refresh?: boolean) => Promise<IMfgRecord[] | null>;
    loadProdlines: (acronym: string, mfgNameOverride?: string) => Promise<string[]>;
    loadEqtypes: (acronym: string, prodline?: string, mfgNameOverride?: string) => Promise<string[]>;
    loadProdNos: (acronym: string, prodline: string, eqtype: string, mfgNameOverride?: string) => Promise<RmsRecord[]>;
    loadShapes: (eqid: string) => Promise<RmsRecord[]>;
    loadMfgRelations: (acronym: string) => Promise<string[]>;
    searchByKeyword: (searchFilter: string, name?: string, type?: string) => Promise<RmsRecord[]>;
    addManufacturer: (data: IManufacturerData) => Promise<{ success: boolean; error?: string }>;
    updateManufacturer: (data: IManufacturerData, original: IMfgRecord) => Promise<{ success: boolean; error?: string }>;
    deleteManufacturer: (acronym: string) => Promise<{ success: boolean; error?: string }>;
    genericModifyMappingTable: (
        tableType: 'relation' | 'prodline' | 'eqtype',
        acronym: string,
        itemValue: string,
        isDelete: boolean
    ) => Promise<{ success: boolean; result?: Record<string, string[]>; error?: string }>;
    addProdline: (acronym: string, prodline: string) => Promise<{ success: boolean; error?: string }>;
    deleteProdline: (acronym: string, prodline: string) => Promise<{ success: boolean; error?: string }>;
    addMfgEqtype: (acronym: string, eqtype: string) => Promise<{ success: boolean; error?: string }>;
    deleteMfgEqtype: (acronym: string, eqtype: string) => Promise<{ success: boolean; error?: string }>;
    addMfgRelation: (acronym: string, relatedKey: string) => Promise<{ success: boolean; error?: string }>;
    deleteMfgRelation: (acronym: string, relatedKey: string) => Promise<{ success: boolean; error?: string }>;
    isManufacturerInUse: (acronym: string) => Promise<boolean>;
}

function pickStr(row: RmsRecord, keys: string[]): string {
    for (const key of keys) {
        const val = row[key];
        if (typeof val === 'string' && val.trim()) {
            return val.trim();
        }
    }
    return '';
}

function mapSpRowToMfgRecord(row: RmsRecord): IMfgRecord | null {
    const mfgName = extractMfgName(row);
    const acronym = extractMfgAcronym(row) || mfgName;
    if (!acronym && !mfgName) return null;
    const rawAddress = pickStr(row, ['Address', 'address']);
    const address1 = pickStr(row, ['Address1', 'address1']);
    const address2 = pickStr(row, ['Address2', 'address2']);
    const city = pickStr(row, ['City', 'city']);
    const state = pickStr(row, ['State', 'state']);
    const country = pickStr(row, ['Country', 'country']);
    const zip = pickStr(row, ['Zip', 'zip']);
    const hasStructured = Boolean(address1 || address2 || city || state || country || zip);
    const mfgURL = pickStr(row, ['MfgURL', 'mfgURL', 'Website', 'website', 'URL', 'url']);
    return {
        mfgkey: acronym,
        mfgname: mfgName || acronym,
        MfgURL: mfgURL,
        website: mfgURL,
        address: rawAddress || (hasStructured
            ? serializeMfgAddress({
                Address1: address1,
                Address2: address2,
                City: city,
                State: state,
                Country: country,
                Zip: zip,
            })
            : ''),
        relatedmfgs: [],
    };
}

export function useManufacturer(): IUseManufacturerResult {
    const rmsContext = useRmsContext();
    const statusBarContext = useStatusBarContext();

    const [loading, setLoading] = useState<boolean>(false);
    const [spError, setSpError] = useState<string | null>(null);
    const [statusMessage, setStatusMessage] = useState<string>('');

    const prodlineCacheRef = useRef(rmsContext.mfgVsProdline);
    const eqtypeCacheRef = useRef(rmsContext.mfgVsMfgEqtype);
    const relationCacheRef = useRef(rmsContext.mfgRelation);
    prodlineCacheRef.current = rmsContext.mfgVsProdline;
    eqtypeCacheRef.current = rmsContext.mfgVsMfgEqtype;
    relationCacheRef.current = rmsContext.mfgRelation;

    const { mfg, setMfg } = rmsContext;

    const activeRequestsRef = useRef<number>(0);
    const hasLoadedSpMfgRef = useRef<boolean>(false);

    const startLoading = useCallback((label = 'Loading...') => {
        activeRequestsRef.current += 1;
        setLoading(true);
        statusBarContext?.setIsLoading?.(true);
        statusBarContext?.setLoadingLabel?.(label);
    }, [statusBarContext]);

    const stopLoading = useCallback(() => {
        activeRequestsRef.current = Math.max(0, activeRequestsRef.current - 1);
        if (activeRequestsRef.current === 0) {
            setLoading(false);
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.(undefined);
        }
    }, [statusBarContext]);

    // Clean up status bar loading on unmount
    useEffect(() => {
        return () => {
            if (activeRequestsRef.current > 0) {
                activeRequestsRef.current = 0;
                statusBarContext?.setIsLoading?.(false);
                statusBarContext?.setLoadingLabel?.(undefined);
            }
        };
    }, [statusBarContext]);

    const findMfg = useCallback((acronym: string): IMfgRecord | undefined => {
        const target = normalizeMfgKey(acronym);
        return mfg.find((row) => normalizeMfgKey(row.mfgkey) === target);
    }, [mfg]);

    const resolveMfgName = useCallback((acronym: string, override?: string): string => {
        if (override && override.trim()) return override.trim();
        const found = findMfg(acronym);
        return (found?.mfgname || acronym).trim();
    }, [findMfg]);

    const loadAllMfg = useCallback(async (refresh?: boolean): Promise<IMfgRecord[] | null> => {
        if (!refresh && hasLoadedSpMfgRef.current && mfg.length > 0) {
            return mfg;
        }
        hasLoadedSpMfgRef.current = true;
        startLoading();
        setSpError(null);
        try {
            const rawRows = await getAllMfg(Boolean(refresh));
            const seen = new Set<string>();
            const records: IMfgRecord[] = [];
            for (const row of rawRows) {
                const rec = mapSpRowToMfgRecord(row);
                if (!rec) continue;
                const norm = normalizeMfgKey(rec.mfgkey);
                if (seen.has(norm)) continue;
                seen.add(norm);
                records.push(rec);
            }
            records.sort((a, b) =>
                (a.mfgname || '').localeCompare(b.mfgname || '') ||
                (a.mfgkey || '').localeCompare(b.mfgkey || '')
            );
            hasLoadedSpMfgRef.current = true;
            setMfg(records);
            return records;
        } catch (err) {
            console.error('Error loading manufacturers via RMS_spGetAllMfg:', err);
            setSpError('Failed to load manufacturers via RMS_spGetAllMfg: ' + (err instanceof Error ? err.message : String(err)));
            return null;
        } finally {
            stopLoading();
        }
    }, [mfg, setMfg, startLoading, stopLoading]);

    // Load initial manufacturers list from RMS_spGetAllMfg on mount
    useEffect(() => {
        if (!hasLoadedSpMfgRef.current) {
            void loadAllMfg(false);
        }
    }, [loadAllMfg]);

    const inFlightProdlineRef = useRef<Record<string, Promise<string[]> | undefined>>({});
    const inFlightEqtypeRef = useRef<Record<string, Promise<string[]> | undefined>>({});
    const inFlightRelationRef = useRef<Record<string, Promise<string[]> | undefined>>({});

    const loadProdlines = useCallback(async (acronym: string, mfgNameOverride?: string): Promise<string[]> => {
        const key = normalizeMfgKey(acronym);
        if (!key) return [];
        if (Object.prototype.hasOwnProperty.call(prodlineCacheRef.current, key)) {
            return prodlineCacheRef.current[key] ?? [];
        }
        const inFlight = inFlightProdlineRef.current[key];
        if (inFlight) {
            return inFlight;
        }
        const mfgName = resolveMfgName(acronym, mfgNameOverride);
        startLoading();
        const promise = (async () => {
            try {
                const rows = await getMfgProductLine(mfgName);
                const unique = Array.from(
                    new Set(rows.map((r) => extractProdLine(r)).filter(Boolean))
                ).sort((a, b) => a.localeCompare(b));
                prodlineCacheRef.current = { ...prodlineCacheRef.current, [key]: unique };
                rmsContext.setMfgVsProdline((prev) => ({ ...prev, [key]: unique }));
                return unique;
            } catch (err) {
                console.error('Error loading prodlines via RMS_spGetMfgProductLine for', mfgName, err);
                return [];
            } finally {
                delete inFlightProdlineRef.current[key];
                stopLoading();
            }
        })();
        inFlightProdlineRef.current[key] = promise;
        return promise;
    }, [resolveMfgName, rmsContext, startLoading, stopLoading]);

    const loadEqtypes = useCallback(async (
        acronym: string,
        prodline?: string,
        mfgNameOverride?: string
    ): Promise<string[]> => {
        const key = normalizeMfgKey(acronym);
        if (!key) return [];
        const cacheKey = prodline ? `${key}__${prodline}` : key;
        if (Object.prototype.hasOwnProperty.call(eqtypeCacheRef.current, cacheKey)) {
            return eqtypeCacheRef.current[cacheKey] ?? [];
        }
        const inFlight = inFlightEqtypeRef.current[cacheKey];
        if (inFlight) {
            return inFlight;
        }
        const mfgName = resolveMfgName(acronym, mfgNameOverride);
        startLoading();
        const promise = (async () => {
            try {
                let unique: string[] = [];
                if (prodline) {
                    const rows = await getMfgEQTypes(mfgName, prodline);
                    unique = Array.from(
                        new Set(rows.map((r) => extractEqType(r)).filter(Boolean))
                    ).sort((a, b) => a.localeCompare(b));
                } else {
                    const prodlines = await loadProdlines(acronym, mfgName);
                    const allRows = await Promise.all(
                        prodlines.map((pl) => getMfgEQTypes(mfgName, pl))
                    );
                    unique = Array.from(
                        new Set(allRows.flat().map((r) => extractEqType(r)).filter(Boolean))
                    ).sort((a, b) => a.localeCompare(b));
                }
                eqtypeCacheRef.current = { ...eqtypeCacheRef.current, [cacheKey]: unique };
                rmsContext.setMfgVsMfgEqtype((prev) => ({ ...prev, [cacheKey]: unique }));
                return unique;
            } catch (err) {
                console.error('Error loading eqtypes via RMS_spGetMfgEQTypes for', mfgName, prodline, err);
                return [];
            } finally {
                delete inFlightEqtypeRef.current[cacheKey];
                stopLoading();
            }
        })();
        inFlightEqtypeRef.current[cacheKey] = promise;
        return promise;
    }, [loadProdlines, resolveMfgName, rmsContext, startLoading, stopLoading]);

    const loadProdNos = useCallback(async (
        acronym: string,
        prodline: string,
        eqtype: string,
        mfgNameOverride?: string
    ): Promise<RmsRecord[]> => {
        const mfgName = resolveMfgName(acronym, mfgNameOverride);
        if (!mfgName || !prodline || !eqtype) return [];
        startLoading();
        try {
            return await getMfgProdNo(mfgName, prodline, eqtype);
        } catch (err) {
            console.error('Error loading prodnos via RMS_spGetMfgProdNo:', err);
            return [];
        } finally {
            stopLoading();
        }
    }, [resolveMfgName, startLoading, stopLoading]);

    const loadShapes = useCallback(async (eqid: string): Promise<RmsRecord[]> => {
        const clean = eqid.trim();
        if (!clean) return [];
        startLoading();
        try {
            return await getShape(clean);
        } catch (err) {
            console.error('Error loading shapes via RMS_spGetShape:', err);
            return [];
        } finally {
            stopLoading();
        }
    }, [startLoading, stopLoading]);

    const loadMfgRelations = useCallback(async (acronym: string): Promise<string[]> => {
        const key = normalizeMfgKey(acronym);
        if (!key) return [];
        if (Object.prototype.hasOwnProperty.call(relationCacheRef.current, key)) {
            return relationCacheRef.current[key] ?? [];
        }
        const inFlight = inFlightRelationRef.current[key];
        if (inFlight) {
            return inFlight;
        }
        startLoading();
        const promise = (async () => {
            try {
                const rows = await getMfgRelations(acronym.trim());
                const links = Array.from(
                    new Set(
                        rows
                            .map((r) => pickStr(r, ['LinkToMfg', 'linkToMfg', 'RelatedMfg', 'MfgAcronym', 'Acronym']))
                            .filter(Boolean)
                    )
                ).sort((a, b) => a.localeCompare(b));
                relationCacheRef.current = { ...relationCacheRef.current, [key]: links };
                rmsContext.setMfgRelation((prev) => ({ ...prev, [key]: links }));
                return links;
            } catch (err) {
                console.error('Error loading relations via RMS_spGetMfgRelations:', err);
                return [];
            } finally {
                delete inFlightRelationRef.current[key];
                stopLoading();
            }
        })();
        inFlightRelationRef.current[key] = promise;
        return promise;
    }, [rmsContext, startLoading, stopLoading]);

    const searchByKeyword = useCallback(async (
        searchFilter: string,
        name = '',
        type = ''
    ): Promise<RmsRecord[]> => {
        startLoading('Searching...');
        try {
            return await searchKeyword(searchFilter, name, type);
        } catch (err) {
            console.error('Error searching via RMS_spSearchKeyword:', err);
            return [];
        } finally {
            stopLoading();
        }
    }, [startLoading, stopLoading]);

    const isManufacturerInUse = useCallback(async (acronym: string): Promise<boolean> => {
        const key = normalizeMfgKey(acronym);
        if (!key) return false;

        const record = findMfg(acronym);
        const prodlines = await loadProdlines(acronym, record?.mfgname);
        if (prodlines.length > 0) return true;

        const relations = await loadMfgRelations(acronym);
        if (relations.length > 0) return true;

        return false;
    }, [findMfg, loadMfgRelations, loadProdlines]);

    const addManufacturer = useCallback(async (
        data: IManufacturerData
    ): Promise<{ success: boolean; error?: string }> => {
        const acronym = data.acronym.trim();
        const mfgName = data.mfgName.trim();
        if (!acronym || !mfgName) {
            return { success: false, error: 'Enter Acronym and MfgName.' };
        }

        const normKey = normalizeMfgKey(acronym);
        const normName = mfgName.toLowerCase();
        const exists = rmsContext.mfg.some(
            (row) => normalizeMfgKey(row.mfgkey) === normKey || row.mfgname.trim().toLowerCase() === normName
        );
        if (exists) {
            return { success: false, error: 'Acronym and Mfg already exists.' };
        }

        const mfgURL = (data.mfgURL ?? data.website ?? '').trim();
        startLoading('Saving...');
        try {
            const spRes = await setMfgSp({
                Manufacturer: mfgName,
                Description: mfgName,
                Acronym: acronym,
                MfgURL: mfgURL,
                Address1: (data.address1 || '').trim(),
                Address2: (data.address2 || '').trim(),
                City: (data.city || '').trim(),
                State: (data.state || '').trim(),
                Country: (data.country || '').trim(),
                Zip: (data.zip || '').trim(),
            });
            if (!spRes.success) {
                return { success: false, error: spRes.errorMsg || 'Unable to add manufacturer.' };
            }

            const newRecord: IMfgRecord = {
                mfgkey: acronym,
                mfgname: mfgName,
                address: (data.address || '').trim(),
                MfgURL: mfgURL,
                website: mfgURL,
                relatedmfgs: [],
            };

            rmsContext.setMfg((prev) =>
                [...prev, newRecord].sort((a, b) => (a.mfgname || '').localeCompare(b.mfgname || ''))
            );
            setStatusMessage('Added Mfg.');
            return { success: true };
        } finally {
            stopLoading();
        }
    }, [rmsContext, startLoading, stopLoading]);

    const updateManufacturer = useCallback(async (
        data: IManufacturerData,
        original: IMfgRecord
    ): Promise<{ success: boolean; error?: string }> => {
        const acronym = data.acronym.trim();
        const mfgName = data.mfgName.trim();
        if (!acronym || !mfgName) {
            return { success: false, error: 'Enter Acronym and MfgName.' };
        }

        const originalKey = normalizeMfgKey(original.mfgkey);
        const nextKey = normalizeMfgKey(acronym);
        const isKeyChanged = originalKey !== nextKey;

        if (isKeyChanged) {
            const inUse = await isManufacturerInUse(original.mfgkey);
            if (inUse) {
                return { success: false, error: 'Acronym and Mfg is in use.' };
            }
            const exists = rmsContext.mfg.some(
                (row) => normalizeMfgKey(row.mfgkey) === nextKey
            );
            if (exists) {
                return { success: false, error: 'Acronym already exists.' };
            }
        }

        const mfgURL = (data.mfgURL ?? data.website ?? '').trim();
        startLoading('Saving...');
        try {
            const savedKey = isKeyChanged ? acronym : original.mfgkey;
            const spRes = await setMfgSp({
                Manufacturer: mfgName,
                Description: mfgName,
                Acronym: savedKey,
                MfgURL: mfgURL,
                Address1: (data.address1 || '').trim(),
                Address2: (data.address2 || '').trim(),
                City: (data.city || '').trim(),
                State: (data.state || '').trim(),
                Country: (data.country || '').trim(),
                Zip: (data.zip || '').trim(),
            });
            if (!spRes.success) {
                return { success: false, error: spRes.errorMsg || 'Unable to save manufacturer.' };
            }

            const updatedRecord: IMfgRecord = {
                mfgkey: savedKey,
                mfgname: mfgName,
                address: (data.address || '').trim(),
                MfgURL: mfgURL,
                website: mfgURL,
                relatedmfgs: original.relatedmfgs ?? [],
            };

            rmsContext.setMfg((prev) => {
                const filtered = prev.filter((row) => normalizeMfgKey(row.mfgkey) !== originalKey);
                return [...filtered, updatedRecord].sort((a, b) => (a.mfgname || '').localeCompare(b.mfgname || ''));
            });

            if (isKeyChanged) {
                rmsContext.setMfgRelation((prev) => {
                    const next = { ...prev };
                    if (next[originalKey]) {
                        next[nextKey] = next[originalKey];
                        delete next[originalKey];
                    }
                    return next;
                });
            }

            setStatusMessage('Saved Mfg.');
            return { success: true };
        } finally {
            stopLoading();
        }
    }, [isManufacturerInUse, rmsContext, startLoading, stopLoading]);

    const deleteManufacturer = useCallback(async (
        acronym: string
    ): Promise<{ success: boolean; error?: string }> => {
        const record = findMfg(acronym);
        if (!record) {
            return { success: false, error: 'Manufacturer not found.' };
        }

        const inUse = await isManufacturerInUse(record.mfgkey);
        if (inUse) {
            return { success: false, error: 'Acronym and Mfg is in use.' };
        }

        startLoading('Deleting...');
        try {
            const spRes = await deleteMfgSp(record.mfgname || record.mfgkey);
            if (!spRes.success) {
                return { success: false, error: spRes.errorMsg || 'Unable to delete manufacturer.' };
            }

            const key = normalizeMfgKey(record.mfgkey);
            rmsContext.setMfg((prev) => prev.filter((row) => normalizeMfgKey(row.mfgkey) !== key));
            rmsContext.setMfgVsProdline((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            rmsContext.setMfgVsMfgEqtype((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            rmsContext.setMfgRelation((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });

            setStatusMessage('Deleted Mfg.');
            return { success: true };
        } finally {
            stopLoading();
        }
    }, [findMfg, isManufacturerInUse, rmsContext, startLoading, stopLoading]);

    /**
     * Generic function to add or delete items in mapping tables (MfgRelation, Prodline, MfgEqType).
     */
    const genericModifyMappingTable = useCallback(async (
        tableType: 'relation' | 'prodline' | 'eqtype',
        acronym: string,
        itemValue: string,
        isDelete: boolean
    ): Promise<{ success: boolean; result?: Record<string, string[]>; error?: string }> => {
        const label = tableType === 'relation' ? 'MfgRelation' : tableType === 'prodline' ? 'Prodline' : 'MfgEqType';
        const trimmed = itemValue.trim();
        if (!trimmed) {
            return { success: false, error: isDelete ? `Select a ${label} to delete.` : `Enter a ${label}.` };
        }

        const row = findMfg(acronym);
        if (!row) {
            return { success: false, error: 'Manufacturer not found.' };
        }

        const normKey = normalizeMfgKey(row.mfgkey);
        let current = tableType === 'relation'
            ? (rmsContext.mfgRelation[normKey] ?? rmsContext.mfgRelation[row.mfgkey] ?? row.relatedmfgs ?? [])
            : tableType === 'prodline'
                ? (rmsContext.mfgVsProdline[normKey] ?? rmsContext.mfgVsProdline[row.mfgkey] ?? [])
                : (rmsContext.mfgVsMfgEqtype[normKey] ?? rmsContext.mfgVsMfgEqtype[row.mfgkey] ?? []);

        if (current.length === 0) {
            if (tableType === 'prodline') {
                current = await loadProdlines(row.mfgkey, row.mfgname);
            } else if (tableType === 'relation') {
                current = await loadMfgRelations(row.mfgkey);
            }
        }

        const exists = current.some((item) => item.trim().toLowerCase() === trimmed.toLowerCase());
        if (!isDelete && exists) {
            return { success: false, error: `${label} already exists.` };
        }

        startLoading(isDelete ? 'Deleting...' : 'Saving...');
        try {
            if (tableType === 'relation') {
                if (isDelete) {
                    const res = await deleteMfgRelationSp(row.mfgkey, trimmed);
                    if (!res.success) {
                        return { success: false, error: res.errorMsg || 'Unable to delete MfgRelation.' };
                    }
                } else {
                    const res = await setMfgRelationSp({
                        MfgAcronym: row.mfgkey,
                        LinkToMfg: trimmed,
                        MfgRelationType: '0',
                        Remarks: '',
                    });
                    if (!res.success) {
                        return { success: false, error: res.errorMsg || 'Unable to save MfgRelation.' };
                    }
                }
            } else if (tableType === 'prodline') {
                if (isDelete) {
                    const res = await deleteMfgProdLineSp(row.mfgname || row.mfgkey, trimmed);
                    if (!res.success) {
                        return { success: false, error: res.errorMsg || 'Unable to delete Prodline.' };
                    }
                } else {
                    const res = await setMfgProdLineSp({
                        Manufacturer: row.mfgname || row.mfgkey,
                        MfgProdLine: trimmed,
                    });
                    if (!res.success) {
                        return { success: false, error: res.errorMsg || 'Unable to save Prodline.' };
                    }
                }
            }

            const updated = (isDelete
                ? current.filter((item) => item.trim().toLowerCase() !== trimmed.toLowerCase())
                : [...current, trimmed]
            ).sort((a, b) => a.localeCompare(b));

            if (tableType === 'relation') {
                rmsContext.setMfg((prev) =>
                    prev.map((item) => (item.mfgkey === row.mfgkey ? { ...item, relatedmfgs: updated } : item))
                );
                rmsContext.setMfgRelation((prev) => ({
                    ...prev,
                    [normKey]: updated,
                    [row.mfgkey]: updated,
                }));
            } else if (tableType === 'prodline') {
                rmsContext.setMfgVsProdline((prev) => ({
                    ...prev,
                    [normKey]: updated,
                    [row.mfgkey]: updated,
                }));
            } else {
                rmsContext.setMfgVsMfgEqtype((prev) => ({
                    ...prev,
                    [normKey]: updated,
                    [row.mfgkey]: updated,
                }));
            }

            const msg = `${isDelete ? 'Deleted' : 'Added'} ${label}.`;
            setStatusMessage(msg);
            return { success: true, result: { [row.mfgkey]: updated } };
        } finally {
            stopLoading();
        }
    }, [findMfg, loadMfgRelations, loadProdlines, rmsContext, startLoading, stopLoading]);

    const addProdline = useCallback(
        (acronym: string, prodline: string) => genericModifyMappingTable('prodline', acronym, prodline, false),
        [genericModifyMappingTable]
    );

    const deleteProdline = useCallback(
        (acronym: string, prodline: string) => genericModifyMappingTable('prodline', acronym, prodline, true),
        [genericModifyMappingTable]
    );

    const addMfgEqtype = useCallback(
        (acronym: string, eqtype: string) => genericModifyMappingTable('eqtype', acronym, eqtype, false),
        [genericModifyMappingTable]
    );

    const deleteMfgEqtype = useCallback(
        (acronym: string, eqtype: string) => genericModifyMappingTable('eqtype', acronym, eqtype, true),
        [genericModifyMappingTable]
    );

    const addMfgRelation = useCallback(
        (acronym: string, relatedKey: string) => genericModifyMappingTable('relation', acronym, relatedKey, false),
        [genericModifyMappingTable]
    );

    const deleteMfgRelation = useCallback(
        (acronym: string, relatedKey: string) => genericModifyMappingTable('relation', acronym, relatedKey, true),
        [genericModifyMappingTable]
    );

    return {
        loading,
        startLoading,
        stopLoading,
        error: spError ?? rmsContext.error,
        statusMessage,
        setStatusMessage,
        manufacturers: rmsContext.mfg,
        findMfg,
        loadAllMfg,
        loadProdlines,
        loadEqtypes,
        loadProdNos,
        loadShapes,
        loadMfgRelations,
        searchByKeyword,
        addManufacturer,
        updateManufacturer,
        deleteManufacturer,
        genericModifyMappingTable,
        addProdline,
        deleteProdline,
        addMfgEqtype,
        deleteMfgEqtype,
        addMfgRelation,
        deleteMfgRelation,
        isManufacturerInUse,
    };
}
