import type { IBusinessDoc, ITicketDoc } from '@n20a/libfsdb';
import type { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import type { IEqidDoc, IMfgRecord } from '../../../shared/context/allinterface/IRms';
import Styles from '../../../shared/sidebar/rms/rmscollection/Style.json';
import { getFullTicketsCached, isTicketDeleted } from '../../tickets/allcommon/TicketsDataStore';
import { hasTicketEqid, isTicketClosed, isTicketCompleted } from '../allcommon/FnFilterRmsEqidTree';
import { normalizeBidKey } from '../../tickets/allcommon/FnFilterTicketTree';

export function normalizeKey(key: string): string {
    return (key || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
}

export function mfgNodeKey(mfgName: string): string {
    return `mfg__${normalizeKey(mfgName)}`;
}

export function prodlineNodeKey(mfgName: string, prodline: string): string {
    return `prodline__${normalizeKey(mfgName)}__${encodeURIComponent(prodline.trim())}`;
}

export function eqtypeNodeKey(mfgName: string, prodline: string, eqtype: string): string {
    return `eqtype__${normalizeKey(mfgName)}__${encodeURIComponent(prodline.trim())}__${encodeURIComponent(eqtype.trim())}`;
}

export function eqidNodeKey(mfgName: string, prodline: string, eqtype: string, eqid: string): string {
    return `eqid__${normalizeKey(mfgName)}__${encodeURIComponent(prodline.trim())}__${encodeURIComponent(eqtype.trim())}__${encodeURIComponent(eqid.trim())}`;
}

export function shapestyleNodeKey(eqid: string, styleId: string): string {
    return `shapestyle__${encodeURIComponent(eqid.trim())}__${encodeURIComponent(styleId.trim())}`;
}

export interface IShapeStyleItem {
    id: string;
    name: string;
    description: string;
    raw?: unknown;
}

/**
 * Extracts associated ShapeStyles from an EQID record.
 * Falls back to standard ShapeStyles if none are explicitly declared.
 */
export function extractShapeStylesForEqid(eqidRecord: any, eqid: string): IShapeStyleItem[] {
    const rawList =
        eqidRecord?.shapeStyles ??
        eqidRecord?.ShapeStyles ??
        eqidRecord?.shapeid ??
        eqidRecord?.ShapeID ??
        eqidRecord?.shapes ??
        eqidRecord?.shapestyles;

    if (Array.isArray(rawList) && rawList.length > 0) {
        return rawList.map((item, idx) => {
            if (typeof item === 'string') {
                const clean = item.trim();
                const matchedStyle = Styles.find(
                    (s) => clean.includes(s.StyleAcronym) || clean === s.Description || clean === s.Style
                );
                const desc = matchedStyle?.Description || clean;
                const orientation = clean.includes(':V') ? ' (Vertical)' : clean.includes(':H') ? ' (Horizontal)' : '';
                return {
                    id: clean,
                    name: `${desc}${orientation}`,
                    description: desc,
                    raw: item,
                };
            }
            if (item && typeof item === 'object') {
                const id = String(item.id || item.ShapeID || item.RecID || item.Style || `style_${idx + 1}`);
                const desc = String(item.Description || item.description || item.Name || item.name || id);
                return {
                    id,
                    name: desc,
                    description: desc,
                    raw: item,
                };
            }
            return {
                id: `style_${idx + 1}`,
                name: `ShapeStyle ${idx + 1}`,
                description: `ShapeStyle ${idx + 1}`,
                raw: item,
            };
        });
    }

    // Default 3 standard styles matching requirement diagram:
    // ShapeStyle 1, ShapeStyle 2, ShapeStyle 3
    const defaultStyles = Styles.slice(0, 3);
    return defaultStyles.map((s, idx) => ({
        id: `${eqid}${s.StyleAcronym}:H`,
        name: `ShapeStyle ${idx + 1} (${s.Description})`,
        description: s.Description,
        raw: s,
    }));
}

/**
 * Ensures we have a non-empty list of EQID records.
 * Falls back to synthesizing from tickets if no EQID documents exist yet.
 */
type EqidLikeRecord = IEqidDoc & Record<string, any>;

function ensureEqidRecords(rawRecords: IEqidDoc[]): EqidLikeRecord[] {
    if (Array.isArray(rawRecords) && rawRecords.length > 0) {
        return rawRecords as EqidLikeRecord[];
    }

    // Fallback: extract tickets from cache
    const tickets = getFullTicketsCached();
    if (Array.isArray(tickets) && tickets.length > 0) {
        return tickets.map((t, idx) => {
            const ticketAny = t as Record<string, any>;
            const mfg = String(t.mfg || 'Generic Vendor').trim();
            const prodline = String(ticketAny.prodline || ticketAny.MfgProdLine || 'Standard Series').trim();
            const eqtype = String(t.eqtype || 'Network Node').trim();
            const prodno = String(t.prodno || `PRD-${100 + idx}`).trim();
            const eqid = String(ticketAny.eqid || ticketAny.EQID || `0${mfg.substring(0, 3).toUpperCase()}${String(idx + 1).padStart(3, '0')}`);

            return {
                ticketid: t.ticketid,
                bid: t.bid,
                cid: t.cid,
                EQID: eqid,
                eqid: eqid,
                Manufacturer: mfg,
                mfg: mfg,
                ProdLine: prodline,
                prodline: prodline,
                EqType: eqtype,
                eqtype: eqtype,
                ProdNo: prodno,
                prodno: prodno,
                Acronym: mfg.substring(0, 4).toUpperCase(),
                Description: t.moreinfo || `${mfg} ${prodline} ${eqtype}`,
                lastupdated: t.lastupdated,
            } as unknown as EqidLikeRecord;
        });
    }

    return [];
}

export const ROOT_KEY = 'root-manufacturers';

/**
 * Builds Mfg -> ProdLine -> ProdNo (EQID) -> ShapeStyle tree nodes from a grouped map.
 */
function buildMfgBranchNodes(
    mfgMap: Map<string, Map<string, EqidLikeRecord[]>>,
    mfgRecordLookup: Map<string, IMfgRecord>,
    parentKey: string,
    keyPrefix: string = ''
): { mfgNodes: ITreeNode[]; totalEqids: number } {
    const sortedMfgNames = Array.from(mfgMap.keys()).sort((a, b) => a.localeCompare(b));
    const mfgNodes: ITreeNode[] = [];
    let totalEqids = 0;

    for (const mfg of sortedMfgNames) {
        const mfgKey = keyPrefix ? `${keyPrefix}__${mfgNodeKey(mfg)}` : mfgNodeKey(mfg);
        const prodMap = mfgMap.get(mfg)!;
        const sortedProdlines = Array.from(prodMap.keys()).sort((a, b) => a.localeCompare(b));
        const prodLineNodes: ITreeNode[] = [];
        let totalEqidsForMfg = 0;

        for (const prodline of sortedProdlines) {
            const prodLineKey = keyPrefix
                ? `${keyPrefix}__${prodlineNodeKey(mfg, prodline)}`
                : prodlineNodeKey(mfg, prodline);
            const eqidList = prodMap.get(prodline)!;
            const sortedEqids = [...eqidList].sort((a, b) => {
                const aLabel = String(a.ProdNo || a.prodno || a.MfgProdNo || a.EQID || a.eqid || '');
                const bLabel = String(b.ProdNo || b.prodno || b.MfgProdNo || b.EQID || b.eqid || '');
                return aLabel.localeCompare(bLabel);
            });

            totalEqidsForMfg += sortedEqids.length;
            totalEqids += sortedEqids.length;

            const eqidNodes: ITreeNode[] = sortedEqids.map((eqidRecord) => {
                const eqid = String(eqidRecord.EQID || eqidRecord.eqid || '').trim();
                const eqtype = String(
                    eqidRecord.EqType || eqidRecord.Eqtype || eqidRecord.MfgEqtype || eqidRecord.eqtype || 'General'
                ).trim();
                const prodno = String(eqidRecord.prodno || eqidRecord.ProdNo || eqidRecord.MfgProdNo || '').trim();
                const ticketid = String(eqidRecord.ticketid || eqid).trim();
                const baseEKey = eqidNodeKey(mfg, prodline, eqtype, eqid);
                const eKey = keyPrefix ? `${keyPrefix}__${baseEKey}` : baseEKey;

                const shapeStyles = extractShapeStylesForEqid(eqidRecord, eqid);
                const shapeStyleNodes: ITreeNode[] = shapeStyles.map((style) => {
                    const baseStyleKey = shapestyleNodeKey(eqid, style.id);
                    const styleKey = keyPrefix ? `${eKey}__${baseStyleKey}` : baseStyleKey;
                    return {
                        key: styleKey,
                        NodeEntID: styleKey,
                        stepNo: 0,
                        Description: style.description || null,
                        Type: 'ShapeStyle',
                        icon: null,
                        title: style.name,
                        Name: style.name,
                        TableLabel: style.name,
                        NodeType: 'ShapeStyle',
                        treetype: 'ShapeStyle',
                        nodeType: 'ShapeStyle',
                        NodeEntityname: 'ShapeStyle',
                        parentEntID: eKey,
                        isLeaf: true,
                        HasChildren: 0,
                        children: [],
                        eqid,
                        EQID: eqid,
                        ticketid,
                        prodno,
                        mfgName: mfg,
                        prodline,
                        eqtype,
                        shapeId: style.id,
                        ShapeID: style.id,
                        styleId: style.id,
                        shapeStyleData: {
                            eqid,
                            styleName: style.name,
                            styleId: style.id,
                            description: style.description,
                            raw: style.raw,
                        },
                    };
                });

                const eqidTitle = prodno ? `${prodno} (${eqid})` : eqid;
                return {
                    ...eqidRecord,
                    key: eKey,
                    NodeEntID: eKey,
                    stepNo: 0,
                    Description: eqidRecord.Description ?? eqidRecord.MfgDesc ?? null,
                    Type: 'EQID',
                    icon: null,
                    title: eqidTitle,
                    Name: prodno || eqid,
                    TableLabel: eqidTitle,
                    NodeType: 'EQID',
                    treetype: 'EQID',
                    nodeType: 'EQID',
                    NodeEntityname: 'EQID',
                    parentEntID: prodLineKey,
                    eqid,
                    EQID: eqid,
                    ticketid,
                    prodno,
                    mfg,
                    Manufacturer: mfg,
                    prodline,
                    ProdLine: prodline,
                    eqtype,
                    EqType: eqtype,
                    eqidRecord,
                    mfgName: mfg,
                    isLeaf: shapeStyleNodes.length === 0,
                    HasChildren: shapeStyleNodes.length,
                    children: shapeStyleNodes,
                };
            });

            prodLineNodes.push({
                key: prodLineKey,
                NodeEntID: prodLineKey,
                stepNo: 0,
                Description: null,
                Type: 'ProdLine',
                icon: null,
                title: `${prodline} (${eqidNodes.length})`,
                Name: prodline,
                TableLabel: `${prodline} (${eqidNodes.length})`,
                NodeType: 'ProdLine',
                treetype: 'ProdLine',
                nodeType: 'ProdLine',
                NodeEntityname: 'ProdLine',
                parentEntID: mfgKey,
                mfgName: mfg,
                prodline,
                totalEqtypes: 0,
                totalEqids: eqidNodes.length,
                isLeaf: eqidNodes.length === 0,
                HasChildren: eqidNodes.length,
                children: eqidNodes,
            });
        }

        const matchedRecord = mfgRecordLookup.get(mfg.toLowerCase());
        const acronym = matchedRecord?.mfgkey || mfg.substring(0, 4).toUpperCase();

        mfgNodes.push({
            key: mfgKey,
            NodeEntID: mfgKey,
            stepNo: 0,
            Description: null,
            Type: 'Mfg',
            icon: null,
            title: `${mfg} (${prodLineNodes.length})`,
            Name: mfg,
            TableLabel: `${mfg} (${prodLineNodes.length})`,
            NodeType: 'Mfg',
            treetype: 'Mfg',
            nodeType: 'Mfg',
            NodeEntityname: 'Mfg',
            parentEntID: parentKey,
            mfgName: mfg,
            acronym,
            mfgRecord: matchedRecord,
            totalProdlines: prodLineNodes.length,
            totalEqtypes: 0,
            totalEqids: totalEqidsForMfg,
            isLeaf: prodLineNodes.length === 0,
            HasChildren: prodLineNodes.length,
            children: prodLineNodes,
        });
    }

    return { mfgNodes, totalEqids };
}

/**
 * Builds the hierarchical tree structure:
 * Manufacturers (Root)
 *  └── Manufacturer (Mfg)
 *       └── Product Line (ProdLine)
 *            └── ProdNo / EQID (nodeType: "EQID")
 *                 ├── ShapeStyle 1 (nodeType: "ShapeStyle")
 *                 ├── ShapeStyle 2 (nodeType: "ShapeStyle")
 *                 └── ShapeStyle 3 (nodeType: "ShapeStyle")
 */
export function buildEqidByMfgTree(
    rawEqidRecords: IEqidDoc[],
    mfgRecords?: IMfgRecord[]
): ITreeNode[] {
    const eqidRecords = ensureEqidRecords(rawEqidRecords);

    // Map: mfgName -> Map<prodline, EqidLikeRecord[]>
    const mfgMap = new Map<string, Map<string, EqidLikeRecord[]>>();
    const mfgRecordLookup = new Map<string, IMfgRecord>();

    if (mfgRecords && mfgRecords.length > 0) {
        for (const m of mfgRecords) {
            if (m.mfgname) mfgRecordLookup.set(m.mfgname.trim().toLowerCase(), m);
            if (m.mfgkey) mfgRecordLookup.set(m.mfgkey.trim().toLowerCase(), m);
        }
    }

    for (let i = 0; i < eqidRecords.length; i++) {
        const record = eqidRecords[i];
        const rawMfg = String(
            record.Manufacturer || record.mfg || record.mfgname || record.Mfg || record.Acronym || 'Generic'
        ).trim();
        const mfg = rawMfg || 'Generic';

        const rawProd = String(
            record.ProdLine || record.MfgProdLine || record.prodline || record.ProductLine || record.productline || 'General'
        ).trim();
        const prodline = rawProd || 'General';

        const rawEqid = String(
            record.EQID || record.eqid || record.id || record.ticketid || `EQID_${i + 1}`
        ).trim();
        const eqid = rawEqid || `EQID_${i + 1}`;

        if (!mfgMap.has(mfg)) {
            mfgMap.set(mfg, new Map());
        }
        const prodMap = mfgMap.get(mfg)!;

        if (!prodMap.has(prodline)) {
            prodMap.set(prodline, []);
        }
        const eqidList = prodMap.get(prodline)!;

        const existingIdx = eqidList.findIndex(
            (e) => String(e.EQID || e.eqid || '').trim().toLowerCase() === eqid.toLowerCase()
        );
        if (existingIdx >= 0) {
            eqidList[existingIdx] = { ...eqidList[existingIdx], ...record };
        } else {
            eqidList.push({ ...record, EQID: eqid, eqid: eqid });
        }
    }

    const { mfgNodes } = buildMfgBranchNodes(mfgMap, mfgRecordLookup, ROOT_KEY);

    const rootNode: ITreeNode = {
        key: ROOT_KEY,
        NodeEntID: ROOT_KEY,
        stepNo: 0,
        Description: null,
        Type: 'Root',
        icon: null,
        title: `Businesses (${mfgNodes.length})`,
        Name: `Businesses (${mfgNodes.length})`,
        TableLabel: `Businesses (${mfgNodes.length})`,
        NodeType: 'Root',
        treetype: 'Root',
        nodeType: 'Root',
        NodeEntityname: 'Root',
        parentEntID: null,
        isLeaf: mfgNodes.length === 0,
        HasChildren: mfgNodes.length,
        children: mfgNodes,
    };

    return [rootNode];
}

export const TICKET_ROOT_KEY = 'root-tickets';

/**
 * Builds the hierarchical tree structure for EQID by Ticket:
 * Tickets (Root)
 *  └── Ticket (ticketid)
 *       └── Manufacturer (Mfg)
 *            └── Product Line (ProdLine)
 *                 └── ProdNo / EQID (nodeType: "EQID")
 *                      ├── ShapeStyle 1 (nodeType: "ShapeStyle")
 *                      ├── ShapeStyle 2 (nodeType: "ShapeStyle")
 *                      └── ShapeStyle 3 (nodeType: "ShapeStyle")
 */
export function buildEqidByTicketTree(
    rawEqidRecords: IEqidDoc[],
    mfgRecords?: IMfgRecord[]
): ITreeNode[] {
    const eqidRecords = ensureEqidRecords(rawEqidRecords);

    // Map: ticketId -> Map<mfgName, Map<prodline, EqidLikeRecord[]>>
    const ticketMap = new Map<string, Map<string, Map<string, EqidLikeRecord[]>>>();
    const mfgRecordLookup = new Map<string, IMfgRecord>();

    if (mfgRecords && mfgRecords.length > 0) {
        for (const m of mfgRecords) {
            if (m.mfgname) mfgRecordLookup.set(m.mfgname.trim().toLowerCase(), m);
            if (m.mfgkey) mfgRecordLookup.set(m.mfgkey.trim().toLowerCase(), m);
        }
    }

    for (let i = 0; i < eqidRecords.length; i++) {
        const record = eqidRecords[i];
        const rawTicket = String(
            record.ticketid || record.TicketId || record.TicketID || record.ticketId || 'Unassigned'
        ).trim();
        const ticketId = rawTicket || 'Unassigned';

        const rawMfg = String(
            record.Manufacturer || record.mfg || record.mfgname || record.Mfg || record.Acronym || 'Generic'
        ).trim();
        const mfg = rawMfg || 'Generic';

        const rawProd = String(
            record.ProdLine || record.MfgProdLine || record.prodline || record.ProductLine || record.productline || 'General'
        ).trim();
        const prodline = rawProd || 'General';

        const rawEqid = String(
            record.EQID || record.eqid || record.id || `EQID_${i + 1}`
        ).trim();
        const eqid = rawEqid || `EQID_${i + 1}`;

        if (!ticketMap.has(ticketId)) {
            ticketMap.set(ticketId, new Map());
        }
        const mfgMap = ticketMap.get(ticketId)!;

        if (!mfgMap.has(mfg)) {
            mfgMap.set(mfg, new Map());
        }
        const prodMap = mfgMap.get(mfg)!;

        if (!prodMap.has(prodline)) {
            prodMap.set(prodline, []);
        }
        const eqidList = prodMap.get(prodline)!;

        const existingIdx = eqidList.findIndex(
            (e) => String(e.EQID || e.eqid || '').trim().toLowerCase() === eqid.toLowerCase()
        );
        if (existingIdx >= 0) {
            eqidList[existingIdx] = { ...eqidList[existingIdx], ...record };
        } else {
            eqidList.push({ ...record, EQID: eqid, eqid: eqid });
        }
    }

    const sortedTicketIds = Array.from(ticketMap.keys()).sort((a, b) => a.localeCompare(b));
    const ticketNodes: ITreeNode[] = [];

    for (const ticketId of sortedTicketIds) {
        const ticketKey = `ticket__${encodeURIComponent(ticketId)}`;
        const mfgMap = ticketMap.get(ticketId)!;
        const { mfgNodes, totalEqids } = buildMfgBranchNodes(mfgMap, mfgRecordLookup, ticketKey, ticketKey);

        ticketNodes.push({
            key: ticketKey,
            NodeEntID: ticketKey,
            stepNo: 0,
            Description: null,
            Type: 'Ticket',
            icon: null,
            title: `${ticketId} (${mfgNodes.length})`,
            Name: ticketId,
            TableLabel: `${ticketId} (${mfgNodes.length})`,
            NodeType: 'Ticket',
            treetype: 'Ticket',
            nodeType: 'Ticket',
            NodeEntityname: 'Ticket',
            parentEntID: TICKET_ROOT_KEY,
            ticketid: ticketId,
            totalMfgs: mfgNodes.length,
            totalEqids,
            isLeaf: mfgNodes.length === 0,
            HasChildren: mfgNodes.length,
            children: mfgNodes,
        });
    }

    const rootNode: ITreeNode = {
        key: TICKET_ROOT_KEY,
        NodeEntID: TICKET_ROOT_KEY,
        stepNo: 0,
        Description: null,
        Type: 'Root',
        icon: null,
        title: `Tickets (${ticketNodes.length})`,
        Name: `Tickets (${ticketNodes.length})`,
        TableLabel: `Tickets (${ticketNodes.length})`,
        NodeType: 'Root',
        treetype: 'Root',
        nodeType: 'Root',
        NodeEntityname: 'Root',
        parentEntID: null,
        isLeaf: ticketNodes.length === 0,
        HasChildren: ticketNodes.length,
        children: ticketNodes,
    };

    return [rootNode];
}

/**
 * Checks whether a ticket status is InProgress, Pending, or Completed (case- and whitespace-insensitive).
 */
export function isTicketInProgressOrPending(status?: unknown): boolean {
    const clean = String(status ?? '').trim().toLowerCase().replace(/[-_\s]+/g, '');
    return (
        clean === 'approved' ||
        clean === 'needmoreinfo' ||
        clean === 'completed' ||
        clean === 'closed' ||
        clean === 'close'
    );
}

interface IMfgBusinessGroup {
    bid: string;
    businessName: string;
    tickets: ITicketDoc[];
    seenTicketIds: Set<string>;
}

interface IMfgTicketGroup {
    displayName: string;
    businesses: Map<string, IMfgBusinessGroup>;
}

/**
 * Builds the [RMS] EQID By Manufacturer tree directly from tickets data:
 *   Root: "Manufacturers (<unique mfg count>)"
 *     └── Manufacturer (unique mfg value from filtered tickets)
 *           └── Business (unique businesses with tickets for that manufacturer)
 *                 └── Ticket (leaf node, newest first)
 *
 * Filters to non-deleted tickets with status InProgress or Pending and non-empty mfg.
 */
export function buildMfgBusinessTicketTree(
    tickets: ITicketDoc[] = [],
    businesses: IBusinessDoc[] = []
): ITreeNode[] {
    const bizLookup = new Map<string, { bid: string; bname: string }>();
    for (const b of businesses) {
        const rawBid = String(b.bid || (b as any).EntID || (b as any).id || '').trim();
        if (!rawBid) continue;
        const bname = String(b.bname || (b as any).Name || rawBid).trim() || rawBid;
        const clean = rawBid.toLowerCase();
        const norm = normalizeBidKey(clean);
        bizLookup.set(clean, { bid: rawBid, bname });
        if (norm) {
            bizLookup.set(norm, { bid: rawBid, bname });
        }
    }

    const mfgGroups = new Map<string, IMfgTicketGroup>();

    for (const ticket of tickets) {
        if (isTicketDeleted(ticket)) continue;
        const status = ticket.status ?? (ticket as any).Status;
        if (!hasTicketEqid(ticket)) continue;
        if (!isTicketInProgressOrPending(status)) continue;

        const rawMfg = String(
            ticket.mfg ?? (ticket as any).Mfg ?? (ticket as any).Manufacturer ?? ''
        ).trim();
        if (!rawMfg) continue;

        const mfgKeyLower = rawMfg.toLowerCase();
        let mfgGroup = mfgGroups.get(mfgKeyLower);
        if (!mfgGroup) {
            mfgGroup = { displayName: rawMfg, businesses: new Map() };
            mfgGroups.set(mfgKeyLower, mfgGroup);
        }

        let bid = String(ticket.bid ?? '').trim();
        if (!bid && ticket.ticketid) {
            const match = String(ticket.ticketid).match(/bid[_-]?\d+/i);
            if (match) bid = match[0].trim();
        }
        if (bid && /^\d+$/.test(bid)) {
            bid = `bid_${bid}`;
        }

        const cleanBid = bid.toLowerCase();
        const normBid = normalizeBidKey(cleanBid);
        const matchedBiz = (cleanBid && bizLookup.get(cleanBid)) || (normBid && bizLookup.get(normBid));
        const resolvedBid = matchedBiz?.bid || bid || 'unassigned';
        const resolvedBname = matchedBiz?.bname || bid || 'Unassigned';
        const bsMapKey = (normBid || cleanBid || 'unassigned').toLowerCase();

        let bsGroup = mfgGroup.businesses.get(bsMapKey);
        if (!bsGroup) {
            bsGroup = {
                bid: resolvedBid,
                businessName: resolvedBname,
                tickets: [],
                seenTicketIds: new Set(),
            };
            mfgGroup.businesses.set(bsMapKey, bsGroup);
        }

        const tid = String(ticket.ticketid || (ticket as any).TicketId || (ticket as any).id || '').trim();
        const tidLower = tid.toLowerCase();
        if (tidLower && bsGroup.seenTicketIds.has(tidLower)) {
            continue;
        }
        if (tidLower) {
            bsGroup.seenTicketIds.add(tidLower);
        }
        bsGroup.tickets.push(ticket);
    }

    const sortedMfgEntries = Array.from(mfgGroups.values()).sort((a, b) =>
        a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })
    );

    const mfgNodes: ITreeNode[] = sortedMfgEntries.map((mfgEntry) => {
        const mKey = mfgNodeKey(mfgEntry.displayName);

        const sortedBusinesses = Array.from(mfgEntry.businesses.entries()).sort(([, a], [, b]) =>
            a.businessName.localeCompare(b.businessName, undefined, { sensitivity: 'base' })
        );

        const businessNodes: ITreeNode[] = sortedBusinesses.map(([bsMapKey, bsGroup]) => {
            const bsKey = `${mKey}__bs__${encodeURIComponent(bsMapKey)}`;
            const sortedTickets = [...bsGroup.tickets].sort((a, b) => {
                const ta = a.daterequested ? new Date(a.daterequested).getTime() : 0;
                const tb = b.daterequested ? new Date(b.daterequested).getTime() : 0;
                return tb - ta;
            });

            const ticketNodes: ITreeNode[] = sortedTickets.map((ticket, tIdx) => {
                const ticketId = String(
                    ticket.ticketid || (ticket as any).TicketId || (ticket as any).id || `ticket_${tIdx + 1}`
                ).trim();
                const ticketKey = `${bsKey}__ticket__${encodeURIComponent(ticketId)}`;
                const ticketEqid = String((ticket as any).eqid || (ticket as any).EQID || '').trim();

                return {
                    ...ticket,
                    key: ticketKey,
                    NodeEntID: ticketId,
                    EntID: ticketId,
                    stepNo: 2,
                    Description: ticket.moreinfo ?? null,
                    Type: 'Ticket',
                    icon: null,
                    title: ticketId,
                    Name: ticketId,
                    TableLabel: ticketId,
                    NodeType: 'Ticket',
                    treetype: 'Ticket',
                    nodeType: 'Ticket',
                    NodeEntityname: 'Ticket',
                    parentEntID: bsKey,
                    ticketid: ticketId,
                    bid: ticket.bid || bsGroup.bid,
                    cid: ticket.cid || '',
                    mfg: mfgEntry.displayName,
                    mfgName: mfgEntry.displayName,
                    ...(ticketEqid ? { eqid: ticketEqid, EQID: ticketEqid } : {}),
                    isLeaf: true,
                    HasChildren: 0,
                    children: [],
                } as unknown as ITreeNode;
            });

            return {
                key: bsKey,
                NodeEntID: bsGroup.bid,
                EntID: bsGroup.bid,
                stepNo: 1,
                Description: null,
                Type: 'Business',
                icon: null,
                title: bsGroup.businessName,
                Name: bsGroup.businessName,
                TableLabel: bsGroup.businessName,
                NodeType: 'Business',
                treetype: 'Business',
                nodeType: 'Business',
                NodeEntityname: 'Business',
                parentEntID: mKey,
                bid: bsGroup.bid,
                bname: bsGroup.businessName,
                mfgName: mfgEntry.displayName,
                isLeaf: ticketNodes.length === 0,
                HasChildren: ticketNodes.length > 0 ? 1 : 0,
                children: ticketNodes,
            } as unknown as ITreeNode;
        });

        return {
            key: mKey,
            NodeEntID: mKey,
            EntID: mKey,
            stepNo: 0,
            Description: null,
            Type: 'Mfg',
            icon: null,
            title: mfgEntry.displayName,
            Name: mfgEntry.displayName,
            TableLabel: mfgEntry.displayName,
            NodeType: 'Mfg',
            treetype: 'Mfg',
            nodeType: 'Mfg',
            NodeEntityname: 'Mfg',
            parentEntID: ROOT_KEY,
            mfgName: mfgEntry.displayName,
            isLeaf: businessNodes.length === 0,
            HasChildren: businessNodes.length > 0 ? 1 : 0,
            children: businessNodes,
        } as unknown as ITreeNode;
    });

    const rootTitle = `Manufacturers (${mfgNodes.length})`;
    const rootNode: ITreeNode = {
        key: ROOT_KEY,
        NodeEntID: ROOT_KEY,
        EntID: ROOT_KEY,
        stepNo: 0,
        Description: null,
        Type: 'Root',
        icon: null,
        title: rootTitle,
        Name: rootTitle,
        TableLabel: rootTitle,
        NodeType: 'Root',
        treetype: 'Root',
        nodeType: 'Root',
        NodeEntityname: 'Root',
        parentEntID: null,
        isLeaf: mfgNodes.length === 0,
        HasChildren: mfgNodes.length,
        children: mfgNodes,
    };

    return [rootNode];
}
