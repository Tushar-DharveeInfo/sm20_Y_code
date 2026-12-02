import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useActivities, useBusinesses, useProspects } from "@n20a/libfsdb";
import { IAppContextWrapper } from "../allinterface/IAppContextWrapper";
import { IExplorerSelection, ISmData, ISmDatasetCache, IUserRecord } from "../allinterface/ISmData";
import type { CollectionName, ICollectionDocMap, IContactDoc, IProspectDoc } from "@n20a/libfsdb";
import type { IFilterControlValues } from "../../allinterface/searchfilter/IFilterFormContainer";
import type { ITreeNode } from "../../allinterface/tree/ITreeControl";
import { emptyScopedDatasets, FnLoadScopedDatasets } from "../../allcommon/dataset/FnFilterScopedDataset";
import { FnMapToBusinessDocs } from "../../allcommon/dataset/FnMapToBusinessDoc";
import { FnMapToContactDoc } from "../../allcommon/dataset/FnMapToContactDoc";
import { getFullContactsCached } from "../../allcommon/dataset/ContactsDataStore";
import { filterContactRecords } from "../../allcommon/searchfilter/FnFilterBusinessContactRecords";
import { ProspectEnums } from "../../../constants/Feature";
import { FnIsProspectMenuFeature } from "../../allcommon/searchfilter/FnGetClientExplorerAutoFilter";

import { useLoadRemoteJson, type IUseLoadRemoteJsonOptions } from "../../allcommon/LoadRemoteJsonHooks";

import type { IFeatureForHelp } from "../allinterface/IMainApp";
import { useMainAppContext } from "../hooks/MainAppHooks";

import { getNZUsers } from "../../NZUsers";

const FILTER_OP = "==" as const;

////////////////////////////////////////////////////////////////////
interface IEqidVsStencil {
    EQID: string;
    StencilName: string;
}

type IEqidVsStencils = IEqidVsStencil[];

function normalizeEqidVsStencils(value: unknown): IEqidVsStencils {
    if (Array.isArray(value)) {
        return value as IEqidVsStencils;
    }
    if (value && typeof value === "object") {
        const maybeEqidVsStencil = (value as { EQIDvsStencil?: unknown }).EQIDvsStencil;
        if (Array.isArray(maybeEqidVsStencil)) {
            return maybeEqidVsStencil as IEqidVsStencils;
        }
        const maybeRows = (value as { rows?: unknown }).rows;
        if (Array.isArray(maybeRows)) {
            return maybeRows as IEqidVsStencils;
        }
    }
    return [];
}
/////////////////////////////////////////////////////////////////

function toFilterJsonString(values: IFilterControlValues): string {
    return JSON.stringify(
        Object.entries(values ?? {}).map(([field, value]) => ({
            field,
            op: FILTER_OP,
            value: String(value),
        }))
    );
}

const SmDataContext = createContext<ISmData | undefined>(undefined);

function emptySelection(): IExplorerSelection {
    return { filterJson: {} };
}

function selectionCacheKey(selection: IExplorerSelection): string {
    return JSON.stringify({
        bid: selection.bid ?? "",
        cid: selection.cid ?? "",
        filterJson: selection.filterJson ?? {},
    });
}

function normalizeId(value: unknown): string | undefined {
    if (value === undefined || value === null || value === "") {
        return undefined;
    }
    return String(value);
}

function extractBidCid(node?: ITreeNode): Pick<IExplorerSelection, "bid" | "cid"> {
    if (!node) {
        return {};
    }
    const nodeType = String(node.NodeType ?? "").toLowerCase();
    if (nodeType === "root") {
        return {};
    }
    if (nodeType === "contact") {
        return {
            bid: normalizeId(node.bid ?? node.parentEntID),
            cid: normalizeId(node.cid ?? node.NodeEntID ?? node.key),
        };
    }
    if (nodeType === "business") {
        return {
            bid: normalizeId(node.bid ?? node.NodeEntID ?? node.key),
        };
    }
    return {
        bid: normalizeId(node.bid),
        cid: normalizeId(node.cid),
    };
}

function createEmptyCache(): ISmDatasetCache {
    return {
        businesses: [],
        ...emptyScopedDatasets(),
    };
}

function SmDataProvider({ children }: IAppContextWrapper) {
    const { authSession, featureRecords } = useMainAppContext();
    const [alertRecords, setAlertRecords] = useState<Record<string, any>[]>([]);
    const [selectedFeatureForHelp, setSelectedFeatureForHelpState] = useState<IFeatureForHelp>()
    const [businessSelectedNode, setBusinessSelectedNodeState] = useState<ITreeNode>()

    const setBusinessSelectedNode = useCallback((value: React.SetStateAction<ITreeNode | undefined>) => {
        setBusinessSelectedNodeState((prev) => {
            const node = typeof value === "function" ? value(prev) : value;
            if (prev === node) return prev;
            if (
                prev?.key && node?.key &&
                prev.key === node.key &&
                prev.NodeType === node.NodeType &&
                prev.status === node.status &&
                prev.Name === node.Name
            ) {
                return prev;
            }
            return node;
        });
    }, []);
    const [purchasedSkus, setPurchasedSkus] = useState<string[]>();

    const setSelectedFeatureForHelp = useCallback((value: React.SetStateAction<IFeatureForHelp | undefined>) => {
        setSelectedFeatureForHelpState((prev) => {
            const next = typeof value === "function" ? value(prev) : value;
            if (prev?.featureID === next?.featureID && prev?.featureName === next?.featureName) {
                return prev;
            }
            return next;
        });
    }, []);

    const setPurchasedSkusCallback = useCallback((value: React.SetStateAction<string[] | undefined>) => {
        setPurchasedSkus(value);
    }, []);



    // Derive bid from authSession for useActivities (bid maps to authSession.bid).
    const bid = String(authSession?.bid ?? "").trim();
    const { createActivity } = useActivities(bid);

    /**
     * Writes an activity-log document for the currently signed-in user.
     * All identity fields (bid, cid, displayName, username, email) are read
     * automatically from `authSession` stored in this context — the caller
     * only needs to supply the human-readable `message` string.
     *
     * Usage:
     *   // Login log
     *   await createActivityLog("User logged in");
     *   // Signout log
     *   await createActivityLog("User logged out");
     */
    const createActivityLog = useCallback(async (message: string): Promise<void> => {
        const cid = String(authSession?.cid ?? "").trim();
        if (!bid || !cid || !authSession) {
            // Not enough identity info to write a log — silently skip.
            return;
        }

        const now = new Date().toISOString();

        try {
            const result = await createActivity({
                bid,
                cid,
                activityid: `activity_${cid}_${Date.now()}`,
                message,
                monitorupdated: now,
                monitor: false,
                datecreated: now,
            });
            if (!result) {
                console.error("createActivityLog: createActivity returned null for message:", message);
                return;
            }

            if (!result.success) {
                console.error("createActivityLog failed:", result.error);
            }
        } catch (error) {
            console.error("createActivityLog error:", error);
        }
    }, [authSession, bid, createActivity]);

    const [userData, setUserData] = useState<IUserRecord[]>([]);

    const usersLoadedRef = useRef(false);

    const loadUsersOnce = useCallback(() => {
        if (usersLoadedRef.current) {
            return;
        }
        usersLoadedRef.current = true;
        getNZUsers()
            .then((nzUsers) => {
                const fromNZUsers: IUserRecord[] = (nzUsers || [])
                    .filter((u) => Boolean(u.email))
                    .map((u) => ({
                        email: String(u.email),
                        displayName: u.displayName,
                        uid: u.uid,
                    }));
                setUserData(fromNZUsers);
            })
            .catch((error) => {
                usersLoadedRef.current = false;
                console.error("Failed to fetch NZ users in MainAppProvider:", error);
            });
    }, []);

    useEffect(() => {
        loadUsersOnce();
    }, [loadUsersOnce]);

    const [datasets, setDatasets] = useState<ISmDatasetCache>(createEmptyCache);
    console.log('datasets ISmDatasetCache', datasets)
    const [selection, setSelection] = useState<IExplorerSelection>(emptySelection);
    const [filterJson, setFilterJson] = useState<string>(toFilterJsonString({})); // applied explorer filter json
    // console.log('filterJson SmDataProvider', filterJson)
    // console.log('selection SmDataProvider', selection)
    const [selectedNode, setSelectedNode] = useState<ITreeNode>();
    const [isBusinessesLoaded, setIsBusinessesLoaded] = useState(false);
    const [isScopedDatasetsLoaded, setIsScopedDatasetsLoaded] = useState(true);
    const businessesLoadedRef = useRef(false);
    const selectionKeyRef = useRef(selectionCacheKey(emptySelection()));

    ////////////////////////////////////////////load eqid vs stencils
    const [eqidVsStencils, setEqidVsStencils] = useState<IEqidVsStencils>([]);
    const [, setEqidVsStencilsError] = useState<string | null>(null);

    const options: IUseLoadRemoteJsonOptions<IEqidVsStencils> = {
        // specify the options here
        bucket: "n20-bucket-01",
        baseFolder: "vssfolder-01",
        fileName: "eqidvsstencil.json",
        onSuccess: (data) => {
            setEqidVsStencils(normalizeEqidVsStencils(data));
            setEqidVsStencilsError(null);
        },
        onError: (message) => {
            setEqidVsStencilsError(message);
            console.error("Failed to load eqidvsstencil.json:", message);
        }
    };

    useLoadRemoteJson(options);
    //////////////////////////////////////////////////////////////

    const getStencilName = useCallback((EQID: string): string | null => {
        console.log("Y-ServiceData: Getting stencil name for EQID:", EQID);
        try {
            if (!EQID || !Array.isArray(eqidVsStencils) || eqidVsStencils.length == 0) {
                return null;
            }
            const match = eqidVsStencils.find((item) => item.EQID === EQID);
            return match?.StencilName ?? null;
        }
        catch (error) {
            console.log("Y-ServiceData: Error occurred while getting stencil name for EQID:", EQID, "Error:", error);

            return null;
        }
    }, [eqidVsStencils]);

    const { getBusinesses, businesses, loading, error } = useBusinesses();
    console.log('businesses', businesses)

    const loadBusinessesOnce = useCallback(() => {
        if (businessesLoadedRef.current) {
            return;
        }
        businessesLoadedRef.current = true;
        void getBusinesses();
        loadProspects();
    }, [getBusinesses]);

    useEffect(() => {
        if (loading || !businesses) {
            return;
        }
        setDatasets((prev) => ({
            ...prev,
            businesses: FnMapToBusinessDocs(businesses),
        }));
        setIsBusinessesLoaded(true);
    }, [businesses, loading, error]);

    // -------------------------------------------------------------
    // Prospects dataset & hook integration
    // -------------------------------------------------------------
    const [prospects, setProspects] = useState<IProspectDoc[]>([]);
    const [isProspectsLoaded, setIsProspectsLoaded] = useState(false);
    const prospectsLoadedRef = useRef(false);

    const { getProspects, prospects: hookProspects, loading: isProspectsLoading, error: prospectsError } = useProspects();
    console.log('hookProspects', hookProspects)

    const loadProspectsOnce = useCallback(() => {
        if (prospectsLoadedRef.current) {
            return;
        }
        prospectsLoadedRef.current = true;
        void getProspects();
    }, [getProspects]);

    const loadProspects = useCallback(async (): Promise<void> => {
        prospectsLoadedRef.current = true;
        const res = await getProspects();
        if (res) {
            const prospectDocs = res as unknown as IProspectDoc[];
            setProspects(prospectDocs);
            setDatasets((prev) => ({
                ...prev,
                prospects: prospectDocs,
            }));
            setIsProspectsLoaded(true);
        }
    }, [getProspects]);

    useEffect(() => {
        if (isProspectsLoading || !hookProspects) {
            return;
        }
        const prospectDocs = hookProspects as unknown as IProspectDoc[];
        setProspects(prospectDocs);
        setDatasets((prev) => ({
            ...prev,
            prospects: prospectDocs,
        }));
        setIsProspectsLoaded(true);
    }, [hookProspects, isProspectsLoading, prospectsError]);

    useEffect(() => {
        if (prospectsError) {
            prospectsLoadedRef.current = false;
            console.error("Failed to load prospects:", prospectsError);
        }
    }, [prospectsError]);

    const checkIsProspectMenu = useCallback((featureId?: string): boolean => {
        if (!featureId) return false;
        if (FnIsProspectMenuFeature(featureId)) return true;
        if (featureRecords?.length) {
            const cleanId = String(featureId).trim();
            const item = featureRecords.find(
                (f) => String(f._Feature ?? f.Feature ?? f.EntID ?? "").trim() === cleanId
            );
            if (item) {
                const menuId = String(item.MenuID ?? "").trim();
                const label = String(item.Label ?? "").trim().toLowerCase();
                if (menuId === ProspectEnums.Prospect || menuId === "250" || label === "prospect") {
                    return true;
                }
            }
        }
        return false;
    }, [featureRecords]);

    // When prospects menu is selected, call hook and load the data into context
    useEffect(() => {
        const featureId = selectedFeatureForHelp?.featureID;
        if (checkIsProspectMenu(featureId)) {
            loadProspectsOnce();
            return;
        }
        if (typeof window !== "undefined") {
            const match = window.location.pathname.match(/\/feature\/([^/]+)/);
            const pathFeatureId = match ? match[1] : undefined;
            if (checkIsProspectMenu(pathFeatureId)) {
                loadProspectsOnce();
            }
        }
    }, [selectedFeatureForHelp?.featureID, checkIsProspectMenu, loadProspectsOnce]);

    const setExplorerSelection = useCallback((node: ITreeNode | undefined, nextFilterJson: IFilterControlValues) => {
        const { bid, cid } = extractBidCid(node);
        const appliedFilterJson = nextFilterJson ?? {};
        const filterJsonString = toFilterJsonString(appliedFilterJson);
        setFilterJson((prev) => (prev === filterJsonString ? prev : filterJsonString));
        const nextSelection: IExplorerSelection = {
            bid,
            cid,
            filterJson: appliedFilterJson,
        };
        const nextKey = selectionCacheKey(nextSelection);
        if (nextKey === selectionKeyRef.current) {
            setSelectedNode((prev) => (prev?.key && node?.key && prev.key === node.key && prev.NodeType === node.NodeType ? prev : node));
            return;
        }
        selectionKeyRef.current = nextKey;
        setSelectedNode((prev) => (prev?.key && node?.key && prev.key === node.key && prev.NodeType === node.NodeType ? prev : node));
        setSelection(nextSelection);
        setIsScopedDatasetsLoaded(false);
        setDatasets((prev) => ({
            businesses: prev.businesses,
            ...emptyScopedDatasets(),
            contacts: prev.contacts,
            prospects: prev.prospects,
        }));
        const scoped = FnLoadScopedDatasets(nextSelection);
        setDatasets((prev) => {
            const hasRealContacts = nextSelection.bid
                ? prev.contacts.some((c) => c.bid === nextSelection.bid)
                : false;
            return {
                businesses: prev.businesses,
                ...scoped,
                contacts: hasRealContacts ? prev.contacts : scoped.contacts,
                prospects: prev.prospects,
            };
        });
        setIsScopedDatasetsLoaded(true);
    }, []);

    const setFilterJsonValue = useCallback((nextFilterJson: IFilterControlValues) => {
        const appliedFilterJson = nextFilterJson ?? {};
        const filterJsonString = toFilterJsonString(appliedFilterJson);
        setFilterJson((prev) => (prev === filterJsonString ? prev : filterJsonString));
        setSelection((prev) => ({
            ...prev,
            filterJson: appliedFilterJson,
        }));
    }, []);

    const updateDataset = useCallback(<K extends CollectionName>(name: K, records: ICollectionDocMap[K][]) => {
        setDatasets((prev) => ({
            ...prev,
            [name]: records,
        }));
    }, []);

    const getContactsForTree = useCallback((bid: string, filterJson: IFilterControlValues): IContactDoc[] => {
        const pool = [
            ...(datasets.contacts ?? []),
        ];
        const seen = new Set<string>();
        const uniqueContacts: IContactDoc[] = [];
        for (const c of pool) {
            const cid = String(c.cid || (c as any).EntID || (c as any).id || '').trim().toLowerCase();
            if (cid) {
                if (!seen.has(cid)) {
                    seen.add(cid);
                    uniqueContacts.push(c);
                }
            } else {
                uniqueContacts.push(c);
            }
        }
        return filterContactRecords(uniqueContacts, filterJson, bid || undefined);
    }, [datasets.contacts]);

    // -------------------------------------------------------------
    // Order Processing Contacts
    // -------------------------------------------------------------
    const [fromsales, setFromsales] = useState<IContactDoc | undefined>();
    const [fromsupport, setFromsupport] = useState<IContactDoc | undefined>();
    const [contact, setContact] = useState<IContactDoc | undefined>();
    const [billto, setBillto] = useState<IContactDoc | undefined>();
    const [shipto, setShipto] = useState<IContactDoc | undefined>();

    const PopulateContactsForOrderProcessing = useCallback((overrides?: {
        contactCid?: string;
        billtoCid?: string;
        shiptoCid?: string;
        tenantBid?: string;
        userBid?: string;
    }) => {
        // 1. Tenant Shortname & Bid
        const tenantShortName = String(
            authSession?.tenantNickname || ''
        ).trim();

        const matchingTenantBusiness = (datasets.businesses ?? []).find((b) =>
            String(b.bid || '').toLowerCase() === tenantShortName.toLowerCase()
        );
        const tenantBid = matchingTenantBusiness?.bid || "";

        // 2. All available contacts pool
        const allContactsPool: IContactDoc[] = [
            ...(datasets.contacts ?? []),
            ...getFullContactsCached(),
        ];

        // 3. fromsales: using { bid: bid of tenant-shortname, cid: sales@netzoom.com }
        const salesContact = allContactsPool.find((c) =>
            String(c.bid || '').toLowerCase() === tenantBid.toLowerCase() &&
            String(c.cid || '').toLowerCase() === 'sales@netzoom.com'
        );

        const resolvedFromsales: IContactDoc | undefined = salesContact ?? undefined

        // 4. fromsupport: using { bid: bid of tenant-shortname, cid: support@netzoom.com }
        const supportContact = allContactsPool.find((c) =>
            String(c.bid || '').toLowerCase() === tenantBid.toLowerCase() &&
            String(c.cid || '').toLowerCase() === 'support@netzoom.com'
        );

        const resolvedFromsupport: IContactDoc | undefined = supportContact ?? undefined

        // 5. contact: using { bid: bid of login user, cid: <cid of login user> }
        const userBid = String(
            authSession?.bid
        ).trim();

        const userCid = String(
            authSession?.cid
        ).trim();

        const foundUserContact = userBid && userCid
            ? allContactsPool.find((c) =>
                String(c.bid || '').toLowerCase() === userBid.toLowerCase() &&
                String(c.cid || '').toLowerCase() === userCid.toLowerCase()
            )
            : undefined;

        const resolvedContact: IContactDoc | undefined = foundUserContact ?? undefined

        // 6. billto: (if billto not found set same as for contact), using { bid: bid of login user, cid: <cid of billto user> }
        const targetBilltoCid = overrides?.billtoCid ? String(overrides.billtoCid).trim().toLowerCase() : '';
        const billtoContact = allContactsPool.find((c) => {
            const matchBid = userBid ? String(c.bid || '').toLowerCase() === userBid.toLowerCase() : true;
            if (!matchBid) return false;
            const contactType = String(c.ctype || (c as unknown as Record<string, unknown>).contacttype || '').toLowerCase();
            if (targetBilltoCid) {
                return contactType === 'billto' && String(c.cid || '').toLowerCase() === targetBilltoCid;
            }
            return contactType === 'billto';
        });

        const resolvedBillto: IContactDoc | undefined = billtoContact ?? resolvedContact;

        // 7. shipto: (if shipto not found set same as for contact), using { bid: bid of login user, cid: <cid of shipto user> }
        const targetShiptoCid = overrides?.shiptoCid ? String(overrides.shiptoCid).trim().toLowerCase() : '';
        const shiptoContact = allContactsPool.find((c) => {
            const matchBid = userBid ? String(c.bid || '').toLowerCase() === userBid.toLowerCase() : true;
            if (!matchBid) return false;
            const contactType = String(c.ctype || (c as unknown as Record<string, unknown>).contacttype || '').toLowerCase();
            if (targetShiptoCid) {
                return contactType === 'shipto' && String(c.cid || '').toLowerCase() === targetShiptoCid;
            }
            return contactType === 'shipto';
        });

        const resolvedShipto: IContactDoc | undefined = shiptoContact ?? resolvedContact;

        setFromsales(resolvedFromsales);
        setFromsupport(resolvedFromsupport);
        setContact(resolvedContact);
        setBillto(resolvedBillto);
        setShipto(resolvedShipto);

        return {
            fromsales: resolvedFromsales,
            fromsupport: resolvedFromsupport,
            contact: resolvedContact,
            billto: resolvedBillto,
            shipto: resolvedShipto,
        };
    }, [authSession, datasets.businesses, datasets.contacts, selection.bid, selection.selectedtenantshortname]);

    useEffect(() => {
        PopulateContactsForOrderProcessing();
    }, [PopulateContactsForOrderProcessing]);

    const contextValue = useMemo((): ISmData => ({
        userData,
        setUserData,
        loadUsersOnce,
        selectedFeatureForHelp,
        setSelectedFeatureForHelp,
        businessSelectedNode,
        setBusinessSelectedNode,
        createActivityLog,
        purchasedSkus,
        alertRecords,
        setAlertRecords,
        setPurchasedSkus: setPurchasedSkusCallback,
        getPurchasedSkus: () => purchasedSkus,
        datasets,
        selection,
        filterJson,
        selectedNode,
        isBusinessesLoaded,
        isScopedDatasetsLoaded,
        loadBusinessesOnce,
        setExplorerSelection,
        setFilterJson: setFilterJsonValue,
        updateDataset,
        getContactsForTree,
        setDatasets,
        getStencilName,
        prospects,
        setProspects,
        prospectsData: prospects,
        setProspectsData: setProspects,
        isProspectsLoaded,
        isProspectsLoading,
        loadProspectsOnce,
        loadProspects,
        fromsales,
        setFromsales,
        fromsupport,
        setFromsupport,
        contact,
        setContact,
        billto,
        setBillto,
        shipto,
        setShipto,
        PopulateContactsForOrderProcessing,
    }), [
        userData,
        setUserData,
        loadUsersOnce,
        selectedFeatureForHelp,
        setSelectedFeatureForHelp,
        businessSelectedNode,
        setBusinessSelectedNode,
        createActivityLog,
        purchasedSkus,
        alertRecords,
        setAlertRecords,
        setPurchasedSkusCallback,
        datasets,
        selection,
        filterJson,
        selectedNode,
        isBusinessesLoaded,
        isScopedDatasetsLoaded,
        loadBusinessesOnce,
        setExplorerSelection,
        setFilterJsonValue,
        updateDataset,
        getContactsForTree,
        setDatasets,
        getStencilName,
        prospects,
        setProspects,
        isProspectsLoaded,
        isProspectsLoading,
        loadProspectsOnce,
        loadProspects,
        fromsales,
        setFromsales,
        fromsupport,
        setFromsupport,
        contact,
        setContact,
        billto,
        setBillto,
        shipto,
        setShipto,
        PopulateContactsForOrderProcessing,
    ]);

    return (
        <SmDataContext.Provider value={contextValue}>
            {children}
        </SmDataContext.Provider>
    );
}

export { SmDataContext, SmDataProvider };
