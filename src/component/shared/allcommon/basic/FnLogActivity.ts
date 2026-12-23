import type { IActivityDoc, IBusinessDoc, IContactDoc, CollectionName, ICollectionDocMap } from '@n20a/libfsdb';
import type { IUserAuthSession } from '../../context/allinterface/IMainApp';
import { getFullContactsCached } from '../dataset/ContactsDataStore';

let cachedActivityBusinesses: IBusinessDoc[] = [];

export function setCachedBusinessesForActivity(businesses: IBusinessDoc[]): void {
    if (Array.isArray(businesses) && businesses.length > 0) {
        cachedActivityBusinesses = businesses;
    }
}

export interface IFormatActivityActorOptions {
    cname?: string;
    bname?: string;
    businesses?: IBusinessDoc[];
    prospects?: IBusinessDoc[];
    contacts?: IContactDoc[];
    authSession?: IUserAuthSession | null;
    impersonatedUserName?: string;
    loginUserName?: string;
    isProspect?: boolean;
}

/**
 * Resolves `cname` for a given `cid` (and optional `bid`).
 */
export function resolveActivityCname(
    cid?: string,
    bid?: string,
    options?: IFormatActivityActorOptions
): string {
    const cleanCid = String(cid ?? '').trim();
    if (!cleanCid) return '';
    const explicit = String(options?.cname ?? '').trim();
    if (explicit) return explicit;

    const cidLower = cleanCid.toLowerCase();
    const bidLower = String(bid ?? '').trim().toLowerCase();
    const contactSources = [
        ...(options?.contacts ?? []),
        ...getFullContactsCached(),
    ];

    const matched =
        (bidLower
            ? contactSources.find((c) => {
                const cBid = String(c?.bid ?? '').trim().toLowerCase();
                const cCid = String(c?.cid ?? '').trim().toLowerCase();
                const cEmail = String(c?.email ?? '').trim().toLowerCase();
                return cBid === bidLower && (cCid === cidLower || cEmail === cidLower);
            })
            : undefined) ??
        contactSources.find((c) => {
            const cCid = String(c?.cid ?? '').trim().toLowerCase();
            const cEmail = String(c?.email ?? '').trim().toLowerCase();
            return cCid === cidLower || cEmail === cidLower;
        });

    if (matched) {
        const rec = matched as unknown as Record<string, unknown>;
        const foundName = String(matched.cname || rec.contact || rec.Name || '').trim();
        if (foundName) return foundName;
    }

    if (options?.authSession) {
        const authCid = String(options.authSession.cid ?? '').trim().toLowerCase();
        const authEmail = String(options.authSession.email ?? '').trim().toLowerCase();
        if (cidLower === authCid || cidLower === authEmail) {
            return String(options.authSession.displayName ?? '').trim();
        }
    }

    return '';
}

/**
 * Resolves `bname` for a given `bid`, falling back to `bid`.
 */
export function resolveActivityBname(
    bid?: string,
    options?: IFormatActivityActorOptions
): string {
    const cleanBid = String(bid ?? '').trim();
    if (!cleanBid) return '';
    const explicit = String(options?.bname ?? '').trim();
    if (explicit) return explicit;

    const bidLower = cleanBid.toLowerCase();
    const bizSources = options?.isProspect
        ? [...(options?.prospects ?? [])]
        : [
            ...(options?.businesses ?? []),
            ...(options?.prospects ?? []),
            ...cachedActivityBusinesses,
        ];
    const matched = bizSources.find((b) => {
        const rec = b as unknown as Record<string, unknown>;
        return String(b?.bid || rec?.id || '').trim().toLowerCase() === bidLower;
    });
    if (matched) {
        const rec = matched as unknown as Record<string, unknown>;
        const foundName = String(matched.bname || rec.Name || '').trim();
        if (foundName) return foundName;
    }

    return cleanBid;
}

/**
 * Formats an activity log `cid` as `cid (cname)` when `cname` is available.
 */
export function formatActivityCid(
    cid?: string,
    bid?: string,
    options?: IFormatActivityActorOptions
): string {
    const cleanCid = String(cid ?? '').trim();
    if (!cleanCid) return '';
    const cname = resolveActivityCname(cleanCid, bid, options);
    return cname ? `${cleanCid} (${cname})` : cleanCid;
}

/**
 * Formats `<cid> of <bid>` as `<cid> (<cname>) of <bname>` for activity log messages,
 * or `<impersonatedName> (impersonated by <loginUserName>)` when impersonating another user.
 */
export function formatActivityActor(
    cid?: string,
    bid?: string,
    options?: IFormatActivityActorOptions,
    onlyCid?: boolean
): string {
    const auth = options?.authSession;
    const isImpersonating = Boolean(
        auth?.email &&
        auth?.ImpersonatedEmail &&
        auth.ImpersonatedEmail.trim().toLowerCase() !== auth.email.trim().toLowerCase()
    );
    const impersonatedName = String(
        options?.impersonatedUserName ??
        auth?.ImpersonatedUser ??
        auth?.ImpersonatedDetails?.ImpersonatedUser ??
        auth?.ImpersonatedDetails?.displayName ??
        auth?.ImpersonatedDetails?.cname ??
        auth?.ImpersonatedEmail ??
        ""
    ).trim();
    const loginUserName = String(
        options?.loginUserName ??
        auth?.displayName ??
        auth?.username ??
        auth?.email ??
        ""
    ).trim();

    if ((isImpersonating || Boolean(options?.impersonatedUserName?.trim())) && impersonatedName && loginUserName) {
        return `${impersonatedName} (impersonated by ${loginUserName})`;
    }

    const cidPart = formatActivityCid(cid, bid, options);
    const bidPart = resolveActivityBname(bid, options);
    if (onlyCid) {
        return cidPart;
    } else if (cidPart && bidPart) {
        return `${cidPart}`;
    }
    return cidPart || bidPart;
}

interface IFnLogActivityParams {
    bid: string;
    cid?: string;
    message: string;
    isProspect?: boolean;
    firestore?: { createDocument: (req: any) => Promise<any> };
    createActivity?: (activity: Record<string, unknown>) => Promise<unknown>;
    createActivityLog?: (message: string) => Promise<void>;
    updateDataset?: <K extends CollectionName>(name: K, records: ICollectionDocMap[K][]) => void;
    currentActivities?: IActivityDoc[];
}

/**
 * Logs an activity event to Firestore (via useActivities and MainAppContext)
 * and updates the in-memory dataset in smDataContext.
 */
const FnLogActivity = async ({
    bid,
    cid = '',
    message,
    isProspect = false,
    firestore,
    createActivity,
    createActivityLog,
    updateDataset,
    currentActivities,
}: IFnLogActivityParams): Promise<void> => {
    const now = new Date().toISOString();
    const effectiveCid = cid || 'User';
    const activityDoc: IActivityDoc = {
        bid,
        cid: effectiveCid,
        activityid: `activity_${effectiveCid}_${Date.now()}`,
        message,
        monitorupdated: now,
        monitor: false,
        datecreated: now,
    };

    // 1. Write to Firestore subcollection once (prospects if isProspect, else target business createActivity or createActivityLog)
    if (isProspect && firestore && bid) {
        try {
            await firestore.createDocument({
                pathSegments: ['prospects', bid, 'activities'],
                docId: activityDoc.activityid,
                data: activityDoc as unknown as Record<string, unknown>,
                allowedKeys: Object.keys(activityDoc),
            });
        } catch (err) {
            console.warn('FnLogActivity: prospect createDocument failed:', err);
        }
    } else if (createActivity) {
        try {
            await createActivity(activityDoc as unknown as Record<string, unknown>);
        } catch (err) {
            console.warn('FnLogActivity: createActivity hook failed (offline/mock mode):', err);
        }
    } else if (createActivityLog) {
        try {
            await createActivityLog(message);
        } catch (err) {
            console.warn('FnLogActivity: createActivityLog failed:', err);
        }
    } else if (firestore && bid) {
        try {
            await firestore.createDocument({
                pathSegments: ['businesses', bid, 'activities'],
                docId: activityDoc.activityid,
                data: activityDoc as unknown as Record<string, unknown>,
                allowedKeys: Object.keys(activityDoc),
            });
        } catch (err) {
            console.warn('FnLogActivity: business createDocument failed:', err);
        }
    }

    // 3. Update smDataContext.datasets.activities in-memory
    if (updateDataset && currentActivities) {
        try {
            updateDataset('activities', [
                activityDoc,
                ...currentActivities,
            ]);
        } catch (err) {
            console.warn('FnLogActivity: updateDataset failed:', err);
        }
    }
};

/**
 * Convenience helper that resolves the acting user (including impersonation)
 * and logs an activity message via FnLogActivity.
 */
export function logActivityWithActor(params: {
    authSession?: IUserAuthSession | null;
    businesses?: IBusinessDoc[];
    prospects?: IBusinessDoc[];
    contacts?: IContactDoc[];
    bidOverride?: string;
    isProspect?: boolean;
    firestore?: { createDocument: (req: any) => Promise<any> };
    buildMessage: (actor: string) => string;
    createActivityLog?: (message: string) => Promise<void>;
    updateDataset?: <K extends CollectionName>(name: K, records: ICollectionDocMap[K][]) => void;
    currentActivities?: IActivityDoc[];
}): void {
    try {
        const authSession = params.authSession;
        const userCid = String(authSession?.cid ?? authSession?.email ?? authSession?.username ?? '').trim();
        const userBid = String(params.bidOverride ?? authSession?.bid ?? '').trim();
        const actor = formatActivityActor(userCid, userBid, {
            businesses: params.businesses,
            prospects: params.prospects,
            contacts: params.contacts,
            authSession,
        });
        const message = params.buildMessage(actor);
        void FnLogActivity({
            bid: userBid,
            cid: userCid,
            message,
            isProspect: params.isProspect,
            firestore: params.firestore,
            createActivityLog: params.createActivityLog,
            updateDataset: params.updateDataset,
            currentActivities: params.currentActivities,
        });
    } catch (err) {
        console.warn('logActivityWithActor: Failed to log activity:', err);
    }
}

export { FnLogActivity };
export type { IFnLogActivityParams };
