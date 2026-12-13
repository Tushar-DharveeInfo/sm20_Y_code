import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EQIDEditForm } from '@n20a/libform';
import type { IEqidDoc } from '@n20a/libfsdb';
import {
    getAllMfg,
    getMfgEQTypes,
    getMfgProductLine,
    getUnassignedEQIDs,
    extractEqid,
    extractMfgAcronym,
    extractMfgName,
    extractProdLine,
    extractEqType,
    extractProdNo,
    extractMfgDesc,
    type RmsRecord,
} from '../../../../features/rms/reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';

const formatMfgDisplay = (acronym: string, mfgName: string): string => {
    const acr = acronym.trim();
    const mfg = mfgName.trim();
    if (acr && mfg) return `${acr} - ${mfg}`;
    return acr || mfg;
};

const parseMfgDisplay = (value: string): { acronym: string; mfgName: string } => {
    const trimmed = (value || '').trim();
    const sepIdx = trimmed.indexOf(' - ');
    if (sepIdx !== -1) {
        return {
            acronym: trimmed.slice(0, sepIdx).trim(),
            mfgName: trimmed.slice(sepIdx + 3).trim(),
        };
    }
    return { acronym: '', mfgName: trimmed };
};

export interface IEQIDEditFormContainerProps {
    formKey?: string;
    eqidRecord: IEqidDoc;
    onSaveEQID: (updatedEQIDRecord: IEqidDoc) => void;
    className?: string;
    style?: React.CSSProperties;
    onInput?: React.FormEventHandler<HTMLDivElement>;
    onChange?: React.FormEventHandler<HTMLDivElement>;
}

/**
 * Shared container around EQIDEditForm that provides RMS stored-procedure-backed
 * dropdown lookups and EQID allocation resolution.
 */
const EQIDEditFormContainer: React.FC<IEQIDEditFormContainerProps> = ({
    formKey,
    eqidRecord,
    onSaveEQID,
    className,
    style,
    onInput,
    onChange,
}) => {
    const [mfgDropdownOptions, setMfgDropdownOptions] = useState<string[]>([]);
    const [acronymByMfgName, setAcronymByMfgName] = useState<Record<string, string>>({});
    const [mfgNameByAcronym, setMfgNameByAcronym] = useState<Record<string, string>>({});
    const [displayByAcronym, setDisplayByAcronym] = useState<Record<string, string>>({});
    const [displayByMfgName, setDisplayByMfgName] = useState<Record<string, string>>({});
    const [allEqTypes, setAllEqTypes] = useState<string[]>([]);

    const [prodLinesByMfg, setProdLinesByMfg] = useState<Record<string, string[]>>({});
    const prodLinesByMfgRef = useRef<Record<string, string[]>>({});
    prodLinesByMfgRef.current = prodLinesByMfg;
    const inFlightProdLinesRef = useRef<Set<string>>(new Set());

    const [allocatedEqidsByMfg, setAllocatedEqidsByMfg] = useState<Record<string, string[]>>({});
    const allocatedEqidsByMfgRef = useRef<Record<string, string[]>>({});
    allocatedEqidsByMfgRef.current = allocatedEqidsByMfg;
    const unassignedEqidsByMfgRef = useRef<Record<string, string[]>>({});
    const inFlightAllocatedEqidsRef = useRef<Set<string>>(new Set());
    const justLoadedAllocatedKeysRef = useRef<Set<string>>(new Set());
    const unassignedRecordsByEqidRef = useRef<Record<string, RmsRecord>>({});

    useEffect(() => {
        let isActive = true;
        void getAllMfg()
            .then((rows) => {
                if (!isActive) return;
                const optionSet = new Set<string>();
                const acrByMfg: Record<string, string> = {};
                const mfgByAcr: Record<string, string> = {};
                const dispByAcr: Record<string, string> = {};
                const dispByMfg: Record<string, string> = {};
                for (const row of rows) {
                    const mfg = extractMfgName(row);
                    const acr = extractMfgAcronym(row);
                    const display = formatMfgDisplay(acr, mfg);
                    if (display) optionSet.add(display);
                    if (mfg && acr) {
                        acrByMfg[mfg.toLowerCase()] = acr;
                        mfgByAcr[acr.toUpperCase()] = mfg;
                        dispByAcr[acr.toUpperCase()] = display;
                        dispByMfg[mfg.toLowerCase()] = display;
                    }
                }
                setMfgDropdownOptions([...optionSet].sort((a, b) => a.localeCompare(b)));
                setAcronymByMfgName(acrByMfg);
                setMfgNameByAcronym(mfgByAcr);
                setDisplayByAcronym(dispByAcr);
                setDisplayByMfgName(dispByMfg);
            })
            .catch((err) => {
                console.error('EQIDEditFormContainer: RMS_spGetAllMfg failed:', err);
            });

        void getMfgEQTypes('', '')
            .then((rows) => {
                if (!isActive) return;
                const eqSet = new Set<string>();
                for (const row of rows) {
                    const val = extractEqType(row);
                    if (val) eqSet.add(val);
                }
                setAllEqTypes([...eqSet].sort((a, b) => a.localeCompare(b)));
            })
            .catch((err) => {
                console.error('EQIDEditFormContainer: RMS_spGetMfgEQTypes failed:', err);
            });

        return () => {
            isActive = false;
        };
    }, []);

    const ensureProdLinesLoaded = useCallback(
        (mfgNameOrKey: string): string[] => {
            const raw = (mfgNameOrKey || '').trim();
            if (!raw) return [];
            const parsed = parseMfgDisplay(raw);
            const lookupKey = parsed.mfgName || parsed.acronym || raw;
            const resolvedMfg =
                mfgNameByAcronym[(parsed.acronym || lookupKey).toUpperCase()] || lookupKey;
            const cacheKey = resolvedMfg.toLowerCase();
            const cached = prodLinesByMfgRef.current[cacheKey];
            if (cached) return cached;

            if (!inFlightProdLinesRef.current.has(cacheKey)) {
                inFlightProdLinesRef.current.add(cacheKey);
                void getMfgProductLine(resolvedMfg)
                    .then((rows) => {
                        const list = Array.from(
                            new Set(rows.map(extractProdLine).filter(Boolean))
                        ).sort((a, b) => a.localeCompare(b));
                        setProdLinesByMfg((prev) => ({ ...prev, [cacheKey]: list }));
                    })
                    .catch((err) => {
                        console.error(`EQIDEditFormContainer: RMS_spGetMfgProductLine failed for ${resolvedMfg}:`, err);
                        setProdLinesByMfg((prev) => ({ ...prev, [cacheKey]: [] }));
                    })
                    .finally(() => {
                        inFlightProdLinesRef.current.delete(cacheKey);
                    });
            }
            return [];
        },
        [mfgNameByAcronym]
    );

    const ensureAllocatedEqidsLoaded = useCallback(
        (mfgNameOrKey: string): string[] => {
            const raw = (mfgNameOrKey || '').trim();
            if (!raw) return [];
            const parsed = parseMfgDisplay(raw);
            const resolvedAcronym = (
                parsed.acronym ||
                acronymByMfgName[parsed.mfgName.toLowerCase()] ||
                raw
            )
                .trim()
                .toUpperCase();
            const cacheKey = resolvedAcronym.toLowerCase();

            if (justLoadedAllocatedKeysRef.current.has(cacheKey)) {
                return allocatedEqidsByMfgRef.current[cacheKey] ?? [];
            }

            if (!inFlightAllocatedEqidsRef.current.has(cacheKey)) {
                inFlightAllocatedEqidsRef.current.add(cacheKey);
                void getUnassignedEQIDs(resolvedAcronym)
                    .then((rows) => {
                        const unassignedList: string[] = [];
                        const unassignedSet = new Set<string>();
                        for (const row of rows) {
                            const id = typeof (row as unknown) === 'string' ? String(row).trim() : extractEqid(row);
                            if (!id) continue;
                            const upperId = id.toUpperCase();
                            if (!unassignedSet.has(upperId)) {
                                unassignedSet.add(upperId);
                                unassignedList.push(id);
                            }
                            if (row && typeof row === 'object') {
                                unassignedRecordsByEqidRef.current[upperId] = row;
                            }
                        }
                        const allocatedList: string[] = [];
                        if (unassignedSet.size > 0) {
                            for (let i = 1; i <= 999; i++) {
                                const eqid = `${resolvedAcronym}${String(i).padStart(3, '0')}`;
                                if (!unassignedSet.has(eqid.toUpperCase())) {
                                    allocatedList.push(eqid);
                                }
                            }
                            if (allocatedList.length === 0) {
                                allocatedList.push('__NONE__');
                            }
                        }
                        unassignedEqidsByMfgRef.current[cacheKey] = unassignedList;
                        justLoadedAllocatedKeysRef.current.add(cacheKey);
                        setAllocatedEqidsByMfg((prev) => ({ ...prev, [cacheKey]: allocatedList }));
                        setTimeout(() => {
                            justLoadedAllocatedKeysRef.current.delete(cacheKey);
                        }, 0);
                    })
                    .catch((err) => {
                        console.error(`EQIDEditFormContainer: RMS_spGetUnassignedEQIDs failed for ${resolvedAcronym}:`, err);
                        unassignedEqidsByMfgRef.current[cacheKey] = [];
                        justLoadedAllocatedKeysRef.current.add(cacheKey);
                        setAllocatedEqidsByMfg((prev) => ({ ...prev, [cacheKey]: [] }));
                        setTimeout(() => {
                            justLoadedAllocatedKeysRef.current.delete(cacheKey);
                        }, 0);
                    })
                    .finally(() => {
                        inFlightAllocatedEqidsRef.current.delete(cacheKey);
                    });
            }
            return allocatedEqidsByMfgRef.current[cacheKey] ?? [];
        },
        [acronymByMfgName]
    );

    const resolvedEqidRecord = useMemo(() => {
        const rec = eqidRecord as unknown as Record<string, unknown>;
        const rawMfg = String(rec.Manufacturer || '').trim();
        const rawAcronym = String(rec.Acronym || '').trim();
        const parsedMfg = parseMfgDisplay(rawMfg);
        const parsedAcr = parseMfgDisplay(rawAcronym);
        const acrKey = (parsedAcr.acronym || parsedAcr.mfgName || parsedMfg.acronym || acronymByMfgName[parsedMfg.mfgName.toLowerCase()] || '').toUpperCase();
        const mfgKey = (parsedMfg.mfgName || mfgNameByAcronym[acrKey] || '').toLowerCase();
        const display =
            (acrKey && displayByAcronym[acrKey]) ||
            (mfgKey && displayByMfgName[mfgKey]) ||
            formatMfgDisplay(acrKey, parsedMfg.mfgName);

        if (display && (rawAcronym !== display || rawMfg !== display)) {
            return {
                ...eqidRecord,
                Acronym: display,
                Manufacturer: display,
            } as IEqidDoc;
        }
        return eqidRecord;
    }, [eqidRecord, acronymByMfgName, mfgNameByAcronym, displayByAcronym, displayByMfgName]);

    const getAcronym = useCallback(() => mfgDropdownOptions, [mfgDropdownOptions]);
    const getMfg = useCallback(() => mfgDropdownOptions, [mfgDropdownOptions]);
    const getMfgByAcronym = useCallback(
        (acronym: string): string => {
            const raw = (acronym || '').trim();
            if (!raw) return '';
            const parsed = parseMfgDisplay(raw);
            const acrKey = (parsed.acronym || parsed.mfgName || raw).toUpperCase();
            return (
                displayByAcronym[acrKey] ||
                mfgNameByAcronym[acrKey] ||
                (parsed.mfgName ? displayByMfgName[parsed.mfgName.toLowerCase()] : '') ||
                ''
            );
        },
        [displayByAcronym, mfgNameByAcronym, displayByMfgName]
    );
    const getEQIDAllocated = useCallback(
        (mfgkey: string) => {
            const cleanKey = (mfgkey || '').trim();
            const firstPart = cleanKey.includes('-') ? cleanKey.split('-')[0].trim() : cleanKey;
            console.log('firstPart getEQIDAllocated', firstPart, mfgkey)
            const data = ensureAllocatedEqidsLoaded(firstPart);
            console.log('data getEQIDAllocated', data)
            return data;
        },
        [ensureAllocatedEqidsLoaded, allocatedEqidsByMfg]
    );
    const getEQIDNotAllocated = useCallback(
        (mfgkey: string): string[] => {
            const cleanKey = (mfgkey || '').trim();
            if (!cleanKey) return [];
            const firstPart = cleanKey.includes('-') ? cleanKey.split('-')[0].trim() : cleanKey;
            const resolvedAcronym = (
                acronymByMfgName[firstPart.toLowerCase()] || firstPart
            )
                .trim()
                .toUpperCase();
            return unassignedEqidsByMfgRef.current[resolvedAcronym.toLowerCase()] ?? [];
        },
        [acronymByMfgName, allocatedEqidsByMfg]
    );
    const getEqType = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgEqType = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgProdLine = useCallback(
        (mfgkey: string) => ensureProdLinesLoaded(mfgkey),
        [ensureProdLinesLoaded, prodLinesByMfg]
    );

    const getEQIDRecord = useCallback(
        (targetEqid: string): IEqidDoc => {
            const cleanEqid = (targetEqid || '').trim();
            const prefix = cleanEqid.length > 3 ? cleanEqid.slice(0, -3).toUpperCase() : '';
            const recAcrRaw = String((resolvedEqidRecord as unknown as Record<string, unknown>)?.Acronym || '').trim();
            const parsedRecAcr = parseMfgDisplay(recAcrRaw);
            const recAcronym = (parsedRecAcr.acronym || parsedRecAcr.mfgName).toUpperCase();
            const acronym = prefix || recAcronym;
            const matchedRow = cleanEqid ? unassignedRecordsByEqidRef.current[cleanEqid.toUpperCase()] : undefined;
            if (!matchedRow && acronym) {
                ensureAllocatedEqidsLoaded(acronym);
            }
            const resolvedMfg = acronym ? (mfgNameByAcronym[acronym] || '') : '';
            const matchedMfg = matchedRow ? extractMfgName(matchedRow) : '';
            const matchedAcronym = matchedRow ? extractMfgAcronym(matchedRow) : '';
            const finalAcr = (matchedAcronym || acronym || recAcronym || '').toUpperCase();
            const finalMfg = matchedMfg || resolvedMfg || String((resolvedEqidRecord as unknown as Record<string, unknown>)?.Manufacturer || '');
            const display =
                (finalAcr && displayByAcronym[finalAcr]) ||
                formatMfgDisplay(finalAcr, parseMfgDisplay(finalMfg).mfgName);
            const matchedProdLine = matchedRow ? extractProdLine(matchedRow) : '';
            const matchedEqType = matchedRow ? extractEqType(matchedRow) : '';
            const matchedProdNo = matchedRow ? extractProdNo(matchedRow) : '';
            const matchedDesc = matchedRow ? extractMfgDesc(matchedRow) : '';

            return {
                ...(resolvedEqidRecord || {}),
                ...(matchedRow || {}),
                EQID: cleanEqid,
                eqid: cleanEqid,
                Acronym: display || finalAcr,
                Manufacturer: display || finalMfg,
                ...(matchedProdLine ? { MfgProdLine: matchedProdLine } : {}),
                ...(matchedEqType ? { Eqtype: matchedEqType, MfgEqtype: matchedEqType, MfgEQType: matchedEqType } : {}),
                ...(matchedProdNo ? { MfgProdNo: matchedProdNo } : {}),
                ...(matchedDesc ? { MfgDesc: matchedDesc } : {}),
            } as unknown as IEqidDoc;
        },
        [resolvedEqidRecord, mfgNameByAcronym, displayByAcronym, ensureAllocatedEqidsLoaded]
    );

    const handleSaveEQID = useCallback(
        (updatedRecord: IEqidDoc) => {
            const rec = (updatedRecord ?? {}) as unknown as Record<string, unknown>;
            const parsedMfg = parseMfgDisplay(String(rec.Manufacturer || ''));
            const parsedAcr = parseMfgDisplay(String(rec.Acronym || ''));
            const acr = (parsedAcr.acronym || parsedMfg.acronym || parsedAcr.mfgName || '').trim();
            const mfg = (parsedMfg.mfgName || (acr ? mfgNameByAcronym[acr.toUpperCase()] : '') || '').trim();
            onSaveEQID({
                ...updatedRecord,
                ...(acr ? { Acronym: acr } : {}),
                ...(mfg ? { Manufacturer: mfg } : {}),
            } as IEqidDoc);
        },
        [mfgNameByAcronym, onSaveEQID]
    );

    const formElement = (
        <EQIDEditForm
            key={formKey}
            EQIDRecord={resolvedEqidRecord}
            getEQIDRecord={getEQIDRecord}
            getAcronym={getAcronym}
            getMfg={getMfg}
            getMfgByAcronym={getMfgByAcronym}
            getEQIDAllocated={getEQIDAllocated}
            getEQIDNotAllocated={getEQIDNotAllocated}
            getEqType={getEqType}
            getMfgProdLine={getMfgProdLine}
            getMfgEqType={getMfgEqType}
            SaveEQID={handleSaveEQID}
        />
    );

    if (className || style || onInput || onChange) {
        return (
            <div
                className={className}
                style={style}
                onInput={onInput}
                onChange={onChange}
            >
                {formElement}
            </div>
        );
    }

    return formElement;
};

export { EQIDEditFormContainer };
export default EQIDEditFormContainer;
