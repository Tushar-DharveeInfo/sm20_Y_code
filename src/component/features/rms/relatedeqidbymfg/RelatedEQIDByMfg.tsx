import { useCallback, useEffect, useRef, useState } from 'react';
import type { Key } from 'rc-tree/lib/interface';
import type { IEqidRelation } from '@n20a/libform';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { RmsEnums } from '../../../constants/Feature';
import type { IExpandedNodeInfo, ISelectedNodeInfo, ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import type { IFeatureTree } from '../../../shared/allinterface/tree/ITreeForHierarchicalDataContainer';
import type { IView } from '../../../shared/allinterface/deviceview/IView';
import type { IPropertyTabData, IShapeRecord } from '../reviewrmslibrary/rmsdevicelibrary/IDeviceModel';
import { transformDeviceData } from '../../../shared/allcommon/devicemodel/FnExtractKeyObjects';
import { TreeForHierarchicalDataContainer } from '../../../shared/tree/treeforhierarchicaldatacontainer/TreeForHierarchicalDataContainer';
import { TreeNodeIcon } from '../../../shared/tree/treenodeicon/TreeNodeIcon';
import { Label } from '../../../shared/basic/label/Label';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { SearchControl } from '../../../shared/searchfilter/searchcontrol/SearchControl';
import { FnSearchKeywordInLocalTree } from '../../../shared/allcommon/tree/FnSearchKeywordInLocalTree';
import { FnSearchByKeyValueInTree } from '../../../shared/allcommon/tree/FnSearchByKeyValueInTree';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import {
    buildShapeSvgPath,
    downloadRmsFileText,
    extractEqid,
    extractEqType,
    extractMfgAcronym,
    extractMfgName,
    extractProdLine,
    extractProdNo,
    extractRelatedEqid,
    getAllMfg,
    getEQIDDetails,
    getMfgEQTypes,
    getMfgProdNo,
    getMfgProductLine,
    getRelatedEQID,
    getShape,
    type RmsRecord,
} from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import { PropertyTab } from '../reviewrmslibrary/rmsdevicelibrary/PropertyTab';
import EditRelatedEqid from './EditRelatedEqid';

export interface IRelateEQIDProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
}

const ROOT_KEY = 'root-related-eqid';

const treePropsConfig: IFeatureTree = {
    hideKebabMenu: true,
    hideCopyIcon: true,
    allowIcon: true,
    instanceName: 'nz-relate-eqid-tree',
};

type RelateNodeLevel = 'Root' | 'Manufacturer' | 'ProductLine' | 'MfgEQType' | 'ProductNumber' | 'EQID';

const SHAPE_VIEW_MAP: Record<string, { shortName: string; label: string }> = {
    F: { shortName: 'F', label: 'Front' },
    FRONT: { shortName: 'F', label: 'Front' },
    R: { shortName: 'R', label: 'Rear' },
    REAR: { shortName: 'R', label: 'Rear' },
    T: { shortName: 'T', label: 'Top' },
    TOP: { shortName: 'T', label: 'Top' },
    I: { shortName: 'I', label: 'Icon' },
    ICON: { shortName: 'I', label: 'Icon' },
    '3D': { shortName: '3D', label: '3D' },
};

function getShapeViewMeta(shapeIdOrShort: string): { shortName: string; label: string } {
    const trimmed = shapeIdOrShort?.trim() ?? '';
    if (!trimmed) return { shortName: 'F', label: 'Front' };
    const upper = trimmed.toUpperCase();
    if (SHAPE_VIEW_MAP[upper]) return SHAPE_VIEW_MAP[upper];
    if (!/\s/.test(trimmed)) {
        const suffix = upper.slice(-1);
        if (SHAPE_VIEW_MAP[suffix]) return SHAPE_VIEW_MAP[suffix];
    }
    return { shortName: trimmed, label: trimmed };
}

function buildFlatPropertiesGroup(row: RmsRecord): IPropertyTabData {
    const sectionLabels: Array<{ key: string; label: string }> = [
        { key: 'DeviceJson', label: 'Device' },
        { key: 'AttrJson', label: 'Attributes' },
        { key: 'DimJson', label: 'Dimensions' },
        { key: 'PwrHeatTempJson', label: 'Power / Heat / Temp' },
        { key: 'RackDimJson', label: 'Rack Dimensions' },
        { key: 'ConnectorsJson', label: 'Connectors' },
        { key: 'URLJson', label: 'URL' },
    ];

    const groups: IPropertyTabData = [];
    for (const { key, label } of sectionLabels) {
        const sectionVal = row[key];
        if (!Array.isArray(sectionVal) || !sectionVal.length) continue;
        const rawFields: Array<{ PName: string; PropertyValue: string; PropertyDescription: string; PropertyLabel: string }> = [];
        sectionVal.forEach((entry, idx) => {
            if (!entry || typeof entry !== 'object') return;
            for (const [fieldKey, fieldVal] of Object.entries(entry as RmsRecord)) {
                if (fieldVal === null || fieldVal === undefined || fieldVal === '') continue;
                const suffix = sectionVal.length > 1 ? ` (${idx + 1})` : '';
                rawFields.push({
                    PName: `${fieldKey}${suffix}`,
                    PropertyValue: String(fieldVal),
                    PropertyDescription: fieldKey,
                    PropertyLabel: `${fieldKey}${suffix}`,
                });
            }
        });
        if (rawFields.length) {
            groups.push({
                TableName: key,
                TableLabel: label,
                Description: label,
                Properties: JSON.stringify(rawFields),
            });
        }
    }
    return groups;
}

function createViewsForShape(data: IShapeRecord[], selectedEqid: string): IView[] {
    return data
        .filter((item): item is IShapeRecord & { ViewShortName: string } =>
            typeof item.ViewShortName === 'string' && item.ViewShortName.length > 0
        )
        .sort((a, b) => a.ViewShortName.localeCompare(b.ViewShortName))
        .map((item) => ({
            svg: item.bSVG?.trim() ?? '',
            viewTitle: selectedEqid,
            uniqueName: `svg_${item.ShapeID}_${item.ViewShortName}`,
            tab: {
                label: getShapeViewMeta(item.ViewShortName).label,
                tooltip: getShapeViewMeta(item.ViewShortName).label,
            },
        }));
}

interface IRelateTreeNode extends ITreeNode {
    relateLevel?: RelateNodeLevel;
    mfgName?: string;
    mfgAcronym?: string;
    prodLine?: string;
    eqType?: string;
    prodNo?: string;
}

function makeTreeNode(params: {
    key: string;
    name: string;
    level: RelateNodeLevel;
    parentKey: string | null;
    stepNo: number;
    hasChildren: boolean;
    children?: IRelateTreeNode[];
    mfgName?: string;
    mfgAcronym?: string;
    prodLine?: string;
    eqType?: string;
    prodNo?: string;
    eqid?: string;
}): IRelateTreeNode {
    const node: IRelateTreeNode = {
        key: params.key,
        NodeEntID: params.key,
        EntID: params.key,
        NodeEntityname: params.level,
        NodeType: params.level,
        Name: params.name,
        Description: params.name,
        NodeState: null,
        IsAuthorized: false,
        title: params.name,
        icon: null,
        children: params.children ?? [],
        treetype: params.level,
        Type: params.level,
        parentEntID: params.parentKey,
        stepNo: params.stepNo,
        HasChildren: params.hasChildren ? 1 : 0,
        isLeaf: !params.hasChildren,
        checkable: false,
        relateLevel: params.level,
        mfgName: params.mfgName,
        mfgAcronym: params.mfgAcronym,
        prodLine: params.prodLine,
        eqType: params.eqType,
        prodNo: params.prodNo,
        EQID: params.eqid,
    };
    node.icon = TreeNodeIcon(node, treePropsConfig.instanceName ?? '');
    return node;
}

function updateNodeChildrenInTree(
    nodes: IRelateTreeNode[],
    targetKey: string,
    children: IRelateTreeNode[]
): IRelateTreeNode[] {
    return nodes.map((node) => {
        if (String(node.key) === targetKey) {
            return {
                ...node,
                children,
                HasChildren: children.length > 0 ? 1 : 0,
                isLeaf: children.length === 0,
            };
        }
        if (node.children?.length) {
            return {
                ...node,
                children: updateNodeChildrenInTree(node.children as IRelateTreeNode[], targetKey, children),
            };
        }
        return node;
    });
}

function findNodeByKey(nodes: IRelateTreeNode[], targetKey: string): IRelateTreeNode | null {
    for (const node of nodes) {
        if (String(node.key) === targetKey) return node;
        if (node.children?.length) {
            const found = findNodeByKey(node.children as IRelateTreeNode[], targetKey);
            if (found) return found;
        }
    }
    return null;
}

const RelatedEQIDByMfg = (props: IRelateEQIDProps) => {
    const {
        uniqueName = 'feature-rms-relate-eqid',
        featureId = RmsEnums.RelatedEQIDByMfg,
        headerText = 'Relate EQID',
    } = props;

    const statusBarContext = useStatusBarContext();
    const statusBarRef = useRef(statusBarContext);
    statusBarRef.current = statusBarContext;

    const [treeData, setTreeData] = useState<IRelateTreeNode[]>([]);
    const [expandedKeys, setExpandedKeys] = useState<Key[]>([ROOT_KEY]);
    const [selectedKeys, setSelectedKeys] = useState<Key[]>([]);
    const [isLoadingMfg, setIsLoadingMfg] = useState<boolean>(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [searchText, setSearchText] = useState<string>('');
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    const [noResultOpen, setNoResultOpen] = useState<boolean>(false);
    const [selectedEqid, setSelectedEqid] = useState<string>('');
    const [selectedNodeName, setSelectedNodeName] = useState<string>('');
    const [selectedNodeLevel, setSelectedNodeLevel] = useState<RelateNodeLevel | undefined>(undefined);
    const [relatedRecords, setRelatedRecords] = useState<IEqidRelation[]>([]);
    const [propertyTabData, setPropertyTabData] = useState<IPropertyTabData>([]);
    const [views, setViews] = useState<IView[]>([]);
    const [selectedTabViewName, setSelectedTabViewName] = useState<string>('Front');
    const [isLoadingViews, setIsLoadingViews] = useState<boolean>(false);
    const [isLoadingProperties, setIsLoadingProperties] = useState<boolean>(false);
    const [isLoadingRelated, setIsLoadingRelated] = useState<boolean>(false);
    const relatedRequestIdRef = useRef<number>(0);
    const propertyRequestIdRef = useRef<number>(0);

    const treeDataRef = useRef<IRelateTreeNode[]>([]);
    treeDataRef.current = treeData;

    const loadedKeysRef = useRef<Set<string>>(new Set());
    const loadingKeysRef = useRef<Set<string>>(new Set());

    // Fetch child nodes for a Manufacturer, ProductLine, or MfgEQType node
    const fetchChildrenForNode = useCallback(async (node: IRelateTreeNode): Promise<IRelateTreeNode[]> => {
        const targetKey = String(node.key ?? '');
        const level = node.relateLevel ?? (node.treetype as RelateNodeLevel | undefined);
        const mfgName = String(node.mfgName ?? '').trim();

        if (!targetKey || !level || !mfgName) {
            return [];
        }

        if (level === 'Manufacturer') {
            const rows = await getMfgProductLine(mfgName);
            const seen = new Set<string>();
            const prodLines: string[] = [];
            for (const row of rows ?? []) {
                const pl = extractProdLine(row).trim();
                if (!pl || seen.has(pl.toLowerCase())) continue;
                seen.add(pl.toLowerCase());
                prodLines.push(pl);
            }
            prodLines.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

            return prodLines.map((pl) =>
                makeTreeNode({
                    key: `pl::${mfgName}::${pl}`,
                    name: pl,
                    level: 'ProductLine',
                    parentKey: targetKey,
                    stepNo: 2,
                    hasChildren: true,
                    mfgName,
                    mfgAcronym: node.mfgAcronym,
                    prodLine: pl,
                })
            );
        }

        if (level === 'ProductLine') {
            const prodLine = String(node.prodLine ?? node.Name ?? '').trim();
            const rows = await getMfgEQTypes(mfgName, prodLine);
            const seen = new Set<string>();
            const eqTypes: string[] = [];
            for (const row of rows ?? []) {
                const et = extractEqType(row).trim();
                if (!et || seen.has(et.toLowerCase())) continue;
                seen.add(et.toLowerCase());
                eqTypes.push(et);
            }
            eqTypes.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

            return eqTypes.map((et) =>
                makeTreeNode({
                    key: `mty::${mfgName}::${prodLine}::${et}`,
                    name: et,
                    level: 'MfgEQType',
                    parentKey: targetKey,
                    stepNo: 3,
                    hasChildren: true,
                    mfgName,
                    mfgAcronym: node.mfgAcronym,
                    prodLine,
                    eqType: et,
                })
            );
        }

        if (level === 'MfgEQType') {
            const prodLine = String(node.prodLine ?? '').trim();
            const eqType = String(node.eqType ?? node.Name ?? '').trim();
            const rows = await getMfgProdNo(mfgName, prodLine, eqType);

            // Group EQIDs under each Product No node
            const prodMap = new Map<string, { prodNo: string; eqids: string[] }>();
            for (const row of rows ?? []) {
                const prodNo = extractProdNo(row).trim();
                const eqid = extractEqid(row).trim();
                const keyLabel = prodNo || eqid;
                if (!keyLabel) continue;
                const mapKey = keyLabel.toLowerCase();
                let entry = prodMap.get(mapKey);
                if (!entry) {
                    entry = { prodNo: keyLabel, eqids: [] };
                    prodMap.set(mapKey, entry);
                }
                if (eqid && !entry.eqids.some((e) => e.toLowerCase() === eqid.toLowerCase())) {
                    entry.eqids.push(eqid);
                }
            }

            const sortedProds = Array.from(prodMap.values()).sort((a, b) =>
                a.prodNo.localeCompare(b.prodNo, undefined, { sensitivity: 'base' })
            );

            return sortedProds.map((entry) => {
                const prodKey = `pno::${mfgName}::${prodLine}::${eqType}::${entry.prodNo}`;
                const eqidChildren = entry.eqids
                    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
                    .map((eqid) =>
                        makeTreeNode({
                            key: `eqid::${prodKey}::${eqid}`,
                            name: eqid,
                            level: 'EQID',
                            parentKey: prodKey,
                            stepNo: 5,
                            hasChildren: false,
                            mfgName,
                            mfgAcronym: node.mfgAcronym,
                            prodLine,
                            eqType,
                            prodNo: entry.prodNo,
                            eqid,
                        })
                    );

                return makeTreeNode({
                    key: prodKey,
                    name: entry.prodNo,
                    level: 'ProductNumber',
                    parentKey: targetKey,
                    stepNo: 4,
                    hasChildren: eqidChildren.length > 0,
                    children: eqidChildren,
                    mfgName,
                    mfgAcronym: node.mfgAcronym,
                    prodLine,
                    eqType,
                    prodNo: entry.prodNo,
                    eqid: entry.eqids[0],
                });
            });
        }

        return [];
    }, []);

    // Auto-expand single-child nodes down the hierarchy until multiple (or 0/leaf) nodes are reached,
    // and select the final leaf/first-of-multiple node (or fallbackKey if no children).
    const autoExpandSingleChain = useCallback(async (initialChildren: IRelateTreeNode[], fallbackKey?: string) => {
        const extraExpandedKeys: Key[] = [];
        let currentChildren = initialChildren;
        let lastExpandedKey: string | undefined = fallbackKey;

        while (currentChildren.length === 1) {
            const singleChild = currentChildren[0];
            const childKey = String(singleChild.key ?? '');
            const childLevel = singleChild.relateLevel ?? (singleChild.treetype as RelateNodeLevel | undefined);

            if (!childKey || singleChild.isLeaf || childLevel === 'EQID') {
                break;
            }

            extraExpandedKeys.push(childKey);
            lastExpandedKey = childKey;

            if (childLevel === 'ProductNumber') {
                currentChildren = (singleChild.children ?? []) as IRelateTreeNode[];
                continue;
            }

            if (loadedKeysRef.current.has(childKey)) {
                const existingNode = findNodeByKey(treeDataRef.current, childKey);
                currentChildren = (existingNode?.children ?? singleChild.children ?? []) as IRelateTreeNode[];
                continue;
            }

            loadingKeysRef.current.add(childKey);
            try {
                const nextChildren = await fetchChildrenForNode(singleChild);
                loadedKeysRef.current.add(childKey);
                setTreeData((prev) => updateNodeChildrenInTree(prev, childKey, nextChildren));
                currentChildren = nextChildren;
            } finally {
                loadingKeysRef.current.delete(childKey);
            }
        }

        if (extraExpandedKeys.length > 0) {
            setExpandedKeys((prev) => Array.from(new Set([...prev, ...extraExpandedKeys])));
        }

        const keyToSelect = currentChildren.length > 0
            ? String(currentChildren[0].key ?? '')
            : lastExpandedKey;
        if (keyToSelect) {
            setSelectedKeys([keyToSelect]);
        }
    }, [fetchChildrenForNode]);

    // Load Root -> Manufacturers on mount via RMS_spGetAllMfg
    useEffect(() => {
        let cancelled = false;
        const loadRootManufacturers = async () => {
            setIsLoadingMfg(true);
            setLoadError(null);
            statusBarRef.current?.setIsLoading?.(true);
            try {
                const rows = await getAllMfg();
                if (cancelled) return;

                const seenMfg = new Set<string>();
                const mfgList: Array<{ name: string; acronym: string }> = [];
                for (const row of rows ?? []) {
                    const name = extractMfgName(row).trim();
                    const acronym = extractMfgAcronym(row).trim();
                    const dedupKey = name.toLowerCase();
                    if (!name || seenMfg.has(dedupKey)) continue;
                    seenMfg.add(dedupKey);
                    mfgList.push({ name, acronym });
                }

                mfgList.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

                const mfgNodes = mfgList.map((m) =>
                    makeTreeNode({
                        key: `mfg::${m.name}`,
                        name: m.name,
                        level: 'Manufacturer',
                        parentKey: ROOT_KEY,
                        stepNo: 1,
                        hasChildren: true,
                        mfgName: m.name,
                        mfgAcronym: m.acronym,
                    })
                );

                const rootNode = makeTreeNode({
                    key: ROOT_KEY,
                    name: 'Related EQID',
                    level: 'Root',
                    parentKey: null,
                    stepNo: 0,
                    hasChildren: mfgNodes.length > 0,
                    children: mfgNodes,
                });

                loadedKeysRef.current.add(ROOT_KEY);
                setTreeData([rootNode]);
                setExpandedKeys([ROOT_KEY]);

                if (mfgNodes.length === 1) {
                    await autoExpandSingleChain(mfgNodes, ROOT_KEY);
                } else {
                    setSelectedKeys([ROOT_KEY]);
                }
            } catch (err) {
                console.error('RelateEQID: getAllMfg failed', err);
                const msg = err instanceof Error ? err.message : 'Failed to load manufacturers.';
                if (!cancelled) {
                    setLoadError(msg);
                    setTreeData([]);
                    setExpandedKeys([ROOT_KEY]);
                }
            } finally {
                if (!cancelled) {
                    setIsLoadingMfg(false);
                }
                statusBarRef.current?.setIsLoading?.(false);
            }
        };

        void loadRootManufacturers();
        return () => {
            cancelled = true;
        };
    }, [autoExpandSingleChain]);

    // Lazy-load child nodes when a node is expanded, auto-expanding single-child chains
    const handleNodeExpand = useCallback(async (nextExpandedKeys: Key[], info: IExpandedNodeInfo) => {
        setExpandedKeys(nextExpandedKeys);
        if (!info.expanded) return;

        const targetKey = String(info.node.key ?? '');
        if (!targetKey || loadingKeysRef.current.has(targetKey)) {
            return;
        }

        const currentNode = findNodeByKey(treeDataRef.current, targetKey) ?? (info.node as IRelateTreeNode);
        const level = currentNode.relateLevel ?? (currentNode.treetype as RelateNodeLevel | undefined);

        if (!level || level === 'Root' || level === 'EQID') {
            return;
        }

        if (level === 'ProductNumber') {
            await autoExpandSingleChain((currentNode.children ?? []) as IRelateTreeNode[], targetKey);
            return;
        }

        if (loadedKeysRef.current.has(targetKey)) {
            await autoExpandSingleChain((currentNode.children ?? []) as IRelateTreeNode[], targetKey);
            return;
        }

        const mfgName = String(currentNode.mfgName ?? '').trim();
        if (!mfgName) {
            return;
        }

        loadingKeysRef.current.add(targetKey);
        statusBarRef.current?.setIsLoading?.(true);

        try {
            const childNodes = await fetchChildrenForNode(currentNode);
            loadedKeysRef.current.add(targetKey);
            setTreeData((prev) => updateNodeChildrenInTree(prev, targetKey, childNodes));
            await autoExpandSingleChain(childNodes, targetKey);
        } catch (err) {
            console.error(`RelateEQID: failed to load children for ${targetKey}`, err);
        } finally {
            loadingKeysRef.current.delete(targetKey);
            statusBarRef.current?.setIsLoading?.(false);
        }
    }, [fetchChildrenForNode, autoExpandSingleChain]);

    const handleNodeSelect = useCallback((nextSelectedKeys: Key[], _info: ISelectedNodeInfo, nextExpandedKeys: Key[]) => {
        setSelectedKeys(nextSelectedKeys);
        setExpandedKeys(nextExpandedKeys);
    }, []);

    // Load PropertyTab (for ProductNumber) or EditRelatedEqid relations (for EQID) when selection changes
    useEffect(() => {
        const activeKey = selectedKeys.length > 0 ? String(selectedKeys[0]) : '';
        const selectedNode = activeKey ? findNodeByKey(treeDataRef.current, activeKey) : null;
        const level = selectedNode?.relateLevel ?? (selectedNode?.treetype as RelateNodeLevel | undefined);
        const eqid =
            selectedNode && (level === 'EQID' || level === 'ProductNumber')
                ? String(selectedNode.EQID ?? '').trim()
                : '';

        setSelectedNodeLevel(level);
        setSelectedEqid(eqid);
        setSelectedNodeName(String(selectedNode?.Name ?? eqid ?? '').trim());

        if (level === 'ProductNumber' && eqid) {
            const requestId = ++propertyRequestIdRef.current;
            let cancelled = false;
            setIsLoadingProperties(true);
            setIsLoadingViews(true);
            setIsLoadingRelated(false);
            statusBarRef.current?.setIsLoading?.(true);
            statusBarRef.current?.setLoadingLabel?.('Loading...');

            const loadProductProperties = async () => {
                try {
                    const [detailRows, shapeRows] = await Promise.all([
                        getEQIDDetails(eqid),
                        getShape(eqid),
                    ]);
                    if (cancelled || requestId !== propertyRequestIdRef.current) return;

                    const firstDetail = detailRows?.[0] as RmsRecord | undefined;
                    if (firstDetail) {
                        if (firstDetail.Properties) {
                            const rawProp = typeof firstDetail.Properties === 'string'
                                ? JSON.parse(firstDetail.Properties as string)
                                : firstDetail.Properties;
                            if (Array.isArray(rawProp) && rawProp.length && rawProp[0]?.PropertyJSON) {
                                const propJson = typeof rawProp[0].PropertyJSON === 'string'
                                    ? JSON.parse(rawProp[0].PropertyJSON as string)
                                    : rawProp[0].PropertyJSON;
                                setPropertyTabData(transformDeviceData(propJson));
                            } else {
                                setPropertyTabData(buildFlatPropertiesGroup(firstDetail));
                            }
                        } else {
                            setPropertyTabData(buildFlatPropertiesGroup(firstDetail));
                        }
                    } else {
                        setPropertyTabData([]);
                    }

                    const resolvedShapes = (
                        await Promise.all(
                            (shapeRows ?? []).map(async (row) => {
                                const shapeId = String(row.ShapeID ?? row.shapeId ?? '').trim();
                                if (!shapeId) return null;
                                const svgContent = await downloadRmsFileText(buildShapeSvgPath(shapeId));
                                if (!svgContent) return null;
                                const shapeName = String(row.ShapeName ?? row.shapeName ?? '').trim();
                                const { shortName } = getShapeViewMeta(shapeName || shapeId);
                                return {
                                    ShapeID: shapeId,
                                    ViewShortName: shortName,
                                    bSVG: svgContent,
                                } as IShapeRecord;
                            })
                        )
                    ).filter((s): s is IShapeRecord => s !== null);

                    if (cancelled || requestId !== propertyRequestIdRef.current) return;
                    const builtViews = createViewsForShape(resolvedShapes, String(selectedNode?.Name || eqid));
                    const frontTabLabel = builtViews.find((v) => v.tab.label.toLowerCase().includes('front'))?.tab.label;
                    setViews(builtViews);
                    setSelectedTabViewName(frontTabLabel ?? builtViews[0]?.tab?.label ?? 'Front');
                } catch (err) {
                    console.error(`RelateEQID: failed to load properties for ${eqid}`, err);
                    if (!cancelled && requestId === propertyRequestIdRef.current) {
                        setPropertyTabData([]);
                        setViews([]);
                    }
                } finally {
                    if (!cancelled && requestId === propertyRequestIdRef.current) {
                        setIsLoadingProperties(false);
                        setIsLoadingViews(false);
                        statusBarRef.current?.setIsLoading?.(false);
                        statusBarRef.current?.setLoadingLabel?.(undefined);
                    }
                }
            };

            setRelatedRecords([]);
            void loadProductProperties();
            return () => {
                cancelled = true;
            };
        }

        if (level === 'EQID' && eqid) {
            const requestId = ++relatedRequestIdRef.current;
            let cancelled = false;
            setPropertyTabData([]);
            setViews([]);
            setIsLoadingProperties(false);
            setIsLoadingViews(false);
            setIsLoadingRelated(true);
            statusBarRef.current?.setIsLoading?.(true);
            statusBarRef.current?.setLoadingLabel?.('Loading...');

            const loadRelations = async () => {
                try {
                    const rows = await getRelatedEQID(eqid);
                    if (cancelled || requestId !== relatedRequestIdRef.current) return;
                    const mapped: IEqidRelation[] = (rows ?? [])
                        .map((row) => ({
                            EQID: extractEqid(row) || eqid,
                            RelatedEQID: extractRelatedEqid(row),
                            RelationType: String(row.RelationType ?? row.relationType ?? ''),
                            Remarks: String(row.Remarks ?? row.remarks ?? ''),
                            LoginOwner: String(row.LoginOwner ?? row.loginOwner ?? ''),
                            DateCreated: String(row.DateCreated ?? row.dateCreated ?? ''),
                        }))
                        .filter((item) => item.RelatedEQID.trim().length > 0);
                    setRelatedRecords(mapped);
                } catch (err) {
                    console.error(`RelateEQID: getRelatedEQID failed for ${eqid}`, err);
                    if (!cancelled && requestId === relatedRequestIdRef.current) {
                        setRelatedRecords([]);
                    }
                } finally {
                    if (!cancelled && requestId === relatedRequestIdRef.current) {
                        setIsLoadingRelated(false);
                        statusBarRef.current?.setIsLoading?.(false);
                        statusBarRef.current?.setLoadingLabel?.(undefined);
                    }
                }
            };

            void loadRelations();
            return () => {
                cancelled = true;
            };
        }

        setPropertyTabData([]);
        setViews([]);
        setIsLoadingProperties(false);
        setIsLoadingViews(false);
        setIsLoadingRelated(false);
        setRelatedRecords([]);
    }, [selectedKeys, treeData]);

    // Local tree keyword search (matches Manufacturer.tsx)
    const handleKeywordSearch = useCallback(() => {
        const query = searchText.trim();
        if (!query) return;
        const result = query.includes(':')
            ? FnSearchByKeyValueInTree(query, treeData)
            : FnSearchKeywordInLocalTree(query, treeData, searchHistory);
        const match = result?.foundNode
            ? result
            : (query.includes(':') ? result : FnSearchKeywordInLocalTree(query, treeData, []));
        if (!match?.foundNode) {
            setNoResultOpen(true);
            return;
        }
        setSelectedKeys([match.foundNode.key]);
        if (match.parentNodes?.length) {
            const parentKeys = match.parentNodes.map((n) => n.key);
            setExpandedKeys((prev) => Array.from(new Set([...prev, ...parentKeys])));
        }
        setSearchHistory(result?.foundNode ? [...searchHistory, String(match.foundNode.key)] : [String(match.foundNode.key)]);
    }, [searchHistory, searchText, treeData]);

    return (
        <div className="nz-wh-100 nz-d-flex" style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
            <Splitter className="nz-wh-100" style={{ width: '100%', height: '100%' }}>
                {/* Pane 1: Related EQID Lazy-Load Tree */}
                <SplitterPanel size={35} minSize={20} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%' }}>
                    <div className="nz-sub-header nz-d-flex-row nz-align-center" style={{ flexShrink: 0 }}>
                        <Label uniqueName={`${uniqueName}-header`} label={headerText} fontWeight="bold" />
                    </div>
                    <div style={{ flexShrink: 0, padding: '4px 6px' }}>
                        <SearchControl
                            uniqueName={`${uniqueName}-search`}
                            searchInputValue={searchText}
                            hideSearchControl={false}
                            hideRightMouseMenu={true}
                            isShowFilterControl={false}
                            lensDirty={searchText.trim().length > 0}
                            searchValueChange={(val) => {
                                setSearchText(val);
                                setSearchHistory([]);
                            }}
                            handleLensMouse={handleKeywordSearch}
                            filterDirty={false}
                            handleFilterMouse={() => undefined}
                        />
                    </div>
                    <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                        {isLoadingMfg ? (
                            <div
                                className="nz-wh-100"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'flex-start',
                                    paddingLeft: '12px',
                                }}
                            >
                                <Label uniqueName={`${uniqueName}-loading`} label="Loading..." />
                            </div>
                        ) : loadError && treeData.length === 0 ? (
                            <div
                                className="nz-wh-100"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'flex-start',
                                    paddingLeft: '12px',
                                }}
                            >
                                <Label uniqueName={`${uniqueName}-error`} label={loadError} />
                            </div>
                        ) : (
                            <TreeForHierarchicalDataContainer
                                uniqueName={`${uniqueName}-tree`}
                                featureId={featureId}
                                featureTreeProps={treePropsConfig}
                                allowGenerateTreeData={false}
                                apiData={treeData}
                                allowVirtual={true}
                                defaultExpandedKeys={expandedKeys}
                                defaultSelectedKeys={selectedKeys}
                                handleNodeExpand={handleNodeExpand}
                                handleNodeSelect={handleNodeSelect}
                            />
                        )}
                    </div>
                </SplitterPanel>

                {/* Pane 2: PropertyTab (ProductNumber), EditRelatedEqid (EQID), or prompt */}
                <SplitterPanel size={65} minSize={30} style={{ overflow: 'hidden', height: '100%' }}>
                    {selectedNodeLevel === 'ProductNumber' && selectedEqid ? (
                        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', overflow: 'hidden' }}>
                            <div className="nz-sub-header nz-d-flex-row nz-align-center" style={{ flexShrink: 0 }}>
                                <Label
                                    uniqueName={`${uniqueName}-property-header`}
                                    label={`Property: ${selectedNodeName || selectedEqid}`}
                                    fontWeight="bold"
                                />
                            </div>
                            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                                {isLoadingProperties ? (
                                    <div
                                        className="nz-wh-100"
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'flex-start',
                                            paddingLeft: '12px',
                                        }}
                                    >
                                        <Label uniqueName={`${uniqueName}-property-loading`} label="Loading..." />
                                    </div>
                                ) : (
                                    <PropertyTab
                                        uniqueName={`${uniqueName}-property-tab`}
                                        propertyData={propertyTabData}
                                        views={views}
                                        isLoadingViews={isLoadingViews}
                                        selectedTabName={selectedTabViewName}
                                        featureId={featureId}
                                    />
                                )}
                            </div>
                        </div>
                    ) : selectedNodeLevel === 'EQID' && selectedEqid ? (
                        isLoadingRelated ? (
                            <div
                                className="nz-wh-100"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'flex-start',
                                    paddingLeft: '12px',
                                }}
                            >
                                <Label uniqueName={`${uniqueName}-related-loading`} label="Loading..." />
                            </div>
                        ) : (
                            <EditRelatedEqid
                                uniqueName={`${uniqueName}-edit-related`}
                                featureId={featureId}
                                eqid={selectedEqid}
                                initialRecords={relatedRecords}
                                isOpen={true}
                                onSave={(savedRecords) => setRelatedRecords(savedRecords)}
                            />
                        )
                    ) : (
                        <div className="nz-d-flex-hv-left nz-wh-100" style={{ padding: '16px' }}>
                            <Label uniqueName={`${uniqueName}-select-prompt`} label="Select Product No or EQID node." />
                        </div>
                    )}
                </SplitterPanel>
            </Splitter>
            <YesNoFormContainer
                isOpen={noResultOpen}
                uniqueName={`${uniqueName}-search-no-result`}
                dialogTitle="Information"
                message="Search did not produce any results!"
                showOkButton={true}
                handleOkButtonClick={() => setNoResultOpen(false)}
                handleYesButtonClick={() => setNoResultOpen(false)}
                handleNoButtonClick={() => setNoResultOpen(false)}
            />
        </div>
    );
};

export { RelatedEQIDByMfg };
export default RelatedEQIDByMfg;
