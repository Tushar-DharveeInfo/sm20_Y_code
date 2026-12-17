
import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBusinesses, useProspects } from "@n20a/libfsdb";
import { setCachedBusinessesForActivity } from "../../allcommon/basic/FnLogActivity";
import { IAppContextWrapper } from "../allinterface/IAppContextWrapper";
import { IExplorerSelection, ISmData, ISmDatasetCache } from "../allinterface/ISmData";
import type { CollectionName, ICollectionDocMap, IContactDoc } from "@n20a/libfsdb";
import type { IFilterControlValues } from "../../allinterface/searchfilter/IFilterFormContainer";
import type { ITreeNode } from "../../allinterface/tree/ITreeControl";
import { emptyScopedDatasets, FnLoadScopedDatasets } from "../../allcommon/dataset/FnFilterScopedDataset";
import { FnMapToBusinessDocs } from "../../allcommon/dataset/FnMapToBusinessDoc";
import { filterContactRecords } from "../../allcommon/searchfilter/FnFilterBusinessContactRecords";

import { useLoadRemoteJson, type IUseLoadRemoteJsonOptions } from "../../allcommon/LoadRemoteJsonHooks";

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
        prospects: [],
        ...emptyScopedDatasets(),
    };
}

function SmDataProvider({ children }: IAppContextWrapper) {
    const [datasets, setDatasets] = useState<ISmDatasetCache>(createEmptyCache);
    const [selection, setSelection] = useState<IExplorerSelection>(emptySelection);
    const [filterJson, setFilterJson] = useState<string>(toFilterJsonString({})); // applied explorer filter json
    // console.log('filterJson SmDataProvider', filterJson)
    // console.log('selection SmDataProvider', selection)
    const [selectedNode, setSelectedNode] = useState<ITreeNode>();
    const [isBusinessesLoaded, setIsBusinessesLoaded] = useState(false);
    const [isProspectsLoaded, setIsProspectsLoaded] = useState(false);
    const [isScopedDatasetsLoaded, setIsScopedDatasetsLoaded] = useState(true);
    const businessesLoadedRef = useRef(false);
    const prospectsLoadedRef = useRef(false);
    const selectionKeyRef = useRef(selectionCacheKey(emptySelection()));

    ////////////////////////////////////////////load eqid vs stencils
    const [eqidVsStencils, setEqidVsStencils] = useState<IEqidVsStencils>([]);
    const [eqidVsStencilsError, setEqidVsStencilsError] = useState<string | null>(null);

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
    const { getProspects, prospects, loading: prospectsLoading, error: prospectsError } = useProspects();

    const loadBusinessesOnce = useCallback(() => {
        if (businessesLoadedRef.current) {
            return;
        }
        businessesLoadedRef.current = true;
        void getBusinesses();
    }, [getBusinesses]);

    /** Load prospects once per session and keep them in their own cache, separate from businesses. */
    const loadProspectsOnce = useCallback(() => {
        if (prospectsLoadedRef.current) {
            return;
        }
        prospectsLoadedRef.current = true;
        void getProspects();
    }, [getProspects]);

    useEffect(() => {
        if (loading || !businesses) {
            return;
        }
        const mappedBusinesses = FnMapToBusinessDocs(businesses);
        setCachedBusinessesForActivity(mappedBusinesses);
        setDatasets((prev) => ({
            ...prev,
            businesses: mappedBusinesses,
        }));
        setIsBusinessesLoaded(true);
    }, [businesses, loading, error]);

    useEffect(() => {
        if (prospectsLoading || !prospects) {
            return;
        }
        setDatasets((prev) => ({
            ...prev,
            prospects: FnMapToBusinessDocs(prospects),
        }));
        setIsProspectsLoaded(true);
    }, [prospects, prospectsLoading, prospectsError]);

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
            prospects: prev.prospects,
            ...emptyScopedDatasets(),
            contacts: prev.contacts,
        }));
        const scoped = FnLoadScopedDatasets(nextSelection);
        setDatasets((prev) => {
            const hasRealContacts = nextSelection.bid
                ? prev.contacts.some((c) => c.bid === nextSelection.bid)
                : false;
            return {
                businesses: prev.businesses,
                prospects: prev.prospects,
                ...scoped,
                contacts: hasRealContacts ? prev.contacts : scoped.contacts,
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

    const contextValue = useMemo((): ISmData => ({
        datasets,
        selection,
        filterJson,
        selectedNode,
        isBusinessesLoaded,
        isProspectsLoaded,
        isScopedDatasetsLoaded,
        loadBusinessesOnce,
        loadProspectsOnce,
        setExplorerSelection,
        setFilterJson: setFilterJsonValue,
        updateDataset,
        getContactsForTree,
        setDatasets,
        getStencilName
    }), [
        datasets,
        selection,
        filterJson,
        selectedNode,
        isBusinessesLoaded,
        isProspectsLoaded,
        isScopedDatasetsLoaded,
        loadBusinessesOnce,
        loadProspectsOnce,
        setExplorerSelection,
        setFilterJsonValue,
        updateDataset,
        getContactsForTree,
        setDatasets,
        getStencilName
    ]);

    return (
        <SmDataContext.Provider value={contextValue}>
            {children}
        </SmDataContext.Provider>
    );
}

export { SmDataContext, SmDataProvider };
