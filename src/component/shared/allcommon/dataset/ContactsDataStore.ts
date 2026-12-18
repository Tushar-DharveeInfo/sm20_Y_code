import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFirestore } from '@n20a/libfsdb';
import type { IContactDoc, IFirestoreContextValue } from '@n20a/libfsdb';
import { FnMapToContactDoc } from './FnMapToContactDoc';
import { notifyUnauthorizedIf401 } from '../basic/FnNotifyUnauthorized';
import { useMainAppContext } from '../../context/hooks/MainAppHooks';
import { useSmDataContext } from '../../context/hooks/SmDataHooks';

export const CONTACT_SELECT_KEYS: string[] = [
    'bid',
    'cid',
    'cname',
    'email',
    'phone',
    'role',
    'status',
    'contacttype',
    'title',
    'department',
    'address1',
    'address2',
    'city',
    'state',
    'country',
    'zip',
    'countrycode',
    'timezoneoffset',
    'donotcallme',
    'removemefrommailinglist',
    'smsoptin',
    'datecreated',
    'dateupdated',
    'ctag',
    'monitor',
    'monitorupdated',
    'id',
    'EntID',
    'name',
    'contact',
    'phone1',
    'ctype',
    'verified',
    'address_street',
    'address_city',
    'address_state',
    'address_country',
    'address_zip',
    'dateCreated',
    'dateUpdated',
    'lastupdated',
];

/**
 * Global unscoped in-memory store for all contacts across all businesses.
 */
let cachedAllContacts: IContactDoc[] | null = null;
let isContactsFirestoreLoaded = false;
let inFlightContactsPromise: Promise<IContactDoc[]> | null = null;

export function getFullContactsCached(): IContactDoc[] {
    return cachedAllContacts ?? [];
}

export function setFullContactsCache(contacts: IContactDoc[]): void {
    cachedAllContacts = contacts;
}

export function updateContactInStore(contactId: string, updates: Partial<IContactDoc>): IContactDoc[] {
    const list = getFullContactsCached();
    const cleanCid = String(contactId).trim().toLowerCase();
    cachedAllContacts = list.map((c) => {
        const cId = String(c.cid || (c as any).id || '').trim().toLowerCase();
        if (cId === cleanCid) {
            return { ...c, ...updates };
        }
        return c;
    });
    return cachedAllContacts;
}

export function addContactToStore(newContact: IContactDoc): IContactDoc[] {
    const list = getFullContactsCached();
    cachedAllContacts = [newContact, ...list];
    return cachedAllContacts;
}

export function removeContactFromStore(contactId: string): IContactDoc[] {
    const list = getFullContactsCached();
    const cleanCid = String(contactId).trim().toLowerCase();
    cachedAllContacts = list.filter((c) => {
        const cId = String(c.cid || (c as any).id || '').trim().toLowerCase();
        return cId !== cleanCid;
    });
    return cachedAllContacts;
}

export function parseContactDoc(d: Record<string, unknown>, fallbackBid?: string): IContactDoc {
    let bid = String(d.bid || (d as any).businessid || (d as any).businessId || (d as any).bId || fallbackBid || '').trim();
    let cid = String(d.cid || (d as any).contactid || (d as any).contactId || (d as any).cId || d.id || (d as any).EntID || '').trim();

    // Extract bid from path if present (e.g. "businesses/bid_104/contacts/cid_104_1")
    const pathStr = String(d.path || (d as any)._path || (d as any).docPath || (d as any).__path || (d as any).ref?.path || '');
    if (!bid && pathStr) {
        const m = pathStr.match(/businesses\/([^/]+)/i);
        if (m) bid = m[1].trim();
    }

    // Extract cid from path if present
    if (!cid && pathStr) {
        const m = pathStr.match(/contacts\/([^/]+)/i);
        if (m) cid = m[1].trim();
    }

    // Extract bid from cid if missing
    if (!bid && cid) {
        const m = cid.match(/bid[_-]?\d+/i);
        if (m) bid = m[0].trim();
    }

    // If BID is purely digits like "104", normalize to "bid_104"
    if (bid && /^\d+$/.test(bid)) {
        bid = `bid_${bid}`;
    }

    return FnMapToContactDoc({ ...d, bid, cid }, bid);
}

/**
 * Merges newly fetched contacts into an existing contacts array,
 * updating matching records by (bid, cid) and appending new ones.
 */
export function mergeContactsIntoDataset(
    existing: IContactDoc[] = [],
    newContacts: IContactDoc[] = []
): IContactDoc[] {
    const merged = [...existing];
    for (const doc of newContacts) {
        const docCid = String(doc.cid || (doc as any).id || '').trim().toLowerCase();
        const docBid = String(doc.bid || '').trim().toLowerCase();
        const idx = merged.findIndex((c) => {
            const cCid = String(c.cid || (c as any).id || '').trim().toLowerCase();
            const cBid = String(c.bid || '').trim().toLowerCase();
            if (docBid && cBid) {
                return cCid === docCid && cBid === docBid;
            }
            return cCid === docCid;
        });
        if (idx >= 0) {
            merged[idx] = { ...merged[idx], ...doc };
        } else {
            merged.push(doc);
        }
    }
    return merged;
}

/**
 * Loads all contacts across all businesses.
 * 1. Returns in-memory cache if available (unless forceRefresh is true).
 * 2. Deduplicates concurrent in-flight requests into 1 single promise.
 * 3. Uses firestore.queryDocumentsGroup({ collectionName: 'contacts', selectKeys: [...] })
 *    to fetch in 1 single network request.
 * 4. Falls back to per-business fetching if queryDocumentsGroup fails or returns empty.
 */
export async function loadAllContacts(
    firestore?: IFirestoreContextValue | null,
    forceRefresh: boolean = false,
    fallbackBids?: string[]
): Promise<IContactDoc[]> {
    if (!forceRefresh && isContactsFirestoreLoaded && cachedAllContacts && cachedAllContacts.length > 0) {
        return cachedAllContacts;
    }

    if (!forceRefresh && inFlightContactsPromise) {
        return inFlightContactsPromise;
    }

    const doLoad = async (): Promise<IContactDoc[]> => {
        try {
            let rawList: Record<string, unknown>[] = [];

            // 1. Try Collection Group query to fetch all contacts across businesses in 1 single call
            if (firestore && typeof firestore.queryDocumentsGroup === 'function') {
                try {
                    const groupRes = await firestore.queryDocumentsGroup({
                        collectionName: 'contacts',
                        selectKeys: CONTACT_SELECT_KEYS,
                    });
                    if (notifyUnauthorizedIf401(groupRes)) {
                        return cachedAllContacts ?? [];
                    }
                    const groupItems = Array.isArray(groupRes?.data)
                        ? (groupRes.data as Record<string, unknown>[])
                        : Array.isArray((groupRes?.data as any)?.data)
                            ? ((groupRes.data as any).data as Record<string, unknown>[])
                            : [];

                    if (groupItems && groupItems.length > 0) {
                        rawList = groupItems;
                    }
                } catch (groupErr) {
                    if (notifyUnauthorizedIf401(groupErr)) {
                        return cachedAllContacts ?? [];
                    }
                    console.warn('[loadAllContacts] queryDocumentsGroup fallback:', groupErr);
                }
            }

            // 2. Fallback to querying per-business if group query failed or returned no items
            if (rawList.length === 0 && firestore && typeof firestore.queryDocuments === 'function') {
                let bids = fallbackBids && fallbackBids.length > 0 ? fallbackBids : [];
                if (bids.length === 0) {
                    try {
                        const bRes = await firestore.queryDocuments({ pathSegments: ['businesses'] });
                        if (notifyUnauthorizedIf401(bRes)) {
                            return cachedAllContacts ?? [];
                        }
                        const businessList = Array.isArray(bRes?.data)
                            ? (bRes.data as any[])
                            : Array.isArray((bRes?.data as any)?.data)
                                ? ((bRes.data as any).data as any[])
                                : [];
                        bids = businessList
                            .map((b: any) => String(b.bid || b.EntID || b.id || '').trim())
                            .filter(Boolean);
                    } catch (bErr) {
                        if (notifyUnauthorizedIf401(bErr)) {
                            return cachedAllContacts ?? [];
                        }
                    }
                }

                if (bids.length > 0) {
                    const uniqueBids = Array.from(new Set(bids.map((b) => String(b).trim()).filter(Boolean)));
                    const results = await Promise.allSettled(
                        uniqueBids.map((bid) =>
                            firestore.queryDocuments({
                                pathSegments: ['businesses', bid, 'contacts'],
                            })
                        )
                    );
                    for (const r of results) {
                        if (r.status === 'rejected' && notifyUnauthorizedIf401(r.reason)) {
                            return cachedAllContacts ?? [];
                        }
                        if (r.status === 'fulfilled' && notifyUnauthorizedIf401(r.value)) {
                            return cachedAllContacts ?? [];
                        }
                    }
                    results.forEach((r, idx) => {
                        if (r.status === 'fulfilled' && r.value?.data) {
                            const bid = uniqueBids[idx];
                            const list = Array.isArray(r.value.data)
                                ? (r.value.data as Record<string, unknown>[])
                                : Array.isArray((r.value.data as any)?.data)
                                    ? ((r.value.data as any).data as Record<string, unknown>[])
                                    : [];
                            for (const item of list) {
                                rawList.push({ ...item, bid: item.bid || bid });
                            }
                        }
                    });
                }
            }

            if (rawList.length > 0) {
                const mapped = rawList.map((item) => parseContactDoc(item));
                cachedAllContacts = mapped;
                isContactsFirestoreLoaded = true;
                return mapped;
            }

            return cachedAllContacts ?? [];
        } finally {
            inFlightContactsPromise = null;
        }
    };

    inFlightContactsPromise = doLoad();
    return inFlightContactsPromise;
}

export interface IReminderMetaSource {
    btype?: string;
    bid?: string;
    cid?: string;
}

export interface IReminderNameResolvers {
    formatReminderMetaLabel: (item: IReminderMetaSource) => string;
    resolveBusinessName: (bid?: string) => string;
}

/**
 * Resolves business names (bname) and contact names (cname) for reminder/todo cards.
 */
export function useReminderNameResolvers(): IReminderNameResolvers {
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();
    const firestore = useFirestore();
    const [contactsVersion, setContactsVersion] = useState(0);

    useEffect(() => {
        if (!smDataContext.isBusinessesLoaded) {
            smDataContext.loadBusinessesOnce?.();
        }
    }, [smDataContext.isBusinessesLoaded, smDataContext.loadBusinessesOnce]);

    useEffect(() => {
        let cancelled = false;
        const fallbackBids = (smDataContext.datasets?.businesses ?? [])
            .map((b) => String(b.bid || (b as unknown as Record<string, unknown>).id || '').trim())
            .filter(Boolean);

        void loadAllContacts(firestore, false, fallbackBids).then((fetchedContacts) => {
            if (cancelled || !fetchedContacts || fetchedContacts.length === 0) return;
            if (smDataContext.setDatasets) {
                smDataContext.setDatasets((prev) => {
                    const existing = prev.contacts ?? [];
                    const merged = mergeContactsIntoDataset(existing, fetchedContacts);
                    if (merged.length === existing.length) return prev;
                    return { ...prev, contacts: merged };
                });
            }
            setContactsVersion((v) => v + 1);
        });

        return () => {
            cancelled = true;
        };
    }, [firestore, smDataContext.datasets?.businesses, smDataContext.setDatasets]);

    const businessNameMap = useMemo(() => {
        const map = new Map<string, string>();
        const sources = [
            ...(smDataContext.datasets?.businesses ?? []),
            ...(smDataContext.datasets?.prospects ?? []),
        ];
        for (const b of sources) {
            const rec = b as unknown as Record<string, unknown>;
            const bid = String(b.bid || rec.id || '').trim().toLowerCase();
            const bname = String(b.bname || rec.Name || '').trim();
            if (bid && bname && !map.has(bid)) {
                map.set(bid, bname);
            }
        }
        return map;
    }, [smDataContext.datasets?.businesses, smDataContext.datasets?.prospects]);

    const contactNameMap = useMemo(() => {
        const map = new Map<string, string>();
        const sources = [
            ...getFullContactsCached(),
            ...(smDataContext.datasets?.contacts ?? []),
        ];
        for (const c of sources) {
            const rec = c as unknown as Record<string, unknown>;
            const cname = String(c.cname || rec.contact || rec.Name || '').trim();
            if (!cname) continue;

            const bid = String(c.bid || '').trim().toLowerCase();
            const cid = String(c.cid || '').trim().toLowerCase();
            const email = String(c.email || '').trim().toLowerCase();

            if (bid && cid && !map.has(`${bid}::${cid}`)) {
                map.set(`${bid}::${cid}`, cname);
            }
            if (bid && email && !map.has(`${bid}::${email}`)) {
                map.set(`${bid}::${email}`, cname);
            }
            if (cid && !map.has(cid)) {
                map.set(cid, cname);
            }
            if (email && !map.has(email)) {
                map.set(email, cname);
            }
        }

        const authSession = mainAppContext.authSession;
        const authName = String(authSession?.displayName || '').trim();
        if (authName) {
            const authCid = String(authSession?.cid || '').trim().toLowerCase();
            const authEmail = String(authSession?.email || '').trim().toLowerCase();
            if (authCid && !map.has(authCid)) {
                map.set(authCid, authName);
            }
            if (authEmail && !map.has(authEmail)) {
                map.set(authEmail, authName);
            }
        }

        return map;
    }, [smDataContext.datasets?.contacts, mainAppContext.authSession, contactsVersion]);

    const resolveBusinessName = useCallback(
        (bid?: string): string => {
            const bidLower = String(bid ?? '').trim().toLowerCase();
            return bidLower ? businessNameMap.get(bidLower) || '' : '';
        },
        [businessNameMap]
    );

    const formatReminderMetaLabel = useCallback(
        (item: IReminderMetaSource): string => {
            const btype = String(item.btype ?? '').trim();
            const bid = String(item.bid ?? '').trim();
            const cid = String(item.cid ?? '').trim();

            const bidLower = bid.toLowerCase();
            const cidLower = cid.toLowerCase();

            const bname = resolveBusinessName(bid);
            const businessDisplay = bname || bid;

            const cname = cidLower
                ? (bidLower ? contactNameMap.get(`${bidLower}::${cidLower}`) : '') || contactNameMap.get(cidLower) || ''
                : '';
            const cidDisplay = cid ? (cname ? `cid: ${cid} (${cname})` : `cid: ${cid}`) : '';

            return [btype, businessDisplay, cidDisplay].filter(Boolean).join(' · ');
        },
        [resolveBusinessName, contactNameMap]
    );

    return { formatReminderMetaLabel, resolveBusinessName };
}

export function useReminderMetaLabel(): (item: IReminderMetaSource) => string {
    const { formatReminderMetaLabel } = useReminderNameResolvers();
    return formatReminderMetaLabel;
}
