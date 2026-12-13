import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IEqidDoc } from '@n20a/libfsdb';
import { Label } from '../../../shared/basic/label/Label';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { EQIDEditFormContainer } from '../../../shared/sidebar/rms/rmscollection/EQIDEditFormContainer';
import {
    getEQIDDetails,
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
            const mapped = mapDetailsRowsToDeviceForm(rows, cleanEqid, {});
            setDeviceData(mapped);
            setFormVersion((v) => v + 1);
        } catch (err) {
            if (reqId !== requestIdRef.current) return;
            console.error(`RmsEqidDevicePane: RMS_spGetEQIDDetails failed for ${cleanEqid}:`, err);
            setDeviceData(mapDetailsRowsToDeviceForm([], cleanEqid, {}));
            setFormVersion((v) => v + 1);
        } finally {
            if (reqId === requestIdRef.current) {
                setIsLoading(false);
                statusBarContextRef.current?.setIsLoading?.(false);
                statusBarContextRef.current?.setLoadingLabel?.(undefined);
            }
        }
    }, []);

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
            <EQIDEditFormContainer
                style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}
                formKey={`${uniqueName}-${activeEqid}-${formVersion}`}
                eqidRecord={deviceData as unknown as IEqidDoc}
                onSaveEQID={handleSaveEqidForm}
            />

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
