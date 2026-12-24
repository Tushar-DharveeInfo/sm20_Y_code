import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { TicketCardList } from './TicketCardList';
import { TicketNotesList } from './TicketNotesList';
import { TicketDetailPane } from '../allcommon/TicketDetailPane';
import { TicketAndEqidForm } from '../allcommon/ticketAndEqidForm';
import type { ITicketDoc, IContactDoc, ITicketNoteDoc, IEqidDoc } from '@n20a/libfsdb';
import { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import { ILibraryTicketMode, filterTicketsByLibraryMode } from '../../appqa/allcommon/FnBuildTicketTree';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { useSelectedNodeContext } from '../../../shared/context/hooks/SelectedNodeHooks';
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks';
import { useCommonVariableContext } from '../../../shared/context/hooks/CommonVariableHooks';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { FnHideShowSaveIconForForm } from '../../../shared/allcommon/basic/FnHideShowSaveIconForForm';
import { TicketsEnums, RmsEnums } from '../../../constants/Feature';
import { useBusinessTickets, useFirestore, useTicketNotes, type IFirestoreQueryFilter } from '@n20a/libfsdb';
import {
    loadFullTickets,
    getFullTicketsCached,
    setFullTicketsCache,
    updateTicketStatusInStore,
    updateTicketInStore,
    addTicketToStore,
    removeTicketFromStore,
    generateClonedTicketId,
    isTicketDeleted,
} from '../allcommon/TicketsDataStore';
import { loadAllContacts, mergeContactsIntoDataset } from '../../../shared/allcommon/dataset/ContactsDataStore';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import {
    filterTicketsByFeature,
    normalizeBidKey,
} from '../allcommon/FnFilterTicketTree';
import { isTicketInProcess, isTicketClosed, isTicketCompleted, hasTicketEqid } from '../../rms/allcommon/FnFilterRmsEqidTree';
import { isTicketInProgressOrPending } from '../../rms/eqidbymfg/EqidByMfgTree';
import { RmsEqidDevicePane } from '../../rms/allcommon/RmsEqidDevicePane';
import { formatActivityActor } from '../../../shared/allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../shared/allcommon/basic/ActivityLogMessages';
import './TicketCardsPane.css';

interface ITicketCardsPaneProps {
    uniqueName?: string;
    featureId?: string;
    libraryMode?: ILibraryTicketMode;
    selectedNode?: ITreeNode;
    treeData?: ITreeNode[];
    headerText?: string;
    onSkuClick?: (sku: string, ticket: ITicketDoc) => void;
}

type IEqidWithLegacy = IEqidDoc & { EQID?: string; TicketId?: string; id?: string };
type ITicketNoteWithLegacy = ITicketNoteDoc & { notes?: string };

const DEFAULT_PURCHASED_SKUS = ['netzoom', 'visiostencils', 'ssi', 'amc'];

const inFlightTicketNotesQueries = new Map<string, Promise<unknown>>();
const loadedTicketNotesKeys = new Set<string>();
const inFlightBusinessTicketsQueries = new Map<string, Promise<unknown>>();
const loadedBusinessTicketsKeys = new Set<string>();

function formatTimestampOrDate(value: unknown): string {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object' && value !== null && 'seconds' in value) {
        const sec = (value as { seconds: number }).seconds;
        return new Date(sec * 1000).toISOString();
    }
    if (value instanceof Date) {
        return value.toISOString();
    }
    return String(value);
}

function FnMapToTicketDoc(record: Record<string, unknown>, fallbackBid: string): ITicketDoc {
    const isDel = record.isdeleted ?? record.isDeleted ?? record.deleted ?? record.isDelete ?? record.isdelete ?? (record as any).is_deleted;
    return {
        bid: String(record.bid || fallbackBid || ''),
        cid: String(record.cid || record.contactid || ''),
        monitorupdated: formatTimestampOrDate(record.monitorupdated),
        monitor: Boolean(record.monitor),
        ticketid: String(record.ticketid || record.id || ''),
        tickettype: String(record.tickettype || ''),
        subscription: String(record.subscription || ''),
        mfg: String(record.mfg || ''),
        eqtype: String(record.eqtype || ''),
        prodno: String(record.prodno || ''),
        moreinfo: String(record.moreinfo || ''),
        status: String(record.status || (record as any).Status || ''),
        daterequested: formatTimestampOrDate(record.daterequested),
        datereleased: formatTimestampOrDate(record.datereleased),
        lastupdated: formatTimestampOrDate(record.lastupdated),
        eqid: record.eqid ? String(record.eqid) : ((record as any).EQID ? String((record as any).EQID) : undefined),
        isdeleted: isDel === true || isDel === 1 || isDel === '1' || isDel === 'true',
    } as unknown as ITicketDoc;
}

function FnMapToTicketNoteDoc(
    record: Record<string, unknown>,
    fallbackBid: string,
    fallbackTicketId: string
): ITicketNoteDoc {
    return {
        bid: String(record.bid || fallbackBid || ''),
        cid: String(record.cid || record.contactid || ''),
        ticketid: String(record.ticketid || fallbackTicketId || ''),
        monitorupdated: formatTimestampOrDate(record.monitorupdated),
        monitor: Boolean(record.monitor),
        notes: String(record.notes || record.text || record.note || ''),
        filename: record.filename ? String(record.filename) : undefined,
        datecreated: formatTimestampOrDate(
            record.datecreated || record.createdat || record.createdAt || new Date().toISOString()
        ),
        eqid: record.eqid ? String(record.eqid) : ((record as { EQID?: unknown }).EQID ? String((record as { EQID?: unknown }).EQID) : undefined),
    } as unknown as ITicketNoteDoc;
}

/** Sort tickets newest → oldest by daterequested (Z-A). */
function sortTicketsNewestFirst(tickets: ITicketDoc[]): ITicketDoc[] {
    return [...tickets].sort((a, b) => {
        const ta = a.daterequested ? new Date(a.daterequested).getTime() : 0;
        const tb = b.daterequested ? new Date(b.daterequested).getTime() : 0;
        return tb - ta; // descending (newest first)
    });
}

function resolveScopeFromNode(
    node?: ITreeNode,
    selection?: { bid?: string; cid?: string }
): { nodeType: 'Root' | 'Mfg' | 'Business' | 'Contact'; bid?: string; cid?: string; mfgName?: string } {
    const cidFromSel = selection?.cid ? String(selection.cid).trim() : '';
    const bidFromSel = selection?.bid ? String(selection.bid).trim() : '';

    if (cidFromSel) {
        return { nodeType: 'Contact', bid: bidFromSel || undefined, cid: cidFromSel };
    }
    if (bidFromSel) {
        return { nodeType: 'Business', bid: bidFromSel };
    }

    if (!node || !node.NodeType || node.NodeType === 'Root') {
        return { nodeType: 'Root' };
    }

    const type = String(node.NodeType).toLowerCase();
    const mfgName = String(
        (node as any).mfgName ?? (node as any).Manufacturer ?? (node as any).mfg ?? (type === 'mfg' || type === 'manufacturer' ? node.Name : '') ?? ''
    ).trim();

    if (type === 'mfg' || type === 'manufacturer') {
        return mfgName ? { nodeType: 'Mfg', mfgName } : { nodeType: 'Root' };
    }

    if (type === 'contact') {
        const cid = String(node.cid ?? node.NodeEntID ?? node.key ?? '').trim();
        const bid = String(node.bid ?? node.parentEntID ?? '').trim();
        return { nodeType: 'Contact', bid: bid || undefined, cid: cid || undefined };
    }

    if (type === 'business' || type === 'ticket' || type === 'eqid') {
        const bid = String(node.bid ?? (type === 'business' ? (node.NodeEntID ?? node.key) : '') ?? '').trim();
        if (bid) {
            return { nodeType: 'Business', bid, ...(mfgName ? { mfgName } : {}) };
        }
        return mfgName ? { nodeType: 'Mfg', mfgName } : { nodeType: 'Root' };
    }

    return { nodeType: 'Root' };
}

const TicketCardsPane: React.FC<ITicketCardsPaneProps> = (props) => {
    const {
        uniqueName = 'ticket-cards-pane',
        featureId,
        libraryMode: propMode,
        selectedNode,
        onSkuClick,
    } = props;

    const smDataContext = useSmDataContext();
    const selectedNodeContext = useSelectedNodeContext();
    const mainAppContext = useMainAppContext();
    const rmsContext = useRmsContext();
    const commonVariableContext = useCommonVariableContext();
    const statusBarContext = useStatusBarContext();
    const firestore = useFirestore();

    const isRmsEqidByMfg =
        featureId === RmsEnums.EQIDByMfg;
    const isRmsEqid =
        featureId === RmsEnums.EQIDByTicket ||
        isRmsEqidByMfg;

    // Determine library mode: 'Open' vs 'InProgress'
    const effectiveMode: ILibraryTicketMode = useMemo(() => {
        if (propMode === 'InProgress') return 'InProgress';
        if (propMode === 'Open') return 'Open';
        if (featureId === TicketsEnums.ApprovedTickets || isRmsEqid) return 'InProgress';
        return 'Open';
    }, [propMode, featureId, isRmsEqid]);

    // Determine active tree node
    const candidateNodes = [
        selectedNode,
        smDataContext.selectedNode,
        selectedNodeContext?.selectedNode,
        selectedNodeContext?.selectedNodeExplorer,
        (selectedNodeContext?.selectedNodeExplorer as any)?.node,
    ];
    const isTicketNode = (node?: ITreeNode | null) =>
        Boolean(
            node && (
                String(node.NodeType || '').toLowerCase() === 'ticket' ||
                String(node.treetype || '').toLowerCase() === 'ticket' ||
                Boolean((node as any).ticketid)
            )
        );
    const activeNode = isRmsEqidByMfg
        ? (selectedNode ?? ({ NodeType: 'Root', key: 'root-manufacturers' } as ITreeNode))
        : (candidateNodes.find((n) => n && !isTicketNode(n)) ??
            selectedNode ??
            ({ NodeType: 'Root', key: 'root' } as ITreeNode));

    const activeNodeKey = activeNode?.key ?? activeNode?.NodeEntID ?? '';
    const activeNodeType = activeNode?.NodeType ?? '';
    const activeNodeMfg = (activeNode as any)?.mfgName ?? (activeNode as any)?.mfg ?? '';
    const selBid = isRmsEqidByMfg ? '' : (smDataContext.selection?.bid ?? '');
    const selCid = isRmsEqidByMfg ? '' : (smDataContext.selection?.cid ?? '');

    // Resolve scope
    const scope = useMemo(() => {
        return resolveScopeFromNode(activeNode, isRmsEqidByMfg ? undefined : smDataContext.selection);
    }, [activeNodeKey, activeNodeType, activeNodeMfg, isRmsEqidByMfg, selBid, selCid]);

    const effectiveBid = useMemo(() => {
        return scope.bid ? String(scope.bid).trim() : '';
    }, [scope.bid]);

    const isApprovedTickets =
        featureId === TicketsEnums.ApprovedTickets ||
        isRmsEqid ||
        propMode === 'InProgress' ||
        effectiveMode === 'InProgress';

    const isRequestsReceived =
        !isApprovedTickets &&
        (featureId === TicketsEnums.RequestsReceived ||
            propMode === 'Open' ||
            effectiveMode === 'Open');

    // Step 1: Re-fetch all tickets from API whenever the user selects the feature
    useEffect(() => {
        let isActive = true;
        void loadFullTickets(firestore, true, smDataContext.datasets?.businesses).then((loaded) => {
            if (!isActive) return;
            if (loaded) {
                smDataContext.updateDataset?.('tickets', loaded);
                setTicketStoreVersion((v) => v + 1);
            }
        });
        return () => {
            isActive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [firestore, featureId]);

    // Step 1b: Ensure EQID / contacts data is loaded when needed
    useEffect(() => {
        if (isRmsEqid && (!rmsContext?.eqid || rmsContext.eqid.length === 0) && rmsContext?.loadEqid) {
            void rmsContext.loadEqid();
        }
        if (!effectiveBid) {
            const fallbackBids = (smDataContext.datasets?.businesses ?? [])
                .map((b: any) => String(b.bid || b.EntID || b.id || '').trim())
                .filter(Boolean);
            void loadAllContacts(firestore, false, fallbackBids).then((fetchedContacts) => {
                if (fetchedContacts && fetchedContacts.length > 0 && smDataContext.setDatasets) {
                    smDataContext.setDatasets((prev) => {
                        const existing = prev.contacts ?? [];
                        const merged = mergeContactsIntoDataset(existing, fetchedContacts);
                        if (merged.length === existing.length) return prev;
                        return { ...prev, contacts: merged };
                    });
                }
            });
        }
    }, [firestore, featureId, isRmsEqid, isRmsEqidByMfg, rmsContext, smDataContext.datasets?.businesses, smDataContext.setDatasets, effectiveBid]);

    const ticketQueryFilters = useMemo<IFirestoreQueryFilter[] | undefined>(() => {
        if (isRmsEqidByMfg || isRmsEqid) {
            return undefined;
        }
        if (isApprovedTickets) {
            return [{ field: 'status', op: '==', value: 'InProgress' }];
        }
        if (isRequestsReceived) {
            return [{ field: 'status', op: '==', value: 'Open' }];
        }
        return undefined;
    }, [isRmsEqidByMfg, isRmsEqid, isApprovedTickets, isRequestsReceived]);

    const ticketFetchByFilter = useMemo(() => {
        if (!ticketQueryFilters || ticketQueryFilters.length === 0) return undefined;
        return {
            featurecmd: 'tickets',
            fileterjson: JSON.stringify(ticketQueryFilters),
        };
    }, [ticketQueryFilters]);

    // Use useBusinessTickets hook to load tickets for the selected business
    const {
        tickets: apiTickets,
        getTickets,
        deleteTicket,
    } = useBusinessTickets(effectiveBid);

    useEffect(() => {
        if (effectiveBid) {
            const ticketsKey = `${effectiveBid}__${JSON.stringify(ticketQueryFilters ?? [])}`;
            if (loadedBusinessTicketsKeys.has(ticketsKey) || inFlightBusinessTicketsQueries.has(ticketsKey)) {
                return;
            }
            const reqPromise = Promise.resolve(getTickets(ticketQueryFilters, ticketFetchByFilter))
                .then((res) => {
                    loadedBusinessTicketsKeys.add(ticketsKey);
                    return res;
                })
                .finally(() => {
                    inFlightBusinessTicketsQueries.delete(ticketsKey);
                });
            inFlightBusinessTicketsQueries.set(ticketsKey, reqPromise);
        }
    }, [effectiveBid, getTickets, ticketQueryFilters, ticketFetchByFilter]);

    const mappedApiTickets = useMemo<ITicketDoc[] | null>(() => {
        if (!effectiveBid || !Array.isArray(apiTickets)) {
            return null;
        }
        return apiTickets.map((r) => FnMapToTicketDoc(r as unknown as Record<string, unknown>, effectiveBid));
    }, [effectiveBid, apiTickets]);

    useEffect(() => {
        if (effectiveBid && Array.isArray(apiTickets) && apiTickets.length > 0) {
            const mapped = apiTickets.map((r) => FnMapToTicketDoc(r as unknown as Record<string, unknown>, effectiveBid)).filter((t) => !isTicketDeleted(t));
            const currentCached = getFullTicketsCached();
            if (ticketQueryFilters && ticketQueryFilters.length > 0) {
                const mappedById = new Map<string, ITicketDoc>();
                for (const t of mapped) {
                    const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
                    if (tid) mappedById.set(tid, t);
                }
                const merged = currentCached.map((t) => {
                    const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
                    if (tid && mappedById.has(tid)) {
                        const updated = mappedById.get(tid)!;
                        mappedById.delete(tid);
                        return updated;
                    }
                    return t;
                });
                setFullTicketsCache([...merged, ...Array.from(mappedById.values())]);
            } else {
                const cleanBid = effectiveBid.trim().toLowerCase();
                const normBid = normalizeBidKey(cleanBid);
                const otherTickets = currentCached.filter((t) => {
                    const tBid = String(t.bid || '').trim().toLowerCase();
                    const tNormBid = normalizeBidKey(tBid);
                    return tBid !== cleanBid && tNormBid !== normBid;
                });
                setFullTicketsCache([...otherTickets, ...mapped]);
            }
            setTicketStoreVersion((v) => v + 1);
        }
    }, [effectiveBid, apiTickets, ticketQueryFilters]);

    // Purchased SKUs from IMainApp
    const purchasedSkus = useMemo(() => {
        const fromContext =
            mainAppContext?.purchasedSkus ??
            mainAppContext?.getPurchasedSkus?.() ??
            mainAppContext?.authSession?.purchasedSkus;

        if (Array.isArray(fromContext) && fromContext.length > 0) {
            return fromContext;
        }
        return DEFAULT_PURCHASED_SKUS;
    }, [mainAppContext]);

    // Store version counter to trigger rawTickets recomputation on ticket updates
    const [ticketStoreVersion, setTicketStoreVersion] = useState(0);
    const [deletedTicketIds, setDeletedTicketIds] = useState<Set<string>>(new Set());

    useEffect(() => {
        if (!commonVariableContext.reloadTreeFor) return;
        setTicketStoreVersion((v) => v + 1);
    }, [commonVariableContext.reloadTreeFor]);

    // Sourced tickets: uses full tickets cache (or scoped by business if selected)
    const rawTickets: ITicketDoc[] = useMemo(() => {
        const isNotDeleted = (t: ITicketDoc) => {
            const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
            if (deletedTicketIds.has(tid)) return false;
            return !isTicketDeleted(t);
        };

        let baseTickets: ITicketDoc[] = [];
        const cachedAll = getFullTicketsCached();
        if (effectiveBid && (!ticketQueryFilters || ticketQueryFilters.length === 0) && mappedApiTickets && mappedApiTickets.length > 0) {
            const cachedById = new Map<string, ITicketDoc>();
            for (const t of cachedAll) {
                const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
                if (tid) cachedById.set(tid, t);
            }
            const mergedApiTickets = mappedApiTickets.map((apiTicket) => {
                const tid = String(apiTicket.ticketid || (apiTicket as any).id || '').trim().toLowerCase();
                const cachedTicket = tid ? cachedById.get(tid) : undefined;
                if (!cachedTicket) return apiTicket;
                const apiUpdated = Date.parse(String(apiTicket.lastupdated || '')) || 0;
                const cachedUpdated = Date.parse(String(cachedTicket.lastupdated || '')) || 0;
                return cachedUpdated >= apiUpdated ? cachedTicket : apiTicket;
            });
            const apiIds = new Set(
                mappedApiTickets.map((t) => String(t.ticketid || (t as any).id || '').trim().toLowerCase()).filter(Boolean)
            );
            const cleanBid = effectiveBid.trim().toLowerCase();
            const normBid = normalizeBidKey(cleanBid);
            const extraCached = cachedAll.filter((t) => {
                const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
                if (!tid || apiIds.has(tid)) return false;
                const tBid = String(t.bid || '').trim().toLowerCase();
                return tBid === cleanBid || normalizeBidKey(tBid) === normBid;
            });
            baseTickets = [...extraCached, ...mergedApiTickets].filter(isNotDeleted);
        } else if (cachedAll.length > 0) {
            baseTickets = cachedAll.filter(isNotDeleted);
        } else if (effectiveBid && mappedApiTickets && mappedApiTickets.length > 0) {
            baseTickets = mappedApiTickets.filter(isNotDeleted);
        }

        if (effectiveBid) {
            const cleanBid = effectiveBid.trim().toLowerCase();
            const normBid = normalizeBidKey(cleanBid);
            return baseTickets.filter((t) => {
                const tBid = String(t.bid || '').trim().toLowerCase();
                const tNormBid = normalizeBidKey(tBid);
                return tBid === cleanBid || tNormBid === normBid;
            });
        }
        return baseTickets;
    }, [effectiveBid, ticketStoreVersion, mappedApiTickets, deletedTicketIds, ticketQueryFilters]);

    // Sourced contacts
    const contacts: IContactDoc[] = useMemo(() => {
        const ctxContacts = smDataContext.datasets?.contacts;
        if (ctxContacts && ctxContacts.length > 0) {
            return ctxContacts;
        }
        return [];
    }, [smDataContext.datasets?.contacts]);

    // Filter tickets by active feature (Requests Received = Open/Received; Approved Tickets = InProgress/Closed/etc.; RMS EQID = EQID match + In Process)
    const modeFilteredTickets = useMemo(() => {
        if (isRmsEqidByMfg) {
            return rawTickets.filter((t) => {
                const status = t.status || (t as any).Status;
                if (!hasTicketEqid(t)) return false;
                const hasMfg = Boolean(String(t.mfg || (t as any).Mfg || (t as any).Manufacturer || '').trim());
                if (!hasMfg) return false;
                return isTicketInProgressOrPending(status);
            });
        }
        if (isRmsEqid) {
            return rawTickets.filter((t) => {
                const status = t.status || (t as any).Status;
                if (!hasTicketEqid(t)) return false;
                return isTicketInProcess(status);
            });
        }
        if (featureId) {
            return filterTicketsByFeature(rawTickets, featureId);
        }
        return filterTicketsByLibraryMode(rawTickets, effectiveMode);
    }, [isRmsEqid, isRmsEqidByMfg, rmsContext?.eqid, rawTickets, featureId, effectiveMode]);

    // Scope tickets by selected node:
    // Root -> all businesses
    // Mfg -> selected manufacturer across businesses
    // Business -> selected business (optionally scoped by mfgName)
    // Contact -> selected contact of selected business
    const scopedTickets = useMemo(() => {
        const isNotDeleted = (t: ITicketDoc) => {
            const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
            if (deletedTicketIds.has(tid)) return false;
            return !isTicketDeleted(t);
        };
        const nonDeletedModeTickets = modeFilteredTickets.filter(isNotDeleted);

        if (scope.nodeType === 'Contact') {
            const cleanBid = (scope.bid || '').trim().toLowerCase();
            const normBid = normalizeBidKey(cleanBid);
            const cleanCid = (scope.cid || '').trim().toLowerCase();
            return nonDeletedModeTickets.filter((t) => {
                const tBid = (t.bid || '').trim().toLowerCase();
                const tNormBid = normalizeBidKey(tBid);
                const tCid = (t.cid || '').trim().toLowerCase();
                const bOk = cleanBid ? tBid === cleanBid || tNormBid === normBid : true;
                const cOk = cleanCid ? tCid === cleanCid : true;
                return bOk && cOk;
            });
        }
        if (scope.nodeType === 'Mfg' && scope.mfgName) {
            const cleanMfg = scope.mfgName.trim().toLowerCase();
            return nonDeletedModeTickets.filter((t) => {
                const tMfg = String(t.mfg || (t as any).Mfg || (t as any).Manufacturer || '').trim().toLowerCase();
                return tMfg === cleanMfg;
            });
        }
        if (scope.nodeType === 'Business' && scope.bid) {
            const cleanBid = (scope.bid || '').trim().toLowerCase();
            const normBid = normalizeBidKey(cleanBid);
            const cleanMfg = (scope.mfgName || '').trim().toLowerCase();
            return nonDeletedModeTickets.filter((t) => {
                const tBid = (t.bid || '').trim().toLowerCase();
                const tNormBid = normalizeBidKey(tBid);
                const bOk = tBid === cleanBid || tNormBid === normBid;
                if (!bOk) return false;
                if (cleanMfg) {
                    const tMfg = String(t.mfg || (t as any).Mfg || (t as any).Manufacturer || '').trim().toLowerCase();
                    return tMfg === cleanMfg;
                }
                return true;
            });
        }
        // Root: all tickets across all businesses
        return nonDeletedModeTickets;
    }, [modeFilteredTickets, scope.nodeType, scope.bid, scope.cid, scope.mfgName, deletedTicketIds]);

    const sortedScopedTickets = useMemo(() => {
        const isNotDeleted = (t: ITicketDoc) => {
            const tid = String(t.ticketid || (t as any).id || '').trim().toLowerCase();
            if (deletedTicketIds.has(tid)) return false;
            return !isTicketDeleted(t);
        };
        return sortTicketsNewestFirst(scopedTickets.filter(isNotDeleted));
    }, [scopedTickets, deletedTicketIds]);

    console.log('sortedScopedTickets', sortedScopedTickets)
    // Selected ticket state
    const [selectedTicket, setSelectedTicket] = useState<ITicketDoc | null>(() => {
        const fromCtx =
            (selectedNodeContext?.selectedTicketCard as any) ||
            (rmsContext?.selectedTicketCard as any);
        if (fromCtx?.ticketid) {
            return fromCtx as ITicketDoc;
        }
        return null;
    });

    // Active overlay tab for right-side pane: 'Notes' or 'Ticket Details'
    const [activeOverlayTab, setActiveOverlayTab] = useState<'Ticket Details' | 'Notes'>('Ticket Details');

    // Split ticket confirmation dialog state
    const [splitDialog, setSplitDialog] = useState<{
        isOpen: boolean;
        dialogTitle: string;
        message: string;
        showOkButton?: boolean;
        targetTicket?: ITicketDoc;
    }>({
        isOpen: false,
        dialogTitle: 'Confirm Split Ticket',
        message: '',
        showOkButton: false,
    });

    // Delete ticket confirmation dialog state
    const [deleteDialog, setDeleteDialog] = useState<{
        isOpen: boolean;
        dialogTitle: string;
        message: string;
        showOkButton?: boolean;
        targetTicket?: ITicketDoc;
    }>({
        isOpen: false,
        dialogTitle: 'Confirm Delete Ticket',
        message: '',
        showOkButton: false,
    });

    // Status change (Approve / Reopen) confirmation dialog state
    const [statusConfirmDialog, setStatusConfirmDialog] = useState<{
        isOpen: boolean;
        dialogTitle: string;
        message: string;
        showOkButton?: boolean;
        targetTicket?: ITicketDoc;
        newStatus?: string;
    }>({
        isOpen: false,
        dialogTitle: 'Confirm',
        message: '',
        showOkButton: false,
    });

    // Save ticket feedback dialog state
    const [saveFeedbackDialog, setSaveFeedbackDialog] = useState<{
        isOpen: boolean;
        dialogTitle: string;
        message: string;
    }>({
        isOpen: false,
        dialogTitle: '',
        message: '',
    });

    const prevNodeKeyRef = useRef<string>('');
    const currentNodeKey = String(
        activeNode?.key ?? activeNode?.NodeEntID ?? scope.bid ?? ''
    );

    // Auto-select first ticket by default when tickets change or when active node changes
    useEffect(() => {
        const nodeChanged = prevNodeKeyRef.current !== currentNodeKey;
        if (nodeChanged) {
            prevNodeKeyRef.current = currentNodeKey;
        }

        const activeTicketIdFromNode =
            isRmsEqid &&
                (activeNode?.NodeType === 'Ticket' ||
                    activeNode?.nodeType === 'Ticket' ||
                    activeNode?.NodeType === 'EQID' ||
                    activeNode?.nodeType === 'eqid')
                ? String((activeNode as any)?.ticketid || '').trim().toLowerCase()
                : '';

        setSelectedTicket((prev) => {
            if (sortedScopedTickets.length === 0) return null;

            if (activeTicketIdFromNode) {
                const matchedFromTree = sortedScopedTickets.find(
                    (t) => String(t.ticketid || (t as any).id || '').trim().toLowerCase() === activeTicketIdFromNode
                );
                if (matchedFromTree) {
                    return matchedFromTree;
                }
            }

            const existingSelection =
                prev ??
                (selectedNodeContextRef.current?.selectedTicketCard as any) ??
                (rmsContextRef.current?.selectedTicketCard as any);

            // Keep current selection if still present in sortedScopedTickets and matches current scope
            const updatedFromList = existingSelection
                ? sortedScopedTickets.find((t) => t.ticketid === existingSelection.ticketid)
                : undefined;
            if (existingSelection && updatedFromList) {
                if (!nodeChanged) {
                    return updatedFromList;
                }
                const matchesScope =
                    (!scope.bid || updatedFromList.bid === scope.bid) &&
                    (!scope.cid || updatedFromList.cid === scope.cid) &&
                    (!scope.mfgName || String(updatedFromList.mfg || '').trim().toLowerCase() === scope.mfgName.trim().toLowerCase());
                if (matchesScope) {
                    return updatedFromList;
                }
            }

            // Always select first ticket when the selected tree node changes to a different scope
            if (nodeChanged) {
                return sortedScopedTickets[0];
            }
            // Keep current selection if still present in the list
            if (existingSelection && sortedScopedTickets.some((t) => t.ticketid === existingSelection.ticketid)) {
                return existingSelection;
            }
            // By default, select 1st ticket
            return sortedScopedTickets[0];
        });
    }, [sortedScopedTickets, currentNodeKey, scope.bid, scope.cid, scope.mfgName]);

    // Synchronize selected ticket with selectedNodeContext and rmsContext so sidebar tabs display the selected EQID
    const prevSyncedTicketIdRef = useRef<string | null>(null);
    const selectedNodeContextRef = useRef(selectedNodeContext);
    selectedNodeContextRef.current = selectedNodeContext;
    const rmsContextRef = useRef(rmsContext);
    rmsContextRef.current = rmsContext;
    const isRmsEqidRef = useRef(isRmsEqid);
    isRmsEqidRef.current = isRmsEqid;

    useEffect(() => {
        if (!isRmsEqid) {
            if (prevSyncedTicketIdRef.current !== null) {
                prevSyncedTicketIdRef.current = null;
                selectedNodeContextRef.current?.setSelectedTicketCard?.(null);
                rmsContextRef.current?.setSelectedTicketCard?.(null);
            }
            return;
        }

        const matchingEqidRecord = (rmsContext?.eqid ?? []).find(
            (e: any) =>
                (e.ticketid && String(e.ticketid).trim().toLowerCase() === String(selectedTicket?.ticketid || '').trim().toLowerCase()) ||
                (e.id && String(e.id).trim().toLowerCase() === String((selectedTicket as any)?.eqid || (selectedTicket as any)?.EQID || '').trim().toLowerCase())
        );
        const resolvedEqid =
            (selectedTicket as any)?.eqid ||
            (selectedTicket as any)?.EQID ||
            (selectedTicket as any)?.eqId ||
            (matchingEqidRecord as IEqidWithLegacy | undefined)?.EQID ||
            '';

        const syncKey = selectedTicket ? `${selectedTicket.ticketid}__${resolvedEqid}` : null;
        if (prevSyncedTicketIdRef.current === syncKey) {
            return;
        }
        prevSyncedTicketIdRef.current = syncKey;

        if (selectedTicket) {
            const isSelectedEqidNode =
                activeNode?.NodeType === 'EQID' ||
                activeNode?.nodeType === 'eqid' ||
                activeNode?.treetype === 'EQID';
            const nodeEqid = isSelectedEqidNode
                ? String((activeNode as any)?.eqid || (activeNode as any)?.EQID || '').trim()
                : '';
            const effectiveEqid = nodeEqid || resolvedEqid;
            const eqidRecordFromNode = isSelectedEqidNode ? (activeNode as any)?.eqidRecord : undefined;
            const ticketNode = {
                ...selectedTicket,
                ...(eqidRecordFromNode ? { eqidRecord: eqidRecordFromNode } : {}),
                key: isSelectedEqidNode && activeNode?.key ? String(activeNode.key) : `ticket-${selectedTicket.ticketid}`,
                NodeEntID: isSelectedEqidNode && effectiveEqid ? effectiveEqid : selectedTicket.ticketid,
                Name: `${selectedTicket.mfg || 'Device'} ${selectedTicket.prodno || selectedTicket.ticketid}`,
                Label: `${selectedTicket.mfg || 'Device'} ${selectedTicket.prodno || selectedTicket.ticketid}`,
                NodeType: isSelectedEqidNode ? 'EQID' : 'Ticket',
                treetype: isSelectedEqidNode ? 'EQID' : 'Ticket',
                ticketid: selectedTicket.ticketid,
                ...(effectiveEqid ? { eqid: effectiveEqid, EQID: effectiveEqid } : {}),
            } as unknown as ITreeNode;
            selectedNodeContextRef.current?.setSelectedTicketCard?.(ticketNode);
            rmsContextRef.current?.setSelectedTicketCard?.(ticketNode);
        } else {
            selectedNodeContextRef.current?.setSelectedTicketCard?.(null);
            rmsContextRef.current?.setSelectedTicketCard?.(null);
        }
    }, [selectedTicket?.ticketid, isRmsEqid, rmsContext?.eqid, activeNode?.key, activeNode?.NodeType]);

    // Clear selected ticket card on component unmount
    useEffect(() => {
        return () => {
            if (isRmsEqidRef.current) {
                prevSyncedTicketIdRef.current = null;
                selectedNodeContextRef.current?.setSelectedTicketCard?.(null);
                rmsContextRef.current?.setSelectedTicketCard?.(null);
            }
        };
    }, []);

    // Load ticket notes using useTicketNotes hook for selected ticket
    const selectedTicketBid = selectedTicket?.bid
        ? String(selectedTicket.bid).trim()
        : effectiveBid;
    const selectedTicketId = selectedTicket?.ticketid
        ? String(selectedTicket.ticketid).trim()
        : '';

    const {
        items: apiNotes,
        getItems: getTicketNotes,
        createItem: createTicketNote,
        updateItem: updateTicketNote,
    } = useTicketNotes(selectedTicketBid, selectedTicketId);

    useEffect(() => {
        if (activeOverlayTab !== 'Notes') {
            return;
        }
        if (selectedTicketBid && selectedTicketId) {
            const notesKey = `${selectedTicketBid}__${selectedTicketId}`;
            if (loadedTicketNotesKeys.has(notesKey) || inFlightTicketNotesQueries.has(notesKey)) {
                return;
            }
            const reqPromise = Promise.resolve(getTicketNotes())
                .then((res) => {
                    loadedTicketNotesKeys.add(notesKey);
                    return res;
                })
                .finally(() => {
                    inFlightTicketNotesQueries.delete(notesKey);
                });
            inFlightTicketNotesQueries.set(notesKey, reqPromise);
        }
    }, [activeOverlayTab, selectedTicketBid, selectedTicketId, getTicketNotes]);

    const mappedApiNotes = useMemo<ITicketNoteDoc[] | null>(() => {
        if (!selectedTicketBid || !selectedTicketId || !Array.isArray(apiNotes)) {
            return null;
        }
        return apiNotes.map((r) =>
            FnMapToTicketNoteDoc(r as unknown as Record<string, unknown>, selectedTicketBid, selectedTicketId)
        );
    }, [selectedTicketBid, selectedTicketId, apiNotes]);

    const prevSyncedNotesTicketIdRef = useRef<string>('');
    useEffect(() => {
        if (selectedTicketBid && selectedTicketId && mappedApiNotes !== null) {
            const cacheKey = `${selectedTicketId}-${mappedApiNotes.length}`;
            if (prevSyncedNotesTicketIdRef.current === cacheKey) {
                return;
            }
            prevSyncedNotesTicketIdRef.current = cacheKey;
            smDataContext.setDatasets((prev) => {
                const otherNotes = (prev.ticketnotes ?? []).filter(
                    (n) => n.ticketid !== selectedTicketId
                );
                return {
                    ...prev,
                    ticketnotes: [...otherNotes, ...mappedApiNotes],
                };
            });
        }
    }, [selectedTicketBid, selectedTicketId, mappedApiNotes]);

    // Sourced ticket notes
    const ticketnotes: ITicketNoteDoc[] = useMemo(() => {
        if (selectedTicketBid && selectedTicketId) {
            if (mappedApiNotes !== null) {
                return mappedApiNotes;
            }
            const ctxNotes = (smDataContext.datasets?.ticketnotes || []).filter(
                (n) => n.ticketid === selectedTicketId
            );
            if (ctxNotes.length > 0) {
                return ctxNotes;
            }
            return [];
        }
        const ctxNotes = smDataContext.datasets?.ticketnotes;
        if (ctxNotes && ctxNotes.length > 0 && scope.nodeType !== 'Root') {
            return ctxNotes;
        }
        return [];
    }, [
        selectedTicketBid,
        selectedTicketId,
        mappedApiNotes,
        smDataContext.datasets?.ticketnotes,
        scope.nodeType,
    ]);

    const handleSelectTicket = useCallback((ticket: ITicketDoc) => {
        setSelectedTicket(ticket);
        if (isRmsEqid) {
            const matchingEqidRecord = (rmsContext?.eqid ?? []).find(
                (e: any) =>
                    (e.ticketid && String(e.ticketid).trim().toLowerCase() === String(ticket.ticketid).trim().toLowerCase()) ||
                    (e.id && String(e.id).trim().toLowerCase() === String((ticket as any)?.eqid || (ticket as any)?.EQID || '').trim().toLowerCase())
            );
            const resolvedEqid =
                (ticket as any)?.eqid ||
                (ticket as any)?.EQID ||
                (ticket as any)?.eqId ||
                (matchingEqidRecord as IEqidWithLegacy | undefined)?.EQID ||
                '';
            const ticketNode = {
                ...ticket,
                key: `ticket-${ticket.ticketid}`,
                NodeEntID: ticket.ticketid,
                Name: `${ticket.mfg || 'Device'} ${ticket.prodno || ticket.ticketid}`,
                Label: `${ticket.mfg || 'Device'} ${ticket.prodno || ticket.ticketid}`,
                NodeType: 'Ticket',
                treetype: 'Ticket',
                ticketid: ticket.ticketid,
                ...(resolvedEqid ? { eqid: resolvedEqid, EQID: resolvedEqid } : {}),
            } as unknown as ITreeNode;
            prevSyncedTicketIdRef.current = `${ticket.ticketid}__${resolvedEqid}`;
            selectedNodeContext?.setSelectedTicketCard?.(ticketNode);
            rmsContext?.setSelectedTicketCard?.(ticketNode);
        }
    }, [isRmsEqid, rmsContext?.eqid, selectedNodeContext, rmsContext]);

    const logTicketActivityImplRef = useRef<
        (actionMessage: (actorLogin: string, actor: string) => string, cid?: string, bid?: string) => Promise<void>
    >(async () => {});

    logTicketActivityImplRef.current = async (
        actionMessage: (actorLogin: string, actor: string) => string,
        cid?: string,
        bid?: string
    ) => {
        try {
            const actor = formatActivityActor(cid, bid || 'business', {
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                contacts: smDataContext?.datasets?.contacts,
            });
            const actorLogin = formatActivityActor(
                mainAppContext?.authSession?.cid,
                mainAppContext?.authSession?.bid,
                { authSession: mainAppContext?.authSession }
            );
            await mainAppContext?.createActivityLog?.(actionMessage(actorLogin, actor));
        } catch (logErr) {
            console.error('TicketCardsPane: createActivityLog failed', logErr);
        }
    };

    const logTicketActivity = useCallback(
        (
            actionMessage: (actorLogin: string, actor: string) => string,
            cid?: string,
            bid?: string
        ) => logTicketActivityImplRef.current(actionMessage, cid, bid),
        []
    );

    const performStatusChange = async (ticket: ITicketDoc, newStatus: string): Promise<boolean> => {
        const nowIso = new Date().toISOString();
        ticket.status = newStatus;
        ticket.lastupdated = nowIso;

        if (selectedTicket?.ticketid === ticket.ticketid) {
            const updated = { ...ticket, status: newStatus, lastupdated: nowIso };
            setSelectedTicket(updated);
            if (isRmsEqid) {
                const matchingEqidRecord = (rmsContext?.eqid ?? []).find(
                    (e: any) => e.ticketid && e.ticketid === ticket.ticketid
                );
                const resolvedEqid = (ticket as any).eqid || (ticket as any).EQID || (matchingEqidRecord as IEqidWithLegacy | undefined)?.EQID || '';
                const ticketNode = {
                    key: `ticket-${ticket.ticketid}`,
                    NodeEntID: ticket.ticketid,
                    Name: `${ticket.mfg || 'Device'} ${ticket.prodno || ticket.ticketid}`,
                    Label: `${ticket.mfg || 'Device'} ${ticket.prodno || ticket.ticketid}`,
                    NodeType: 'Ticket',
                    treetype: 'Ticket',
                    EQID: resolvedEqid,
                    ...updated,
                    ticketid: ticket.ticketid,
                } as unknown as ITreeNode;
                selectedNodeContext?.setSelectedTicketCard?.(ticketNode);
                rmsContext?.setSelectedTicketCard?.(ticketNode);
            }
        }

        // 1. Update ticket in global tickets store
        updateTicketStatusInStore(ticket.ticketid, newStatus, nowIso);
        setTicketStoreVersion((v) => v + 1);

        // 2. Keep smDataContext.datasets.tickets in sync
        if (smDataContext.datasets?.tickets) {
            const updated = smDataContext.datasets.tickets.map((t) =>
                t.ticketid === ticket.ticketid
                    ? { ...t, status: newStatus, lastupdated: nowIso }
                    : t
            );
            smDataContext.updateDataset?.('tickets', updated);
        }

        const ticketId = String(ticket.ticketid || ((ticket as unknown as Record<string, unknown>).id as string) || '').trim();
        let bid = String(ticket.bid || '').trim();
        if (!bid && ticketId) {
            const m = ticketId.match(/bid[_-]?\d+/i);
            if (m) bid = m[0];
        }
        if (bid && /^\d+$/.test(bid)) {
            bid = `bid_${bid}`;
        }

        // 3. Single API call: update ticket document in Firestore
        if (bid && ticketId && firestore) {
            try {
                await firestore.updateDocument({
                    pathSegments: ['businesses', bid, 'tickets', ticketId],
                    data: { status: newStatus, lastupdated: nowIso },
                    allowedKeys: ['status', 'lastupdated'],
                });
            } catch (fsErr) {
                console.warn('Failed to update ticket document via firestore.updateDocument:', fsErr);
            }
        }

        // 4. Put activity log
        await logTicketActivity(
            (actorLogin, actor) =>
                ActivityLogMessages.tickets.statusChanged({
                    actorLogin,
                    actor,
                    ticketId,
                    status: newStatus,
                }),
            ticket.cid,
            bid
        );

        // 5. Trigger BS tree reload (BS tree strictly depends on tickets)
        const targetFeatureId = String(featureId || TicketsEnums.RequestsReceived);
        commonVariableContext.setReloadTreeFor({
            featureId: targetFeatureId,
            entId: bid,
            timestamp: Date.now(),
        });
        return true;
    };

    const handleStatusChange = async (ticket: ITicketDoc, newStatus: string): Promise<boolean> => {
        const currentLower = String(ticket.status ?? '').trim().toLowerCase();
        const nextLower = newStatus.trim().toLowerCase();
        const isReopenAction =
            (nextLower === 'open' || nextLower === 'approved') &&
            (currentLower === 'close' || currentLower === 'closed' || currentLower === 'completed' || currentLower === 'accepted');
        const isApproveAction =
            !isReopenAction &&
            (nextLower === 'approved' || nextLower === 'inprogress') &&
            (currentLower === '' || currentLower === 'new' || currentLower === 'received' || currentLower === 'open' || currentLower === 'not accepted');
        const isCloseAction = nextLower === 'close' || nextLower === 'closed';

        if (isReopenAction || isApproveAction || isCloseAction) {
            setStatusConfirmDialog({
                isOpen: true,
                dialogTitle: isApproveAction
                    ? 'Confirm Approve Ticket'
                    : isCloseAction
                        ? 'Confirm Close Ticket'
                        : 'Confirm Reopen Ticket',
                message: isApproveAction
                    ? `Are you sure you want to approve ticket "${ticket.ticketid}"?`
                    : isCloseAction
                        ? `Are you sure you want to close ticket "${ticket.ticketid}"?`
                        : `Are you sure you want to reopen ticket "${ticket.ticketid}"?`,
                showOkButton: false,
                targetTicket: ticket,
                newStatus,
            });
            return false;
        }

        return performStatusChange(ticket, newStatus);
    };

    const handleDialogStatusYes = () => {
        const target = statusConfirmDialog.targetTicket;
        const nextStatus = statusConfirmDialog.newStatus || 'Open';
        setStatusConfirmDialog((prev) => ({ ...prev, isOpen: false, targetTicket: undefined, newStatus: undefined }));
        if (target) {
            void performStatusChange(target, nextStatus);
        }
    };

    const handleDialogStatusNo = () => {
        setStatusConfirmDialog((prev) => ({ ...prev, isOpen: false, targetTicket: undefined, newStatus: undefined }));
    };

    const handleAddNote = useCallback(
        async (newNote: ITicketNoteDoc) => {
            if (!selectedTicketBid || !selectedTicketId) return;
            try {
                const noteEqid = newNote.eqid || selectedTicket?.eqid || (selectedTicket as any)?.EQID || '';
                await createTicketNote({
                    bid: selectedTicketBid,
                    cid: newNote.cid || selectedTicket?.cid || '',
                    ticketid: selectedTicketId,
                    notes: (newNote as ITicketNoteWithLegacy).notes,
                    filename: newNote.filename || '',
                    datecreated: newNote.datecreated || new Date().toISOString(),
                    monitor: false,
                    monitorupdated: new Date().toISOString(),
                    ...(noteEqid ? { eqid: noteEqid } : {}),
                } as unknown as ITicketNoteDoc);
                await logTicketActivity(
                    (actorLogin, actor) =>
                        ActivityLogMessages.tickets.noteCreated({
                            actorLogin,
                            actor,
                            ticketId: selectedTicketId,
                        }),
                    newNote.cid || selectedTicket?.cid,
                    selectedTicketBid
                );
                const notesKey = `${selectedTicketBid}__${selectedTicketId}`;
                loadedTicketNotesKeys.delete(notesKey);
                inFlightTicketNotesQueries.delete(notesKey);
                void getTicketNotes();
            } catch (err) {
                console.error('Failed to create ticket note in Firestore:', err);
            }
        },
        [selectedTicketBid, selectedTicketId, selectedTicket, createTicketNote, getTicketNotes]
    );

    const handleUpdateNote = useCallback(
        async (noteId: string, updates: Partial<ITicketNoteDoc>) => {
            if (!selectedTicketBid || !selectedTicketId || !noteId) return;
            try {
                const result = await updateTicketNote(noteId, updates);
                if (result && result.success !== false) {
                    await logTicketActivity(
                        (actorLogin, actor) =>
                            ActivityLogMessages.tickets.noteUpdated({
                                actorLogin,
                                actor,
                                ticketId: selectedTicketId,
                            }),
                        selectedTicket?.cid,
                        selectedTicketBid
                    );
                }
                const notesKey = `${selectedTicketBid}__${selectedTicketId}`;
                loadedTicketNotesKeys.delete(notesKey);
                inFlightTicketNotesQueries.delete(notesKey);
                void getTicketNotes();
            } catch (err) {
                console.error('Failed to update ticket note in Firestore:', err);
            }
        },
        [selectedTicketBid, selectedTicketId, selectedTicket, updateTicketNote, getTicketNotes]
    );

    const handleSaveTicket = useCallback(
        async (ticketId: string, updates: Partial<ITicketDoc>) => {
            if (!ticketId) return;
            statusBarContext?.setIsLoading?.(true);
            const nowIso = new Date().toISOString();

            // Strictly preserve the existing ticket status so it never changes during detail update
            const allCached = getFullTicketsCached();
            const existingInStore = allCached.find(
                (t) => String(t.ticketid || (t as any).id || '').trim().toLowerCase() === ticketId.trim().toLowerCase()
            );
            const preservedStatus = selectedTicket?.status || existingInStore?.status || updates.status || '';

            const payloadUpdates: Partial<ITicketDoc> = {
                ...updates,
                ...(preservedStatus ? { status: preservedStatus } : {}),
                lastupdated: nowIso,
                monitorupdated: nowIso,
            };

            let bid = String(selectedTicket?.bid || existingInStore?.bid || '').trim();
            if (!bid && ticketId) {
                const m = ticketId.match(/bid[_-]?\d+/i);
                if (m) bid = m[0];
            }
            if (bid && /^\d+$/.test(bid)) {
                bid = `bid_${bid}`;
            }

            try {
                // 1. Single API call: update ticket document in Firestore if available
                if (bid && ticketId && firestore) {
                    try {
                        const firestorePayload: Record<string, unknown> = {
                            lastupdated: nowIso,
                            monitorupdated: nowIso,
                        };
                        if (payloadUpdates.tickettype !== undefined) firestorePayload.tickettype = payloadUpdates.tickettype;
                        if (payloadUpdates.mfg !== undefined) firestorePayload.mfg = payloadUpdates.mfg;
                        if (payloadUpdates.eqtype !== undefined) firestorePayload.eqtype = payloadUpdates.eqtype;
                        if (payloadUpdates.prodno !== undefined) firestorePayload.prodno = payloadUpdates.prodno;
                        if ((payloadUpdates as any).eqid !== undefined) firestorePayload.eqid = (payloadUpdates as any).eqid;
                        if (payloadUpdates.moreinfo !== undefined) firestorePayload.moreinfo = payloadUpdates.moreinfo;
                        if (preservedStatus) firestorePayload.status = preservedStatus;

                        await firestore.updateDocument({
                            pathSegments: ['businesses', bid, 'tickets', ticketId],
                            data: firestorePayload,
                        });
                    } catch (fsErr) {
                        console.warn('Failed to update ticket document via firestore.updateDocument:', fsErr);
                    }
                }

                // 2. Hide save icon on form
                FnHideShowSaveIconForForm('hide');

                // 3. Put activity log
                await logTicketActivity(
                    (actorLogin, actor) =>
                        ActivityLogMessages.tickets.updated({
                            actorLogin,
                            actor,
                            ticketId,
                        }),
                    selectedTicket?.cid,
                    bid
                );

                // 4. Update local state
                setSelectedTicket((prev) => {
                    if (prev && (prev.ticketid === ticketId || (prev as any).id === ticketId)) {
                        const updated = {
                            ...prev,
                            ...payloadUpdates,
                            status: preservedStatus || prev.status,
                        };
                        if (isRmsEqid) {
                            const matchingEqidRecord = (rmsContext?.eqid ?? []).find(
                                (e: any) => e.ticketid && e.ticketid === ticketId
                            );
                            const resolvedEqid = (updated as any).eqid || (updated as any).EQID || (matchingEqidRecord as IEqidWithLegacy | undefined)?.EQID || '';
                            const ticketNode = {
                                key: `ticket-${ticketId}`,
                                NodeEntID: ticketId,
                                Name: `${updated.mfg || 'Device'} ${updated.prodno || ticketId}`,
                                Label: `${updated.mfg || 'Device'} ${updated.prodno || ticketId}`,
                                NodeType: 'Ticket',
                                treetype: 'Ticket',
                                EQID: resolvedEqid,
                                ...updated,
                                ticketid: ticketId,
                                status: preservedStatus || updated.status,
                            } as unknown as ITreeNode;
                            selectedNodeContext?.setSelectedTicketCard?.(ticketNode);
                            rmsContext?.setSelectedTicketCard?.(ticketNode);
                        }
                        return updated;
                    }
                    return prev;
                });

                // 5. Update ticket in global tickets store
                updateTicketInStore(ticketId, {
                    ...payloadUpdates,
                    ...(preservedStatus ? { status: preservedStatus } : {}),
                });
                setTicketStoreVersion((v) => v + 1);

                // Refresh ticket card pane data from API/store
                if (effectiveBid) {
                    const ticketsKey = `${effectiveBid}__${JSON.stringify(ticketQueryFilters ?? [])}`;
                    loadedBusinessTicketsKeys.delete(ticketsKey);
                    void getTickets(ticketQueryFilters, ticketFetchByFilter);
                } else {
                    void loadFullTickets(firestore, true, smDataContext.datasets?.businesses).then((loaded) => {
                        if (loaded && loaded.length > 0) {
                            setTicketStoreVersion((v) => v + 1);
                        }
                    });
                }

                // 6. Keep smDataContext.datasets.tickets in sync
                if (smDataContext.datasets?.tickets) {
                    const updatedList = smDataContext.datasets.tickets.map((t) =>
                        t.ticketid === ticketId
                            ? { ...t, ...payloadUpdates, status: preservedStatus || t.status }
                            : t
                    );
                    smDataContext.updateDataset?.('tickets', updatedList);
                }

                // 7. Trigger tree reload while strictly remembering the selected node bid and cid
                const targetFeatureId = String(featureId || TicketsEnums.RequestsReceived);
                const currentBid = scope.bid ? String(scope.bid).trim() : bid;
                const currentCid = scope.nodeType === 'Contact' && scope.cid ? String(scope.cid).trim() : undefined;
                commonVariableContext.setReloadTreeFor({
                    featureId: targetFeatureId,
                    entId: currentCid || currentBid,
                    dropNodeEntId: currentBid,
                    timestamp: Date.now(),
                });

                setSaveFeedbackDialog({
                    isOpen: true,
                    dialogTitle: 'Ticket Updated',
                    message: `Ticket "${ticketId}" updated successfully.`,
                });
            } catch (err) {
                console.error('TicketCardsPane: Error saving ticket:', err);
            } finally {
                statusBarContext?.setIsLoading?.(false);
            }
        },
        [
            selectedTicket,
            firestore,
            mainAppContext,
            isRmsEqid,
            rmsContext,
            selectedNodeContext,
            smDataContext,
            featureId,
            commonVariableContext,
            statusBarContext,
            effectiveBid,
            ticketQueryFilters,
            getTickets,
            ticketFetchByFilter,
            scope,
        ]
    );

    const handlePerformSplit = useCallback(
        async (ticket: ITicketDoc) => {
            statusBarContext?.setIsLoading?.(true);
            statusBarContext?.setLoadingLabel?.('Splitting ticket...');
            try {
                const nowIso = new Date().toISOString();
                let bid = String(ticket.bid || '').trim();
                if (!bid && ticket.ticketid) {
                    const m = ticket.ticketid.match(/bid[_-]?\d+/i);
                    if (m) bid = m[0];
                }
                if (bid && /^\d+$/.test(bid)) {
                    bid = `bid_${bid}`;
                }

                const allCached = getFullTicketsCached();
                const allKnownTickets = [...allCached, ...rawTickets];
                const newTicketId = generateClonedTicketId(ticket.ticketid, allKnownTickets);

                const clonedTicket: ITicketDoc = {
                    ...ticket,
                    ticketid: newTicketId,
                    bid: bid || ticket.bid,
                    status: 'New',
                    daterequested: nowIso,
                    lastupdated: nowIso,
                    monitorupdated: nowIso,
                    monitor: false,
                };

                // 1. Single API call: upsert cloned ticket document in Firestore if available
                if (bid && newTicketId && firestore) {
                    try {
                        await firestore.upsertDocument({
                            pathSegments: ['businesses', bid, 'tickets', newTicketId],
                            data: clonedTicket as unknown as Record<string, unknown>,
                        });
                    } catch (fsErr) {
                        console.warn('Failed to upsert cloned ticket to Firestore:', fsErr);
                    }
                }

                // 2. Add to global store
                addTicketToStore(clonedTicket);
                setTicketStoreVersion((v) => v + 1);

                // Refresh business tickets hook state if scoped to a business so mappedApiTickets includes the split ticket
                if (effectiveBid) {
                    const ticketsKey = `${effectiveBid}__${JSON.stringify(ticketQueryFilters ?? [])}`;
                    loadedBusinessTicketsKeys.delete(ticketsKey);
                    inFlightBusinessTicketsQueries.delete(ticketsKey);
                    void getTickets(ticketQueryFilters, ticketFetchByFilter);
                }

                // 3. Keep smDataContext.datasets.tickets in sync
                if (smDataContext.datasets?.tickets) {
                    smDataContext.updateDataset?.('tickets', [clonedTicket, ...smDataContext.datasets.tickets]);
                }

                // 4. Put activity log
                await logTicketActivity(
                    (actorLogin, actor) =>
                        ActivityLogMessages.tickets.split({
                            actorLogin,
                            actor,
                            ticketId: ticket.ticketid,
                            newTicketId,
                        }),
                    ticket.cid,
                    bid
                );

                // 5. Select new ticket
                setSelectedTicket(clonedTicket);
                if (isRmsEqid) {
                    const matchingEqidRecord = (rmsContext?.eqid ?? []).find(
                        (e: any) => e.ticketid && e.ticketid === ticket.ticketid
                    );
                    const resolvedEqid = (clonedTicket as any).eqid || (clonedTicket as any).EQID || (matchingEqidRecord as IEqidWithLegacy | undefined)?.EQID || '';
                    const ticketNode = {
                        key: `ticket-${newTicketId}`,
                        NodeEntID: newTicketId,
                        Name: `${clonedTicket.mfg || 'Device'} ${clonedTicket.prodno || newTicketId}`,
                        Label: `${clonedTicket.mfg || 'Device'} ${clonedTicket.prodno || newTicketId}`,
                        NodeType: 'Ticket',
                        treetype: 'Ticket',
                        EQID: resolvedEqid,
                        ...clonedTicket,
                        ticketid: newTicketId,
                        status: clonedTicket.status,
                    } as unknown as ITreeNode;
                    selectedNodeContext?.setSelectedTicketCard?.(ticketNode);
                    rmsContext?.setSelectedTicketCard?.(ticketNode);
                }

                // 6. Trigger tree reload while strictly remembering the selected node bid and cid
                const targetFeatureId = String(featureId || TicketsEnums.RequestsReceived);
                const currentBid = scope.bid ? String(scope.bid).trim() : bid;
                const currentCid = scope.nodeType === 'Contact' && scope.cid ? String(scope.cid).trim() : undefined;
                commonVariableContext.setReloadTreeFor({
                    featureId: targetFeatureId,
                    entId: currentCid || currentBid,
                    dropNodeEntId: currentBid,
                    timestamp: Date.now(),
                });

                // 7. Show success confirmation message popup with OK button
                setSplitDialog({
                    isOpen: true,
                    dialogTitle: 'Split Ticket',
                    message: `Ticket "${ticket.ticketid}" was successfully split into "${newTicketId}".`,
                    showOkButton: true,
                    targetTicket: undefined,
                });
            } catch (err) {
                console.error('TicketCardsPane: Error splitting ticket:', err);
                setSplitDialog({
                    isOpen: true,
                    dialogTitle: 'Error',
                    message: 'Failed to split ticket. Please try again.',
                    showOkButton: true,
                    targetTicket: undefined,
                });
            } finally {
                statusBarContext?.setIsLoading?.(false);
                statusBarContext?.setLoadingLabel?.(undefined);
            }
        },
        [
            firestore,
            mainAppContext,
            isRmsEqid,
            rmsContext,
            selectedNodeContext,
            smDataContext,
            featureId,
            commonVariableContext,
            statusBarContext,
            effectiveBid,
            ticketQueryFilters,
            getTickets,
            ticketFetchByFilter,
            scope,
        ]
    );

    const handleDeleteTicketClick = useCallback((ticket: ITicketDoc) => {
        setDeleteDialog({
            isOpen: true,
            dialogTitle: 'Confirm Delete Ticket',
            message: `Are you sure you want to delete ticket "${ticket.ticketid}"?`,
            showOkButton: false,
            targetTicket: ticket,
        });
    }, []);

    const handlePerformDelete = useCallback(
        async (ticket: ITicketDoc) => {
            const ticketId = ticket.ticketid;
            if (!ticketId) return;

            // Immediately mark as deleted locally
            setDeletedTicketIds((prev) => {
                const next = new Set(prev);
                next.add(ticketId.trim().toLowerCase());
                return next;
            });

            statusBarContext?.setIsLoading?.(true);
            statusBarContext?.setLoadingLabel?.('Deleting ticket...');
            try {
                let bid = String(ticket.bid || '').trim();
                if (!bid && ticket.ticketid) {
                    const m = ticket.ticketid.match(/bid[_-]?\d+/i);
                    if (m) bid = m[0];
                }
                if (bid && /^\d+$/.test(bid)) {
                    bid = `bid_${bid}`;
                }

                // 1. Delete document from Firestore once (prefer useBusinessTickets.deleteTicket when scoped to the same bid)
                if (effectiveBid && effectiveBid.toLowerCase() === bid.toLowerCase() && typeof deleteTicket === 'function') {
                    try {
                        await deleteTicket(ticketId);
                    } catch (fsErr) {
                        console.warn('Failed to delete ticket via deleteTicket:', fsErr);
                    }
                } else if (bid && ticketId && firestore) {
                    try {
                        await firestore.deleteDocument({
                            pathSegments: ['businesses', bid, 'tickets', ticketId],
                        });
                    } catch (fsErr) {
                        console.warn('Failed to delete ticket document from Firestore:', fsErr);
                    }
                }

                // 2. Remove from global tickets store
                removeTicketFromStore(ticketId);
                setTicketStoreVersion((v) => v + 1);

                // 3. Keep smDataContext.datasets.tickets in sync
                if (smDataContext.datasets?.tickets) {
                    const updated = smDataContext.datasets.tickets.filter(
                        (t) => String(t.ticketid || (t as any).id || '').trim().toLowerCase() !== ticketId.trim().toLowerCase()
                    );
                    smDataContext.updateDataset?.('tickets', updated);
                }

                // 4. Log activity
                await logTicketActivity(
                    (actorLogin, actor) =>
                        ActivityLogMessages.tickets.deleted({
                            actorLogin,
                            actor,
                            ticketId,
                        }),
                    ticket.cid,
                    bid
                );

                // 5. Update selection if currently selected ticket is the one deleted
                setSelectedTicket((prev) => {
                    const prevId = String(prev?.ticketid || (prev as any)?.id || '').trim().toLowerCase();
                    if (prevId === ticketId.trim().toLowerCase()) {
                        const remaining = sortedScopedTickets.filter(
                            (t) => String(t.ticketid || (t as any).id || '').trim().toLowerCase() !== ticketId.trim().toLowerCase()
                        );
                        const nextTicket = remaining.length > 0 ? remaining[0] : null;
                        if (isRmsEqid) {
                            if (nextTicket) {
                                const matchingEqidRecord = (rmsContext?.eqid ?? []).find(
                                    (e: any) => e.ticketid && e.ticketid === nextTicket.ticketid
                                );
                                const resolvedEqid = (nextTicket as any).eqid || (nextTicket as any).EQID || (matchingEqidRecord as IEqidWithLegacy | undefined)?.EQID || matchingEqidRecord?.eqid || '';
                                const ticketNode = {
                                    key: `ticket-${nextTicket.ticketid}`,
                                    NodeEntID: nextTicket.ticketid,
                                    Name: `${nextTicket.mfg || 'Device'} ${nextTicket.prodno || nextTicket.ticketid}`,
                                    Label: `${nextTicket.mfg || 'Device'} ${nextTicket.prodno || nextTicket.ticketid}`,
                                    NodeType: 'Ticket',
                                    treetype: 'Ticket',
                                    eqid: resolvedEqid,
                                    EQID: resolvedEqid,
                                    ...nextTicket,
                                    ticketid: nextTicket.ticketid,
                                } as unknown as ITreeNode;
                                selectedNodeContext?.setSelectedTicketCard?.(ticketNode);
                                rmsContext?.setSelectedTicketCard?.(ticketNode);
                            } else {
                                selectedNodeContext?.setSelectedTicketCard?.(null);
                                rmsContext?.setSelectedTicketCard?.(null);
                            }
                        }
                        return nextTicket;
                    }
                    return prev;
                });

                // 6. Trigger tree reload while strictly remembering the selected node bid and cid
                const targetFeatureId = String(featureId || TicketsEnums.RequestsReceived);
                const currentBid = scope.bid ? String(scope.bid).trim() : bid;
                const currentCid = scope.nodeType === 'Contact' && scope.cid ? String(scope.cid).trim() : undefined;
                commonVariableContext.setReloadTreeFor({
                    featureId: targetFeatureId,
                    entId: currentCid || currentBid,
                    dropNodeEntId: currentBid,
                    timestamp: Date.now(),
                });

                setDeleteDialog((prev) => ({ ...prev, isOpen: false, targetTicket: undefined }));
            } catch (err) {
                console.error('TicketCardsPane: Error deleting ticket:', err);
                setDeleteDialog({
                    isOpen: true,
                    dialogTitle: 'Error',
                    message: 'Failed to delete ticket. Please try again.',
                    showOkButton: true,
                    targetTicket: undefined,
                });
            } finally {
                statusBarContext?.setIsLoading?.(false);
                statusBarContext?.setLoadingLabel?.(undefined);
            }
        },
        [
            firestore,
            mainAppContext,
            isRmsEqid,
            rmsContext,
            selectedNodeContext,
            smDataContext,
            sortedScopedTickets,
            featureId,
            commonVariableContext,
            statusBarContext,
            effectiveBid,
            ticketQueryFilters,
            getTickets,
            ticketFetchByFilter,
            scope,
        ]
    );

    const handleDialogDeleteYes = useCallback(() => {
        const target = deleteDialog.targetTicket;
        setDeleteDialog((prev) => ({ ...prev, isOpen: false, targetTicket: undefined }));
        if (target) {
            void handlePerformDelete(target);
        }
    }, [deleteDialog.targetTicket, handlePerformDelete]);

    const handleDialogDeleteNo = useCallback(() => {
        setDeleteDialog((prev) => ({ ...prev, isOpen: false }));
    }, []);

    const handleDialogDeleteOk = useCallback(() => {
        setDeleteDialog((prev) => ({ ...prev, isOpen: false }));
    }, []);

    const handleSplitTicketClick = useCallback((ticket: ITicketDoc) => {
        setSplitDialog({
            isOpen: true,
            dialogTitle: 'Confirm Split Ticket',
            message: `Are you sure you want to split ticket "${ticket.ticketid}"?`,
            showOkButton: false,
            targetTicket: ticket,
        });
    }, []);

    const handleDialogYes = useCallback(() => {
        const target = splitDialog.targetTicket;
        setSplitDialog((prev) => ({ ...prev, isOpen: false, targetTicket: undefined }));
        if (target) {
            void handlePerformSplit(target);
        }
    }, [splitDialog.targetTicket, handlePerformSplit]);

    const handleDialogNo = useCallback(() => {
        setSplitDialog((prev) => ({ ...prev, isOpen: false }));
    }, []);

    const handleDialogOk = useCallback(() => {
        setSplitDialog((prev) => ({ ...prev, isOpen: false }));
    }, []);

    const activeNodeTypeLower = String(
        activeNode?.NodeType ?? activeNode?.nodeType ?? activeNode?.treetype ?? ''
    ).toLowerCase();
    const hideMidPane = isRmsEqid && (activeNodeTypeLower === 'ticket' || activeNodeTypeLower === 'eqid');

    const activeSelectedEqid = useMemo(() => {
        if (!hideMidPane) return '';
        const fromNode = String(
            (activeNode as any)?.eqid ||
            (activeNode as any)?.EQID ||
            (activeNode as any)?.eqId ||
            (selectedNode as any)?.eqid ||
            (selectedNode as any)?.EQID ||
            ''
        ).trim();
        if (fromNode) return fromNode;

        const fromTicket = String(
            (selectedTicket as any)?.eqid ||
            (selectedTicket as any)?.EQID ||
            (selectedTicket as any)?.eqId ||
            ''
        ).trim();
        if (fromTicket) return fromTicket;

        const tid = String(selectedTicket?.ticketid || (activeNode as any)?.ticketid || '').trim().toLowerCase();
        if (tid) {
            const matched = (rmsContext?.eqid ?? []).find(
                (e: any) => String(e.ticketid || e.TicketId || '').trim().toLowerCase() === tid
            );
            const fromEqidDoc = String((matched as IEqidWithLegacy | undefined)?.EQID || matched?.eqid || '').trim();
            if (fromEqidDoc) return fromEqidDoc;
        }
        return '';
    }, [hideMidPane, activeNode, selectedNode, selectedTicket, rmsContext?.eqid]);

    const rightPanelContent = activeOverlayTab === 'Notes' ? (
        <TicketNotesList
            uniqueName={`${uniqueName}-notes`}
            ticketId={selectedTicket?.ticketid ?? null}
            ticket={selectedTicket}
            ticketnotes={ticketnotes}
            onAddNote={handleAddNote}
            onUpdateNote={handleUpdateNote}
        />
    ) : (featureId === TicketsEnums.ApprovedTickets || featureId === TicketsEnums.RequestsReceived) ? (
        <TicketAndEqidForm
            uniqueName={`${uniqueName}-ticket-eqid-detail`}
            ticket={selectedTicket}
            onSaveTicket={handleSaveTicket}
        />
    ) : (
        <TicketDetailPane
            uniqueName={`${uniqueName}-ticket-detail`}
            ticket={selectedTicket}
            onSaveTicket={handleSaveTicket}
        />
    );

    return (
        <div className="nz-ticket-cards-pane-container" key={uniqueName}>
            {hideMidPane ? (
                activeSelectedEqid ? (
                    <Splitter
                        tabIndex={-1}
                        className="nz-ticket-cards-pane-content"
                    >
                        <SplitterPanel
                            tabIndex={-1}
                            size={50}
                            minSize={25}
                            className="nz-ticket-cards-left-panel"
                        >
                            {rightPanelContent}
                        </SplitterPanel>
                        <SplitterPanel
                            tabIndex={-1}
                            size={50}
                            minSize={25}
                            className="nz-ticket-cards-right-panel"
                        >
                            <RmsEqidDevicePane
                                uniqueName={`${uniqueName}-device-details`}
                                eqid={activeSelectedEqid}
                                onSaved={(saved) => {
                                    const savedEqid = String(saved?.EQID ?? '').trim();
                                    const targetTicketId = String(selectedTicket?.ticketid ?? '').trim();
                                    if (
                                        savedEqid &&
                                        targetTicketId &&
                                        savedEqid.toLowerCase() !== String(activeSelectedEqid || '').trim().toLowerCase()
                                    ) {
                                        void handleSaveTicket(targetTicketId, { eqid: savedEqid });
                                        return;
                                    }
                                    const targetFeatureId = String(featureId || '');
                                    const currentBid = scope.bid
                                        ? String(scope.bid).trim()
                                        : (selectedTicket?.bid ? String(selectedTicket.bid).trim() : undefined);
                                    const currentCid = scope.nodeType === 'Contact' && scope.cid
                                        ? String(scope.cid).trim()
                                        : undefined;
                                    commonVariableContext.setReloadTreeFor({
                                        featureId: targetFeatureId,
                                        entId: currentCid || currentBid || '',
                                        dropNodeEntId: currentBid,
                                        timestamp: Date.now(),
                                    });
                                }}
                            />
                        </SplitterPanel>
                    </Splitter>
                ) : (
                    <div className="nz-ticket-cards-pane-content nz-ticket-cards-right-panel nz-w-100 nz-h-100">
                        {rightPanelContent}
                    </div>
                )
            ) : (
                <Splitter
                    tabIndex={-1}
                    className="nz-ticket-cards-pane-content"
                >
                    <SplitterPanel
                        tabIndex={-1}
                        size={45}
                        minSize={25}
                        className="nz-ticket-cards-left-panel"
                    >
                        <TicketCardList
                            uniqueName={`${uniqueName}-card-list`}
                            tickets={sortedScopedTickets}
                            contacts={contacts}
                            purchasedSkus={purchasedSkus}
                            selectedTicketId={selectedTicket?.ticketid ?? null}
                            onSelectTicket={handleSelectTicket}
                            onSkuClick={onSkuClick}
                            onStatusChange={handleStatusChange}
                            onSplitTicket={handleSplitTicketClick}
                            onDeleteTicket={handleDeleteTicketClick}
                            activeOverlayTab={activeOverlayTab}
                            onSelectOverlayTab={setActiveOverlayTab}
                        />
                    </SplitterPanel>
                    <SplitterPanel
                        tabIndex={-1}
                        size={55}
                        minSize={25}
                        className="nz-ticket-cards-right-panel"
                    >
                        {rightPanelContent}
                    </SplitterPanel>
                </Splitter>
            )}

            {splitDialog.isOpen && (
                <YesNoFormContainer
                    uniqueName={`${uniqueName}-split-dialog`}
                    isOpen={splitDialog.isOpen}
                    dialogTitle={splitDialog.dialogTitle}
                    message={splitDialog.message}
                    showOkButton={splitDialog.showOkButton}
                    handleYesButtonClick={handleDialogYes}
                    handleNoButtonClick={handleDialogNo}
                    handleOkButtonClick={handleDialogOk}
                />
            )}

            {deleteDialog.isOpen && (
                <YesNoFormContainer
                    uniqueName={`${uniqueName}-delete-dialog`}
                    isOpen={deleteDialog.isOpen}
                    dialogTitle={deleteDialog.dialogTitle}
                    message={deleteDialog.message}
                    showOkButton={deleteDialog.showOkButton}
                    handleYesButtonClick={handleDialogDeleteYes}
                    handleNoButtonClick={handleDialogDeleteNo}
                    handleOkButtonClick={handleDialogDeleteOk}
                />
            )}

            {statusConfirmDialog.isOpen && (
                <YesNoFormContainer
                    uniqueName={`${uniqueName}-status-confirm-dialog`}
                    isOpen={statusConfirmDialog.isOpen}
                    dialogTitle={statusConfirmDialog.dialogTitle}
                    message={statusConfirmDialog.message}
                    showOkButton={Boolean(statusConfirmDialog.showOkButton)}
                    handleYesButtonClick={handleDialogStatusYes}
                    handleNoButtonClick={handleDialogStatusNo}
                    handleOkButtonClick={handleDialogStatusNo}
                />
            )}

            {saveFeedbackDialog.isOpen && (
                <YesNoFormContainer
                    uniqueName={`${uniqueName}-save-feedback-dialog`}
                    isOpen={saveFeedbackDialog.isOpen}
                    dialogTitle={saveFeedbackDialog.dialogTitle}
                    message={saveFeedbackDialog.message}
                    showOkButton={true}
                    handleOkButtonClick={() => setSaveFeedbackDialog((prev) => ({ ...prev, isOpen: false }))}
                    handleNoButtonClick={() => setSaveFeedbackDialog((prev) => ({ ...prev, isOpen: false }))}
                />
            )}
        </div>
    );
};

export { TicketCardsPane };
export type { ITicketCardsPaneProps };
export default TicketCardsPane;
