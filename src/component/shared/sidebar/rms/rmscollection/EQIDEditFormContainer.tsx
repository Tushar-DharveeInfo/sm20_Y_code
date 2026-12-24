import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EqidRmsEditForm, type IRmsEqid } from '@n20a/libform';
import type { IEqidDoc } from '@n20a/libfsdb';
import { useMainAppContext } from '../../../context/hooks/MainAppHooks';
import {
    getAllMfg,
    getEQIDDetails,
    getMfgEQTypes,
    getMfgProductLine,
    getUnassignedEQIDs,
    buildRmsEqidFromRecord,
    mapEqidDetailsRowsToRmsEqid,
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
 * Shared container around EqidRmsEditForm that provides RMS stored-procedure-backed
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
    const mainAppContext = useMainAppContext();
    const loginUserName = String(
        mainAppContext?.authSession?.displayName ||
        mainAppContext?.authSession?.username ||
        mainAppContext?.authSession?.email ||
        ''
    ).trim();

    const isTruthyProgressFlag = (v: unknown): boolean =>
        v === 1 || v === true || String(v ?? '').trim() === '1' || String(v ?? '').trim().toLowerCase() === 'true';

    const resolveProgressApprovers = useCallback(
        (progInput: Record<string, unknown>) => {
            const hasApproved = Boolean(
                String(progInput.ApprovedStatus ?? '').trim() &&
                String(progInput.ApprovedDate ?? '').trim()
            );
            const hasDataApproved = Boolean(
                isTruthyProgressFlag(progInput.DataReady) &&
                String(progInput.DataApprovedDate ?? '').trim()
            );
            const hasShapeApproved = Boolean(
                isTruthyProgressFlag(progInput.ShapeReady) &&
                String(progInput.ShapeApprovedDate ?? '').trim()
            );
            return {
                ApprovedBy: hasApproved ? loginUserName : '',
                DataApprovedBy: hasDataApproved ? loginUserName : '',
                ShapeApprovedBy: hasShapeApproved ? loginUserName : '',
            };
        },
        [loginUserName]
    );

    const withDefaultApprovers = useCallback(
        (rec: IRmsEqid): IRmsEqid => {
            const prog = (rec.Progress ?? {}) as unknown as Record<string, unknown>;
            const resolved = resolveProgressApprovers(prog);
            return {
                ...rec,
                Progress: {
                    ...rec.Progress,
                    ...resolved,
                },
            };
        },
        [resolveProgressApprovers]
    );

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
    const lastFetchedAllocatedMfgKeyRef = useRef<string>('');
    const unassignedRecordsByEqidRef = useRef<Record<string, RmsRecord>>({});
    const eqidDetailsCacheRef = useRef<Record<string, IRmsEqid>>({});
    const inFlightEqidDetailsRef = useRef<Set<string>>(new Set());
    const lastFetchedEqidRecordRef = useRef<string>('');
    const activeRequestedEqidRef = useRef<string>('');
    const [fetchedEqidDetails, setFetchedEqidDetails] = useState<{
        eqid: string;
        data: IRmsEqid;
    } | null>(null);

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

    useEffect(() => {
        const rec = (eqidRecord ?? {}) as unknown as Record<string, unknown>;
        const propEqid = String(rec.EQID || rec.eqid || '').trim();
        if (!propEqid) {
            setFetchedEqidDetails(null);
            return;
        }
        const upperEqid = propEqid.toUpperCase();
        activeRequestedEqidRef.current = upperEqid;

        let isActive = true;
        if (!inFlightEqidDetailsRef.current.has(upperEqid)) {
            inFlightEqidDetailsRef.current.add(upperEqid);
            void getEQIDDetails(propEqid, true)
                .then((rows) => {
                    if (!rows || !rows.length) return;
                    const mapped = mapEqidDetailsRowsToRmsEqid(rows, propEqid, acronymByMfgName);
                    eqidDetailsCacheRef.current[upperEqid] = mapped;
                    if (isActive && activeRequestedEqidRef.current === upperEqid) {
                        setFetchedEqidDetails({ eqid: upperEqid, data: mapped });
                    }
                })
                .catch((err) => {
                    console.error(`EQIDEditFormContainer: RMS_spGetEQIDDetails failed for ${propEqid}:`, err);
                })
                .finally(() => {
                    inFlightEqidDetailsRef.current.delete(upperEqid);
                });
        }

        return () => {
            isActive = false;
        };
    }, [eqidRecord, acronymByMfgName]);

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
            const mappedAcronym = acronymByMfgName[parsed.mfgName.toLowerCase()];
            if (!parsed.acronym && !mappedAcronym && Object.keys(acronymByMfgName).length === 0) {
                return [];
            }
            const resolvedAcronym = (
                parsed.acronym ||
                mappedAcronym ||
                raw
            )
                .trim()
                .toUpperCase();
            const cacheKey = resolvedAcronym.toLowerCase();

            if (cacheKey in allocatedEqidsByMfgRef.current) {
                return allocatedEqidsByMfgRef.current[cacheKey] ?? [];
            }

            lastFetchedAllocatedMfgKeyRef.current = cacheKey;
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

    const resolvedEqidRecord = useMemo((): IRmsEqid => {
        const baseRec = (eqidRecord ?? {}) as unknown as Record<string, unknown>;
        const baseEqid = String(baseRec.EQID || baseRec.eqid || '').trim().toUpperCase();
        const detailsOverlay =
            fetchedEqidDetails &&
                (!baseEqid || fetchedEqidDetails.eqid === baseEqid || activeRequestedEqidRef.current === fetchedEqidDetails.eqid)
                ? fetchedEqidDetails.data
                : null;
        const rmsRec = detailsOverlay ?? buildRmsEqidFromRecord(baseRec, baseEqid);

        const rawMfg = String(rmsRec.Basic?.Manufacturer || '').trim();
        const rawAcronym = String(rmsRec.Basic?.Acronym || '').trim();
        const parsedMfg = parseMfgDisplay(rawMfg);
        const parsedAcr = parseMfgDisplay(rawAcronym);
        const acrKey = (
            parsedAcr.acronym ||
            parsedAcr.mfgName ||
            parsedMfg.acronym ||
            acronymByMfgName[parsedMfg.mfgName.toLowerCase()] ||
            ''
        ).toUpperCase();
        const mfgKey = (parsedMfg.mfgName || mfgNameByAcronym[acrKey] || '').toLowerCase();
        const display =
            (acrKey && displayByAcronym[acrKey]) ||
            (mfgKey && displayByMfgName[mfgKey]) ||
            formatMfgDisplay(acrKey, parsedMfg.mfgName);

        if (display && (rawAcronym !== display || rawMfg !== display)) {
            return {
                ...rmsRec,
                Basic: {
                    ...rmsRec.Basic,
                    Acronym: display,
                    Manufacturer: display,
                },
            };
        }
        return rmsRec;
    }, [eqidRecord, fetchedEqidDetails, acronymByMfgName, mfgNameByAcronym, displayByAcronym, displayByMfgName]);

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
    const resolveMfgKey = useCallback(
        (mfgkey: string): string => {
            const raw = (mfgkey || '').trim();
            if (!raw) return '';
            const parsed = parseMfgDisplay(raw);
            return (
                parsed.acronym ||
                acronymByMfgName[parsed.mfgName.toLowerCase()] ||
                parsed.mfgName ||
                raw
            )
                .trim()
                .toUpperCase();
        },
        [acronymByMfgName]
    );
    const getEQIDAllocated = useCallback(
        (mfgkey: string) => {
            console.log('getEQIDAllocated called with mfgkey:', mfgkey);
            const resolvedAcronym = resolveMfgKey(mfgkey);
            if (!resolvedAcronym) return [];
            return ensureAllocatedEqidsLoaded(resolvedAcronym);
        },
        [ensureAllocatedEqidsLoaded, resolveMfgKey, allocatedEqidsByMfg]
    );
    const getEQIDNotAllocated = useCallback(
        (mfgkey: string): string[] => {
            console.log('getEQIDNotAllocated called with mfgkey:', mfgkey);
            const resolvedAcronym = resolveMfgKey(mfgkey);
            if (!resolvedAcronym) return [];
            return unassignedEqidsByMfgRef.current[resolvedAcronym.toLowerCase()] ?? [];
        },
        [resolveMfgKey, allocatedEqidsByMfg]
    );
    const getEqType = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgEqType = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgProdLine = useCallback(
        (mfgkey: string) => ensureProdLinesLoaded(mfgkey),
        [ensureProdLinesLoaded, prodLinesByMfg]
    );

    const getEQIDRecord = useCallback(
        (targetEqid: string): IRmsEqid => {
            const cleanEqid = (targetEqid || '').trim();
            const upperEqid = cleanEqid.toUpperCase();
            activeRequestedEqidRef.current = upperEqid;

            if (
                upperEqid &&
                upperEqid !== lastFetchedEqidRecordRef.current &&
                !inFlightEqidDetailsRef.current.has(upperEqid)
            ) {
                lastFetchedEqidRecordRef.current = upperEqid;
                inFlightEqidDetailsRef.current.add(upperEqid);
                void getEQIDDetails(cleanEqid, true)
                    .then((rows) => {
                        if (!rows || !rows.length) return;
                        const mapped = mapEqidDetailsRowsToRmsEqid(rows, cleanEqid, acronymByMfgName);
                        eqidDetailsCacheRef.current[upperEqid] = mapped;
                        if (activeRequestedEqidRef.current === upperEqid) {
                            setFetchedEqidDetails({ eqid: upperEqid, data: mapped });
                        }
                    })
                    .catch((err) => {
                        console.error(`EQIDEditFormContainer: RMS_spGetEQIDDetails failed for ${cleanEqid}:`, err);
                    })
                    .finally(() => {
                        inFlightEqidDetailsRef.current.delete(upperEqid);
                    });
            }

            const cachedDetails = upperEqid ? eqidDetailsCacheRef.current[upperEqid] : undefined;
            if (cachedDetails) {
                const cachedMfg = String(cachedDetails.Basic?.Manufacturer || '').trim();
                const cachedAcr = String(cachedDetails.Basic?.Acronym || '').trim();
                const acrKey = (cachedAcr || acronymByMfgName[cachedMfg.toLowerCase()] || '').toUpperCase();
                const display =
                    (acrKey && displayByAcronym[acrKey]) ||
                    formatMfgDisplay(acrKey, cachedMfg);
                return withDefaultApprovers({
                    ...cachedDetails,
                    EQID: cleanEqid || cachedDetails.EQID,
                    Basic: {
                        ...cachedDetails.Basic,
                        ...(display ? { Acronym: display, Manufacturer: display } : {}),
                    },
                });
            }

            const prefix = cleanEqid.length > 3 ? cleanEqid.slice(0, -3).toUpperCase() : '';
            const recAcrRaw = String(resolvedEqidRecord.Basic?.Acronym || '').trim();
            const parsedRecAcr = parseMfgDisplay(recAcrRaw);
            const recAcronym = (parsedRecAcr.acronym || parsedRecAcr.mfgName).toUpperCase();
            const acronym = prefix || recAcronym;
            const matchedRow = upperEqid ? unassignedRecordsByEqidRef.current[upperEqid] : undefined;
            if (!matchedRow && acronym) {
                ensureAllocatedEqidsLoaded(acronym);
            }
            const resolvedMfg = acronym ? (mfgNameByAcronym[acronym] || '') : '';
            const matchedMfg = matchedRow ? extractMfgName(matchedRow) : '';
            const matchedAcronym = matchedRow ? extractMfgAcronym(matchedRow) : '';
            const finalAcr = (matchedAcronym || acronym || recAcronym || '').toUpperCase();
            const finalMfg = matchedMfg || resolvedMfg || String(resolvedEqidRecord.Basic?.Manufacturer || '');
            const display =
                (finalAcr && displayByAcronym[finalAcr]) ||
                formatMfgDisplay(finalAcr, parseMfgDisplay(finalMfg).mfgName);
            const matchedProdLine = matchedRow ? extractProdLine(matchedRow) : '';
            const matchedEqType = matchedRow ? extractEqType(matchedRow) : '';
            const matchedProdNo = matchedRow ? extractProdNo(matchedRow) : '';
            const matchedDesc = matchedRow ? extractMfgDesc(matchedRow) : '';

            return withDefaultApprovers({
                ...resolvedEqidRecord,
                EQID: cleanEqid,
                Basic: {
                    ...resolvedEqidRecord.Basic,
                    Acronym: display || finalAcr,
                    Manufacturer: display || finalMfg,
                    ...(matchedProdLine ? { MfgProdLine: matchedProdLine } : {}),
                    ...(matchedEqType ? { MfgEqtype: matchedEqType, MfgEQType: matchedEqType } : {}),
                    ...(matchedProdNo ? { MfgProdNo: matchedProdNo } : {}),
                    ...(matchedDesc ? { MfgDesc: matchedDesc } : {}),
                },
            });
        },
        [resolvedEqidRecord, acronymByMfgName, mfgNameByAcronym, displayByAcronym, ensureAllocatedEqidsLoaded, withDefaultApprovers]
    );

    const handleSaveEQID = useCallback(
        (updatedRecord: IRmsEqid) => {
            const parsedMfg = parseMfgDisplay(String(updatedRecord?.Basic?.Manufacturer || ''));
            const parsedAcr = parseMfgDisplay(String(updatedRecord?.Basic?.Acronym || ''));
            const acr = (parsedAcr.acronym || parsedMfg.acronym || parsedAcr.mfgName || '').trim();
            const mfg = (parsedMfg.mfgName || (acr ? mfgNameByAcronym[acr.toUpperCase()] : '') || '').trim();
            const eqidVal = String(updatedRecord?.EQID || '').trim();
            if (eqidVal) {
                delete eqidDetailsCacheRef.current[eqidVal.toUpperCase()];
            }
            const eqTypeVal = String(updatedRecord?.Basic?.MfgEQType || updatedRecord?.Basic?.MfgEqtype || '').trim();
            const cleanedBasic = {
                ...(updatedRecord.Basic || {}),
                ...(acr ? { Acronym: acr } : {}),
                ...(mfg ? { Manufacturer: mfg } : {}),
                ...(eqTypeVal ? { MfgEQType: eqTypeVal, MfgEqtype: eqTypeVal } : {}),
            };
            const rawUpdated = updatedRecord as unknown as Record<string, unknown>;
            const shapeVal = rawUpdated.Shape ?? rawUpdated.ShapeJson ?? [];
            const connectorVal = rawUpdated.Connector ?? rawUpdated.ConnectorJson ?? [];
            const cleanedProgress = {
                ...(updatedRecord.Progress || {}),
                ...resolveProgressApprovers((updatedRecord.Progress ?? {}) as unknown as Record<string, unknown>),
            };

            onSaveEQID({
                ...rawUpdated,
                ...cleanedBasic,
                ...(updatedRecord.Dimensions || {}),
                ...(updatedRecord.Weight || {}),
                ...(updatedRecord.Power || {}),
                ...(updatedRecord.Thermal || {}),
                ...(updatedRecord.Temperature || {}),
                ...(updatedRecord.Rack || {}),
                ...cleanedProgress,
                ...((rawUpdated.Other as Record<string, unknown>) || {}),
                Basic: cleanedBasic,
                Progress: cleanedProgress,
                Shape: shapeVal,
                ShapeJson: shapeVal,
                Connector: connectorVal,
                ConnectorJson: connectorVal,
                URL: updatedRecord.URL ?? [],
                URLJson: updatedRecord.URL ?? [],
                ...(eqidVal ? { EQID: eqidVal, eqid: eqidVal } : {}),
                ...(acr ? { Acronym: acr } : {}),
                ...(mfg ? { Manufacturer: mfg } : {}),
                ...(eqTypeVal ? { MfgEQType: eqTypeVal, MfgEqtype: eqTypeVal, Eqtype: eqTypeVal } : {}),
            } as unknown as IEqidDoc);
        },
        [mfgNameByAcronym, onSaveEQID, resolveProgressApprovers]
    );

    const initialRecordWithApprovers = useMemo(
        () => withDefaultApprovers(resolvedEqidRecord),
        [resolvedEqidRecord, withDefaultApprovers]
    );

    const formElement = (
        <EqidRmsEditForm
            key={formKey}
            EQIDRecord={initialRecordWithApprovers}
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
