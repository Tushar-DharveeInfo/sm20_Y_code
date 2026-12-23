
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { OpenSidebar24x24 } from '@n20a/libicon'
import { Dialog } from '@mui/material'
import { Splitter, SplitterPanel, SplitterResizeEndEvent } from 'primereact/splitter'
import { Key } from 'rc-tree/lib/interface'
import './ExplorerContainer.css'
import { FeatureQARange, TicketsEnums, RmsEnums, kebabMenuEnums, SettingEnums, ProspectEnums } from '../../constants/Feature';
// import { FnFindNearestNodeByType } from '../../shared/allcommon/FnFindNearestNodeByType'
import { useCommonVariableContext } from '../../shared/context/hooks/CommonVariableHooks'
import { useSelectedNodeContext } from '../../shared/context/hooks/SelectedNodeHooks'
import { useSessionContext } from '../../shared/context/hooks/SessionHooks'
import { useStatusBarContext } from '../../shared/context/hooks/StatusBarHooks'
import { useFirestore, transferToClient, transferToProspect, type ITransferBidResult } from '@n20a/libfsdb'
import { type IAxiosInterceptorDeps } from '@n20a/libaxios'
import { getFirebaseServices } from '@n20a/libauth'
import { createCloudRunClientService, extractClientIdentityError } from '../../shared/allcommon/basic/FnClientIdentityService'
import { FnIsProspectMenuFeature } from '../../shared/allcommon/searchfilter/FnGetClientExplorerAutoFilter'
import { FnLogActivity, resolveActivityBname, resolveActivityCname } from '../../shared/allcommon/basic/FnLogActivity'
import { ActivityLogMessages } from '../../shared/allcommon/basic/ActivityLogMessages'
import { ISession } from '../../shared/context/allinterface/ISession'
import { IFeatureItem } from '../../shared/context/allinterface/IMainApp'
import { IMenuItem } from '../../shared/allinterface/menu/IMainMenu'
import { ISelectedNodeInfo, ITreeNode } from '../../shared/allinterface/tree/ITreeControl'

import { Label } from '../../shared/basic/label/Label'
import { ActionImage } from '../../shared/basic/actionimage/ActionImage'
import { FnGetCssVariable } from '../allcommon/FnGetCssVariable'
import { TreeExplorerContainer } from '../../shared/treeexplorercontainer/TreeExplorerContainer'
import { SettingsInstanceList } from '../../shared/settingsform/settingsinstancelist/SettingsInstanceList'
import { IActionLabelItem } from '../../shared/allinterface/basic/IActionLabelItem'
import { FnMapBusinessesToTreeNodes } from '../../shared/allcommon/tree/FnMapBusinessesToTreeNodes'
import { FnIsRootBusinessNode } from '../../shared/allcommon/tree/FnIsRootBusinessNode'
import { FnCopyToClipboard } from '../../shared/allcommon/basic/FnCopyToClipboard'
import { useSmDataContext } from '../../shared/context/hooks/SmDataHooks'
import { SidebarContainer } from '../sidebarcontainer/SidebarContainer'
import { ProfileAddFormContainer } from '../../shared/sidebar/propertyformcontainer/ProfileAddFormContainer'
import { FeatureRenderContainer } from '../featurecontainer/FeatureRenderContainer'
import { YesNoFormContainer } from '../../shared/basic/yesnoformcontainer/YesNoFormContainer'
import { useMainAppContext } from '../../shared/context/hooks/MainAppHooks'
import RequestDeviceModelsContainer from '../../features/tickets/requestdevicemodels/RequestDeviceModels'


interface IExplorerContainer {
    uniqueName: string;//unique identifier for the control
    featureId: string;
    bid?: string;
    cid?: string;
    featureData: IFeatureItem[];
    allowShowHeader: boolean;
    originalTreeData?: ITreeNode[];
    selectedKebabMenu?: IMenuItem;// for handle kebabmenu to select featureQa
    subTreeFeatureId?: string;// this will be used for second tree in the page to render
    headerText?: string;
    selectedFeatureData?: IMenuItem;
    selectedNodeExplorer?: ISelectedNodeInfo;// for use in sidebar to show properties 
    tabIndex?: string;
    selectedNodeForCustomization?: ITreeNode;
    updateOriginalTreeDataset?: (updatedTreedata: ITreeNode[], expandedKeys: Key[], selectedKeys: Key[], userTreeData: ITreeNode[] | null) => void;
    handleReloadTree?: (featureId: string, entID?: string) => void;
    handleCloseSidebar?: () => void;
    clearCacheTreeData?: () => void;
    updateStatusBarData?: (statusBarObject: string, isReplace?: boolean) => void;
    handleShowUserMessage?: (messageText: string, container?: HTMLDivElement, isShowAsPrompt?: boolean) => void;

}
const ExplorerContainer = (explorerContainerProps: IExplorerContainer) => {
    const [selectedNodeInfo, setSelectedNodeInfo] = useState<ISelectedNodeInfo>();
    const [isShowSidebar, setIsShowSidebar] = useState<boolean>(false);
    const [featureQAData, setFeatureQAData] = useState<IFeatureItem[]>();
    const [isSidebar, setIsSidebar] = useState<string | undefined>("sidebarClose");
    const [, setDefaultCheckedKeys] = useState<Key[]>([]);
    const [manuallyNodeSelected, setManuallyNodeSelected] = useState<boolean>(false);
    const [confirmMessage, setConfirmMessage] = useState<string>("");
    const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
    const [transferResultDialog, setTransferResultDialog] = useState<{
        isOpen: boolean;
        message: string;
    }>({ isOpen: false, message: "" });
    const [pendingStatusUpdate, setPendingStatusUpdate] = useState<{
        targetNode: ITreeNode;
        action: 'unapproved' | 'block' | 'unblock' | 'delete';
    } | null>(null);
    const [pendingPermanentDelete, setPendingPermanentDelete] = useState<{
        type: 'contact' | 'business';
        bid: string;
        cid?: string;
        contactList?: any[];
        targetNode: ITreeNode;
    } | null>(null);
    // The feature-change effect that used to pick the explorer is commented out, so the BUSINESSTREE tree is always rendered.
    const [explorerToRender, setExplorerToRender] = useState<"BUSINESSTREE" | "NONE" | "MCS" | "SAASINSTANCE" | "CLIENTIDENTITY">("BUSINESSTREE");
    const [treeData, setTreeData] = useState<ITreeNode[]>();
    const [selectedKebabMenuExplorer, setSelectedKebabMenuExplorer] = useState<IMenuItem | IFeatureItem>();
    const [profileAddMode, setProfileAddMode] = useState<"business" | "contact" | null>(null);
    const [addTicketRequest, setAddTicketRequest] = useState<{
        menuId: any;
        bid: string;
        cid: string;
        version: number;
    } | null>(null);

    const [isShowSidebarIcon] = useState<boolean>(true);

    const commonVariableContext = useCommonVariableContext();
    const sessionContext = useSessionContext();
    const selectedNodeContext = useSelectedNodeContext();
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();
    const statusBarContext = useStatusBarContext();
    const firestore = useFirestore();

    const isRmsEqid =
        explorerContainerProps.featureId === RmsEnums.EQIDByTicket ||
        explorerContainerProps.featureId === '404' ||
        String(explorerContainerProps.featureId).trim() === '402' ||
        String(explorerContainerProps.featureId).toLowerCase().trim() === 'eqid' ||
        Boolean(explorerContainerProps.headerText?.toLowerCase().includes("eqid")) ||
        Boolean(explorerContainerProps.selectedFeatureData?.Label?.toLowerCase().includes("eqid"));

    const saasCompanyItems: IActionLabelItem[] = useMemo(() => {
        const businesses = smDataContext.datasets?.businesses ?? [];
        return businesses
            .map((business) => ({
                label: business.bname,
                actionCode: business.bid,
                tooltip: business.bname,
                profileString: JSON.stringify([{ Enabled: business.bverified ?? true, Public: true, AddEdit: false }]),
                subGroupName: "SAASInstance",
                isInUse: true,
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [smDataContext.datasets?.businesses]);

    const [selectedSaasItem, setSelectedSaasItem] = useState<IActionLabelItem | null>(null);

    const originalTreeDataRef = useRef<ITreeNode[]>(explorerContainerProps.originalTreeData);
    const defaultCheckedKeyRef = useRef<Key[]>([]);
    const featureIdRef = useRef(explorerContainerProps.featureId);
    const outerTimeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const retryTimeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Clears explorer tree refs when container unmounts.
    useEffect(() => {
        return () => {
            originalTreeDataRef.current = []
            defaultCheckedKeyRef.current = []
        }
    }, [])

    // Keeps latest feature id in ref for deferred callbacks.
    useEffect(() => {
        featureIdRef.current = explorerContainerProps.featureId;
        setAddTicketRequest(null);
        setDefaultCheckedKeys([])
        setIsShowSidebar(false);
        setIsSidebar('sidebarClose');
        const MSCTree = [TicketsEnums.ApprovedTickets, TicketsEnums.RequestsReceived] as string[]
        if (explorerContainerProps.featureId && MSCTree.includes(explorerContainerProps.featureId)) {
            setExplorerToRender("MCS");
            //     else if (explorerContainerProps.featureId === SettingsEnums.Instance) {
            //     setExplorerToRender("SAASINSTANCE");
            // } else if (explorerContainerProps.featureId === SettingsEnums.ClientIdentity) {
            //     setExplorerToRender("CLIENTIDENTITY");
        }
        else {
            setExplorerToRender("BUSINESSTREE");
        }
    }, [explorerContainerProps.featureId]);

    const applySaasBidToContext = useCallback((bid?: string) => {
        const filterJson = smDataContext.selection.filterJson ?? {};
        if (!bid) {
            smDataContext.setExplorerSelection(undefined, filterJson);
            return;
        }
        const businesses = smDataContext.datasets?.businesses ?? [];
        const business = businesses.find((row) => row.bid === bid);
        const node = business ? FnMapBusinessesToTreeNodes([business])[0] : undefined;
        smDataContext.setExplorerSelection(node, filterJson);
        if (node) {
            setSelectedNodeInfo({
                event: "select",
                selected: true,
                node,
                selectedNodes: [node],
            });
        }
    }, [smDataContext]);

    useEffect(() => {
        if (explorerToRender !== "SAASINSTANCE" && explorerToRender !== "CLIENTIDENTITY") {
            return;
        }
        const contextBid = smDataContext.selection.bid;
        const fromContext = contextBid
            ? saasCompanyItems.find((item) => item.actionCode === contextBid)
            : undefined;
        const nextItem = fromContext ?? (saasCompanyItems.length > 0 ? saasCompanyItems[0] : null);
        setSelectedSaasItem(nextItem);
        applySaasBidToContext(nextItem?.actionCode);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [explorerToRender, saasCompanyItems]);

    const handleSelectSaasListItem = (
        _event: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>,
        actionCode?: string
    ) => {
        if (!actionCode) {
            return;
        }
        const item = saasCompanyItems.find((company) => company.actionCode === actionCode);
        if (!item) {
            return;
        }
        setSelectedSaasItem(item);
        applySaasBidToContext(item.actionCode);
    };

    const handleSaasActionButtonClick = (
        _event: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>,
        actionCode?: string
    ) => {
        if (actionCode === "add") {
            setSelectedSaasItem(null);
            applySaasBidToContext(undefined);
        }
    };

    // Opens sidebar when node is selected directly from native tree events.
    useEffect(() => {
        setManuallyNodeSelected(false);
        if (explorerContainerProps.selectedNodeExplorer?.nativeEvent) {
            setIsShowSidebar(true);
        }
    }, [explorerContainerProps.selectedNodeExplorer?.nativeEvent,
    explorerContainerProps.selectedNodeExplorer?.node?.NodeType
    ])

    // Clears transient timeout handles on unmount.
    useEffect(() => {
        return () => {
            if (outerTimeoutIdRef.current) clearTimeout(outerTimeoutIdRef.current);
            if (retryTimeoutIdRef.current) clearTimeout(retryTimeoutIdRef.current);
        };
    }, []);

    // Handles tree selection, session updates, and contextual layout/sidebar state.
    const handleNodeSelect = useCallback(async (_selectedKeys: Key[], info: ISelectedNodeInfo, _expandedKeys: Key[], newTreeData?: ITreeNode[], _isShowSidebar?: boolean) => {
        setAddTicketRequest(null);

        if (!explorerContainerProps.subTreeFeatureId) {
            selectedNodeContext.setSelectedNodeExplorer(info.node);
            selectedNodeContext.setSelectedNode(info.node);
        }

        else {
            selectedNodeContext.setSelectedNode(info.node);
            setSelectedNodeInfo((prev) => {
                if (prev?.node?.key === info.node?.key && prev?.event === info.event && prev?.selected === info.selected) {
                    return prev;
                }
                return info;
            });
        }
        // Open sidebar on a user click, not on the tree's first auto-select.
        // const isAutoSelection =
        //     info.event === "auto-select"
        //     || info.event === "found-select"
        //     || info.event === "auto-select-expand";
        // if (!isAutoSelection && (hasSidebarQa || isShowSidebar)) {
        //     setIsShowSidebar(false);
        //     setIsSidebar('SidebarOpen');
        //     
        // }
        if (info.event === "select" || info.nativeEvent) {
            setManuallyNodeSelected(true);
        }
        else {
            const sidebarVar = sessionContext.SessionList.find((sessionvar) => { return sessionvar.VariableName === "Sidebar" });
            if (sidebarVar && sidebarVar.SessionValue === "1") {
                setIsShowSidebar(true);
            }
        }

        if (info.selected) {
            setProfileAddMode(null);
            setSelectedKebabMenuExplorer(undefined);
            if (newTreeData) {
                setTreeData((prev) => (prev === newTreeData ? prev : newTreeData));
            }
            setSelectedNodeInfo((prev) => {
                if (prev?.node?.key === info.node?.key && prev?.event === info.event && prev?.selected === info.selected) {
                    return prev;
                }
                return info;
            });
        }

        if (explorerToRender === "BUSINESSTREE") {
            mainAppContext?.setBusinessSelectedNode?.(info.node);
        }
    }, [
        explorerContainerProps.subTreeFeatureId,
        explorerContainerProps.featureData,
        explorerContainerProps.featureId,
        selectedNodeContext,
        sessionContext.SessionList,
        explorerToRender,
        mainAppContext,
    ]);


    // Builds sidebar QA tabs from smFeatures (featureRecords) for the selected menu.
    useEffect(() => {
        if (!explorerContainerProps.featureId) {
            setFeatureQAData((prev) => (prev && prev.length === 0 ? prev : []));
            return;
        }

        const featureId = String(explorerContainerProps.featureId);
        const filteredQa = (explorerContainerProps.featureData ?? [])
            .filter((item) => {
                const qaId = Number(item._Feature);
                return (
                    String(item.MenuID) === featureId
                    && Number.isFinite(qaId)
                    && qaId > FeatureQARange.MIN
                    && qaId < FeatureQARange.MAX
                );
            })
            .sort((a, b) => Number(a.SortOrder) - Number(b.SortOrder));

        setFeatureQAData((prev) => {
            const prevIds = (prev ?? []).map((x) => String(x._Feature)).join(',');
            const nextIds = filteredQa.map((x) => String(x._Feature)).join(',');
            if (prevIds === nextIds) return prev;
            return filteredQa;
        });
    }, [explorerContainerProps.featureId, explorerContainerProps.featureData]);



    // Opens sidebar and persists sidebar-open session flag.
    // SESSION.UpdateSession is commented out for sample data, so the flag is kept in the local session context only.
    const handleClickInformation = () => {
        const sidebarVariable: ISession = { VariableContext: "Optional", VariableName: "Sidebar", SessionValue: "1" };
        const hasSidebarVariable = sessionContext.SessionList.some((sessionvar) => { return sessionvar.VariableName === sidebarVariable.VariableName });
        if (hasSidebarVariable) {
            sessionContext.UpdateRowName(sidebarVariable);
        }
        else {
            sessionContext.setSessionList([...sessionContext.SessionList, sidebarVariable]);
        }
        if (!isRmsEqid) {
            const explorerNode = selectedNodeContext.selectedNodeExplorer ?? selectedNodeContext.selectedNode;
            if (!selectedNodeInfo?.node && explorerNode) {
                setSelectedNodeInfo({
                    event: "select",
                    selected: true,
                    node: explorerNode,
                    selectedNodes: [explorerNode],
                });
            }
        }
        setIsShowSidebar(true);
        setIsSidebar('sidebarOpen');
    }

    // Keeps sidebar width aligned with right pane after splitter resize.
    const handleExplorerResizeEnd = (event: SplitterResizeEndEvent) => {
        if (event.sizes) {
            const rightPane = document.querySelector('.nz-layout-with-sidebar-pane') as HTMLElement | null;
            const sidebarDiv = document.querySelector('.nz-info-bar .MuiPaper-root') as HTMLElement | null;
            const sidebarContainer = document.querySelector('.nz-qa-sidebar-container') as HTMLElement | null;
            if (!rightPane || !sidebarContainer) {
                return;
            }
            if (sidebarDiv && sidebarContainer && isShowSidebar && sidebarDiv.offsetWidth > rightPane.offsetWidth) {
                sidebarDiv.style.setProperty("width", `${rightPane.offsetWidth}px`, "important");
                sidebarContainer.style.width = rightPane.offsetWidth + "px";
                commonVariableContext.setSidebarWidth(rightPane.offsetWidth);
            }

        }
    }

    // Stores latest original tree datasets for feature-specific cache behavior.
    const updateOriginalTreeDataset = async (updatedTreedata: ITreeNode[], expandedKeys: Key[], selectedKeys: Key[], userTreeData: ITreeNode[] | null) => {

        if (explorerContainerProps.updateOriginalTreeDataset) {
            explorerContainerProps.updateOriginalTreeDataset(updatedTreedata, expandedKeys, selectedKeys, userTreeData);
        }
    }


    const FnRedirectService = (node?: ITreeNode) => {
        const targetNode = node ?? selectedNodeInfo?.node ?? selectedNodeContext.selectedNodeExplorer;
        const url = new URL(window.location.href);

        url.searchParams.set("bid", targetNode?.bid ?? "");
        url.searchParams.set("cid", targetNode?.NodeEntID ?? targetNode?.cid ?? "");

        const newTab = window.open(url.toString(), "_blank");

        if (newTab) {
            newTab.document.title = "Service";
        }
    };


    /**
     * Writes an activity log entry for every kebab-menu status change.
     * Called after a successful Firestore write so only committed changes are logged.
     */
    const createStatusChangeLog = async (
        action: string,
        nodeType: 'contact' | 'business',
        bid: string,
        cid?: string
    ): Promise<void> => {
        try {
            const isProspect = FnIsProspectMenuFeature(explorerContainerProps.featureId);
            const actorOpts = {
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                contacts: smDataContext?.datasets?.contacts,
                authSession: mainAppContext.authSession,
                isProspect,
            };
            const bnameDisplay = resolveActivityBname(bid, actorOpts);
            const cleanCid = String(cid ?? '').trim();
            const cname = cleanCid ? resolveActivityCname(cleanCid, bid, actorOpts) : '';
            const cidDisplay = cname ? `${cname} (${cleanCid})` : cleanCid;
            const message = ActivityLogMessages.business.statusChanged({
                action,
                nodeType,
                bidDisplay: bnameDisplay,
                cidDisplay,
                isProspect,
            });
            if (isProspect && bid) {
                const userCid = String(mainAppContext.authSession?.cid || mainAppContext.authSession?.username || 'User').trim();
                await FnLogActivity({
                    bid,
                    cid: userCid,
                    message,
                    isProspect: true,
                    firestore,
                    updateDataset: smDataContext?.updateDataset,
                    currentActivities: smDataContext?.datasets?.activities,
                });
            } else {
                await mainAppContext.createActivityLog?.(message);
            }
        } catch (err) {
            console.warn('createStatusChangeLog failed:', err);
        }
    };

    const performStatusUpdate = async (targetNode: ITreeNode, action: 'unapproved' | 'block' | 'unblock' | 'delete') => {
        statusBarContext?.setIsLoading?.(true);
        statusBarContext?.setLoadingLabel?.('Loading...');

        try {
            const isContact = Boolean(
                targetNode.NodeType?.toLowerCase() === "contact" ||
                targetNode.treetype?.toLowerCase() === "contact" ||
                targetNode.NodeEntityname?.toLowerCase() === "contact" ||
                (targetNode.cid && targetNode.cid !== targetNode.bid)
            );

            const cid = String(targetNode.cid || targetNode.NodeEntID || targetNode.key);
            let parentBid = String(targetNode.bid || targetNode.parentEntID || '').trim();
            if (!parentBid || parentBid.toLowerCase() === 'root-businesses' || parentBid.toLowerCase() === 'businesses') {
                const foundInContext = smDataContext.datasets?.contacts?.find(
                    (c) => String(c.cid).toLowerCase() === cid.toLowerCase()
                );
                if (foundInContext?.bid) {
                    parentBid = String(foundInContext.bid);
                } else {
                    const match = cid.match(/bid_\d+/i);
                    if (match) {
                        parentBid = match[0];
                    }
                }
            }

            const updateContactDocByCid = async (
                bId: string,
                cId: string,
                data: Record<string, unknown>,
                allowedKeys: string[]
            ) => {
                let docId = cId;

                return firestore.updateDocument({
                    pathSegments: ['businesses', bId, 'contacts', docId],
                    data,
                    allowedKeys,
                });
            };

            if (action === 'unapproved') {
                if (isContact) {
                    try {
                        const res = await updateContactDocByCid(
                            parentBid,
                            cid,
                            { monitor: false },
                            ['monitor']
                        );
                        if (res && (res as { success?: boolean; error?: string }).success === false) {
                            statusBarContext?.setFetchError?.([(res as { error?: string }).error ?? 'Failed to update contact status']);
                            return;
                        }
                    } catch (e) {
                        console.warn("firestore updateDocument contact unapproved failed:", e);
                        statusBarContext?.setFetchError?.(['Failed to update contact status']);
                        return;
                    }
                    targetNode.verified = false;
                    targetNode.IsAuthorized = false;
                    if (smDataContext.datasets?.contacts) {
                        const nextContacts = smDataContext.datasets.contacts.map((c) =>
                            String(c.cid).toLowerCase() === cid.toLowerCase()
                                ? { ...c, monitor: false }
                                : c
                        );
                        smDataContext.updateDataset("contacts", nextContacts);
                    }
                } else {
                    const bid = String(targetNode.bid || targetNode.NodeEntID || targetNode.key);
                    try {
                        const res = await firestore.updateDocument({
                            pathSegments: ['businesses', bid],
                            data: { verified: false },
                            allowedKeys: ['verified'],
                        });
                        if (res && (res as { success?: boolean; error?: string }).success === false) {
                            statusBarContext?.setFetchError?.([(res as { error?: string }).error ?? 'Failed to update business status']);
                            return;
                        }
                    } catch (e) {
                        console.warn("firestore updateDocument business unapproved failed:", e);
                        statusBarContext?.setFetchError?.(['Failed to update business status']);
                        return;
                    }
                    targetNode.verified = false;
                    targetNode.IsAuthorized = false;
                    if (smDataContext.datasets?.businesses) {
                        const nextBusinesses = smDataContext.datasets.businesses.map((b) =>
                            String(b.bid).toLowerCase() === bid.toLowerCase()
                                ? { ...b, verified: false }
                                : b
                        );
                        smDataContext.updateDataset("businesses", nextBusinesses);
                    }
                }
            } else if (action === 'block' || action === 'unblock' || action === 'delete') {
                const statusConfig = {
                    block: { nextStatus: 'Blocked', verb: 'block' },
                    unblock: { nextStatus: 'Active', verb: 'unblock' },
                    delete: { nextStatus: 'deleted', verb: 'delete' },
                }[action];
                const { nextStatus, verb } = statusConfig;

                if (isContact) {
                    try {
                        const res = await updateContactDocByCid(
                            parentBid,
                            cid,
                            { status: nextStatus },
                            ['status']
                        );
                        if (res && (res as { success?: boolean; error?: string }).success === false) {
                            statusBarContext?.setFetchError?.([(res as { error?: string }).error ?? `Failed to ${verb} contact`]);
                            return;
                        }
                    } catch (e) {
                        console.warn(`firestore updateDocument contact ${nextStatus} failed:`, e);
                        statusBarContext?.setFetchError?.([`Failed to ${verb} contact`]);
                        return;
                    }
                    targetNode.status = nextStatus;
                    targetNode.NodeState = nextStatus;
                    targetNode.Description = nextStatus;
                    if (smDataContext.datasets?.contacts) {
                        const nextContacts = smDataContext.datasets.contacts.map((c) =>
                            String(c.cid).toLowerCase() === cid.toLowerCase()
                                ? { ...c, status: nextStatus }
                                : c
                        );
                        smDataContext.updateDataset("contacts", nextContacts);
                    }
                } else {
                    const bid = String(targetNode.bid || targetNode.NodeEntID || targetNode.key);
                    try {
                        const res = await firestore.updateDocument({
                            pathSegments: ['businesses', bid],
                            data: { status: nextStatus },
                            allowedKeys: ['status'],
                        });
                        if (res && (res as { success?: boolean; error?: string }).success === false) {
                            statusBarContext?.setFetchError?.([(res as { error?: string }).error ?? `Failed to ${verb} business`]);
                            return;
                        }
                    } catch (e) {
                        console.warn(`firestore updateDocument business ${nextStatus} failed:`, e);
                        statusBarContext?.setFetchError?.([`Failed to ${verb} business`]);
                        return;
                    }
                    targetNode.status = nextStatus;
                    targetNode.NodeState = nextStatus;
                    targetNode.Description = nextStatus;
                    if (smDataContext.datasets?.businesses) {
                        const nextBusinesses = smDataContext.datasets.businesses.map((b) =>
                            String(b.bid).toLowerCase() === bid.toLowerCase()
                                ? { ...b, status: nextStatus }
                                : b
                        );
                        smDataContext.updateDataset("businesses", nextBusinesses);
                    }
                }
            }

            // Log the status change
            const nodeTypeForLog = isContact ? 'contact' : 'business';
            const bidForLog = isContact ? parentBid : String(targetNode.bid || targetNode.NodeEntID || targetNode.key);
            await createStatusChangeLog(action, nodeTypeForLog, bidForLog, isContact ? cid : undefined);

            // Trigger tree update
            commonVariableContext.setReloadTreeFor({
                featureId: String(explorerContainerProps.featureId),
                entId: String(targetNode.cid || targetNode.key || targetNode.NodeEntID || targetNode.bid),
                dropNodeEntId: isContact ? parentBid : undefined,
                timestamp: Date.now(),
            });
        } finally {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.(undefined);
        }
    };

    const performPermanentDelete = async (info: {
        type: 'contact' | 'business';
        bid: string;
        cid?: string;
        contactList?: any[];
        targetNode: ITreeNode;
    }) => {
        statusBarContext?.setIsLoading?.(true);
        statusBarContext?.setLoadingLabel?.('Deleting...');

        try {
            if (info.type === 'contact') {
                const cid = info.cid!;
                const bid = info.bid;

                const clientService = createCloudRunClientService();
                const userDelRes = await clientService.deleteUser(bid, cid);
                if (!userDelRes?.success) {
                    const errMsg = extractClientIdentityError(userDelRes, 'Failed to delete user.');
                    console.error('deleteUser error:', userDelRes?.error ?? errMsg);
                    statusBarContext?.setFetchError?.([errMsg]);
                    setTransferResultDialog({ isOpen: true, message: errMsg });
                    return;
                }

                // Delete from businesses/{bid}/contacts/{cid}
                try {
                    await firestore.deleteDocument({
                        pathSegments: ['businesses', bid, 'contacts', cid],
                    });
                } catch (e) {
                    console.warn("firestore deleteDocument contact failed:", e);
                }

                // Delete from prospect/{cid}
                try {
                    await firestore.deleteDocument({
                        pathSegments: ['prospect', cid],
                    });
                } catch (e) {
                    console.warn("firestore deleteDocument prospect failed:", e);
                }

                // Update local datasets in smDataContext
                if (smDataContext.datasets?.contacts) {
                    const nextContacts = smDataContext.datasets.contacts.filter(
                        (c) => String(c.cid).toLowerCase() !== cid.toLowerCase()
                    );
                    smDataContext.updateDataset('contacts', nextContacts);
                }
                if (smDataContext.datasets?.prospects) {
                    const nextProspects = smDataContext.datasets.prospects.filter(
                        (p) => String((p as any).cid || (p as any).id || (p as any).EntID).toLowerCase() !== cid.toLowerCase()
                    );
                    smDataContext.updateDataset('prospects', nextProspects);
                }

                // Log the permanent delete
                await createStatusChangeLog('permanently deleted', 'contact', bid, cid);

                commonVariableContext.setReloadTreeFor({
                    featureId: String(explorerContainerProps.featureId),
                    entId: cid,
                    dropNodeEntId: bid,
                    timestamp: Date.now(),
                });
            } else {
                // Delete business node and all its contacts
                const bid = info.bid;

                const clientService = createCloudRunClientService();
                const tenantDelRes = await clientService.deleteTenant(bid);
                if (!tenantDelRes?.success) {
                    const errMsg = extractClientIdentityError(tenantDelRes, 'Failed to delete tenant.');
                    console.error('deleteTenant error:', tenantDelRes?.error ?? errMsg);
                    statusBarContext?.setFetchError?.([errMsg]);
                    setTransferResultDialog({ isOpen: true, message: errMsg });
                    return;
                }

                let contactsToDelete = info.contactList ?? [];
                if (contactsToDelete.length === 0) {
                    contactsToDelete = (smDataContext.datasets?.contacts ?? []).filter(
                        (c) => String(c.bid || '').toLowerCase() === bid.toLowerCase()
                    );
                }

                // Delete all contacts for the selected business from all tables
                for (const contact of contactsToDelete) {
                    const cid = String(contact.cid || contact.EntID || contact.id || '');
                    if (cid) {
                        try {
                            await firestore.deleteDocument({
                                pathSegments: ['businesses', bid, 'contacts', cid],
                            });
                        } catch (e) {
                            console.warn(`firestore deleteDocument contact ${cid} failed:`, e);
                        }
                        try {
                            await firestore.deleteDocument({
                                pathSegments: ['prospect', cid],
                            });
                        } catch (e) {
                            console.warn(`firestore deleteDocument prospect ${cid} failed:`, e);
                        }
                    }
                }

                // Delete the business document businesses/{bid}
                try {
                    await firestore.deleteDocument({
                        pathSegments: ['businesses', bid],
                    });
                } catch (e) {
                    console.warn(`firestore deleteDocument business ${bid} failed:`, e);
                }

                // Update local datasets in smDataContext
                const deletedCidSet = new Set(
                    contactsToDelete.map((c) => String(c.cid || c.EntID || c.id || '').toLowerCase())
                );
                if (smDataContext.datasets?.contacts) {
                    const nextContacts = smDataContext.datasets.contacts.filter(
                        (c) => String(c.bid || '').toLowerCase() !== bid.toLowerCase() && !deletedCidSet.has(String(c.cid).toLowerCase())
                    );
                    smDataContext.updateDataset('contacts', nextContacts);
                }
                if (smDataContext.datasets?.prospects) {
                    const nextProspects = smDataContext.datasets.prospects.filter(
                        (p) => !deletedCidSet.has(String((p as any).cid || (p as any).id || (p as any).EntID).toLowerCase())
                    );
                    smDataContext.updateDataset('prospects', nextProspects);
                }
                if (smDataContext.datasets?.businesses) {
                    const nextBusinesses = smDataContext.datasets.businesses.filter(
                        (b) => String(b.bid).toLowerCase() !== bid.toLowerCase()
                    );
                    smDataContext.updateDataset('businesses', nextBusinesses);
                }

                // Log the permanent business delete
                await createStatusChangeLog('permanently deleted', 'business', bid);

                commonVariableContext.setReloadTreeFor({
                    featureId: String(explorerContainerProps.featureId),
                    entId: bid,
                    timestamp: Date.now(),
                });
            }
        } finally {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.(undefined);
        }
    };

    const handleConfirmYes = async () => {
        setIsConfirmOpen(false);
        setConfirmMessage("");

        if (pendingPermanentDelete) {
            const deleteInfo = pendingPermanentDelete;
            setPendingPermanentDelete(null);
            await performPermanentDelete(deleteInfo);
            return;
        }

        if (!pendingStatusUpdate) return;
        const { targetNode, action } = pendingStatusUpdate;
        setPendingStatusUpdate(null);
        await performStatusUpdate(targetNode, action);
    };

    const handleConfirmNo = () => {
        setIsConfirmOpen(false);
        setConfirmMessage("");
        setPendingStatusUpdate(null);
        setPendingPermanentDelete(null);
    };

    const handleSplitTicket = async (_targetNode?: ITreeNode | null) => {
        alert("Split ticket feature is not yet implemented.");
        // statusBarContext?.setIsLoading?.(true);
        // statusBarContext?.setLoadingLabel?.('Splitting ticket...');

        // try {
        //     // 1. Resolve source ticket record
        //     let baseTicket: Partial<ITicketDoc> | null =
        //         (targetNode?.ticketRecord as ITicketDoc) ||
        //         (targetNode?.ticket as ITicketDoc) ||
        //         null;

        //     const rawKey = String(targetNode?.key ?? targetNode?.NodeEntID ?? '').trim();
        //     const rawTicketId = String(targetNode?.ticketid ?? targetNode?.ticketId ?? '').trim();
        //     const cleanIdFromKey = rawKey.includes('##') ? rawKey.split('##').pop()! : rawKey;

        //     if (!baseTicket && smDataContext.datasets?.tickets) {
        //         baseTicket = smDataContext.datasets.tickets.find((t) => {
        //             const tid = String(t.ticketid ?? '').trim().toLowerCase();
        //             if (!tid) return false;
        //             return (
        //                 tid === rawTicketId.toLowerCase() ||
        //                 tid === rawKey.toLowerCase() ||
        //                 tid === cleanIdFromKey.toLowerCase() ||
        //                 rawKey.toLowerCase().includes(tid)
        //             );
        //         }) ?? null;
        //     }

        //     // Fallback: check selectedNodeContext or active node
        //     if (!baseTicket) {
        //         const activeNode = (selectedNodeContext?.selectedNode || selectedNodeContext?.selectedNodeExplorer) as any;
        //         if (activeNode?.ticketRecord) {
        //             baseTicket = activeNode.ticketRecord;
        //         } else if (activeNode?.ticket) {
        //             baseTicket = activeNode.ticket;
        //         } else if (activeNode?.ticketid && smDataContext.datasets?.tickets) {
        //             baseTicket = smDataContext.datasets.tickets.find(
        //                 (t) => String(t.ticketid).toLowerCase() === String(activeNode.ticketid).toLowerCase()
        //             ) ?? null;
        //         }
        //     }

        //     // 2. Resolve business (bid) and contact (cid)
        //     let bid = String(
        //         baseTicket?.bid ||
        //         targetNode?.bid ||
        //         targetNode?.parentEntID ||
        //         explorerContainerProps.bid ||
        //         smDataContext.selection?.bid ||
        //         mainAppContext.authSession?.bid ||
        //         ''
        //     ).trim();

        //     if (!bid || bid.toLowerCase() === 'root-businesses' || bid.toLowerCase() === 'businesses') {
        //         const match = String(baseTicket?.ticketid || rawKey || targetNode?.cid || '').match(/bid_([a-zA-Z0-9_-]+)/i);
        //         if (match) {
        //             bid = `bid_${match[1]}`;
        //         } else if (smDataContext.selection?.bid) {
        //             bid = smDataContext.selection.bid;
        //         }
        //     }

        //     let cid = String(
        //         baseTicket?.cid ||
        //         targetNode?.cid ||
        //         explorerContainerProps.cid ||
        //         smDataContext.selection?.cid ||
        //         mainAppContext.authSession?.cid ||
        //         ''
        //     ).trim();

        //     // 3. If baseTicket still not found, try Firestore query with ticket id
        //     const lookupTicketId = rawTicketId || cleanIdFromKey;
        //     if (!baseTicket && bid && lookupTicketId) {
        //         try {
        //             const docRes = await firestore.getDocument({
        //                 pathSegments: ['businesses', bid, 'tickets', lookupTicketId],
        //             });
        //             if (docRes?.data) {
        //                 baseTicket = docRes.data as ITicketDoc;
        //             }
        //         } catch (err) {
        //             console.warn('firestore getDocument ticket lookup failed:', err);
        //         }
        //     }

        //     // 4. Generate new ticket id
        //     const origTicketId = String(baseTicket?.ticketid || lookupTicketId || '').trim();
        //     const timestamp = Date.now();
        //     const newTicketId = origTicketId
        //         ? `${origTicketId}_split_${timestamp}`
        //         : `ticket_${bid || 'gen'}_${cid || 'split'}_${timestamp}`;

        //     // 5. Construct cloned ticket record
        //     const nowIso = new Date().toISOString();
        //     const newTicketRecord: ITicketDoc = {
        //         bid: bid,
        //         cid: cid,
        //         ticketid: newTicketId,
        //         tickettype: baseTicket?.tickettype || 'support',
        //         subscription: baseTicket?.subscription || '',
        //         mfg: baseTicket?.mfg || (targetNode?.mfg ?? targetNode?.Name ?? ''),
        //         eqtype: baseTicket?.eqtype || (targetNode?.eqtype ?? ''),
        //         prodno: baseTicket?.prodno || (targetNode?.prodno ?? targetNode?.Name ?? ''),
        //         moreinfo: baseTicket?.moreinfo || (targetNode?.Description ?? ''),
        //         status: baseTicket?.status || 'Received',
        //         daterequested: nowIso,
        //         datereleased: baseTicket?.datereleased || '',
        //         lastupdated: nowIso,
        //         monitorupdated: nowIso,
        //         monitor: baseTicket?.monitor ?? false,
        //     };

        //     if (baseTicket) {
        //         Object.assign(newTicketRecord, {
        //             ...baseTicket,
        //             bid: bid,
        //             cid: cid,
        //             ticketid: newTicketId,
        //             daterequested: nowIso,
        //             lastupdated: nowIso,
        //             monitorupdated: nowIso,
        //             id: newTicketId,
        //         });
        //     }

        //     // 6. Save copied record to tickets table (Firestore businesses/{bid}/tickets/{newTicketId})
        //     if (bid) {
        //         try {
        //             await firestore.upsertDocument({
        //                 pathSegments: ['businesses', bid, 'tickets', newTicketId],
        //                 data: newTicketRecord as any,
        //             });
        //         } catch (e) {
        //             console.warn('firestore upsertDocument ticket split failed:', e);
        //         }
        //     }

        //     // 7. Add copied record to local tickets dataset in smDataContext
        //     if (smDataContext.datasets?.tickets) {
        //         const nextTickets = [...smDataContext.datasets.tickets, newTicketRecord];
        //         smDataContext.updateDataset('tickets', nextTickets);
        //     }
        //     if (smDataContext.setDatasets) {
        //         smDataContext.setDatasets((prev) => ({
        //             ...prev,
        //             tickets: [...(prev.tickets ?? []), newTicketRecord],
        //         }));
        //     }

        //     // 8. Log the activity
        //     const activityMessage = `Ticket split: created new ticket [${newTicketId}] from [${origTicketId || 'original'}] for business: ${bid}`;
        //     await mainAppContext.createActivityLog?.(activityMessage);

        //     // 9. Trigger tree reload / update
        //     commonVariableContext.setReloadTreeFor({
        //         featureId: String(explorerContainerProps.featureId),
        //         entId: newTicketId,
        //         dropNodeEntId: bid,
        //         timestamp: Date.now(),
        //     });

        //     explorerContainerProps.handleReloadTree?.(String(explorerContainerProps.featureId), newTicketId);

        //     // 10. User notifications
        //     const userMsg = `Ticket split successfully. New Ticket ID: ${newTicketId}`;
        //     if (explorerContainerProps.handleShowUserMessage) {
        //         explorerContainerProps.handleShowUserMessage(userMsg);
        //     }
        //     statusBarContext?.setActionLogData?.(userMsg);
        // } catch (error) {
        //     console.error('handleSplitTicket error:', error);
        //     const errMsg = `Failed to split ticket: ${error instanceof Error ? error.message : String(error)}`;
        //     if (explorerContainerProps.handleShowUserMessage) {
        //         explorerContainerProps.handleShowUserMessage(errMsg);
        //     }
        // } finally {
        //     statusBarContext?.setIsLoading?.(false);
        //     statusBarContext?.setLoadingLabel?.(undefined);
        // }
    };

    const handleKebabMenuSelect = async (selectedItem: any, selectedNodeInfoParam?: ISelectedNodeInfo) => {
        debugger
        const payload = selectedItem?.payload ?? selectedItem;
        const targetNode =
            selectedNodeInfoParam?.node ??
            ((selectedNodeInfoParam as any)?.key || (selectedNodeInfoParam as any)?.NodeType
                ? (selectedNodeInfoParam as any as ITreeNode)
                : undefined) ??
            selectedNodeInfo?.node ??
            selectedNodeContext.selectedNodeExplorer ??
            selectedNodeContext.selectedNode;
        const label = String(payload?.Label ?? '').trim().toLowerCase();
        const alias = String(payload?.Alias ?? '').trim().toLowerCase();
        const menuId = String(payload?._Feature ?? payload?.Feature ?? payload?.MenuID ?? '');
        if (label === kebabMenuEnums.AddATicket.toLowerCase() || alias === 'addaticket') {
            const isRoot = !targetNode || FnIsRootBusinessNode(targetNode);
            const isContact = targetNode?.NodeType?.toLowerCase() === 'contact';
            const bid = String(isRoot ? mainAppContext.authSession?.bid ?? ''
                : targetNode?.bid || (isContact ? targetNode?.parentEntID : targetNode?.NodeEntID) || '').trim();
            const cid = String(isRoot ? mainAppContext.authSession?.cid ?? ''
                : isContact ? targetNode?.cid || targetNode?.NodeEntID || targetNode?.key || '' : '').trim();
            setAddTicketRequest(prev => ({ menuId, bid, cid, version: (prev?.version ?? 0) + 1 }));
            setIsShowSidebar(false);
            setIsSidebar('sidebarClose');
            return;
        }

        const isUnapproved = label === kebabMenuEnums.Unapprove || label === kebabMenuEnums.Unapproved;
        const isBlock = label === kebabMenuEnums.Block || label === kebabMenuEnums.Blocked;
        const isUnblock = label === kebabMenuEnums.UnBlock || label === kebabMenuEnums.UnBlocked;
        const isDelete = label === kebabMenuEnums.Delete || label === kebabMenuEnums.Deleted;
        const isServices = label === kebabMenuEnums.Services || alias === 'service';
        const isCopy = label === kebabMenuEnums.Copy;
        const isAddBusiness = label === kebabMenuEnums.AddBusiness;
        const isAddContact = label === kebabMenuEnums.AddContact;
        const isSplit = label === kebabMenuEnums.Split
        const isTransfer = label === kebabMenuEnums.Transfer
        debugger
        if (isTransfer) {
            if (!targetNode || FnIsRootBusinessNode(targetNode)) return;
            const bid = String(targetNode.bid || targetNode.NodeEntID || targetNode.key || '').trim();
            if (!bid) return;

            const isProspectFeature = FnIsProspectMenuFeature(explorerContainerProps.featureId);
            statusBarContext.setIsLoading(true);
            statusBarContext.setLoadingLabel(
                isProspectFeature ? 'Transferring to Client...' : 'Transferring to Prospect...'
            );

            try {
                const token = await getFirebaseServices().auth.currentUser?.getIdToken();
                const cfg = (window as Window & { APP_CONFIG?: Record<string, string> }).APP_CONFIG ?? {};
                const deps: IAxiosInterceptorDeps = {
                    getBaseApiUrl: () => cfg.CLOUDRUN_URL || "",
                    getSessionId: () => (token ? `Bearer ${token}` : null),
                    sessionHeaderName: 'Authorization',
                    defaultTimeoutMs: 30000,
                };
                const result: ITransferBidResult = isProspectFeature
                    ? await transferToClient(deps, bid)
                    : await transferToProspect(deps, bid);

                if (result.success) {
                    const bidLower = bid.toLowerCase();
                    smDataContext.setDatasets((prev) => {
                        const prevBusinesses = prev.businesses ?? [];
                        const prevProspects = prev.prospects ?? [];
                        if (isProspectFeature) {
                            const moved = prevProspects.find(
                                (p) => String(p.bid || '').trim().toLowerCase() === bidLower
                            );
                            const nextProspects = prevProspects.filter(
                                (p) => String(p.bid || '').trim().toLowerCase() !== bidLower
                            );
                            const nextBusinesses = moved && !prevBusinesses.some(
                                (b) => String(b.bid || '').trim().toLowerCase() === bidLower
                            )
                                ? [...prevBusinesses, moved]
                                : prevBusinesses;
                            return { ...prev, prospects: nextProspects, businesses: nextBusinesses };
                        } else {
                            const moved = prevBusinesses.find(
                                (b) => String(b.bid || '').trim().toLowerCase() === bidLower
                            );
                            const nextBusinesses = prevBusinesses.filter(
                                (b) => String(b.bid || '').trim().toLowerCase() !== bidLower
                            );
                            const nextProspects = moved && !prevProspects.some(
                                (p) => String(p.bid || '').trim().toLowerCase() === bidLower
                            )
                                ? [...prevProspects, moved]
                                : prevProspects;
                            return { ...prev, businesses: nextBusinesses, prospects: nextProspects };
                        }
                    });
                    commonVariableContext.setReloadTreeFor({
                        featureId: explorerContainerProps.featureId,
                        entId: '',
                    });
                    setTransferResultDialog({
                        isOpen: true,
                        message: `${result.documentsCopied ?? 0} records are transferred.`,
                    });
                } else {
                    setTransferResultDialog({
                        isOpen: true,
                        message: `Transfer encountered Error : ${result.error || 'Unknown error'}`,
                    });
                }
            } catch (err: unknown) {
                const errMsg = err instanceof Error ? err.message : String(err);
                setTransferResultDialog({
                    isOpen: true,
                    message: `Transfer encountered Error : ${errMsg}`,
                });
            } finally {
                statusBarContext.setIsLoading(false);
                statusBarContext.setLoadingLabel(undefined);
            }
            return;
        }

        if (isSplit) {
            await handleSplitTicket(targetNode);
            return;
        }

        const isSettingDeleteFeature =
            String(explorerContainerProps.featureId) === SettingEnums.Delete
        if (isSettingDeleteFeature && isDelete) {
            if (!targetNode || FnIsRootBusinessNode(targetNode)) return;

            const isContact = Boolean(
                targetNode.NodeType?.toLowerCase() === "contact" ||
                targetNode.treetype?.toLowerCase() === "contact" ||
                targetNode.NodeEntityname?.toLowerCase() === "contact" ||
                (targetNode.cid && targetNode.cid !== targetNode.bid)
            );

            if (isContact) {
                const cid = String(targetNode.cid || targetNode.NodeEntID || targetNode.key);
                let parentBid = String(targetNode.bid || targetNode.parentEntID || '').trim();
                if (!parentBid || parentBid.toLowerCase() === 'root-businesses' || parentBid.toLowerCase() === 'businesses') {
                    const foundInContext = smDataContext.datasets?.contacts?.find(
                        (c) => String(c.cid).toLowerCase() === cid.toLowerCase()
                    );
                    if (foundInContext?.bid) {
                        parentBid = String(foundInContext.bid);
                    } else {
                        const match = cid.match(/bid_\d+/i);
                        if (match) {
                            parentBid = match[0];
                        }
                    }
                }

                setPendingPermanentDelete({
                    type: 'contact',
                    bid: parentBid,
                    cid: cid,
                    targetNode: targetNode,
                });
                setConfirmMessage(`Are you sure you wish to permanently delete contact:${cid} for business: ${parentBid}`);
                setIsConfirmOpen(true);
                return;
            } else {
                // Business node
                const bid = String(targetNode.bid || targetNode.NodeEntID || targetNode.key);
                let contactList = smDataContext.getContactsForTree ? smDataContext.getContactsForTree(bid, {}) : [];
                if (!contactList || contactList.length === 0) {
                    const fromDataset = (smDataContext.datasets?.contacts ?? []).filter(
                        (c) => String(c.bid || '').toLowerCase() === bid.toLowerCase()
                    );
                    if (fromDataset.length > 0) {
                        contactList = fromDataset;
                    } else {
                        try {
                            const res = await firestore.queryDocuments({
                                pathSegments: ['businesses', bid, 'contacts'],
                            });
                            if (res?.data && Array.isArray(res.data)) {
                                contactList = res.data as any;
                            }
                        } catch (e) {
                            console.warn("Failed to query contacts from firestore:", e);
                        }
                    }
                }
                const contactCount = contactList.length;

                setPendingPermanentDelete({
                    type: 'business',
                    bid: bid,
                    contactList: contactList,
                    targetNode: targetNode,
                });
                setConfirmMessage(`There are ${contactCount} contacts. Are you sure you wish to permanently delete all contacts for business: ${bid}?`);
                setIsConfirmOpen(true);
                return;
            }
        }

        if (isUnapproved || isBlock || isUnblock || isDelete) {
            if (!targetNode) return;

            const action = isUnapproved ? 'unapproved' : (isBlock ? 'block' : (isUnblock ? 'unblock' : 'delete'));
            const isContactTarget = Boolean(
                targetNode.NodeType?.toLowerCase() === 'contact' ||
                targetNode.treetype?.toLowerCase() === 'contact' ||
                targetNode.NodeEntityname?.toLowerCase() === 'contact' ||
                (targetNode.cid && targetNode.cid !== targetNode.bid)
            );
            const entityLabel = isContactTarget ? 'contact' : 'business';
            const nodeName = String(
                targetNode.Name ||
                (typeof targetNode.title === 'string' ? targetNode.title : '') ||
                targetNode.cid ||
                targetNode.bid ||
                targetNode.NodeEntID ||
                ''
            ).trim();
            const actionVerb = isUnapproved ? 'unapprove' : (isBlock ? 'block' : (isUnblock ? 'unblock' : 'delete'));
            const targetDesc = nodeName ? `${entityLabel} "${nodeName}"` : entityLabel;

            setPendingStatusUpdate({ targetNode, action });
            setConfirmMessage(`Are you sure you want to ${actionVerb} ${targetDesc}?`);
            setIsConfirmOpen(true);
            return;
        }

        if (isServices) {
            FnRedirectService(targetNode);
        } else if (isCopy && targetNode) {
            FnCopyToClipboard(targetNode.TableLabel ? `${targetNode.TableLabel}` : (targetNode.Name ? targetNode.Name : ''));
        } else if (isAddBusiness) {
            const message = payload?.Tooltip || 'Add Business';
            alert(message);
            if (explorerContainerProps.handleShowUserMessage) {
                explorerContainerProps.handleShowUserMessage(message);
            }
        } else if (isAddContact) {
            const message = payload?.Tooltip || 'Add Contact';
            alert(message);
            if (explorerContainerProps.handleShowUserMessage) {
                explorerContainerProps.handleShowUserMessage(message);
            }
        }
    };

    const activeSelectedNode = selectedNodeInfo?.node ?? selectedNodeContext.selectedNodeExplorer ?? selectedNodeContext.selectedNode;
    const isRootNode = !activeSelectedNode || FnIsRootBusinessNode(activeSelectedNode);
    const isContactNode = Boolean(
        activeSelectedNode?.NodeType?.toLowerCase() === "contact" ||
        activeSelectedNode?.treetype?.toLowerCase() === "contact" ||
        (activeSelectedNode?.cid && activeSelectedNode?.cid !== activeSelectedNode?.bid)
    );
    const isBusinessNode = !isRootNode && !isContactNode;

    const selectedBusinessName =
        activeSelectedNode?.bname ||
        activeSelectedNode?.Name ||
        (typeof activeSelectedNode?.title === "string" ? activeSelectedNode.title : "") ||
        "";

    const hasSidebarQa = Boolean(featureQAData && featureQAData.length > 0);
    const isTicketsTreeFeature =
        explorerContainerProps.featureId === TicketsEnums.RequestsReceived ||
        explorerContainerProps.featureId === TicketsEnums.ApprovedTickets;
    const isProspectPastOrReviewDeleted =
        explorerContainerProps.featureId === ProspectEnums.Past ||
        explorerContainerProps.featureId === ProspectEnums.ReviewDeleted
    // User logic:
    // Root node selected -> + btn with label "Add New Business"
    // Business node selected -> + btn with label "Add New Contact for <selected business name>"
    // Contact node selected -> hide + button
    // Sidebar QA not found -> hide + button completely
    const allowTreeAdd = hasSidebarQa && !isContactNode && !isRmsEqid && !isTicketsTreeFeature && !isProspectPastOrReviewDeleted;
    const addLabel = isRootNode
        ? "Add New Business"
        : selectedBusinessName
            ? `Add New Contact for ${selectedBusinessName}`
            : "Add New Contact";
    const addTooltip = addLabel;
    const addActionCode = isRootNode ? "addBusiness" : "addContact";

    const handleAIClick = (
        _event: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>,
        actionCode?: string
    ) => {
        const mode: "business" | "contact" =
            actionCode === "addContact" || (!isRootNode && isBusinessNode)
                ? "contact"
                : "business";

        const fallbackNode =
            selectedNodeInfo?.node ??
            selectedNodeContext.selectedNodeExplorer ??
            selectedNodeContext.selectedNode ??
            (treeData?.[0] as ITreeNode | undefined);
        if (fallbackNode && !selectedNodeInfo?.node) {
            setSelectedNodeInfo({
                event: "select",
                selected: true,
                node: fallbackNode,
                selectedNodes: [fallbackNode],
            });
        }

        setProfileAddMode(mode);
    };

    const handleReloadTree = (featureId: string, entID?: string) => {
        commonVariableContext.setReloadTreeFor({
            featureId,
            entId: entID ?? "",
        });
        explorerContainerProps.handleReloadTree?.(featureId, entID);
    };

    return (
        <div key={explorerContainerProps.uniqueName} id="FeatureContainer" className="nz-explorer-container" >
            <div className="nz-feature-explorer-container">
                {explorerToRender !== "NONE" && <Splitter className='nz-w-100 nz-h-100' onResizeEnd={handleExplorerResizeEnd} tabIndex={-1}>
                    <SplitterPanel tabIndex={-1} size={25} minSize={10} className={`nz-d-flex-column nz-justify-center nz-explorer-pane${!explorerContainerProps.subTreeFeatureId ? " nz-dc-explorer-pane nz-exp-pane" : " nz-pane-1"}`}>

                        {explorerContainerProps.allowShowHeader &&
                            <div className='nz-sub-header  nz-d-flex-row nz-align-center nz-justify-between nz-explorer-header'>
                                <Label uniqueName={explorerContainerProps.uniqueName + "header"} label={explorerContainerProps.headerText ?? ""} fontWeight="bold" />
                            </div>}
                        {/* left Pane(explorer) render container*/}
                        {explorerToRender === "BUSINESSTREE" && <TreeExplorerContainer
                            uniqueName={`${explorerContainerProps.uniqueName}-dc-explorer`}
                            featureId={explorerContainerProps.featureId}
                            subTreeFeatureId={explorerContainerProps.subTreeFeatureId}
                            selectedNodeExplorer={explorerContainerProps.selectedNodeExplorer}
                            isReloadTreeCache={explorerContainerProps.selectedFeatureData?.isReloadCache}
                            originalTreeData={explorerContainerProps.originalTreeData}
                            allowAdd={allowTreeAdd}
                            addLabel={addLabel}
                            addTooltip={addTooltip}
                            addActionCode={addActionCode}
                            handleNodeSelect={handleNodeSelect}
                            updateOriginalTreeDataset={updateOriginalTreeDataset}
                            handleAIClick={handleAIClick}
                            handleKebabMenuSelect={handleKebabMenuSelect}
                        />}

                        {explorerToRender === "MCS" && <TreeExplorerContainer
                            uniqueName={`${explorerContainerProps.uniqueName}-business-explorer`}
                            featureId={explorerContainerProps.featureId}
                            wrapWithRootLabel="Businesses"
                            allowAdd={allowTreeAdd}
                            addLabel={addLabel}
                            addTooltip={addTooltip}
                            addActionCode={addActionCode}
                            handleNodeSelect={handleNodeSelect}
                            handleAIClick={handleAIClick}
                            handleKebabMenuSelect={handleKebabMenuSelect}
                        />}

                        {(explorerToRender === "SAASINSTANCE" || explorerToRender === "CLIENTIDENTITY") && (
                            <div className="nz-form-instance-container nz-w-100 nz-h-100">
                                <SettingsInstanceList
                                    uniqueName={`${explorerContainerProps.uniqueName}-alist`}
                                    actionLabelItems={saasCompanyItems}
                                    isAddMode={selectedSaasItem === null}
                                    selectedItem={selectedSaasItem || undefined}
                                    allowFilter={true}
                                    handleSelectListItem={handleSelectSaasListItem}
                                    handleActionButtonClick={handleSaasActionButtonClick}
                                    allowAdd={false}
                                    allowDelete={false}
                                    showEditButton={false}
                                    allowTestApi={false}
                                    allowPreflight={false}
                                    disableAdd={false}
                                    disableEdit={!selectedSaasItem}
                                    disableDelete={!selectedSaasItem}
                                    disableTestApi={true}
                                />
                            </div>
                        )}
                    </SplitterPanel>

                    <SplitterPanel tabIndex={-1} size={75} minSize={10} className={`nz-d-flex-column nz-align-center nz-layout-with-sidebar-pane${!explorerContainerProps.subTreeFeatureId ? " nz-pane-1" : " nz-pane-2"}`}>
                        {explorerToRender !== "SAASINSTANCE" && explorerToRender !== "CLIENTIDENTITY" && (
                            <div className='nz-h-40-px nz-d-flex-row nz-align-center nz-justify-between nz-sub-header nz-w-100'>
                                <div className="nz-d-flex-row nz-align-center nz-w-100">
                                    <div className='nz-fq-container-header'>
                                        <Label uniqueName={`${explorerContainerProps.uniqueName}-fqa-container`}
                                            label={
                                                isRmsEqid && selectedNodeContext.selectedTicketCard
                                                    ? `Ticket: ${selectedNodeContext.selectedTicketCard.prodno || selectedNodeContext.selectedTicketCard.ticketid || selectedNodeContext.selectedTicketCard.Name || ''}`
                                                    : (selectedNodeInfo?.node ? `${selectedNodeInfo.node.NodeType}: ${selectedNodeInfo.node.Name}` : "Layout")
                                            }
                                        />
                                    </div>
                                </div>
                                {(isRmsEqid
                                    ? Boolean(featureQAData?.length && isShowSidebarIcon && selectedNodeContext.selectedTicketCard)
                                    : Boolean(featureQAData?.length && isShowSidebarIcon && treeData?.length)) ? <ActionImage uniqueName={`${explorerContainerProps.uniqueName}-explorer-tree-info-ai`}
                                        image={{
                                            uniqueName: `${explorerContainerProps.uniqueName}-explorer-tree-info-image`,
                                            source: <OpenSidebar24x24 size={FnGetCssVariable('--image-size-2')}
                                                fill="none"
                                                strokeWidth={1} />,
                                            w: 'var(--image-size-2)',
                                            tooltip: isRmsEqid ? "Click to view ticket details in sidebar" : "Click to view node details in sidebar",
                                            type: "svg"
                                        }} w={'var(--node_height)'} h={'var(--node_height)'} actionCode={'information'} handleMouse={handleClickInformation} /> : <></>
                                }
                            </div>
                        )}
                        {/* right Pane render container*/}
                        <div className='nz-wh-100 nz-d-flex-hv-left nz-feature-explorer-right-pane' style={{ overflow: 'hidden' }}>
                            {addTicketRequest ? <RequestDeviceModelsContainer
                                headerText={`Add New Ticket for ${addTicketRequest.bid}${addTicketRequest.cid ? ` / ${addTicketRequest.cid}` : ""}`}
                                featureId={explorerContainerProps.featureId}
                                bid={addTicketRequest.bid}
                                cid={addTicketRequest.cid}
                                onBack={() => setAddTicketRequest(null)}
                                formData={{ searchText: "", AndOr: "AND", Mfg: "", EqType: "", ProdNo: "", MoreInfo: "" }}
                                onSearchClick={function (_searchText?: string, _AndOr?: 'AND' | 'OR', _mfg?: string, _eqtype?: string, _pno?: string): void {
                                    throw new Error('Function not implemented.')
                                }} /> : <FeatureRenderContainer
                                key={explorerContainerProps.featureId}
                                doNotRenderExplorerTree={true}
                                asRightPane={true}
                                selectedNode={selectedNodeInfo?.node}
                                treeData={treeData}
                                featureContainerProps={{
                                    uniqueName: explorerContainerProps.uniqueName,
                                    featureId: explorerContainerProps.featureId,
                                    bid: explorerContainerProps.bid ?? (explorerContainerProps.selectedFeatureData?.bid as string) ?? smDataContext.selection.bid ?? mainAppContext.authSession?.bid ?? '',
                                    cid: explorerContainerProps.cid ?? (explorerContainerProps.selectedFeatureData?.cid as string) ?? smDataContext.selection.cid ?? mainAppContext.authSession?.cid ?? '',
                                    allowShowHeader: explorerContainerProps.allowShowHeader,
                                    headerText: explorerContainerProps.headerText,
                                    selectedFeatureData: explorerContainerProps.selectedFeatureData,
                                    updateStatusBarData: explorerContainerProps.updateStatusBarData,
                                }}
                                handleShowUserMessage={explorerContainerProps.handleShowUserMessage ?? (() => undefined)}
                            />}
                        </div>
                    </SplitterPanel>
                </Splitter>}
                {((isRmsEqid ? Boolean(selectedNodeContext.selectedTicketCard) : (explorerContainerProps.selectedNodeExplorer || selectedNodeInfo?.node || selectedNodeContext.selectedNodeExplorer)) && isSidebar === "sidebarOpen" &&
                    featureQAData?.length) ?
                    <SidebarContainer
                        uniqueName={`${explorerContainerProps.uniqueName}-sidebar`}
                        isShowSidebar={isShowSidebar}
                        profileAddMode={null}
                        onResetProfileAddMode={() => setProfileAddMode(null)}
                        featureQaList={featureQAData ?? []}
                        selectedNode={
                            isRmsEqid
                                ? (selectedNodeContext.selectedTicketCard ?? selectedNodeInfo?.node ?? selectedNodeContext.selectedNodeExplorer)
                                : (explorerContainerProps.subTreeFeatureId
                                    ? explorerContainerProps.selectedNodeExplorer && !manuallyNodeSelected
                                        ? explorerContainerProps.selectedNodeExplorer.node
                                        : selectedNodeInfo?.node ?? selectedNodeContext.selectedNodeExplorer
                                    : selectedNodeInfo?.node ?? selectedNodeContext.selectedNodeExplorer)
                        }
                        featureId={explorerContainerProps.featureId}
                        subTreeFeatureId={explorerContainerProps.subTreeFeatureId}
                        headerText={
                            isRmsEqid && selectedNodeContext.selectedTicketCard
                                ? (selectedNodeContext.selectedTicketCard.prodno || selectedNodeContext.selectedTicketCard.ticketid || selectedNodeContext.selectedTicketCard.Name || "")
                                : ""
                        }
                        selectedFeatureQa={selectedKebabMenuExplorer ?? null}
                        showPopupSidebar={false}
                        selectedMenuFeature={explorerContainerProps.selectedFeatureData}
                        treeData={treeData ?? undefined}
                        handleCloseSidebar={() => {
                            setIsSidebar('sidebarClose');
                            setIsShowSidebar(false);
                            if (explorerContainerProps.handleCloseSidebar) {
                                explorerContainerProps.handleCloseSidebar();
                            }
                        }}
                        handleReloadTree={handleReloadTree}
                    /> : <></>
                }
            </div>
            <YesNoFormContainer
                isOpen={isConfirmOpen}
                uniqueName={'status-update-confirm'}
                message={confirmMessage}
                dialogTitle={"Confirm"}
                handleYesButtonClick={handleConfirmYes}
                handleNoButtonClick={handleConfirmNo}
                handleOkButtonClick={handleConfirmNo}
            />
            <YesNoFormContainer
                isOpen={transferResultDialog.isOpen}
                uniqueName={'transfer-bid-result'}
                message={transferResultDialog.message}
                dialogTitle={"Information"}
                showOkButton={true}
                handleOkButtonClick={() => setTransferResultDialog({ isOpen: false, message: "" })}
            />
            <Dialog
                open={Boolean(profileAddMode)}
                maxWidth="md"
                fullWidth
                sx={{
                    zIndex: 1400,
                    "& .MuiDialog-paper": {
                        borderRadius: "8px",
                        backgroundColor: "var(--bgfeaturepane1, #ffffff)",
                        color: "var(--textprimary, #333333)",
                        boxShadow: "0 8px 30px rgba(0,0,0,0.25)",
                        maxWidth: "700px",
                        width: "92%",
                        height: "82vh",
                        maxHeight: "82vh",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                    },
                }}
                hideBackdrop={true}
            >
                <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                    {profileAddMode && (
                        <ProfileAddFormContainer
                            uniqueName={`profile-add-popup-${explorerContainerProps.uniqueName}`}
                            initialMode={profileAddMode}
                            actionType="add"
                            selectedNode={activeSelectedNode ?? (treeData?.[0] as ITreeNode | undefined)}
                            treeData={treeData}
                            featureId={explorerContainerProps.featureId}
                            subTreeFeatureId={explorerContainerProps.subTreeFeatureId}
                            showCloseButton={true}
                            headerText={
                                profileAddMode === "contact"
                                    ? (selectedBusinessName ? `Add New Contact for ${selectedBusinessName}` : "Add New Contact")
                                    : "Add New Business"
                            }
                            handleReloadTree={handleReloadTree}
                            onClose={() => setProfileAddMode(null)}
                        />
                    )}
                </div>
            </Dialog>
        </div >
    )
}
export { ExplorerContainer }
