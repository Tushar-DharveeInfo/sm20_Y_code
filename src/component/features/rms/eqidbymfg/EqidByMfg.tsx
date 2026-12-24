import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from 'rc-tree/lib/interface';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { useBusinesses, useFirestore } from '@n20a/libfsdb';
import { FeatureQARange, RmsEnums } from '../../../constants/Feature';
import { Label } from '../../../shared/basic/label/Label';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import type { IExpandedNodeInfo, ISelectedNodeInfo, ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import type { IFeatureTree } from '../../../shared/allinterface/tree/ITreeForHierarchicalDataContainer';
import { TreeForHierarchicalDataContainer } from '../../../shared/tree/treeforhierarchicaldatacontainer/TreeForHierarchicalDataContainer';
import { SearchControl } from '../../../shared/searchfilter/searchcontrol/SearchControl';
import { FnSearchKeywordInLocalTree } from '../../../shared/allcommon/tree/FnSearchKeywordInLocalTree';
import { FnSearchByKeyValueInTree } from '../../../shared/allcommon/tree/FnSearchByKeyValueInTree';
import { FnMapToBusinessDocs } from '../../../shared/allcommon/dataset/FnMapToBusinessDoc';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { useSelectedNodeContext } from '../../../shared/context/hooks/SelectedNodeHooks';
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { useCommonVariableContext } from '../../../shared/context/hooks/CommonVariableHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { ActionImage } from '../../../shared/basic/actionimage/ActionImage';
import { OpenSidebar24x24 } from '@n20a/libicon';
import { FnGetCssVariable } from '../../../appcontainer/allcommon/FnGetCssVariable';
import { SidebarContainer } from '../../../appcontainer/sidebarcontainer/SidebarContainer';
import type { IFeatureItem } from '../../../shared/context/allinterface/IMainApp';
import { loadFullTickets } from '../../tickets/allcommon/TicketsDataStore';
import { TicketCardsPane } from '../../tickets/ticketcardspane/TicketCardsPane';
import { buildMfgBusinessTicketTree } from './EqidByMfgTree';
import { enrichTicketNodesWithProgress } from '../allcommon/FnFilterRmsEqidTree';
import { TreeNodeTitle } from '../../../shared/tree/treenodetitle/TreeNodeTitle';
import './EqidByMfg.css';

interface IEqidByMfgProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
}

const featureTreeProps: IFeatureTree = {
    hideKebabMenu: true,
    hideCopyIcon: true,
    allowIcon: true,
    instanceName: 'nz-eqid-by-mfg-tree',
};

function findNodeWithAncestors(
    nodes: ITreeNode[],
    predicate: (node: ITreeNode) => boolean,
    ancestors: Key[] = []
): { node: ITreeNode; ancestors: Key[] } | null {
    for (const node of nodes) {
        if (predicate(node)) {
            return { node, ancestors };
        }
        if (node.children && node.children.length > 0) {
            const match = findNodeWithAncestors(node.children, predicate, [...ancestors, node.key]);
            if (match) return match;
        }
    }
    return null;
}

function resolveMatchedNodeOnRefresh(treeData: ITreeNode[], prevNode: ITreeNode): { node: ITreeNode; ancestors: Key[] } | null {
    const prevRaw = String(
        prevNode.nodeType ?? prevNode.NodeType ?? prevNode.treetype ?? prevNode.NodeEntityname ?? ''
    ).toLowerCase();

    if (prevRaw === 'ticket') {
        const prevTid = String((prevNode as any).ticketid || prevNode.NodeEntID || '').trim().toLowerCase();
        const prevMfg = String((prevNode as any).mfgName || (prevNode as any).mfg || '').trim().toLowerCase();
        const prevBid = String((prevNode as any).bid || '').trim().toLowerCase();

        if (prevTid) {
            const exactBranchMatch = findNodeWithAncestors(treeData, (n) => {
                const raw = String(n.NodeType || n.treetype || '').toLowerCase();
                if (raw !== 'ticket') return false;
                const tid = String((n as any).ticketid || n.NodeEntID || '').trim().toLowerCase();
                const mfg = String((n as any).mfgName || (n as any).mfg || '').trim().toLowerCase();
                const bid = String((n as any).bid || '').trim().toLowerCase();
                return tid === prevTid && (!prevMfg || mfg === prevMfg) && (!prevBid || bid === prevBid);
            });
            if (exactBranchMatch) return exactBranchMatch;

            const anyTicketMatch = findNodeWithAncestors(treeData, (n) => {
                const raw = String(n.NodeType || n.treetype || '').toLowerCase();
                if (raw !== 'ticket') return false;
                const tid = String((n as any).ticketid || n.NodeEntID || '').trim().toLowerCase();
                return tid === prevTid;
            });
            if (anyTicketMatch) return anyTicketMatch;
        }
    }

    return findNodeWithAncestors(treeData, (n) => n.key === prevNode.key);
}

export const EqidByMfg: React.FC<IEqidByMfgProps> = (props) => {
    const [noSearchResultsOpen, setNoSearchResultsOpen] = useState(false);
    const {
        uniqueName = 'feature-rms-eqid-by-mfg',
        featureId = RmsEnums.EQIDByMfg,
        headerText = '[RMS] EQID by Mfg',
    } = props;

    const firestore = useFirestore();
    const { getBusinesses } = useBusinesses();
    const smDataContext = useSmDataContext();
    const commonVariableContext = useCommonVariableContext();
    const rmsContext = useRmsContext();
    const selectedNodeContext = useSelectedNodeContext();
    const mainAppContext = useMainAppContext();
    const statusBarContext = useStatusBarContext();

    const firestoreRef = useRef(firestore);
    firestoreRef.current = firestore;
    const getBusinessesRef = useRef(getBusinesses);
    getBusinessesRef.current = getBusinesses;
    const smDataContextRef = useRef(smDataContext);
    smDataContextRef.current = smDataContext;
    const statusBarContextRef = useRef(statusBarContext);
    statusBarContextRef.current = statusBarContext;

    const [searchText, setSearchText] = useState<string>('');
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    const [expandedKeys, setExpandedKeys] = useState<Key[]>([]);
    const expandedKeysRef = useRef<Key[]>(expandedKeys);
    expandedKeysRef.current = expandedKeys;
    const [selectedKeys, setSelectedKeys] = useState<Key[]>([]);
    const [selectedNode, setSelectedNode] = useState<ITreeNode | null>(null);
    const [selectedNodeInfo, setSelectedNodeInfo] = useState<ISelectedNodeInfo | null>(null);

    // Sidebar state for FQA
    const [isSidebar, setIsSidebar] = useState<string>('sidebarClose');
    const [isShowSidebar, setIsShowSidebar] = useState<boolean>(false);
    const [selectedKebabMenu, setSelectedKebabMenu] = useState<any>(null);

    // Clear selected ticket card in context on unmount
    useEffect(() => {
        return () => {
            selectedNodeContext?.setSelectedTicketCard?.(null);
            rmsContext?.setSelectedTicketCard?.(null);
        };
    }, []);

    const [treeData, setTreeData] = useState<ITreeNode[]>([]);
    const [isTreeLoading, setIsTreeLoading] = useState<boolean>(true);
    const activeApiCountRef = useRef<number>(0);
    const loadRequestIdRef = useRef<number>(0);

    const beginStatusBarLoading = useCallback(() => {
        activeApiCountRef.current += 1;
        statusBarContextRef.current?.setIsLoading?.(true);
    }, []);

    const endStatusBarLoading = useCallback(() => {
        activeApiCountRef.current = Math.max(0, activeApiCountRef.current - 1);
        if (activeApiCountRef.current === 0) {
            statusBarContextRef.current?.setIsLoading?.(false);
        }
    }, []);

    const syncSelectionToContexts = useCallback((node: ITreeNode | null) => {
        if (node) {
            selectedNodeContext?.setSelectedNode?.(node);
            selectedNodeContext?.setSelectedNodeExplorer?.(node);
            smDataContextRef.current?.setExplorerSelection?.(node, {});
        }
    }, [selectedNodeContext]);

    // Load all tickets and businesses, filter InProgress/Pending with Mfg, and build Manufacturers -> Mfg -> Business -> Ticket tree
    const loadInitialManufacturers = useCallback(async (forceTicketRefresh = true) => {
        const reqId = ++loadRequestIdRef.current;
        setIsTreeLoading(true);
        beginStatusBarLoading();
        try {
            let resolvedBusinesses = smDataContextRef.current?.datasets?.businesses ?? [];
            if (!resolvedBusinesses.length) {
                try {
                    const apiBs = await getBusinessesRef.current().catch(() => null);
                    if (apiBs?.length) {
                        resolvedBusinesses = FnMapToBusinessDocs(apiBs);
                        smDataContextRef.current?.setDatasets?.((prev) => ({
                            ...prev,
                            businesses: resolvedBusinesses,
                        }));
                    }
                } catch {
                    // Fallback to BID strings if businesses lookup fails
                }
            }

            const tickets = await loadFullTickets(firestoreRef.current, forceTicketRefresh, resolvedBusinesses);
            if (reqId !== loadRequestIdRef.current) return;
            smDataContextRef.current?.updateDataset?.('tickets', tickets);

            const builtTree = buildMfgBusinessTicketTree(tickets, resolvedBusinesses);
            setTreeData(builtTree);

            const expandedSet = new Set(expandedKeysRef.current.map(String));
            const targetTickets: ITreeNode[] = [];
            const collectExpandedTickets = (nodes: ITreeNode[], isRoot = false) => {
                for (const n of nodes) {
                    if (!isRoot && expandedSet.has(String(n.key)) && n.children?.length) {
                        for (const ch of n.children) {
                            const nt = String(ch.NodeType ?? ch.nodeType ?? ch.treetype ?? '').toLowerCase();
                            if (nt === 'ticket') {
                                targetTickets.push(ch);
                            }
                        }
                    }
                    if (n.children?.length) {
                        collectExpandedTickets(n.children, false);
                    }
                }
            };
            collectExpandedTickets(builtTree, true);

            if (targetTickets.length > 0) {
                void enrichTicketNodesWithProgress(
                    targetTickets,
                    (tn) => TreeNodeTitle(tn, featureTreeProps, featureId, false, false)
                ).then((enrichedTickets) => {
                    if (reqId !== loadRequestIdRef.current) return;
                    const enrichedByKey = new Map(enrichedTickets.map((t) => [String(t.key), t]));
                    const patchTickets = (nodes: ITreeNode[]): ITreeNode[] =>
                        nodes.map((n) => {
                            const hit = enrichedByKey.get(String(n.key));
                            if (hit) return hit;
                            if (n.children && n.children.length > 0) {
                                return { ...n, children: patchTickets(n.children) };
                            }
                            return n;
                        });
                    setTreeData((prev) => patchTickets(prev));
                });
            }
        } catch (err) {
            if (reqId !== loadRequestIdRef.current) return;
            console.error('EqidByMfg: failed to build Manufacturer tree from tickets:', err);
            setTreeData([]);
        } finally {
            if (reqId === loadRequestIdRef.current) {
                setIsTreeLoading(false);
                endStatusBarLoading();
            }
        }
    }, [beginStatusBarLoading, endStatusBarLoading]);

    useEffect(() => {
        void loadInitialManufacturers(true);
        return () => {
            statusBarContextRef.current?.setIsLoading?.(false);
        };
    }, [loadInitialManufacturers]);

    // Refresh tree when tickets are edited/split/deleted/status-changed inside TicketCardsPane
    useEffect(() => {
        const reloadInfo = commonVariableContext.reloadTreeFor;
        if (!reloadInfo) return;
        const targetFid = String(reloadInfo.featureId || '').trim();
        if (targetFid && targetFid !== String(featureId) && targetFid !== RmsEnums.EQIDByMfg && targetFid !== '404') {
            return;
        }
        void loadInitialManufacturers(false);
    }, [commonVariableContext.reloadTreeFor, featureId, loadInitialManufacturers]);

    // Filter FQA items for MenuID 404 (with 402 fallback)
    const featureQAData = useMemo(() => {
        const allRecords = mainAppContext?.featureRecords ?? [];
        let records = allRecords.filter((item) => {
            const featNum = Number(item._Feature ?? item.Feature ?? 0);
            return (
                String(item.MenuID) === '404' &&
                Number.isFinite(featNum) &&
                featNum > FeatureQARange.MIN &&
                featNum < FeatureQARange.MAX
            );
        });

        if (records.length === 0) {
            records = allRecords.filter((item) => {
                const featNum = Number(item._Feature ?? item.Feature ?? 0);
                return (
                    String(item.MenuID) === '402' &&
                    Number.isFinite(featNum) &&
                    featNum > FeatureQARange.MIN &&
                    featNum < FeatureQARange.MAX
                );
            });
        }

        const seenLabels = new Set<string>();
        const uniqueList: IFeatureItem[] = [];
        for (const item of records) {
            const labelKey = String(item.Label ?? item._Feature ?? item.Feature ?? '').trim().toLowerCase();
            if (labelKey && !seenLabels.has(labelKey)) {
                seenLabels.add(labelKey);
                uniqueList.push(item);
            }
        }
        return uniqueList.sort((a, b) => Number(a.SortOrder || 0) - Number(b.SortOrder || 0));
    }, [mainAppContext?.featureRecords]);

    // Select Root node initially, and preserve/re-resolve selected node after tree refresh
    const hasInitializedRef = useRef<boolean>(false);
    useEffect(() => {
        if (treeData.length === 0) return;

        if (!hasInitializedRef.current) {
            hasInitializedRef.current = true;
            const rootNode = treeData[0];
            setExpandedKeys([rootNode.key]);
            setSelectedKeys([rootNode.key]);
            setSelectedNode(rootNode);
            setSelectedNodeInfo({
                event: 'select',
                selected: true,
                node: rootNode,
                selectedNodes: [rootNode],
            });
            syncSelectionToContexts(rootNode);
            return;
        }

        if (!selectedNode) return;
        const matched = resolveMatchedNodeOnRefresh(treeData, selectedNode);
        const nextNode = matched?.node ?? treeData[0];
        if (nextNode !== selectedNode) {
            setSelectedNode(nextNode);
            setSelectedKeys([nextNode.key]);
            if (matched?.ancestors?.length) {
                setExpandedKeys((prev) => Array.from(new Set([...prev, ...matched.ancestors])));
            }
            setSelectedNodeInfo({
                event: 'select',
                selected: true,
                node: nextNode,
                selectedNodes: [nextNode],
            });
            syncSelectionToContexts(nextNode);
        }
    }, [treeData]);

    // Handle node selection in the tree
    const handleNodeSelect = useCallback(
        (newSelectedKeys: Key[], info: ISelectedNodeInfo, newExpandedKeys?: Key[]) => {
            setSelectedKeys(newSelectedKeys);
            setSelectedKebabMenu(null);
            const node = info?.node ?? null;
            setSelectedNode(node);
            setSelectedNodeInfo(info);
            syncSelectionToContexts(node);
            if (newExpandedKeys) {
                setExpandedKeys(newExpandedKeys);
            }
        },
        [syncSelectionToContexts]
    );

    // Expand pre-built Manufacturers -> Mfg -> Business -> Ticket branches; auto-expand single-child chains
    const handleNodeExpand = useCallback(
        (newExpandedKeys: Key[], info?: IExpandedNodeInfo) => {
            setExpandedKeys(newExpandedKeys);
            if (!info?.expanded || !info?.node) return;

            const autoExpandedKeys: Key[] = [info.node.key];
            let currentNode: ITreeNode = info.node;
            let nodeToSelect: ITreeNode = info.node;

            while (true) {
                const children = currentNode.children && currentNode.children.length > 0
                    ? currentNode.children
                    : [];

                if (children.length === 1) {
                    const onlyChild = children[0];
                    if (!onlyChild.isLeaf && onlyChild.children && onlyChild.children.length > 0) {
                        autoExpandedKeys.push(onlyChild.key);
                        currentNode = onlyChild;
                        continue;
                    }
                    nodeToSelect = onlyChild;
                    break;
                }

                if (children.length > 1) {
                    nodeToSelect = children[0];
                } else {
                    nodeToSelect = currentNode;
                }
                break;
            }

            const mergedExpandedKeys = Array.from(new Set([...newExpandedKeys, ...autoExpandedKeys]));
            setExpandedKeys(mergedExpandedKeys);

            const selectInfo: ISelectedNodeInfo = {
                event: 'select',
                selected: true,
                node: nodeToSelect,
                selectedNodes: [nodeToSelect],
            };
            handleNodeSelect([nodeToSelect.key], selectInfo, mergedExpandedKeys);

            // Fetch ProgressForEQIDs for ticket nodes under the expanded Mfg / Business branch
            const findNodeByKey = (nodes: ITreeNode[], key: Key): ITreeNode | undefined => {
                for (const n of nodes) {
                    if (n.key === key) return n;
                    if (n.children?.length) {
                        const found = findNodeByKey(n.children, key);
                        if (found) return found;
                    }
                }
                return undefined;
            };
            const collectTickets = (node: ITreeNode): ITreeNode[] => {
                const nt = String(node.NodeType ?? node.nodeType ?? node.treetype ?? '').toLowerCase();
                if (nt === 'ticket') return [node];
                if (!node.children?.length) return [];
                return node.children.flatMap(collectTickets);
            };
            const sourceBranch = findNodeByKey(treeData, info.node.key) ?? info.node;
            const targetTickets = collectTickets(sourceBranch);
            if (targetTickets.length > 0) {
                void enrichTicketNodesWithProgress(
                    targetTickets,
                    (tn) => TreeNodeTitle(tn, featureTreeProps, featureId, false, false)
                ).then((enrichedTickets) => {
                    const enrichedByKey = new Map(enrichedTickets.map((t) => [String(t.key), t]));
                    const patchTickets = (nodes: ITreeNode[]): ITreeNode[] =>
                        nodes.map((n) => {
                            const hit = enrichedByKey.get(String(n.key));
                            if (hit) return hit;
                            if (n.children && n.children.length > 0) {
                                return { ...n, children: patchTickets(n.children) };
                            }
                            return n;
                        });
                    setTreeData((prev) => patchTickets(prev));
                });
            }
        },
        [handleNodeSelect, featureId, treeData]
    );

    const filteredTreeData = useMemo(() => {
        const query = searchText.trim().toLowerCase();
        if (!query || treeData.length === 0) return treeData;
        const root = treeData[0];
        const mfgChildren = (root.children ?? []).filter((mfgNode) => {
            const name = String(mfgNode.Name ?? mfgNode.title ?? '').toLowerCase();
            const acr = String((mfgNode as any).mfgAcronym ?? mfgNode.NodeEntID ?? '').toLowerCase();
            return name.includes(query) || acr.includes(query);
        });
        return [
            {
                ...root,
                title: `Manufacturers (${mfgChildren.length})`,
                Name: `Manufacturers (${mfgChildren.length})`,
                children: mfgChildren,
            },
        ];
    }, [searchText, treeData]);

    // Handle tree keyword search
    const handleKeywordSearch = useCallback(
        (keyword: string) => {
            const query = (keyword || '').trim();
            if (!query) return;

            const selectFound = (found: ITreeNode, parents: Key[]) => {
                const nextExpanded = Array.from(new Set([...expandedKeys, ...parents]));
                setExpandedKeys(nextExpanded);
                handleNodeSelect(
                    [found.key],
                    { event: 'select', selected: true, node: found, selectedNodes: [found] },
                    nextExpanded
                );
            };

            if (query.includes(':')) {
            const match = FnSearchByKeyValueInTree(query, filteredTreeData);
            if (!match.foundNode) {
                setNoSearchResultsOpen(true);
                return;
            }
            const parentKeys = match.parentNodes.map((n) => n.key);
            setExpandedKeys((prev) => Array.from(new Set([...prev, ...parentKeys])));
            handleNodeSelect([match.foundNode.key], {
                event: 'select',
                selected: true,
                node: match.foundNode,
                selectedNodes: [match.foundNode],
            });
            return;
        }
        const { foundNode, parentNodes } = FnSearchKeywordInLocalTree(query, filteredTreeData, searchHistory);
            if (foundNode) {
                setSearchHistory((prev) => [...prev, String(foundNode.key || foundNode.NodeEntID)]);
                selectFound(foundNode, parentNodes.map((n) => n.key));
            } else if (searchHistory.length > 0) {
                setSearchHistory([]);
                const secondTry = FnSearchKeywordInLocalTree(query, filteredTreeData, []);
                if (secondTry.foundNode) {
                    setSearchHistory([String(secondTry.foundNode.key || secondTry.foundNode.NodeEntID)]);
                    selectFound(secondTry.foundNode, secondTry.parentNodes.map((n) => n.key));
                } else {
                    setNoSearchResultsOpen(true);
                }
            } else {
                setNoSearchResultsOpen(true);
            }
        },
        [filteredTreeData, searchHistory, expandedKeys, handleNodeSelect]
    );

    const activeNodeType = useMemo(() => {
        if (!selectedNode) return 'Root';
        const raw = String(
            selectedNode.nodeType ?? selectedNode.NodeType ?? selectedNode.treetype ?? selectedNode.NodeEntityname ?? ''
        ).toLowerCase();

        if (raw === 'root') return 'Root';
        if (raw === 'mfg' || raw === 'manufacturer') return 'Mfg';
        if (raw === 'business') return 'Business';
        if (raw === 'ticket' || raw === 'eqid') return 'Ticket';
        return 'Root';
    }, [selectedNode]);

    // Right-pane selection header
    const rightPaneHeader = useMemo(() => {
        if (!selectedNode || activeNodeType === 'Root') return 'Manufacturers';
        if (activeNodeType === 'Ticket') {
            const card = selectedNodeContext?.selectedTicketCard as any;
            const label = card?.prodno || card?.ticketid || (selectedNode as any)?.ticketid || selectedNode.Name || '';
            return `Ticket: ${label}`;
        }
        if (activeNodeType === 'Mfg') {
            return `Manufacturer: ${selectedNode.Name}`;
        }
        if (activeNodeType === 'Business') {
            return `Business: ${selectedNode.Name}`;
        }
        return String(selectedNode.Name || 'Manufacturers');
    }, [selectedNode, activeNodeType, selectedNodeContext?.selectedTicketCard]);

    const isLoading = isTreeLoading && treeData.length === 0;

    return (
        <div className="nz-eqid-by-mfg-feature" key={uniqueName}>
            <Splitter className="nz-w-100 nz-h-100 nz-eqid-by-mfg-splitter" tabIndex={-1}>
                {/* Pane 1: Manufacturers -> Business -> Ticket Tree */}
                <SplitterPanel
                    tabIndex={-1}
                    size={25}
                    minSize={15}
                    className="nz-d-flex-column nz-eqid-by-mfg-tree-pane"
                >
                    <div className="nz-sub-header nz-d-flex-row nz-align-center">
                        <Label uniqueName={`${uniqueName}-header`} label={headerText} fontWeight="bold" />
                    </div>
                    <div className="nz-eqid-by-mfg-search">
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
                            handleLensMouse={() => {
                                if (searchText.trim().length > 0) {
                                    handleKeywordSearch(searchText);
                                }
                            }}
                            filterDirty={false}
                            handleFilterMouse={() => undefined}
                        />
                    </div>
                    <div
                        className={`nz-eqid-by-mfg-tree-body${isLoading ? ' nz-eqid-by-mfg-tree-body-loading' : ''}`}
                    >
                        {isLoading && <Label uniqueName={`${uniqueName}-loading`} label="Loading..." />}
                        {!isLoading && filteredTreeData.length === 0 && (
                            <div className="nz-wh-100 nz-d-flex-hv-left" style={{ paddingLeft: '12px' }}>
                                <Label uniqueName={`${uniqueName}-empty`} label="No matching tickets found" />
                            </div>
                        )}
                        {filteredTreeData.length > 0 && (
                            <TreeForHierarchicalDataContainer
                                uniqueName={`${uniqueName}-tree`}
                                featureId={featureId}
                                apiData={filteredTreeData}
                                allowGenerateTreeData={false}
                                allowAPICallOnExpand={true}
                                featureTreeProps={featureTreeProps}
                                defaultExpandedKeys={expandedKeys}
                                defaultSelectedKeys={selectedKeys}
                                defaultSelectedNodeInfo={selectedNodeInfo || undefined}
                                autoFocus={false}
                                handleNodeSelect={handleNodeSelect}
                                handleNodeExpand={handleNodeExpand}
                            />
                        )}
                    </div>
                </SplitterPanel>

                {/* Right Pane: TicketCardsPane (Cards + Ticket Details for Root/Mfg/Business; 3-Pane Ticket + Device Details for Ticket with EQID) */}
                <SplitterPanel
                    tabIndex={-1}
                    size={75}
                    minSize={25}
                    className="nz-d-flex-column nz-eqid-by-mfg-detail-pane"
                >
                    <div className="nz-sub-header nz-d-flex-row nz-align-center nz-justify-between">
                        <Label uniqueName={`${uniqueName}-selection`} label={rightPaneHeader} fontWeight="bold" />
                        {Boolean(featureQAData.length && selectedNodeContext?.selectedTicketCard) && (
                            <div className="nz-d-flex-row nz-align-center">
                                <ActionImage
                                    uniqueName={`${uniqueName}-info-ai`}
                                    image={{
                                        uniqueName: `${uniqueName}-info-image`,
                                        source: (
                                            <OpenSidebar24x24
                                                size={FnGetCssVariable('--image-size-2')}
                                                fill="none"
                                                strokeWidth={1}
                                            />
                                        ),
                                        w: 'var(--image-size-2)',
                                        tooltip: 'Click to view ticket details in sidebar',
                                        type: 'svg',
                                    }}
                                    w={'var(--node_height)'}
                                    h={'var(--node_height)'}
                                    actionCode={'information'}
                                    handleMouse={() => {
                                        setIsShowSidebar((prev) => !prev);
                                        setIsSidebar((prev) => (prev === 'sidebarOpen' ? 'sidebarClose' : 'sidebarOpen'));
                                    }}
                                />
                            </div>
                        )}
                    </div>
                    <div className="nz-eqid-by-mfg-detail-body">
                        <TicketCardsPane
                            uniqueName={`${uniqueName}-ticket-cards`}
                            featureId={featureId}
                            libraryMode="InProgress"
                            selectedNode={selectedNode ?? treeData[0]}
                            treeData={treeData}
                        />
                    </div>
                </SplitterPanel>
            </Splitter>

            {/* Sidebar with FQA for selected Ticket/EQID */}
            {Boolean(selectedNodeContext?.selectedTicketCard) &&
                isSidebar === 'sidebarOpen' &&
                isShowSidebar &&
                featureQAData.length > 0 && (
                    <SidebarContainer
                        key={`sidebar-${selectedNodeContext.selectedTicketCard?.key || selectedNodeContext.selectedTicketCard?.ticketid || ''}`}
                        uniqueName={`${uniqueName}-sidebar`}
                        isShowSidebar={isShowSidebar}
                        featureQaList={featureQAData}
                        selectedNode={(selectedNodeContext.selectedTicketCard as ITreeNode) ?? selectedNode ?? undefined}
                        featureId={featureId}
                        headerText={
                            (selectedNodeContext.selectedTicketCard as any)?.prodno ||
                            (selectedNodeContext.selectedTicketCard as any)?.ticketid ||
                            selectedNode?.Name ||
                            ''
                        }
                        selectedFeatureQa={selectedKebabMenu ?? null}
                        showPopupSidebar={false}
                        handleReloadTree={() => void loadInitialManufacturers(false)}
                        handleCloseSidebar={() => {
                            setIsSidebar('sidebarClose');
                            setIsShowSidebar(false);
                        }}
                    />
                )}
            <YesNoFormContainer
                isOpen={noSearchResultsOpen}
                uniqueName={`${props.uniqueName ?? 'eqid-by-mfg'}-search-no-results`}
                message="Search did not produce any results!"
                showOkButton={true}
                handleOkButtonClick={() => setNoSearchResultsOpen(false)}
            />
        </div>
    );
};

export default EqidByMfg;
