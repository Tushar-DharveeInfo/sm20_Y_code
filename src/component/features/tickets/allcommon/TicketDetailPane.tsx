import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Label } from '../../../shared/basic/label/Label';
import { IControl } from '../../../shared/allinterface/settingsform/ISettingsLibForm';
import { SettingsLibForm } from '../../../shared/settingsform/settingslibform/SettingsLibForm';
import { EQIDEditForm } from '@n20a/libform';
import type { IEqidDoc, ITicketDoc } from '@n20a/libfsdb';
import { FnFormatTicketDate } from '../../../shared/allcommon/tree/FnFormatTicketDate';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import {
    getAllMfg,
    getMfgEQTypes,
    getMfgProdNo,
    getMfgProductLine,
    extractEqid,
    extractMfgAcronym,
    extractMfgName,
    extractProdLine,
    extractEqType,
} from '../../rms/reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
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
    const controls = useMemo(() => buildTicketControls(Boolean(isReadOnly)), [isReadOnly]);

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
                console.error('TicketDetailPane: RMS_spGetAllMfg failed:', err);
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
                console.error('TicketDetailPane: RMS_spGetMfgEQTypes failed:', err);
            });

        return () => {
            isActive = false;
        };
    }, []);

    const ensureProdLinesLoaded = useCallback(
        (mfgNameOrKey: string): string[] => {
            const raw = (mfgNameOrKey || '').trim();
            if (!raw) return [];
            const resolvedMfg = mfgNameByAcronym[raw.toUpperCase()] || raw;
            const cacheKey = resolvedMfg.toLowerCase();
            const cached = prodLinesByMfgRef.current[cacheKey];
            if (cached) return cached;

            if (!inFlightProdLinesRef.current.has(cacheKey)) {
                inFlightProdLinesRef.current.add(cacheKey);
                void getMfgProductLine(resolvedMfg)
                    .then((rows) => {
                        const list = Array.from(
                            new Set(
                                rows
                                    .map((r) => extractProdLine(r))
                                    .filter(Boolean)
                            )
                        ).sort((a, b) => a.localeCompare(b));
                        setProdLinesByMfg((prev) => ({ ...prev, [cacheKey]: list }));
                    })
                    .catch((err) => {
                        console.error(`TicketDetailPane: RMS_spGetMfgProductLine failed for ${resolvedMfg}:`, err);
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
            const resolvedMfg = mfgNameByAcronym[raw.toUpperCase()] || raw;
            const cacheKey = resolvedMfg.toLowerCase();
            const cached = allocatedEqidsByMfgRef.current[cacheKey];
            if (cached) return cached;

            if (!inFlightAllocatedEqidsRef.current.has(cacheKey)) {
                inFlightAllocatedEqidsRef.current.add(cacheKey);
                void getMfgProdNo(resolvedMfg, '', '')
                    .then((rows) => {
                        const list = Array.from(new Set(rows.map(extractEqid).filter(Boolean)))
                            .sort((a, b) => a.localeCompare(b));
                        setAllocatedEqidsByMfg((prev) => ({ ...prev, [cacheKey]: list }));
                    })
                    .catch((err) => {
                        console.error(`TicketDetailPane: RMS_spGetMfgProdNo failed for ${resolvedMfg}:`, err);
                        setAllocatedEqidsByMfg((prev) => ({ ...prev, [cacheKey]: [] }));
                    })
                    .finally(() => {
                        inFlightAllocatedEqidsRef.current.delete(cacheKey);
                    });
            }
            return [];
        },
        [mfgNameByAcronym]
    );

    useEffect(() => {
        if (ticket?.mfg) {
            ensureProdLinesLoaded(ticket.mfg);
            ensureAllocatedEqidsLoaded(ticket.mfg);
        }
    }, [ticket?.mfg, ensureProdLinesLoaded, ensureAllocatedEqidsLoaded]);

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
        const updates: Partial<ITicketDoc> = {
            mfg: String(source.Manufacturer ?? '').trim(),
            eqtype: String(source.Eqtype ?? source.MfgEqtype ?? '').trim(),
            prodno: String(source.MfgProdNo ?? '').trim(),
            eqid: String(source.EQID ?? '').trim(),
        };
        if (ticket.status) {
            updates.status = ticket.status;
        }
        await persistTicketUpdates(ticket.ticketid, updates);
    };

    const getAcronymCb = useCallback(() => mfgAcronyms, [mfgAcronyms]);
    const getMfgCb = useCallback(() => mfgNames, [mfgNames]);
    const getEQIDAllocatedCb = useCallback(
        (mfgkey: string) => ensureAllocatedEqidsLoaded(mfgkey),
        [ensureAllocatedEqidsLoaded]
    );
    const getEqTypeCb = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgEqTypeCb = useCallback(() => allEqTypes, [allEqTypes]);
    const getMfgProdLineCb = useCallback(
        (mfgkey: string) => ensureProdLinesLoaded(mfgkey),
        [ensureProdLinesLoaded]
    );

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
        const acronym = mfg ? (acronymByMfgName[mfg.toLowerCase()] ?? '') : '';
        return {
            EntID: ticket.ticketid || '',
            EQID: ticket.eqid ?? tExtra.EQID ?? '',
            Acronym: acronym,
            Manufacturer: mfg,
            MfgProdLine: tExtra.MfgProdLine ?? tExtra.mfgprodline ?? '',
            Eqtype: ticket.eqtype ?? '',
            MfgEqtype: tExtra.MfgEqtype ?? tExtra.mfgeqtype ?? '',
            MfgProdNo: ticket.prodno ?? '',
            MfgDesc: tExtra.MfgDesc ?? tExtra.mfgdesc ?? '',
        } as unknown as IEqidDoc;
    }, [ticket, acronymByMfgName]);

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
                <div className={`nz-ticket-eqid-basic-only${isReadOnly ? ' nz-ticket-eqid-readonly' : ''}`}>
                    <EQIDEditForm
                        key={`${uniqueName}-eqid-${ticket.ticketid || 'ticket'}-${ticket.lastupdated || 'initial'}`}
                        EQIDRecord={eqidRecord}
                        getAcronym={getAcronymCb}
                        getMfg={getMfgCb}
                        getEQIDAllocated={getEQIDAllocatedCb}
                        getEqType={getEqTypeCb}
                        getMfgProdLine={getMfgProdLineCb}
                        getMfgEqType={getMfgEqTypeCb}
                        SaveEQID={handleSaveEqidForm}
                    />
                </div>
            )}
        </div>
    );
};

export { TicketDetailPane };
export type { ITicketDetailPane };
export default TicketDetailPane;
