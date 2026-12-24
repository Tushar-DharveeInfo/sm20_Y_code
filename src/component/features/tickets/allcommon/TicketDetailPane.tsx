import React, { useEffect, useMemo, useState } from 'react';
import { DisplayControlEnums } from '../../../shared/alldefaultprops/basic/DefaultPropsFormContainer';
import { Label } from '../../../shared/basic/label/Label';
import { IControl } from '../../../shared/allinterface/settingsform/ISettingsLibForm';
import { SettingsLibForm } from '../../../shared/settingsform/settingslibform/SettingsLibForm';
import {
    getEQIDDetails,
    mapEqidDetailsRowsToFullRecord,
} from '../../rms/reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import type { ITicketDoc } from '@n20a/libfsdb';
import { FnFormatTicketDate } from '../../../shared/allcommon/tree/FnFormatTicketDate';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { updateTicketInStore } from './TicketsDataStore';
import {
    REQUEST_SUPPORT_HIDDEN_FIELDS,
    TICKET_TYPE_OPTIONS,
    extractControlString,
    isRequestSupportTicketType,
} from './TicketFormHelpers';
import './TicketDetailPane.css';

interface ITicketDetailPane {
    uniqueName: string;
    ticket: ITicketDoc | null;
    emptyMessage?: string;
    isReadOnly?: boolean;
    onSaveTicket?: (ticketId: string, updatedFields: Partial<ITicketDoc>) => Promise<void> | void;
}

type ITicketDetailField = {
    ticketKey?: keyof ITicketDoc;
    formName: string;
    label: string;
    displayControl: string;
    sortOrder: number;
    groupName?: string;
    displayGroupControl?: string;
    formatAsDate?: boolean;
    editable?: boolean;
    options?: Array<{ label: string; value: string }>;
    getValue?: (
        ticket: ITicketDoc,
        lookups: { businessName: string; contactName: string; email: string; eqidData?: Record<string, unknown> }
    ) => unknown;
};

const TICKET_FIELD_DEFS: ITicketDetailField[] = [
    { ticketKey: 'ticketid', formName: 'Ticket', label: 'Ticket', displayControl: DisplayControlEnums.TextControl, sortOrder: 1, getValue: (t) => t.ticketid },
    { ticketKey: 'status', formName: 'Status', label: 'Status', displayControl: DisplayControlEnums.TextControl, sortOrder: 2, getValue: (t) => t.status },
    { ticketKey: 'tickettype', formName: 'TicketType', label: 'Ticket Type', displayControl: DisplayControlEnums.ComboBoxControl, sortOrder: 3, editable: true, options: TICKET_TYPE_OPTIONS, getValue: (t) => t.tickettype },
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
        getValue: (t, lookups) => lookups.eqidData?.EQID ?? lookups.eqidData?.eqid ?? t.eqid ?? (t as ITicketDoc & { EQID?: string }).EQID ?? '',
    },
    {
        ticketKey: 'mfg',
        formName: 'Manufacturer',
        label: 'Manufacturer',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 9,
        getValue: (t, lookups) => lookups.eqidData?.Manufacturer ?? t.mfg ?? '',
    },
    {
        formName: 'MfgProdLine',
        label: 'MfgProdLine',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 10,
        getValue: (t, lookups) => {
            const extra = t as ITicketDoc & { MfgProdLine?: string; mfgprodline?: string };
            return lookups.eqidData?.MfgProdLine ?? extra.MfgProdLine ?? extra.mfgprodline ?? '';
        },
    },
    {
        ticketKey: 'eqtype',
        formName: 'MfgEqtype',
        label: 'MfgEqtype',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 11,
        getValue: (t, lookups) => {
            const extra = t as ITicketDoc & { MfgEqtype?: string; mfgeqtype?: string };
            return lookups.eqidData?.MfgEqtype ?? lookups.eqidData?.MfgEQType ?? extra.MfgEqtype ?? extra.mfgeqtype ?? t.eqtype ?? '';
        },
    },
    {
        ticketKey: 'prodno',
        formName: 'MfgProdNo',
        label: 'Product No',
        displayControl: DisplayControlEnums.TextControl,
        sortOrder: 12,
        getValue: (t, lookups) => {
            const extra = t as ITicketDoc & { MfgProdNo?: string; mfgprodno?: string; ProdNo?: string; prodNo?: string };
            return lookups.eqidData?.MfgProdNo ?? extra.MfgProdNo ?? extra.mfgprodno ?? extra.ProdNo ?? extra.prodNo ?? t.prodno ?? '';
        },
    },
    { ticketKey: 'moreinfo', formName: 'MoreInfo', label: 'More Info', displayControl: DisplayControlEnums.TextareaControl, sortOrder: 13, editable: true, getValue: (t) => t.moreinfo },
    { ticketKey: 'daterequested', formName: 'RequestedOn', label: 'Date Requested', displayControl: DisplayControlEnums.TextControl, sortOrder: 14, formatAsDate: true, getValue: (t) => t.daterequested },
    { ticketKey: 'datereleased', formName: 'ReleasedOn', label: 'Date Released', displayControl: DisplayControlEnums.TextControl, sortOrder: 15, formatAsDate: true, getValue: (t) => t.datereleased },
    { ticketKey: 'lastupdated', formName: 'LastUpdated', label: 'Last Updated', displayControl: DisplayControlEnums.TextControl, sortOrder: 16, formatAsDate: true, getValue: (t) => t.lastupdated },
];

function toProfileValue(field: ITicketDetailField, value: unknown): string {
    if (field.formatAsDate) {
        return FnFormatTicketDate(value as Date | string);
    }
    return value == null ? '' : String(value);
}

function buildTicketControls(isReadOnly: boolean, hideEqidFields: boolean): IControl[] {
    return TICKET_FIELD_DEFS
        .filter((field) => !(hideEqidFields && REQUEST_SUPPORT_HIDDEN_FIELDS.has(field.formName)))
        .map((field) => {
            const isEditable = !isReadOnly && Boolean(field.editable);
            const displayControl = isEditable
                ? field.displayControl
                : field.displayControl === DisplayControlEnums.TextareaControl
                    ? DisplayControlEnums.TextareaControl
                    : DisplayControlEnums.TextControl;
            return {
                CanChange: isEditable ? 1 : 0,
                IsRequired: 0,
                GroupName: field.groupName ?? 'TicketDetails',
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
                DisplayGroupControl: field.displayGroupControl ?? 'Ticket Details',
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

const TicketDetailPane: React.FC<ITicketDetailPane> = ({ ticket, uniqueName, emptyMessage, isReadOnly, onSaveTicket }) => {
    console.log('ticket TicketDetailPane', ticket)
    const smDataContext = useSmDataContext();
    const rmsContext = useRmsContext();
    const cleanTicketStatus = String(ticket?.status ?? '')
        .trim()
        .toLowerCase()
        .replace(/[-_\s]+/g, '');
    const isTicketClosedOrCompleted =
        cleanTicketStatus === 'close' ||
        cleanTicketStatus === 'closed' ||
        cleanTicketStatus === 'completed';
    const effectiveReadOnly = isReadOnly ?? isTicketClosedOrCompleted;
    const hideEqidFields = isRequestSupportTicketType(ticket?.tickettype);
    const controls = useMemo(
        () => buildTicketControls(Boolean(effectiveReadOnly), hideEqidFields),
        [effectiveReadOnly, hideEqidFields]
    );
    const [fullEqidDetails, setFullEqidDetails] = useState<{
        eqid: string;
        data: Record<string, unknown>;
    } | null>(null);

    const matchingRmsEqid = useMemo(() => {
        const tid = String(ticket?.ticketid || '').trim().toLowerCase();
        if (!tid) return '';
        const match = (rmsContext?.eqid ?? []).find(
            (e: any) => String(e.ticketid || e.TicketId || '').trim().toLowerCase() === tid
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

    useEffect(() => {
        if (!ticketEqid) {
            setFullEqidDetails(null);
            return;
        }
        let isActive = true;
        const upperEqid = ticketEqid.toUpperCase();

        void getEQIDDetails(ticketEqid)
            .then((rows) => {
                if (!isActive) return;
                if (rows && rows.length > 0) {
                    const mapped = mapEqidDetailsRowsToFullRecord(rows, ticketEqid);
                    setFullEqidDetails({ eqid: upperEqid, data: mapped });
                } else {
                    setFullEqidDetails(null);
                }
            })
            .catch((err) => {
                console.error(`TicketDetailPane: RMS_spGetEQIDDetails failed for ${ticketEqid}:`, err);
            });

        return () => {
            isActive = false;
        };
    }, [ticket?.ticketid, ticketEqid, ticket?.lastupdated]);

    const lookups = useMemo(() => {
        if (!ticket) {
            return { businessName: '', contactName: '', email: '', eqidData: undefined };
        }
        const business = (smDataContext.datasets?.businesses || []).find((row) => row.bid === ticket.bid);
        const contact = (smDataContext.datasets?.contacts || []).find(
            (row) => row.bid === ticket.bid && row.cid === ticket.cid
        );
        const eqidData =
            fullEqidDetails && ticketEqid && fullEqidDetails.eqid === ticketEqid.toUpperCase()
                ? fullEqidDetails.data
                : undefined;
        return {
            businessName: business?.bname ?? ticket.bid ?? '',
            contactName: contact?.cname ?? ticket.cid ?? '',
            email: contact?.email ?? '',
            eqidData,
        };
    }, [ticket, ticketEqid, fullEqidDetails, smDataContext.datasets?.businesses, smDataContext.datasets?.contacts]);

    const profileString = useMemo(() => {
        if (!ticket) return '';
        const profile: Record<string, string> = {};
        TICKET_FIELD_DEFS.forEach((field) => {
            const rawVal = field.getValue ? field.getValue(ticket, lookups) : (field.ticketKey ? ticket[field.ticketKey] : '');
            profile[field.formName] = toProfileValue(field, rawVal);
        });
        return JSON.stringify([profile]);
    }, [ticket, lookups]);

    const persistTicketUpdates = async (targetTicketId: string, updates: Partial<ITicketDoc>) => {
        if (onSaveTicket) {
            await onSaveTicket(targetTicketId, updates);
        } else {
            const nowIso = new Date().toISOString();
            const payload = {
                ...updates,
                lastupdated: nowIso,
            };
            updateTicketInStore(targetTicketId, payload);
            if (smDataContext.datasets?.tickets) {
                const updatedList = smDataContext.datasets.tickets.map((t) =>
                    t.ticketid === targetTicketId ? { ...t, ...payload } : t
                );
                smDataContext.updateDataset?.('tickets', updatedList);
            }
        }
    };

    const handleSaveForm = async (profileDataJson: string, formId?: string) => {
        let parsed: Record<string, unknown> = {};
        try {
            const raw = JSON.parse(profileDataJson);
            parsed = Array.isArray(raw) && raw.length > 0 ? raw[0] : raw;
        } catch (e) {
            console.error('Failed to parse profile data', e);
        }

        const source =
            parsed.TableSections && typeof parsed.TableSections === 'object'
                ? ((Object.values(parsed.TableSections)[0] as Record<string, unknown>) ?? parsed)
                : parsed;

        const ticketId =
            ticket?.ticketid ||
            (source.Ticket as string) ||
            (source.ticketid as string) ||
            (parsed.Ticket as string) ||
            (parsed.ticketid as string) ||
            formId;
        if (!ticketId) return;

        const updates: Partial<ITicketDoc> = {};
        if (source.TicketType !== undefined) updates.tickettype = extractControlString(source.TicketType);
        else if (source.tickettype !== undefined) updates.tickettype = extractControlString(source.tickettype);

        if (source.MoreInfo !== undefined) updates.moreinfo = String(source.MoreInfo ?? '').trim();
        else if (source.moreinfo !== undefined) updates.moreinfo = String(source.moreinfo ?? '').trim();

        // Status is read-only and must always remain the exact same when updating ticket details
        if (ticket?.status) {
            updates.status = ticket.status;
        }

        if (source.Subscription !== undefined) updates.subscription = String(source.Subscription ?? '').trim();
        else if (source.subscription !== undefined) updates.subscription = String(source.subscription ?? '').trim();

        if (source.EQID !== undefined) updates.eqid = String(source.EQID ?? '').trim();
        else if (source.eqid !== undefined) updates.eqid = String(source.eqid ?? '').trim();

        if (source.Manufacturer !== undefined) updates.mfg = String(source.Manufacturer ?? '').trim();
        else if (source.mfg !== undefined) updates.mfg = String(source.mfg ?? '').trim();

        if (source.MfgProdLine !== undefined) {
            (updates as Record<string, unknown>).mfgprodline = String(source.MfgProdLine ?? '').trim();
        } else if (source.mfgprodline !== undefined) {
            (updates as Record<string, unknown>).mfgprodline = String(source.mfgprodline ?? '').trim();
        }

        if (source.MfgEqtype !== undefined) {
            const val = String(source.MfgEqtype ?? '').trim();
            updates.eqtype = val;
            (updates as Record<string, unknown>).mfgeqtype = val;
        } else if (source.mfgeqtype !== undefined) {
            const val = String(source.mfgeqtype ?? '').trim();
            updates.eqtype = val;
            (updates as Record<string, unknown>).mfgeqtype = val;
        }

        await persistTicketUpdates(ticketId, updates);
    };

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
    const prodNo = ticket.prodno && ticket.prodno.trim() ? ticket.prodno.trim() : '';

    const headerTitle = prodNo
        ? `${ticketId} — ${prodNo}`
        : ticketId;

    return (
        <div className="nz-wh-100 nz-ticket-detail-pane">
            <SettingsLibForm
                key={`${uniqueName}-${ticket.ticketid || 'ticket'}-${ticket.lastupdated || ticket.prodno || 'initial'}-${ticketEqid || 'noeqid'}-${effectiveReadOnly ? 'ro' : 'rw'}`}
                uniqueName={`${uniqueName}-form`}
                controls={controls}
                profileString={profileString}
                allowShowHeader={true}
                allowShowSectionHeader={true}
                headerText={headerTitle}
                isDisableForm={Boolean(effectiveReadOnly)}
                isAutoSave={false}
                id={formId}
                handleSaveForm={handleSaveForm}
            />
        </div>
    );
};

export { TicketDetailPane };
export type { ITicketDetailPane };
export default TicketDetailPane;
