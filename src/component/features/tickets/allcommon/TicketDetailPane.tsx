import React, { useEffect, useMemo, useState } from 'react';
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
    formatAsDate?: boolean;
    editable?: boolean;
    getValue?: (
        ticket: ITicketDoc,
        lookups: { businessName: string; contactName: string; email: string }
    ) => unknown;
};

const TICKET_FIELD_DEFS: ITicketDetailField[] = [
    { ticketKey: 'ticketid', formName: 'Ticket', label: 'Ticket', displayControl: 'TextControl', sortOrder: 1, getValue: (t) => t.ticketid },
    { ticketKey: 'status', formName: 'Status', label: 'Status', displayControl: 'TextControl', sortOrder: 2, getValue: (t) => t.status },
    { ticketKey: 'tickettype', formName: 'TicketType', label: 'Ticket Type', displayControl: 'TextControl', sortOrder: 3, getValue: (t) => t.tickettype },
    { ticketKey: 'bid', formName: 'Business', label: 'Business', displayControl: 'TextControl', sortOrder: 4, getValue: (t, lookups) => lookups.businessName || t.bid },
    { ticketKey: 'cid', formName: 'Contact', label: 'Contact', displayControl: 'TextControl', sortOrder: 5, getValue: (t, lookups) => lookups.contactName || t.cid },
    { formName: 'Email', label: 'Email', displayControl: 'TextControl', sortOrder: 6, getValue: (_t, lookups) => lookups.email },
    { ticketKey: 'subscription', formName: 'Subscription', label: 'Subscription', displayControl: 'TextControl', sortOrder: 7, getValue: (t) => t.subscription },
    { ticketKey: 'moreinfo', formName: 'MoreInfo', label: 'More Info', displayControl: 'TextareaControl', sortOrder: 8, editable: true, getValue: (t) => t.moreinfo },
    { ticketKey: 'daterequested', formName: 'RequestedOn', label: 'Date Requested', displayControl: 'TextControl', sortOrder: 9, formatAsDate: true, getValue: (t) => t.daterequested },
    { ticketKey: 'datereleased', formName: 'ReleasedOn', label: 'Date Released', displayControl: 'TextControl', sortOrder: 10, formatAsDate: true, getValue: (t) => t.datereleased },
    { ticketKey: 'lastupdated', formName: 'LastUpdated', label: 'Last Updated', displayControl: 'TextControl', sortOrder: 11, formatAsDate: true, getValue: (t) => t.lastupdated },
];

function toProfileValue(field: ITicketDetailField, value: unknown): string {
    if (field.formatAsDate) {
        return FnFormatTicketDate(value as Date | string);
    }
    return value == null ? '' : String(value);
}

function buildTicketControls(isReadOnly: boolean): IControl[] {
    return TICKET_FIELD_DEFS.map((field) => {
        const isEditable = !isReadOnly && Boolean(field.editable);
        const displayControl = isEditable
            ? field.displayControl
            : field.displayControl === 'TextareaControl'
                ? 'TextareaControl'
                : 'TextControl';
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
        };
    });
}

const TicketDetailPane: React.FC<ITicketDetailPane> = ({ ticket, uniqueName, emptyMessage, isReadOnly = false, onSaveTicket }) => {
    console.log('ticket TicketDetailPane', ticket)
    const smDataContext = useSmDataContext();
    const statusBarContext = useStatusBarContext();
    const rmsContext = useRmsContext();
    const controls = useMemo(() => buildTicketControls(Boolean(isReadOnly)), [isReadOnly]);
    const [fullEqidDetails, setFullEqidDetails] = useState<{
        eqid: string;
        data: Record<string, unknown>;
    } | null>(null);
    const [eqidFormVersion, setEqidFormVersion] = useState<number>(0);
    const [loadedEqidKey, setLoadedEqidKey] = useState<string>('');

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

    const expectedEqidLoadKey = ticketEqid
        ? `${ticket?.ticketid || ''}__${ticketEqid.toUpperCase()}`
        : '';
    const isLoadingEqidDetails = Boolean(expectedEqidLoadKey) && loadedEqidKey !== expectedEqidLoadKey;

    useEffect(() => {
        if (!ticketEqid) {
            setFullEqidDetails(null);
            setLoadedEqidKey('');
            return;
        }
        let isActive = true;
        const upperEqid = ticketEqid.toUpperCase();
        const loadKey = `${ticket?.ticketid || ''}__${upperEqid}`;
        console.log('[TicketDetailPane] Calling RMS_spGetEQIDDetails for EQID:', ticketEqid);

        void getEQIDDetails(ticketEqid, true)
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
                console.error(`TicketDetailPane: RMS_spGetEQIDDetails failed for ${ticketEqid}:`, err);
            })
            .finally(() => {
                if (isActive) {
                    setLoadedEqidKey(loadKey);
                }
            });

        return () => {
            isActive = false;
        };
    }, [ticket?.ticketid, ticketEqid]);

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
        if (source.MoreInfo !== undefined) updates.moreinfo = String(source.MoreInfo ?? '').trim();
        else if (source.moreinfo !== undefined) updates.moreinfo = String(source.moreinfo ?? '').trim();

        // Status is read-only and must always remain the exact same when updating ticket details
        if (ticket?.status) {
            updates.status = ticket.status;
        }

        if (source.Subscription !== undefined) updates.subscription = String(source.Subscription ?? '').trim();
        else if (source.subscription !== undefined) updates.subscription = String(source.subscription ?? '').trim();

        await persistTicketUpdates(ticketId, updates);
    };

    const handleSaveEqidForm = async (updatedRecord: IEqidDoc) => {
        if (!ticket?.ticketid || isReadOnly) return;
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

            const refreshedRows = await getEQIDDetails(eqid, true);
            if (refreshedRows && refreshedRows.length > 0) {
                const mapped = mapEqidDetailsRowsToFullRecord(refreshedRows, eqid);
                setFullEqidDetails({ eqid: eqid.toUpperCase(), data: mapped });
                setEqidFormVersion((v) => v + 1);
            }

            if (smDataContext?.updateDataset && Array.isArray(smDataContext.datasets?.tickets)) {
                const updatedTickets = smDataContext.datasets.tickets.map((item) =>
                    item.ticketid === ticket.ticketid
                        ? {
                              ...item,
                              mfg: String(source.Manufacturer ?? item.mfg ?? '').trim(),
                              eqtype: String(source.Eqtype ?? source.MfgEqtype ?? item.eqtype ?? '').trim(),
                              prodno: String(source.MfgProdNo ?? item.prodno ?? '').trim(),
                              eqid,
                          }
                        : item
                );
                smDataContext.updateDataset('tickets', updatedTickets);
            }
        } catch (err) {
            console.error('TicketDetailPane: RMS_spAddUpdateEQID failed:', err);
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
    const prodNo = ticket.prodno && ticket.prodno.trim() ? ticket.prodno.trim() : '';

    const headerTitle = prodNo
        ? `${ticketId} — ${prodNo}`
        : ticketId;

    return (
        <div className="nz-wh-100" style={{ overflow: 'auto' }}>
            <SettingsLibForm
                key={`${uniqueName}-${ticket.ticketid || 'ticket'}-${ticket.lastupdated || ticket.prodno || 'initial'}-${isReadOnly ? 'ro' : 'rw'}`}
                uniqueName={`${uniqueName}-form`}
                controls={controls}
                profileString={profileString}
                allowShowHeader={true}
                allowShowSectionHeader={true}
                headerText={headerTitle}
                isDisableForm={Boolean(isReadOnly)}
                isAutoSave={false}
                id={formId}
                handleSaveForm={handleSaveForm}
            />
            {eqidRecord && (
                isLoadingEqidDetails ? (
                    <div style={{ padding: '12px' }}>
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
    );
};

export { TicketDetailPane };
export type { ITicketDetailPane };
export default TicketDetailPane;
