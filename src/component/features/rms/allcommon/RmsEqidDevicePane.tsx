import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EQIDEditForm } from '@n20a/libform';
import type { IEqidDoc } from '@n20a/libfsdb';
import { Label } from '../../../shared/basic/label/Label';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import {
    getAllMfg,
    getEQIDDetails,
    getMfgEQTypes,
    getMfgProdNo,
    getMfgProductLine,
    setEQID,
    extractEqid,
    extractMfgAcronym,
    extractMfgName,
    extractProdLine,
    extractEqType,
    extractProdNo,
    extractMfgDesc,
    extractAttributes,
    type ISetEqidParams,
    type RmsRecord,
} from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';

interface IRmsEqidDevicePaneProps {
    uniqueName?: string;
    eqid: string;
    headerText?: string;
    onSaved?: (saved: ISetEqidParams) => void;
}

interface IDeviceDetailsFormData extends ISetEqidParams {
    EntID: string;
    Acronym?: string;
    Eqtype?: string;
    MfgEqtype?: string;
    eqid?: string;
    [key: string]: unknown;
}

function parseSectionRow(raw: unknown): RmsRecord | null {
    if (!raw) return null;
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        try {
            return parseSectionRow(JSON.parse(trimmed));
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

function extractAttributesString(firstDetail: RmsRecord, deviceObj: RmsRecord): string {
    const attrObj = parseSectionRow(firstDetail.AttrJson);
    const direct =
        (attrObj ? extractAttributes(attrObj) : '') ||
        extractAttributes(deviceObj) ||
        extractAttributes(firstDetail);
    if (direct) return direct;

    if (attrObj) {
        const activeFlags = Object.entries(attrObj)
            .filter(([key, val]) => {
                const kl = key.toLowerCase();
                if (kl === 'eqid' || kl === 'entid' || kl === 'id') return false;
                const s = String(val ?? '').trim().toLowerCase();
                return s === '1' || s === 'true';
            })
            .map(([key]) => key);
        if (activeFlags.length > 0) {
            return activeFlags.join(', ');
        }
    }
    return '';
}

function mapDetailsRowsToDeviceForm(
    rows: RmsRecord[],
    fallbackEqid: string,
    acronymByMfgName: Record<string, string>
): IDeviceDetailsFormData {
    if (!rows.length) {
        return {
            EntID: '',
            eqid: fallbackEqid,
            EQID: fallbackEqid,
            Acronym: '',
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
    const nestedDetails = parseSectionRow(firstDetail.Details);
    if (nestedDetails) {
        firstDetail = nestedDetails;
    }

    const deviceObj = parseSectionRow(firstDetail.DeviceJson) ?? firstDetail;
    const attrObj = parseSectionRow(firstDetail.AttrJson) ?? {};
    const dimObj = parseSectionRow(firstDetail.DimJson) ?? {};
    const pwrObj = parseSectionRow(firstDetail.PwrHeatTempJson) ?? {};
    const rackObj = parseSectionRow(firstDetail.RackDimJson) ?? {};
    const urlObj = parseSectionRow(firstDetail.URLJson) ?? {};

    const rawEntId = deviceObj.EntID ?? deviceObj.entid ?? firstDetail.EntID ?? firstDetail.entid ?? '';
    const eqidVal = extractEqid(deviceObj) || extractEqid(firstDetail) || fallbackEqid;
    const mfgVal = extractMfgName(deviceObj) || extractMfgName(firstDetail);
    const eqTypeVal = extractEqType(deviceObj) || extractEqType(firstDetail);
    const prodLineVal = extractProdLine(deviceObj) || extractProdLine(firstDetail);
    const prodNoVal = extractProdNo(deviceObj) || extractProdNo(firstDetail);
    const descVal = extractMfgDesc(deviceObj) || extractMfgDesc(firstDetail);
    const attrVal = extractAttributesString(firstDetail, deviceObj);
    const acronymVal =
        extractMfgAcronym(deviceObj) ||
        extractMfgAcronym(firstDetail) ||
        (mfgVal ? (acronymByMfgName[mfgVal.trim().toLowerCase()] ?? '') : '') ||
        (eqidVal.length > 3 ? eqidVal.slice(0, -3) : '');

    return {
        ...urlObj,
        ...rackObj,
        ...pwrObj,
        ...dimObj,
        ...attrObj,
        ...deviceObj,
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
    };
}

function readSourceField(source: Record<string, unknown>, key: string, fallback: string): string {
    if (source[key] !== undefined && source[key] !== null) {
        return String(source[key]).trim();
    }
    const lower = key.toLowerCase();
    const matchedKey = Object.keys(source).find((k) => k.toLowerCase() === lower);
    if (matchedKey && source[matchedKey] !== undefined && source[matchedKey] !== null) {
        return String(source[matchedKey]).trim();
    }
    return fallback;
}

/**
 * Editable 3rd-pane Device Details form using EQIDEditForm backed by RMS SPs.
 */
const RmsEqidDevicePane: React.FC<IRmsEqidDevicePaneProps> = ({
    uniqueName = 'rms-eqid-device-pane',
    eqid,
    headerText,
    onSaved,
}) => {
    const statusBarContext = useStatusBarContext();
    const statusBarContextRef = useRef(statusBarContext);
    statusBarContextRef.current = statusBarContext;
    const onSavedRef = useRef(onSaved);
    onSavedRef.current = onSaved;
    const requestIdRef = useRef(0);

    const [activeEqid, setActiveEqid] = useState<string>(eqid.trim());
    const [deviceData, setDeviceData] = useState<IDeviceDetailsFormData | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [formVersion, setFormVersion] = useState<number>(0);

    // SP dropdown data
    const [mfgAcronyms, setMfgAcronyms] = useState<string[]>([]);
    const [mfgNames, setMfgNames] = useState<string[]>([]);
    const [acronymByMfgName, setAcronymByMfgName] = useState<Record<string, string>>({});
    const [mfgNameByAcronym, setMfgNameByAcronym] = useState<Record<string, string>>({});
    const [allEqTypes, setAllEqTypes] = useState<string[]>([]);
    const [prodLinesByMfg, setProdLinesByMfg] = useState<Record<string, string[]>>({});
    const prodLinesByMfgRef = useRef<Record<string, string[]>>({});
    prodLinesByMfgRef.current = prodLinesByMfg;
    const inFlightProdLinesRef = useRef<Set<string>>(new Set());
    const [allocatedEqidsByMfg, setAllocatedEqidsByMfg] = useState<Record<string, string[]>>({});
    const allocatedEqidsByMfgRef = useRef<Record<string, string[]>>({});
    allocatedEqidsByMfgRef.current = allocatedEqidsByMfg;
    const inFlightAllocatedEqidsRef = useRef<Set<string>>(new Set());
    const acronymByMfgNameRef = useRef<Record<string, string>>({});
    acronymByMfgNameRef.current = acronymByMfgName;

    const [dialog, setDialog] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
    }>({
        isOpen: false,
        title: 'Information',
        message: '',
    });

    const showDialog = useCallback((message: string, title = 'Information') => {
        setDialog({ isOpen: true, title, message });
    }, []);

    // Load Manufacturers (RMS_spGetAllMfg) and EQTypes (RMS_spGetMfgEQTypes) once
    useEffect(() => {
        let isActive = true;
        void getAllMfg()
            .then((rows) => {
                if (!isActive) return;
                const acrSet = new Set<string>();
                const mfgSet = new Set<string>();
                const acrByMfg: Record<string, string> = {};
                const mfgByAcr: Record<string, string> = {};
                for (const row of rows) {
                    const mfg = extractMfgName(row);
                    const acr = extractMfgAcronym(row);
                    if (mfg) mfgSet.add(mfg);
                    if (acr) acrSet.add(acr);
                    if (mfg && acr) {
                        acrByMfg[mfg.toLowerCase()] = acr;
                        mfgByAcr[acr.toUpperCase()] = mfg;
                    }
                }
                setMfgNames([...mfgSet].sort((a, b) => a.localeCompare(b)));
                setMfgAcronyms([...acrSet].sort((a, b) => a.localeCompare(b)));
                setAcronymByMfgName(acrByMfg);
                setMfgNameByAcronym(mfgByAcr);
            })
            .catch((err) => {
                console.error('RmsEqidDevicePane: RMS_spGetAllMfg failed:', err);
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
                console.error('RmsEqidDevicePane: RMS_spGetMfgEQTypes failed:', err);
            });

        return () => {
            isActive = false;
        };
    }, []);

    const ensureProdLinesLoaded = useCallback((mfgNameOrKey: string) => {
        const clean = mfgNameOrKey.trim();
        if (!clean) return [];
        const resolvedMfg = mfgNameByAcronym[clean.toUpperCase()] || clean;
        const normKey = resolvedMfg.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(prodLinesByMfgRef.current, normKey)) {
            return prodLinesByMfgRef.current[normKey] ?? [];
        }
        if (!inFlightProdLinesRef.current.has(normKey)) {
            inFlightProdLinesRef.current.add(normKey);
            void getMfgProductLine(resolvedMfg)
                .then((rows) => {
                    const list = Array.from(new Set(rows.map(extractProdLine).filter(Boolean)))
                        .sort((a, b) => a.localeCompare(b));
                    setProdLinesByMfg((prev) => ({ ...prev, [normKey]: list }));
                })
                .catch((err) => {
                    console.error(`RmsEqidDevicePane: RMS_spGetMfgProductLine failed for ${resolvedMfg}:`, err);
                })
                .finally(() => {
                    inFlightProdLinesRef.current.delete(normKey);
                });
        }
        return [];
    }, [mfgNameByAcronym]);

    const ensureAllocatedEqidsLoaded = useCallback((mfgNameOrKey: string) => {
        const clean = mfgNameOrKey.trim();
        if (!clean) return [];
        const resolvedMfg = mfgNameByAcronym[clean.toUpperCase()] || clean;
        const normKey = resolvedMfg.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(allocatedEqidsByMfgRef.current, normKey)) {
            return allocatedEqidsByMfgRef.current[normKey] ?? [];
        }
        if (!inFlightAllocatedEqidsRef.current.has(normKey)) {
            inFlightAllocatedEqidsRef.current.add(normKey);
            void getMfgProdNo(resolvedMfg, '', '')
                .then((rows) => {
                    const list = Array.from(new Set(rows.map(extractEqid).filter(Boolean)))
                        .sort((a, b) => a.localeCompare(b));
                    setAllocatedEqidsByMfg((prev) => ({ ...prev, [normKey]: list }));
                })
                .catch((err) => {
                    console.error(`RmsEqidDevicePane: RMS_spGetMfgProdNo failed for ${resolvedMfg}:`, err);
                    setAllocatedEqidsByMfg((prev) => ({ ...prev, [normKey]: [] }));
                })
                .finally(() => {
                    inFlightAllocatedEqidsRef.current.delete(normKey);
                });
        }
        return [];
    }, [mfgNameByAcronym]);

    const fetchDeviceDetails = useCallback(async (targetEqid: string, showSpinner = true) => {
        const cleanEqid = targetEqid.trim();
        const reqId = ++requestIdRef.current;
        if (!cleanEqid) {
            setDeviceData(null);
            return;
        }

        if (showSpinner) {
            setIsLoading(true);
        }
        statusBarContextRef.current?.setIsLoading?.(true);
        statusBarContextRef.current?.setLoadingLabel?.('Loading EQID details...');
        try {
            const rows = await getEQIDDetails(cleanEqid);
            if (reqId !== requestIdRef.current) return;
            const mapped = mapDetailsRowsToDeviceForm(rows, cleanEqid, acronymByMfgNameRef.current);
            if (mapped.Manufacturer) {
                ensureProdLinesLoaded(mapped.Manufacturer);
                ensureAllocatedEqidsLoaded(mapped.Manufacturer);
            }
            setDeviceData(mapped);
            setFormVersion((v) => v + 1);
        } catch (err) {
            if (reqId !== requestIdRef.current) return;
            console.error(`RmsEqidDevicePane: RMS_spGetEQIDDetails failed for ${cleanEqid}:`, err);
            setDeviceData(mapDetailsRowsToDeviceForm([], cleanEqid, acronymByMfgNameRef.current));
            setFormVersion((v) => v + 1);
        } finally {
            if (reqId === requestIdRef.current) {
                setIsLoading(false);
                statusBarContextRef.current?.setIsLoading?.(false);
                statusBarContextRef.current?.setLoadingLabel?.(undefined);
            }
        }
    }, [ensureProdLinesLoaded, ensureAllocatedEqidsLoaded]);

    useEffect(() => {
        const clean = eqid.trim();
        setActiveEqid(clean);
        void fetchDeviceDetails(clean, true);
    }, [eqid, fetchDeviceDetails]);

    const handleSaveEqidForm = useCallback(async (updatedRecord: IEqidDoc) => {
        const source = (updatedRecord ?? {}) as unknown as Record<string, unknown>;
        const fallback = deviceData ?? {
            EntID: '',
            EQID: activeEqid,
            Manufacturer: '',
            MfgProdLine: '',
            MfgEQType: '',
            MfgProdNo: '',
            MfgDesc: '',
            Attributes: '',
        };

        const eqTypeVal =
            readSourceField(source, 'MfgEqtype', '') ||
            readSourceField(source, 'Eqtype', '') ||
            readSourceField(source, 'MfgEQType', fallback.MfgEQType);

        const payload: ISetEqidParams = {
            EQID: readSourceField(source, 'EQID', fallback.EQID),
            Manufacturer: readSourceField(source, 'Manufacturer', fallback.Manufacturer),
            MfgProdLine: readSourceField(source, 'MfgProdLine', fallback.MfgProdLine),
            MfgEQType: eqTypeVal,
            MfgProdNo: readSourceField(source, 'MfgProdNo', fallback.MfgProdNo),
            MfgDesc: readSourceField(source, 'MfgDesc', fallback.MfgDesc),
            Attributes: readSourceField(source, 'Attributes', fallback.Attributes),
        };

        if (!payload.EQID) {
            showDialog('EQID is required to save device details.', 'Validation Error');
            return;
        }

        statusBarContextRef.current?.setIsLoading?.(true);
        statusBarContextRef.current?.setLoadingLabel?.('Saving EQID details...');
        try {
            const result = await setEQID(payload);
            if (!result.success) {
                showDialog(result.errorMsg || 'Failed to save EQID details.', 'Error');
                return;
            }

            setActiveEqid(payload.EQID);
            setDeviceData((prev) => ({
                ...(prev ?? { EntID: '' }),
                ...payload,
                eqid: payload.EQID,
                Eqtype: payload.MfgEQType,
                MfgEqtype: payload.MfgEQType,
            }));
            onSavedRef.current?.(payload);
            await fetchDeviceDetails(payload.EQID, false);
            showDialog(`EQID "${payload.EQID}" saved successfully.`, 'Information');
        } catch (err) {
            console.error('RmsEqidDevicePane: RMS_spSetEQID failed:', err);
            showDialog('Failed to save EQID details. Please try again.', 'Error');
        } finally {
            statusBarContextRef.current?.setIsLoading?.(false);
            statusBarContextRef.current?.setLoadingLabel?.(undefined);
        }
    }, [deviceData, activeEqid, showDialog, fetchDeviceDetails]);

    const getAcronymCb = useCallback(() => mfgAcronyms, [mfgAcronyms]);
    const getMfgCb = useCallback(() => mfgNames, [mfgNames]);
    const getEQIDAllocatedCb = useCallback(
        (mfgkey: string) => {

            debugger
            const data = ensureAllocatedEqidsLoaded(mfgkey)
            console.log('data', data)
            console.log('RmsEqidDevicePane: EQID', data);
            return data;

        },
        [ensureAllocatedEqidsLoaded]
    );

    const getEqTypeCb = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgEqTypeCb = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgProdLineCb = useCallback(
        (mfgkey: string) => ensureProdLinesLoaded(mfgkey),
        [ensureProdLinesLoaded]
    );

    const headerTitle = useMemo(() => {
        if (!deviceData) return 'Device';
        return deviceData.MfgProdNo
            ? `${deviceData.EQID} — ${deviceData.MfgProdNo}`
            : (deviceData.EQID || 'Device');
    }, [deviceData]);

    if (isLoading && !deviceData) {
        return (
            <div className="nz-wh-100 nz-d-flex-hv-left" style={{ padding: 'var(--spacing-2)' }}>
                <Label uniqueName={`${uniqueName}-loading`} label="Loading..." />
            </div>
        );
    }

    if (!deviceData) {
        return (
            <div className="nz-wh-100 nz-d-flex-hv-left" style={{ padding: 'var(--spacing-2)' }}>
                <Label uniqueName={`${uniqueName}-empty`} label="Select an EQID node to view device details." />
            </div>
        );
    }

    return (
        <div className="nz-wh-100" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
            <div
                className="nz-sub-header nz-d-flex-row nz-align-center"
                style={{ padding: '4px 8px', fontWeight: 'bold', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}
            >
                <Label uniqueName={`${uniqueName}-header`} label={headerText || headerTitle} fontWeight="bold" />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                <EQIDEditForm
                    key={`${uniqueName}-${activeEqid}-${formVersion}`}
                    EQIDRecord={deviceData as unknown as IEqidDoc}
                    getAcronym={getAcronymCb}
                    getMfg={getMfgCb}
                    getEQIDAllocated={getEQIDAllocatedCb}
                    getEqType={getEqTypeCb}
                    getMfgProdLine={getMfgProdLineCb}
                    getMfgEqType={getMfgEqTypeCb}
                    SaveEQID={handleSaveEqidForm}
                />
            </div>

            {dialog.isOpen && (
                <YesNoFormContainer
                    uniqueName={`${uniqueName}-dialog`}
                    isOpen={dialog.isOpen}
                    dialogTitle={dialog.title}
                    message={dialog.message}
                    showOkButton={true}
                    handleOkButtonClick={() => setDialog((prev) => ({ ...prev, isOpen: false }))}
                />
            )}
        </div>
    );
};

export { RmsEqidDevicePane };
export type { IRmsEqidDevicePaneProps, IDeviceDetailsFormData };
export default RmsEqidDevicePane;
