import React, { useEffect, useMemo, useState } from 'react';
import { DisplayControlEnums } from '../../../shared/alldefaultprops/basic/DefaultPropsFormContainer';
import { Label } from '../../../shared/basic/label/Label';
import { IControl } from '../../../shared/allinterface/settingsform/ISettingsLibForm';
import { SettingsLibForm } from '../../../shared/settingsform/settingslibform/SettingsLibForm';
import { EQIDEditFormContainer } from '../../../shared/sidebar/rms/rmscollection/EQIDEditFormContainer';
import {
    addUpdateEQID,
    getEQIDDetails,
    mapEqidDetailsRowsToFullRecord,
} from '../../rms/reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import type { IEqidDoc, ITicketDoc } from '@n20a/libfsdb';
import { FnFormatTicketDate } from '../../../shared/allcommon/tree/FnFormatTicketDate';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { updateTicketInStore } from './TicketsDataStore';
import {
    REQUEST_SUPPORT_HIDDEN_FIELDS,
    TICKET_TYPE_OPTIONS,
    extractControlString,
    isRequestSupportTicketType,
} from './TicketFormHelpers';
import './TicketDetailPane.css';

interface ITicketAndEqidForm {
    uniqueName: string;
    ticket: ITicketDoc | null;
    emptyMessage?: string;
    allowEditMoreInfo?: boolean;
    onSaveTicket?: (ticketId: string, updatedFields: Partial<ITicketDoc>) => Promise<void> | void;
}

type ITicketReadOnlyField = {
    ticketKey?: keyof ITicketDoc;
    formName: string;
    label: string;
    displayControl: string;
    sortOrder: number;
    formatAsDate?: boolean;
    options?: Array<{ label: string; value: string }>;
    getValue?: (
        ticket: ITicketDoc,
        lookups: { businessName: string; contactName: string; email: string }
    ) => unknown;
};

const TICKET_READONLY_FIELDS: ITicketReadOnlyField[] = [
    { ticketKey: 'ticketid', formName: 'Ticket', label: 'Ticket', displayControl: DisplayControlEnums.TextControl, sortOrder: 1, getValue: (t) => t.ticketid },
    { ticketKey: 'status', formName: 'Status', label: 'Status', displayControl: DisplayControlEnums.TextControl, sortOrder: 2, getValue: (t) => t.status },
    { ticketKey: 'tickettype', formName: 'TicketType', label: 'Ticket Type', displayControl: DisplayControlEnums.ComboBoxControl, sortOrder: 3, options: TICKET_TYPE_OPTIONS, getValue: (t) => t.tickettype },
    { ticketKey: 'bid', formName: 'Business', label: 'Business', displayControl: DisplayControlEnums.TextControl, sortOrder: 4, getValue: (t, lookups) => lookups.businessName || t.bid },
    { ticketKey: 'cid', formName: 'Contact', label: 'Contact', displayControl: DisplayControlEnums.TextControl, sortOrder: 5, getValue: (t, lookups) => lookups.contactName || t.cid },
    { formName: 'Email', label: 'Email', displayControl: DisplayControlEnums.TextControl, sortOrder: 6, getValue: (_t, lookups) => lookups.email },
    { ticketKey: 'subscription', formName: 'Subscription', label: 'Subscription', displayControl: DisplayControlEnums.TextControl, sortOrder: 7, getValue: (t) => t.subscription },
    {
        ticketKey: 'eqid',
        formName: 'EQID',
        label: 'EQID',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 8,
        getValue: (t) => t.eqid ?? (t as ITicketDoc & { EQID?: string }).EQID ?? '',
    },
    { ticketKey: 'mfg', formName: 'Manufacturer', label: 'Manufacturer', displayControl: DisplayControlEnums.TextControl, sortOrder: 9, getValue: (t) => t.mfg ?? '' },
    {
        formName: 'MfgProdLine',
        label: 'MfgProdLine',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 10,
        getValue: (t) => {
            const extra = t as ITicketDoc & { MfgProdLine?: string; mfgprodline?: string };
            return extra.MfgProdLine ?? extra.mfgprodline ?? '';
        },
    },
    {
        ticketKey: 'eqtype',
        formName: 'MfgEqtype',
        label: 'MfgEqtype',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 11,
        getValue: (t) => {
            const extra = t as ITicketDoc & { MfgEqtype?: string; mfgeqtype?: string };
            return extra.MfgEqtype ?? extra.mfgeqtype ?? t.eqtype ?? '';
        },
    },
    {
        ticketKey: 'prodno',
        formName: 'MfgProdNo',
        label: 'Product No',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 12,
        getValue: (t) => {
            const extra = t as ITicketDoc & { MfgProdNo?: string; mfgprodno?: string; ProdNo?: string; prodNo?: string };
            return extra.MfgProdNo ?? extra.mfgprodno ?? extra.ProdNo ?? extra.prodNo ?? t.prodno ?? '';
        },
    },
    { ticketKey: 'moreinfo', formName: 'MoreInfo', label: 'More Info', displayControl: DisplayControlEnums.TextareaControl, sortOrder: 13, getValue: (t) => t.moreinfo },
    { ticketKey: 'daterequested', formName: 'RequestedOn', label: 'Date Requested', displayControl: DisplayControlEnums.TextControl, sortOrder: 14, formatAsDate: true, getValue: (t) => t.daterequested },
    { ticketKey: 'datereleased', formName: 'ReleasedOn', label: 'Date Released', displayControl: DisplayControlEnums.TextControl, sortOrder: 15, formatAsDate: true, getValue: (t) => t.datereleased },
    { ticketKey: 'lastupdated', formName: 'LastUpdated', label: 'Last Updated', displayControl: DisplayControlEnums.TextControl, sortOrder: 16, formatAsDate: true, getValue: (t) => t.lastupdated },
];

function toProfileValue(field: ITicketReadOnlyField, value: unknown): string {
    if (field.formatAsDate) {
        return FnFormatTicketDate(value as Date | string);
    }
    return value == null ? '' : String(value);
}

function buildTicketControls(allowEditMoreInfo: boolean, hideEqidFields: boolean): IControl[] {
    return TICKET_READONLY_FIELDS
        .filter((field) => !(hideEqidFields && REQUEST_SUPPORT_HIDDEN_FIELDS.has(field.formName)))
        .map((field) => {
            const isEditable =
                allowEditMoreInfo &&
                (field.formName === 'MoreInfo' || field.formName === 'TicketType');
            const displayControl = isEditable
                ? field.displayControl
                : field.displayControl === DisplayControlEnums.TextareaControl
                    ? DisplayControlEnums.TextareaControl
                    : DisplayControlEnums.TextControl;
            return {
                CanChange: isEditable ? 1 : 0,
                IsRequired: 0,
                GroupName: 'TicketDetails',
                GroupNameDesc: '',
                SubGroupEntID: '',
                SubGroupName: 'FormControl',
                SubGroupNameDesc: '',
                _AP: field.formName,
                PropertyLabel: field.label,
                NameDesc: field.label,
                DefaultAPValue: '',
                Value: '',
                ValueDesc: '',
                SortOrder: field.sortOrder,
                MaxInstances: 0,
                InputMask: '',
                RegEx: '',
                DisplayGroupControl: 'Ticket Details',
                DisplayControl: displayControl,
                ChangeEvent: '',
                Secured: false,
                IsNZ: false,
                EntID: field.formName,
                RecID: field.formName,
                LastUpdated: '',
                EntityName: 'Ticket',
                Name: field.formName,
                disabled: !isEditable,
                IsReadOnly: !isEditable,
                Options: field.options,
            };
        });
}

const TicketAndEqidForm: React.FC<ITicketAndEqidForm> = ({
    ticket,
    uniqueName,
    emptyMessage,
    allowEditMoreInfo,
    onSaveTicket,
}) => {
    const cleanTicketStatus = String(ticket?.status ?? '')
        .trim()
        .toLowerCase()
        .replace(/[-_\s]+/g, '');
    const isTicketClosedOrCompleted =
        cleanTicketStatus === 'close' ||
        cleanTicketStatus === 'closed' ||
        cleanTicketStatus === 'completed';
    const canEditMoreInfo = allowEditMoreInfo ?? !isTicketClosedOrCompleted;

    const smDataContext = useSmDataContext();
    const statusBarContext = useStatusBarContext();
    const rmsContext = useRmsContext();
    const hideEqidFields = isRequestSupportTicketType(ticket?.tickettype);
    const controls = useMemo(
        () => buildTicketControls(canEditMoreInfo, hideEqidFields),
        [canEditMoreInfo, hideEqidFields]
    );

    const [fullEqidDetails, setFullEqidDetails] = useState<{
        eqid: string;
        data: Record<string, unknown>;
    } | null>(null);
    const [eqidFormVersion, setEqidFormVersion] = useState<number>(0);
    const [loadedEqidKey, setLoadedEqidKey] = useState<string>('');

    // Step 1: Find EQID from ticket details
    const matchingRmsEqid = useMemo(() => {
        const tid = String(ticket?.ticketid || '').trim().toLowerCase();
        if (!tid) return '';
        const match = (rmsContext?.eqid ?? []).find(
            (e: unknown) => {
                const rec = e as { ticketid?: string; TicketId?: string };
                return String(rec.ticketid || rec.TicketId || '').trim().toLowerCase() === tid;
            }
        ) as { EQID?: string; eqid?: string } | undefined;
        return String(match?.EQID || match?.eqid || '').trim();
    }, [ticket?.ticketid, rmsContext?.eqid]);

    const ticketEqid = String(
        ticket?.eqid ||
        (ticket as (ITicketDoc & { EQID?: string }) | null)?.EQID ||
        (Array.isArray(ticket?.eqidlist) && ticket.eqidlist.length > 0 ? ticket.eqidlist[0] : '') ||
        matchingRmsEqid ||
        ''
    ).trim();

    const expectedEqidLoadKey = ticketEqid
        ? `${ticket?.ticketid || ''}__${ticketEqid.toUpperCase()}`
        : '';
    const isLoadingEqidDetails = Boolean(expectedEqidLoadKey) && loadedEqidKey !== expectedEqidLoadKey;

    // Step 2: Fetch full EQID details via RMS_spGetEQIDDetails
    useEffect(() => {
        if (!ticketEqid || hideEqidFields) {
            setFullEqidDetails(null);
            setLoadedEqidKey('');
            return;
        }
        let isActive = true;
        const upperEqid = ticketEqid.toUpperCase();
        const loadKey = `${ticket?.ticketid || ''}__${upperEqid}`;

        void getEQIDDetails(ticketEqid)
            .then((rows) => {
                if (!isActive) return;
                if (rows && rows.length > 0) {
                    const mapped = mapEqidDetailsRowsToFullRecord(rows, ticketEqid);
                    setFullEqidDetails({ eqid: upperEqid, data: mapped });
                    setEqidFormVersion((v) => v + 1);
                } else {
                    setFullEqidDetails(null);
                }
            })
            .catch((err) => {
                console.error(`TicketAndEqidForm: RMS_spGetEQIDDetails failed for ${ticketEqid}:`, err);
            })
            .finally(() => {
                if (isActive) {
                    setLoadedEqidKey(loadKey);
                }
            });

        return () => {
            isActive = false;
        };
    }, [ticket?.ticketid, ticketEqid, hideEqidFields]);

    const lookups = useMemo(() => {
        if (!ticket) {
            return { businessName: '', contactName: '', email: '' };
        }
        const business = (smDataContext.datasets?.businesses || []).find((row) => row.bid === ticket.bid);
        const contact = (smDataContext.datasets?.contacts || []).find(
            (row) => row.bid === ticket.bid && row.cid === ticket.cid
        );
        return {
            businessName: business?.bname ?? ticket.bid ?? '',
            contactName: contact?.cname ?? ticket.cid ?? '',
            email: contact?.email ?? '',
        };
    }, [ticket, smDataContext.datasets?.businesses, smDataContext.datasets?.contacts]);

    const profileString = useMemo(() => {
        if (!ticket) return '';
        const profile: Record<string, string> = {};
        TICKET_READONLY_FIELDS.forEach((field) => {
            const rawVal = field.getValue ? field.getValue(ticket, lookups) : (field.ticketKey ? ticket[field.ticketKey] : '');
            profile[field.formName] = toProfileValue(field, rawVal);
        });
        return JSON.stringify([profile]);
    }, [ticket, lookups]);

    const persistTicketUpdates = async (targetTicketId: string, ticketUpdates: Partial<ITicketDoc>) => {
        if (onSaveTicket) {
            await onSaveTicket(targetTicketId, ticketUpdates);
        } else {
            const payload = {
                ...ticketUpdates,
                lastupdated: new Date().toISOString(),
            };
            updateTicketInStore(targetTicketId, payload);
            if (smDataContext?.updateDataset && Array.isArray(smDataContext.datasets?.tickets)) {
                const updatedTickets = smDataContext.datasets.tickets.map((item) =>
                    item.ticketid === targetTicketId ? { ...item, ...payload } : item
                );
                smDataContext.updateDataset('tickets', updatedTickets);
            }
        }
    };

    const handleSaveTicketForm = async (profileDataJson: string, formIdArg?: string) => {
        if (!canEditMoreInfo) return;
        let parsed: Record<string, unknown> = {};
        try {
            const raw = JSON.parse(profileDataJson);
            parsed = Array.isArray(raw) && raw.length > 0 ? raw[0] : raw;
        } catch (e) {
            console.error('TicketAndEqidForm: Failed to parse profile data', e);
        }

        const source =
            parsed.TableSections && typeof parsed.TableSections === 'object'
                ? ((Object.values(parsed.TableSections)[0] as Record<string, unknown>) ?? parsed)
                : parsed;

        const targetTicketId =
            ticket?.ticketid ||
            (source.Ticket as string) ||
            (source.ticketid as string) ||
            (parsed.Ticket as string) ||
            (parsed.ticketid as string) ||
            formIdArg;
        if (!targetTicketId) return;

        const updates: Partial<ITicketDoc> = {};
        if (source.TicketType !== undefined) updates.tickettype = extractControlString(source.TicketType);
        else if (source.tickettype !== undefined) updates.tickettype = extractControlString(source.tickettype);

        if (source.MoreInfo !== undefined) updates.moreinfo = String(source.MoreInfo ?? '').trim();
        else if (source.moreinfo !== undefined) updates.moreinfo = String(source.moreinfo ?? '').trim();

        if (ticket?.status) {
            updates.status = ticket.status;
        }

        await persistTicketUpdates(targetTicketId, updates);
    };

    // Step 3: Save RMS_spAddUpdateEQID first, then update ticket details with the resulting EQID
    const handleSaveEqidForm = async (updatedRecord: IEqidDoc) => {
        if (!ticket?.ticketid) return;
        const source = (updatedRecord ?? {}) as unknown as Record<string, unknown>;
        const eqid = String(source.EQID ?? source.eqid ?? '').trim();
        if (!eqid) {
            statusBarContext.setFetchError?.(['EQID is required to save device details.']);
            return;
        }

        statusBarContext.setIsLoading(true);
        statusBarContext.setLoadingLabel('Saving EQID details...');
        try {
            const spRes = await addUpdateEQID({
                ...source,
                EQID: eqid,
            });
            if (!spRes.success) {
                statusBarContext.setFetchError?.([spRes.errorMsg || 'Failed to save EQID details.']);
                return;
            }

            const spExtra = spRes as unknown as { EQID?: unknown; eqid?: unknown };
            const responseEqid = String(spExtra.EQID ?? spExtra.eqid ?? eqid).trim() || eqid;

            let refreshedMfg = '';
            const refreshedRows = await getEQIDDetails(responseEqid, true);
            if (refreshedRows && refreshedRows.length > 0) {
                const mapped = mapEqidDetailsRowsToFullRecord(refreshedRows, responseEqid);
                refreshedMfg = String(mapped.Manufacturer ?? '').trim();
                setFullEqidDetails({ eqid: responseEqid.toUpperCase(), data: mapped });
                setEqidFormVersion((v) => v + 1);
            }

            const rawMfg = String(refreshedMfg || source.Manufacturer || source.mfg || '').trim();
            const sepIdx = rawMfg.indexOf(' - ');
            const resolvedMfg = sepIdx !== -1 ? rawMfg.slice(sepIdx + 3).trim() : rawMfg;

            const ticketUpdates: Partial<ITicketDoc> = {
                eqid: responseEqid,
                ...(resolvedMfg ? { mfg: resolvedMfg } : {}),
            };

            await persistTicketUpdates(ticket.ticketid, ticketUpdates);
        } catch (err) {
            console.error('TicketAndEqidForm: RMS_spAddUpdateEQID failed:', err);
            statusBarContext.setFetchError?.(['Failed to save EQID details.']);
        } finally {
            statusBarContext.setIsLoading(false);
            statusBarContext.setLoadingLabel(undefined);
        }
    };

    const eqidRecord = useMemo(() => {
        if (!ticket) return null;
        const tExtra = ticket as ITicketDoc & {
            EQID?: string;
            mfgprodline?: string;
            MfgProdLine?: string;
            mfgeqtype?: string;
            MfgEqtype?: string;
            mfgdesc?: string;
            MfgDesc?: string;
        };
        const mfg = ticket.mfg ?? '';
        const baseRecord: Record<string, unknown> = {
            EntID: ticket.ticketid || '',
            EQID: ticket.eqid ?? tExtra.EQID ?? '',
            eqid: ticket.eqid ?? tExtra.EQID ?? '',
            Acronym: '',
            Manufacturer: mfg,
            MfgProdLine: tExtra.MfgProdLine ?? tExtra.mfgprodline ?? '',
            Eqtype: ticket.eqtype ?? '',
            MfgEqtype: tExtra.MfgEqtype ?? tExtra.mfgeqtype ?? '',
            MfgProdNo: ticket.prodno ?? '',
            MfgDesc: tExtra.MfgDesc ?? tExtra.mfgdesc ?? '',
        };

        if (fullEqidDetails && ticketEqid && fullEqidDetails.eqid === ticketEqid.toUpperCase()) {
            return {
                ...baseRecord,
                ...fullEqidDetails.data,
                EntID: ticket.ticketid || String(fullEqidDetails.data.EntID ?? ''),
                EQID: String(fullEqidDetails.data.EQID || ticketEqid),
                eqid: String(fullEqidDetails.data.eqid || ticketEqid),
            } as unknown as IEqidDoc;
        }

        return baseRecord as unknown as IEqidDoc;
    }, [ticket, ticketEqid, fullEqidDetails]);

    if (!ticket) {
        return (
            <div className="nz-wh-100 nz-d-flex-hv-left" style={{ padding: 'var(--spacing-2)' }}>
                <Label
                    uniqueName={`${uniqueName}-empty`}
                    label={emptyMessage || 'Select a ticket to view details.'}
                />
            </div>
        );
    }

    const formId = ticket.ticketid || ticket.prodno || 'ticket';
    const ticketId = ticket.ticketid || 'Ticket';

    return (
        <div className="nz-wh-100 nz-ticket-and-eqid-pane">
            <div className="nz-ticket-and-eqid-scroll">
                <SettingsLibForm
                    key={`${uniqueName}-${ticket.ticketid || 'ticket'}-${ticket.lastupdated || ticket.prodno || 'initial'}-${canEditMoreInfo ? 'rw' : 'ro'}`}
                    uniqueName={`${uniqueName}-form`}
                    controls={controls}
                    profileString={profileString}
                    allowShowHeader={true}
                    allowShowSectionHeader={true}
                    headerText={ticketId}
                    isDisableForm={!canEditMoreInfo}
                    isAutoSave={!canEditMoreInfo}
                    id={formId}
                    handleSaveForm={canEditMoreInfo ? handleSaveTicketForm : undefined}
                />
                {!hideEqidFields && eqidRecord && (
                    isLoadingEqidDetails ? (
                        <div className="nz-wh-100 nz-d-flex-hv-left" style={{ padding: '12px' }}>
                            <Label uniqueName={`${uniqueName}-eqid-loading`} label="Loading EQID details..." />
                        </div>
                    ) : (
                        <EQIDEditFormContainer
                            formKey={`${uniqueName}-eqid-${ticket.ticketid || 'ticket'}-${ticket.lastupdated || 'initial'}-${eqidFormVersion}`}
                            eqidRecord={eqidRecord}
                            onSaveEQID={handleSaveEqidForm}
                        />
                    )
                )}
            </div>
        </div>
    );
};

export { TicketAndEqidForm };
export type { ITicketAndEqidForm };
export default TicketAndEqidForm;
