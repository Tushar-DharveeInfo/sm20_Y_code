import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from 'rc-tree/lib/interface';
import { kebabMenuEnums, RmsEnums } from '../../../constants/Feature';
import { Label } from '../../../shared/basic/label/Label';
import type { IExpandedNodeInfo, ISelectedNodeInfo, ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import type { IFeatureTree } from '../../../shared/allinterface/tree/ITreeForHierarchicalDataContainer';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { useCommonVariableContext } from '../../../shared/context/hooks/CommonVariableHooks';
import { FnLogActivity, formatActivityActor } from '../../../shared/allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../shared/allcommon/basic/ActivityLogMessages';
import { SettingsLibForm } from '../../../shared/settingsform/settingslibform/SettingsLibForm';
import { RmsEqidDevicePane } from '../allcommon/RmsEqidDevicePane';
import { TreeForHierarchicalDataContainer } from '../../../shared/tree/treeforhierarchicaldatacontainer/TreeForHierarchicalDataContainer';
import { TreeNodeIcon } from '../../../shared/tree/treenodeicon/TreeNodeIcon';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { FnHideShowSaveIconForForm } from '../../../shared/allcommon/basic/FnHideShowSaveIconForForm';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { SearchControl } from '../../../shared/searchfilter/searchcontrol/SearchControl';
import { FnSearchKeywordInLocalTree } from '../../../shared/allcommon/tree/FnSearchKeywordInLocalTree';
import { FnSearchByKeyValueInTree } from '../../../shared/allcommon/tree/FnSearchByKeyValueInTree';
import { EQTypeVsSections } from '@n20a/libform';
import MfgVsProdlineData from '../../../shared/sidebar/rms/rmscollection/MfgVsProdline.json';
import {
    // extractEqid,
    // extractMfgDesc,
    extractProdLine,
    // extractProdNo,
    // type RmsRecord,
} from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import {
    useManufacturer,
    normalizeMfgKey,
} from './useManufacturer';
import {
    buildMfgDetailsControls,
    buildProdlinePaneControls,
    buildEqtypePaneControls,
    buildRelationPaneControls,
    parseMfgAddress,
    serializeMfgAddress,
    parseProfileString,
    getFieldValue,
    extractFieldValue,
    setDomInputValue,
    type IMfgAddressData,
} from './ManufacturerControls';
import './Manufacturer.css';

interface IManufacturerProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
}

const ROOT_KEY = 'rms-mfg-root';

function mfgNodeKey(acronym: string): string {
    return `mfg__${normalizeMfgKey(acronym)}`;
}

function prodlineNodeKey(acronym: string, prodline: string): string {
    return `prodline__${normalizeMfgKey(acronym)}__${encodeURIComponent(prodline)}`;
}

function eqtypeNodeKey(acronym: string, prodline: string, eqtype: string): string {
    return `eqtype__${normalizeMfgKey(acronym)}__${encodeURIComponent(prodline)}__${encodeURIComponent(eqtype)}`;
}

/*
function productNodeKey(acronym: string, prodline: string, eqtype: string, eqid: string): string {
    return `product__${normalizeMfgKey(acronym)}__${encodeURIComponent(prodline)}__${encodeURIComponent(eqtype)}__${encodeURIComponent(eqid)}`;
}
*/

/* Commented out while tree is limited to Mfg -> Product Line level
function viewNodeKey(eqid: string, shapeId: string): string {
    return `view__${encodeURIComponent(eqid)}__${encodeURIComponent(shapeId)}`;
}

const SHAPE_VIEW_MAP: Record<string, { shortName: string; label: string }> = {
    'F': { shortName: 'F', label: 'Front' },
    'FRONT': { shortName: 'F', label: 'Front' },
    'R': { shortName: 'R', label: 'Rear' },
    'REAR': { shortName: 'R', label: 'Rear' },
    'T': { shortName: 'T', label: 'Top' },
    'TOP': { shortName: 'T', label: 'Top' },
    'B': { shortName: 'B', label: 'Bottom' },
    'BOTTOM': { shortName: 'B', label: 'Bottom' },
    'L': { shortName: 'L', label: 'Left' },
    'LEFT': { shortName: 'L', label: 'Left' },
    'RT': { shortName: 'RT', label: 'Right' },
    'RIGHT': { shortName: 'RT', label: 'Right' },
    'I': { shortName: 'I', label: 'Iso' },
    'ISO': { shortName: 'I', label: 'Iso' },
};

function getShapeViewMeta(shapeIdOrShort: string): { shortName: string; label: string } {
    const trimmed = shapeIdOrShort?.trim() ?? '';
    if (!trimmed) return { shortName: 'F', label: 'Front' };
    const upper = trimmed.toUpperCase();
    if (SHAPE_VIEW_MAP[upper]) return SHAPE_VIEW_MAP[upper];
    const suffix = upper.slice(-1);
    return SHAPE_VIEW_MAP[suffix] ?? { shortName: suffix, label: suffix };
}
*/

function updateNodeChildrenInTree(
    tree: ITreeNode[],
    targetKey: Key,
    newChildren: ITreeNode[]
): ITreeNode[] {
    let changed = false;
    const updated: ITreeNode[] = [];
    const len = tree.length;
    for (let i = 0; i < len; i++) {
        const node = tree[i];
        if (node.key === targetKey) {
            changed = true;
            updated.push({
                ...node,
                children: newChildren,
                HasChildren: newChildren.length,
                isLeaf: newChildren.length === 0,
            });
        } else if (node.children && node.children.length > 0) {
            const updatedChildren = updateNodeChildrenInTree(node.children, targetKey, newChildren);
            if (updatedChildren !== node.children) {
                changed = true;
                updated.push({
                    ...node,
                    children: updatedChildren,
                });
            } else {
                updated.push(node);
            }
        } else {
            updated.push(node);
        }
    }
    return changed ? updated : tree;
}

function appendChildToNodeInTree(
    tree: ITreeNode[],
    parentKey: Key,
    childNode: ITreeNode
): ITreeNode[] {
    let changed = false;
    const updated: ITreeNode[] = [];
    const len = tree.length;
    for (let i = 0; i < len; i++) {
        const node = tree[i];
        if (node.key === parentKey) {
            changed = true;
            const existing = node.children ?? [];
            let alreadyExists = false;
            const newChildren: ITreeNode[] = [];
            for (let j = 0; j < existing.length; j++) {
                const c = existing[j];
                if (c.key === childNode.key) {
                    alreadyExists = true;
                    newChildren.push(childNode);
                } else {
                    newChildren.push(c);
                }
            }
            if (!alreadyExists) {
                newChildren.push(childNode);
                newChildren.sort((a, b) => String(a.title ?? '').localeCompare(String(b.title ?? '')));
            }
            updated.push({
                ...node,
                children: newChildren,
                HasChildren: newChildren.length,
                isLeaf: newChildren.length === 0,
            });
        } else if (node.children && node.children.length > 0) {
            const updatedChildren = appendChildToNodeInTree(node.children, parentKey, childNode);
            if (updatedChildren !== node.children) {
                changed = true;
                updated.push({ ...node, children: updatedChildren });
            } else {
                updated.push(node);
            }
        } else {
            updated.push(node);
        }
    }
    return changed ? updated : tree;
}

function removeChildFromNodeInTree(
    tree: ITreeNode[],
    parentKey: Key,
    childKey: Key
): ITreeNode[] {
    let changed = false;
    const updated: ITreeNode[] = [];
    const len = tree.length;
    for (let i = 0; i < len; i++) {
        const node = tree[i];
        if (node.key === parentKey) {
            changed = true;
            const existing = node.children ?? [];
            const newChildren: ITreeNode[] = [];
            for (let j = 0; j < existing.length; j++) {
                const c = existing[j];
                if (c.key !== childKey) {
                    newChildren.push(c);
                }
            }
            updated.push({
                ...node,
                children: newChildren,
                HasChildren: newChildren.length,
                isLeaf: newChildren.length === 0,
            });
        } else if (node.children && node.children.length > 0) {
            const updatedChildren = removeChildFromNodeInTree(node.children, parentKey, childKey);
            if (updatedChildren !== node.children) {
                changed = true;
                updated.push({ ...node, children: updatedChildren });
            } else {
                updated.push(node);
            }
        } else {
            updated.push(node);
        }
    }
    return changed ? updated : tree;
}

function findProdlinesForMfgInTree(tree: ITreeNode[], acronym: string): string[] {
    const normAcronym = normalizeMfgKey(acronym);
    if (!normAcronym || !tree || tree.length === 0) return [];
    const results: string[] = [];

    function traverse(nodes: ITreeNode[]) {
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const nodeTypeLower = String(node.NodeType ?? '').toLowerCase();
            const nodeAcronym = normalizeMfgKey(String(node.mfgAcronym ?? node.NodeEntID ?? ''));

            if (nodeTypeLower === 'mfg' && nodeAcronym === normAcronym) {
                const children = node.children ?? [];
                for (let j = 0; j < children.length; j++) {
                    const c = children[j];
                    const val = String(c.prodline ?? c.title ?? c.Name ?? '').trim();
                    if (val) results.push(val);
                }
                return;
            }
            if (node.children && node.children.length > 0) {
                traverse(node.children);
            }
        }
    }

    traverse(tree);
    return results;
}

function findProdlineEqtypesInTree(tree: ITreeNode[], acronym: string, prodline: string): string[] {
    const normAcronym = normalizeMfgKey(acronym);
    const normProd = prodline.trim().toLowerCase();
    if (!normProd || !tree || tree.length === 0) return [];
    const results: string[] = [];

    function traverse(nodes: ITreeNode[]) {
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const nodeTypeLower = String(node.NodeType ?? '').toLowerCase();
            const nodeAcronym = normalizeMfgKey(String(node.mfgAcronym ?? ''));
            const nodeProd = String(node.prodline ?? node.title ?? node.Name ?? '').trim().toLowerCase();

            if (nodeTypeLower === 'prodline') {
                const matchesAcronym = !normAcronym || !nodeAcronym || nodeAcronym === normAcronym;
                if (matchesAcronym && nodeProd === normProd) {
                    const children = node.children ?? [];
                    for (let j = 0; j < children.length; j++) {
                        const c = children[j];
                        const val = String(c.eqtype ?? c.title ?? c.Name ?? '').trim();
                        if (val) results.push(val);
                    }
                    return;
                }
            }
            if (node.children && node.children.length > 0) {
                traverse(node.children);
            }
        }
    }

    traverse(tree);
    return results;
}

const featureTreeProps: IFeatureTree = {
    hideKebabMenu: false,
    hideCopyIcon: true,
    allowIcon: true,
    instanceName: 'nz-mfg-tree',
};

type FormMode = 'mfg' | 'prodline' | 'mfgeqtype' | 'mfgrelation' | 'device';

const emptyAddress: IMfgAddressData = {
    Address1: '',
    Address2: '',
    City: '',
    State: '',
    Country: '',
    Zip: '',
    CountryCode: '',
};

const defaultAddAddress: IMfgAddressData = {
    ...emptyAddress,
    Country: 'United States',
};

const Manufacturer = (props: IManufacturerProps) => {
    const {
        uniqueName = 'feature-rms-manufacturer',
        featureId = RmsEnums.Manufacturer,
        headerText = 'Manufacturers',
    } = props;

    const rmsContext = useRmsContext();
    const statusBarContext = useStatusBarContext();
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();
    const commonVariableContext = useCommonVariableContext();

    const logMfgOrProdlineActivity = useCallback((buildMessage: (actor: string) => string) => {
        try {
            const authSession = mainAppContext?.authSession;
            const userCid = String(authSession?.cid ?? authSession?.email ?? authSession?.username ?? '').trim();
            const userBid = String(authSession?.bid ?? '').trim();
            const actor = formatActivityActor(userCid, userBid, {
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                contacts: smDataContext?.datasets?.contacts,
                authSession,
            });
            const message = buildMessage(actor);
            void FnLogActivity({
                bid: userBid,
                cid: userCid,
                message,
                createActivityLog: mainAppContext?.createActivityLog,
                updateDataset: smDataContext?.updateDataset,
                currentActivities: smDataContext?.datasets?.activities,
            });
        } catch (err) {
            console.warn('Manufacturer: Failed to log activity:', err);
        }
    }, [
        mainAppContext?.authSession,
        mainAppContext?.createActivityLog,
        smDataContext?.datasets?.activities,
        smDataContext?.datasets?.businesses,
        smDataContext?.datasets?.contacts,
        smDataContext?.datasets?.prospects,
        smDataContext?.updateDataset,
    ]);

    // Ensure status bar loading indicator is cleared when unmounting
    useEffect(() => {
        return () => {
            statusBarContext?.setIsLoading?.(false);
        };
    }, [statusBarContext]);
    const {
        loading,
        startLoading,
        stopLoading,
        error,
        setStatusMessage,
        manufacturers,
        findMfg,
        loadAllMfg,
        loadProdlines,
        loadEqtypes,
        // loadProdNos,
        // loadShapes,
        loadMfgRelations,
        searchByKeyword,
        addManufacturer,
        updateManufacturer,
        deleteManufacturer,
        addProdline,
        deleteProdline,
        addMfgEqtype,
        deleteMfgEqtype,
        addMfgRelation,
        isManufacturerInUse,
    } = useManufacturer();

    const [formMode, setFormMode] = useState<FormMode>('mfg');
    const [SelectedMfgAcronym, setSelectedMfgAcronym] = useState<string>('');
    const [SelectedMfgProdline, setSelectedMfgProdline] = useState<string>('');
    const [SelectedMfgEqtype, setSelectedMfgEqtype] = useState<string>('');
    const [SelectedEqid, setSelectedEqid] = useState<string>('');
    const [searchText, setSearchText] = useState<string>('');
    const [spSearchFilter, setSpSearchFilter] = useState<string>('');
    const [spSearchMfgs, setSpSearchMfgs] = useState<typeof manufacturers | null>(null);
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    const prevSearchTextRef = useRef<string>('');
    const [expandedKeys, setExpandedKeys] = useState<Key[]>([ROOT_KEY]);
    const [commandNode, setCommandNodeState] = useState<ITreeNode | null>(null);
    const commandNodeRef = useRef<ITreeNode | null>(null);
    const setCommandNode = useCallback((node: ITreeNode | null) => {
        commandNodeRef.current = node;
        setCommandNodeState(node);
    }, []);

    const mfgIcon = useMemo(
        () => featureTreeProps.allowIcon ? TreeNodeIcon({ NodeType: 'Mfg' } as ITreeNode, featureTreeProps.instanceName ?? '') : null,
        []
    );
    const prodlineIcon = useMemo(
        () => featureTreeProps.allowIcon ? TreeNodeIcon({ NodeType: 'Eqtype' } as ITreeNode, featureTreeProps.instanceName ?? '') : null,
        []
    );
    const eqtypeIcon = useMemo(
        () => featureTreeProps.allowIcon ? TreeNodeIcon({ NodeType: 'MfgEqtype' } as ITreeNode, featureTreeProps.instanceName ?? '') : null,
        []
    );
    /*
    const productIcon = useMemo(
        () => featureTreeProps.allowIcon ? TreeNodeIcon({ NodeType: 'EQID' } as ITreeNode, featureTreeProps.instanceName ?? '') : null,
        []
    );
    */

    // Filter manufacturers by searchText on change (Mfg node name/acronym only)
    const filteredMfg = useMemo(() => {
        if (spSearchMfgs !== null) {
            return spSearchMfgs;
        }
        const query = searchText.trim().toLowerCase();
        if (!query) return manufacturers;
        return manufacturers.filter((row) => {
            const mfgName = String(row.mfgname || '').toLowerCase();
            const mfgKey = String(row.mfgkey || '').toLowerCase();
            return mfgName.includes(query) || mfgKey.includes(query);
        });
    }, [manufacturers, searchText, spSearchMfgs]);
    console.log('manufacturers ----------- RMS', manufacturers)

    // Preserve already-loaded manufacturer subtrees across search filtering
    const loadedMfgNodesRef = useRef<Map<Key, ITreeNode>>(new Map());

    // Build hierarchical tree base data (Root + Manufacturer nodes), preserving loaded subtrees
    const buildBaseTree = useCallback((prevTree?: ITreeNode[]): ITreeNode[] => {
        const rootLabel = headerText.replace(/^\[[^\]]+\]\s*/, '').trim() || 'Manufacturer';
        const mfgNodes: ITreeNode[] = [];
        const mfgLen = filteredMfg.length;

        // Preserve already-loaded subtrees from prevTree if present
        const existingMap = loadedMfgNodesRef.current;
        if (prevTree && prevTree.length > 0 && prevTree[0].children) {
            const rootChildren = prevTree[0].children;
            for (let i = 0; i < rootChildren.length; i++) {
                const child = rootChildren[i];
                if (child.children && child.children.length > 0) {
                    existingMap.set(child.key, child);
                } else if (!existingMap.has(child.key)) {
                    existingMap.set(child.key, child);
                }
            }
        }

        for (let i = 0; i < mfgLen; i++) {
            const row = filteredMfg[i];
            const acronym = row.mfgkey;
            const mKey = mfgNodeKey(acronym);
            const existing = existingMap.get(mKey);

            if (existing) {
                mfgNodes.push({
                    ...existing,
                    title: row.mfgname,
                    Name: row.mfgname,
                    TableLabel: row.mfgname,
                    mfgName: row.mfgname,
                });
            } else {
                mfgNodes.push({
                    key: mKey,
                    NodeEntityname: 'Mfg',
                    NodeEntID: acronym,
                    stepNo: 1,
                    parentEntID: ROOT_KEY,
                    Description: acronym,
                    title: row.mfgname,
                    children: [],
                    treetype: 'Mfg',
                    Name: row.mfgname,
                    TableLabel: row.mfgname,
                    Type: 'Mfg',
                    icon: mfgIcon,
                    HasChildren: 1,
                    isLeaf: false,
                    NodeType: 'Mfg',
                    mfgAcronym: acronym,
                    mfgName: row.mfgname,
                });
            }
        }

        const rootNode: ITreeNode = {
            key: ROOT_KEY,
            NodeEntityname: 'Root',
            NodeEntID: ROOT_KEY,
            stepNo: 0,
            parentEntID: null,
            Description: rootLabel,
            title: rootLabel,
            children: mfgNodes,
            treetype: 'Root',
            Name: `${rootLabel} (${mfgNodes.length})`,
            TableLabel: `${rootLabel} (${mfgNodes.length})`,
            Type: 'Root',
            icon: null,
            HasChildren: mfgNodes.length,
            isLeaf: mfgNodes.length === 0,
            NodeType: 'Root',
        };

        return [rootNode];
    }, [filteredMfg, headerText, mfgIcon]);

    const [treeData, setTreeData] = useState<ITreeNode[]>(() => buildBaseTree());

    useEffect(() => {
        setTreeData((prev) => buildBaseTree(prev));
    }, [buildBaseTree]);

    // Form baseline record (stable during typing so SettingsLibForm doesn't reset)
    const [initialFormData, setInitialFormData] = useState<{
        mode: FormMode;
        acronym: string;
        mfgName: string;
        mfgURL: string;
        address: IMfgAddressData;
        isExisting: boolean;
        prodline: string;
        eqtype: string;
        relation: string;
    }>({
        mode: 'mfg',
        acronym: '',
        mfgName: '',
        mfgURL: '',
        address: defaultAddAddress,
        isExisting: false,
        prodline: '',
        eqtype: '',
        relation: '',
    });

    const [isFieldsFilled, setIsFieldsFilled] = useState<boolean>(false);
    const [dirtyFlag, setDirtyFlag] = useState<boolean>(false);
    const dirtyFlagRef = useRef<boolean>(false);

    const setIsDirty = useCallback((dirty: boolean) => {
        dirtyFlagRef.current = dirty;
        setDirtyFlag(dirty);
    }, []);

    const setIsFormChanged = setIsDirty;

    // Refs to store values during typing without lag
    const formAcronymRef = useRef<string>('');
    const formMfgNameRef = useRef<string>('');
    const formMfgURLRef = useRef<string>('');
    const formAddressRef = useRef<IMfgAddressData>(defaultAddAddress);
    const formProdlineRef = useRef<string>('');
    const formEqtypeRef = useRef<string>('');
    const formRelationRef = useRef<string>('');
    const formContainerRef = useRef<HTMLDivElement>(null);
    const [formSessionId, setFormSessionId] = useState<string>('init');

    // Entered values state for real-time Add vs Edit mode detection
    const [enteredAcronym, setEnteredAcronym] = useState<string>('');
    const [enteredMfgName, setEnteredMfgName] = useState<string>('');
    const [enteredProdline, setEnteredProdline] = useState<string>('');
    const [enteredEqtype, setEnteredEqtype] = useState<string>('');

    // Confirmation / Message Dialog
    const [confirmDialog, setConfirmDialog] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        showOkButton: boolean;
        onYes?: () => void;
        onNo?: () => void;
    }>({
        isOpen: false,
        title: 'Information',
        message: '',
        showOkButton: true,
    });

    const showMessageDialog = useCallback((msg: string) => {
        setConfirmDialog({
            isOpen: true,
            title: 'Information',
            message: msg,
            showOkButton: true,
        });
        setStatusMessage(msg);
    }, [setStatusMessage]);

    const showConfirmDeleteDialog = useCallback((message: string, onYes: () => void) => {
        setConfirmDialog({
            isOpen: true,
            title: 'Confirm Delete',
            message,
            showOkButton: false,
            onYes,
            onNo: () => {
                setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            },
        });
    }, []);

    // Options for combo boxes
    const acronymOptions = useMemo(() => {
        const result: { value: string; label: string }[] = [];
        const len = manufacturers.length;
        for (let i = 0; i < len; i++) {
            const k = manufacturers[i].mfgkey;
            result.push({ value: k, label: k });
        }
        result.sort((a, b) => a.label.localeCompare(b.label));
        return result;
    }, [manufacturers]);

    const nameOptions = useMemo(() => {
        const result: { value: string; label: string }[] = [];
        const len = manufacturers.length;
        for (let i = 0; i < len; i++) {
            const n = manufacturers[i].mfgname;
            result.push({ value: n, label: n });
        }
        result.sort((a, b) => a.label.localeCompare(b.label));
        return result;
    }, [manufacturers]);

    const prodlineOptions = useMemo(() => {
        const targetAcronym = (SelectedMfgAcronym || initialFormData.acronym || '').trim();
        const normAcr = normalizeMfgKey(targetAcronym);
        if (!normAcr) {
            return [];
        }

        const names = new Set<string>();

        // 1. Prodlines from rmsContext for this specific Acronym
        const contextList = rmsContext.mfgVsProdline[normAcr] ?? rmsContext.mfgVsProdline[targetAcronym] ?? [];
        for (let i = 0; i < contextList.length; i++) {
            const p = String(contextList[i] ?? '').trim();
            if (p) names.add(p);
        }

        // 2. Prodlines from MfgVsProdlineData matching this specific Acronym
        const mfgData = MfgVsProdlineData as Record<string, string[]>[];
        for (let i = 0; i < mfgData.length; i++) {
            const entry = mfgData[i];
            for (const k in entry) {
                if (normalizeMfgKey(k) === normAcr) {
                    const list = entry[k];
                    for (let j = 0; j < list.length; j++) {
                        const p = String(list[j] ?? '').trim();
                        if (p) names.add(p);
                    }
                }
            }
        }

        // 3. Prodlines from current treeData under this Acronym
        const treeProdlines = findProdlinesForMfgInTree(treeData, targetAcronym);
        for (let i = 0; i < treeProdlines.length; i++) {
            names.add(treeProdlines[i]);
        }

        // 4. Currently selected / initial prodline value
        const currentVal = (initialFormData.prodline || SelectedMfgProdline || '').trim();
        if (currentVal) {
            names.add(currentVal);
        }

        const sortedNames = [...names].sort((a, b) => a.localeCompare(b));
        const options: { value: string; label: string }[] = [];
        for (let i = 0; i < sortedNames.length; i++) {
            options.push({ value: sortedNames[i], label: sortedNames[i] });
        }
        return options;
    }, [
        SelectedMfgAcronym,
        initialFormData.acronym,
        initialFormData.prodline,
        SelectedMfgProdline,
        rmsContext.mfgVsProdline,
        treeData,
    ]);

    const eqtypeOptions = useMemo(() => {
        const targetProdline = (SelectedMfgProdline || initialFormData.prodline || '').trim();
        const targetAcronym = (SelectedMfgAcronym || initialFormData.acronym || '').trim();
        const normAcr = normalizeMfgKey(targetAcronym);

        const names = new Set<string>();

        if (targetProdline) {
            // 1. Prodline-based mfgeqtypes from treeData
            const treeEqtypes = findProdlineEqtypesInTree(treeData, targetAcronym, targetProdline);
            for (let i = 0; i < treeEqtypes.length; i++) {
                names.add(treeEqtypes[i]);
            }

            // 2. Check context mapping for prodline-keyed eqtypes
            const prodlineSpecific = rmsContext.mfgVsMfgEqtype[targetProdline] ??
                rmsContext.mfgVsMfgEqtype[targetProdline.toUpperCase()] ??
                (normAcr ? rmsContext.mfgVsMfgEqtype[`${normAcr}__${targetProdline}`] : undefined);
            if (prodlineSpecific && prodlineSpecific.length > 0) {
                for (let i = 0; i < prodlineSpecific.length; i++) {
                    const e = String(prodlineSpecific[i] ?? '').trim();
                    if (e) names.add(e);
                }
            }

            // 3. If still empty, check context mapping for acronym
            if (names.size === 0 && normAcr) {
                const acrList = rmsContext.mfgVsMfgEqtype[normAcr] ?? rmsContext.mfgVsMfgEqtype[targetAcronym] ?? [];
                for (let i = 0; i < acrList.length; i++) {
                    const e = String(acrList[i] ?? '').trim();
                    if (e) names.add(e);
                }
            }

            // 4. Current selected / initial eqtype value
            const currentVal = (initialFormData.eqtype || SelectedMfgEqtype || '').trim();
            if (currentVal) {
                names.add(currentVal);
            }

            // 5. If still completely empty (brand new prodline with no eqtypes), fallback to EQTypeVsSections
            if (names.size === 0) {
                const sectionKeys = Object.keys(EQTypeVsSections);
                for (let i = 0; i < sectionKeys.length; i++) {
                    names.add(sectionKeys[i]);
                }
            }
        } else {
            // No prodline selected: fallback to standard EQTypeVsSections
            const sectionKeys = Object.keys(EQTypeVsSections);
            for (let i = 0; i < sectionKeys.length; i++) {
                names.add(sectionKeys[i]);
            }
        }

        const sortedNames = [...names].sort((a, b) => a.localeCompare(b));
        const options: { value: string; label: string }[] = [];
        for (let i = 0; i < sortedNames.length; i++) {
            options.push({ value: sortedNames[i], label: sortedNames[i] });
        }
        return options;
    }, [
        SelectedMfgAcronym,
        SelectedMfgEqtype,
        SelectedMfgProdline,
        initialFormData.acronym,
        initialFormData.eqtype,
        initialFormData.prodline,
        rmsContext.mfgVsMfgEqtype,
        treeData,
    ]);

    const relationOptions = useMemo(() => {
        return acronymOptions;
    }, [acronymOptions]);

    // Case 1: Manufacturer uniqueness (both Acronym and MfgName must not match any existing manufacturer record)
    const isMfgUnique = useMemo(() => {
        const curAcronym = (enteredAcronym || formAcronymRef.current || initialFormData.acronym || '').trim();
        const curMfgName = (enteredMfgName || formMfgNameRef.current || initialFormData.mfgName || '').trim();
        if (!curAcronym || !curMfgName) return false;

        const acronymExists = manufacturers.some(
            (m) => normalizeMfgKey(m.mfgkey) === normalizeMfgKey(curAcronym)
        );
        const nameExists = manufacturers.some(
            (m) => m.mfgname.trim().toLowerCase() === curMfgName.toLowerCase()
        );
        return !acronymExists && !nameExists;
    }, [enteredAcronym, enteredMfgName, initialFormData.acronym, initialFormData.mfgName, manufacturers]);

    // Case 2: Prodline uniqueness (entered value does not match any existing Prodline in combo data)
    const isProdlineUnique = useMemo(() => {
        const cur = (enteredProdline || formProdlineRef.current || initialFormData.prodline || '').trim().toLowerCase();
        if (!cur) return false;
        return !prodlineOptions.some(
            (opt) => opt.value.trim().toLowerCase() === cur || opt.label.trim().toLowerCase() === cur
        );
    }, [enteredProdline, initialFormData.prodline, prodlineOptions]);

    // Case 3: MfgEqType uniqueness (entered value does not match any existing MfgEqType in combo data)
    const isEqtypeUnique = useMemo(() => {
        const cur = (enteredEqtype || formEqtypeRef.current || initialFormData.eqtype || '').trim().toLowerCase();
        if (!cur) return false;
        return !eqtypeOptions.some(
            (opt) => opt.value.trim().toLowerCase() === cur || opt.label.trim().toLowerCase() === cur
        );
    }, [enteredEqtype, eqtypeOptions, initialFormData.eqtype]);

    // Apply active node selection and trigger background relation loads
    const applySelection = useCallback((node: ITreeNode) => {
        const acronym = String(node.mfgAcronym ?? '').trim();
        const prodline = String(node.prodline ?? '').trim();
        const eqtype = String(node.eqtype ?? '').trim();
        const nodeTypeLower = String(node.NodeType ?? '').toLowerCase();

        setIsFormChanged(false);

        if (nodeTypeLower === 'mfg') {
            setSelectedMfgAcronym(acronym);
            setSelectedMfgProdline('');
            setSelectedMfgEqtype('');
            setFormMode('mfg');

            const match = findMfg(acronym);
            if (match) {
                const addr = parseMfgAddress(match.address);
                const mfgURL = match.MfgURL ?? match.website ?? '';
                formAcronymRef.current = match.mfgkey;
                formMfgNameRef.current = match.mfgname;
                formMfgURLRef.current = mfgURL;
                formAddressRef.current = addr;
                setEnteredAcronym(match.mfgkey);
                setEnteredMfgName(match.mfgname);
                setEnteredProdline('');
                setEnteredEqtype('');

                setInitialFormData({
                    mode: 'mfg',
                    acronym: match.mfgkey,
                    mfgName: match.mfgname,
                    mfgURL,
                    address: addr,
                    isExisting: true,
                    prodline: '',
                    eqtype: '',
                    relation: '',
                });
                setIsFieldsFilled(true);
            } else {
                formAcronymRef.current = acronym;
                formMfgNameRef.current = '';
                formMfgURLRef.current = '';
                formAddressRef.current = defaultAddAddress;
                setEnteredAcronym(acronym);
                setEnteredMfgName('');
                setEnteredProdline('');
                setEnteredEqtype('');

                setInitialFormData({
                    mode: 'mfg',
                    acronym,
                    mfgName: '',
                    mfgURL: '',
                    address: defaultAddAddress,
                    isExisting: false,
                    prodline: '',
                    eqtype: '',
                    relation: '',
                });
                setIsFieldsFilled(Boolean(acronym));
            }

            if (acronym) {
                startLoading();
                void loadProdlines(acronym).finally(() => {
                    stopLoading();
                });
            }
            return;
        }

        if (nodeTypeLower === 'prodline') {
            setSelectedMfgAcronym(acronym);
            setSelectedMfgProdline(prodline);
            setSelectedMfgEqtype('');
            setFormMode('prodline');
            formProdlineRef.current = prodline;
            setEnteredAcronym(acronym);
            setEnteredMfgName('');
            setEnteredProdline(prodline);
            setEnteredEqtype('');
            setInitialFormData({
                mode: 'prodline',
                acronym,
                mfgName: '',
                mfgURL: '',
                address: emptyAddress,
                isExisting: true,
                prodline,
                eqtype: '',
                relation: '',
            });
            setIsFieldsFilled(Boolean(acronym && prodline));

            if (acronym) {
                setExpandedKeys((prev) => Array.from(new Set([...prev, ROOT_KEY, mfgNodeKey(acronym)])));
                startLoading();
                void loadProdlines(acronym).finally(() => {
                    stopLoading();
                });
            }
            return;
        }

        if (nodeTypeLower === 'mfgeqtype') {
            setSelectedMfgAcronym(acronym);
            setSelectedMfgProdline(prodline);
            setSelectedMfgEqtype(eqtype);
            setFormMode('mfgeqtype');
            formEqtypeRef.current = eqtype;
            setEnteredAcronym(acronym);
            setEnteredMfgName('');
            setEnteredProdline(prodline);
            setEnteredEqtype(eqtype);
            setInitialFormData({
                mode: 'mfgeqtype',
                acronym,
                mfgName: '',
                mfgURL: '',
                address: emptyAddress,
                isExisting: true,
                prodline,
                eqtype,
                relation: '',
            });
            setIsFieldsFilled(Boolean(acronym && prodline && eqtype));

            if (acronym) {
                const keysToPreserve: Key[] = [ROOT_KEY, mfgNodeKey(acronym)];
                if (prodline) {
                    keysToPreserve.push(prodlineNodeKey(acronym, prodline));
                }
                setExpandedKeys((prev) => Array.from(new Set([...prev, ...keysToPreserve])));
                startLoading();
                void Promise.all([loadProdlines(acronym), loadEqtypes(acronym)]).finally(() => {
                    stopLoading();
                });
            }
            return;
        }

        if (nodeTypeLower === 'product' || nodeTypeLower === 'view') {
            const eqid = String(node.EQID ?? node.NodeEntID ?? '').trim();
            setSelectedMfgAcronym(acronym);
            setSelectedMfgProdline(prodline);
            setSelectedMfgEqtype(eqtype);
            setSelectedEqid(eqid);
            setFormMode(eqid ? 'device' : (eqtype ? 'mfgeqtype' : prodline ? 'prodline' : 'mfg'));
            setIsFieldsFilled(false);
            return;
        }

        setSelectedEqid('');

        // Root or other
        setSelectedMfgAcronym('');
        setSelectedMfgProdline('');
        setSelectedMfgEqtype('');
        setFormMode('mfg');
        formAcronymRef.current = '';
        formMfgNameRef.current = '';
        formMfgURLRef.current = '';
        formAddressRef.current = emptyAddress;
        setEnteredAcronym('');
        setEnteredMfgName('');
        setEnteredProdline('');
        setEnteredEqtype('');
        setInitialFormData({
            mode: 'mfg',
            acronym: '',
            mfgName: '',
            mfgURL: '',
            address: emptyAddress,
            isExisting: false,
            prodline: '',
            eqtype: '',
            relation: '',
        });
        setIsFieldsFilled(false);
    }, [findMfg, loadEqtypes, loadProdlines, startLoading, stopLoading]);


    // Delete actions
    const handleDeleteMfg = useCallback(async (targetAcronym: string) => {
        const cleanAcronym = targetAcronym.trim();
        if (!cleanAcronym) return;
        const inUse = await isManufacturerInUse(cleanAcronym);
        if (inUse) {
            showMessageDialog('Acronym and Mfg is in use.');
            return;
        }
        const mfgRecord = findMfg(cleanAcronym);
        const deletedMfgName = mfgRecord?.mfgname || cleanAcronym;
        const res = await deleteManufacturer(cleanAcronym);
        if (res.success) {
            logMfgOrProdlineActivity((actor) =>
                ActivityLogMessages.rms.mfgAction({
                    actor,
                    action: 'deleted',
                    mfgName: deletedMfgName,
                    acronym: cleanAcronym,
                })
            );
            setSelectedMfgAcronym('');
            setSelectedMfgProdline('');
            setSelectedMfgEqtype('');
            setFormMode('mfg');
            formAcronymRef.current = '';
            formMfgNameRef.current = '';
            formMfgURLRef.current = '';
            formAddressRef.current = emptyAddress;
            setEnteredAcronym('');
            setEnteredMfgName('');
            setEnteredProdline('');
            setEnteredEqtype('');
            setInitialFormData({
                mode: 'mfg',
                acronym: '',
                mfgName: '',
                mfgURL: '',
                address: emptyAddress,
                isExisting: false,
                prodline: '',
                eqtype: '',
                relation: '',
            });
            setIsFieldsFilled(false);
            setIsFormChanged(false);
            FnHideShowSaveIconForForm('hide');
            setCommandNode(null);
            setExpandedKeys((prev) => Array.from(new Set([...prev, ROOT_KEY])));
            showMessageDialog(`Manufacturer "${deletedMfgName}" deleted successfully.`);
        } else if (res.error) {
            showMessageDialog(res.error);
        }
    }, [deleteManufacturer, findMfg, isManufacturerInUse, logMfgOrProdlineActivity, showMessageDialog]);

    const handleDeleteProdline = useCallback(async (targetAcronym: string, prodlineToDelete: string) => {
        const cleanAcronym = targetAcronym.trim();
        const cleanProdline = prodlineToDelete.trim();
        if (!cleanAcronym || !cleanProdline) return;
        const res = await deleteProdline(cleanAcronym, cleanProdline);
        if (res.success) {
            logMfgOrProdlineActivity((actor) =>
                ActivityLogMessages.rms.prodlineAction({
                    actor,
                    action: 'deleted',
                    prodline: cleanProdline,
                    acronym: cleanAcronym,
                })
            );
            setTreeData((prev) => removeChildFromNodeInTree(prev, mfgNodeKey(cleanAcronym), prodlineNodeKey(cleanAcronym, cleanProdline)));
            const mfgRecord = findMfg(cleanAcronym);
            const mfgTitle = mfgRecord?.mfgname || cleanAcronym;
            const parentKey = mfgNodeKey(cleanAcronym);

            setSelectedMfgAcronym(cleanAcronym);
            setSelectedMfgProdline('');
            setSelectedMfgEqtype('');
            setFormMode('mfg');

            const parentNode: ITreeNode = {
                key: parentKey,
                NodeType: 'Mfg',
                mfgAcronym: cleanAcronym,
                mfgName: mfgTitle,
                title: mfgTitle,
                Name: mfgTitle,
                NodeEntityname: null,
                NodeEntID: null,
                stepNo: 0,
                parentEntID: null,
                Description: null,
                children: [],
                treetype: '',
                Type: null,
                icon: null,
                HasChildren: null
            };
            setCommandNode(parentNode);
            setExpandedKeys((prev) => Array.from(new Set([...prev, ROOT_KEY, parentKey])));

            if (mfgRecord) {
                const addr = parseMfgAddress(mfgRecord.address);
                const mfgURL = mfgRecord.MfgURL ?? mfgRecord.website ?? '';
                formAcronymRef.current = mfgRecord.mfgkey;
                formMfgNameRef.current = mfgRecord.mfgname;
                formMfgURLRef.current = mfgURL;
                formAddressRef.current = addr;
                setEnteredAcronym(mfgRecord.mfgkey);
                setEnteredMfgName(mfgRecord.mfgname);
                setEnteredProdline('');
                setEnteredEqtype('');
                setInitialFormData({
                    mode: 'mfg',
                    acronym: mfgRecord.mfgkey,
                    mfgName: mfgRecord.mfgname,
                    mfgURL,
                    address: addr,
                    isExisting: true,
                    prodline: '',
                    eqtype: '',
                    relation: '',
                });
                setIsFieldsFilled(true);
            }
            setIsFormChanged(false);
            FnHideShowSaveIconForForm('hide');
            showMessageDialog(`Prodline "${cleanProdline}" deleted successfully.`);
        } else if (res.error) {
            showMessageDialog(res.error);
        }
    }, [deleteProdline, findMfg, logMfgOrProdlineActivity, showMessageDialog]);

    const handleDeleteEqtype = useCallback(async (targetAcronym: string, eqtypeToDelete: string, targetProdline?: string) => {
        const cleanAcronym = targetAcronym.trim();
        const cleanEqtype = eqtypeToDelete.trim();
        if (!cleanAcronym || !cleanEqtype) return;
        const res = await deleteMfgEqtype(cleanAcronym, cleanEqtype);
        if (res.success) {
            const parentProdline = String(targetProdline ?? commandNodeRef.current?.prodline ?? SelectedMfgProdline).trim();
            logMfgOrProdlineActivity((actor) =>
                ActivityLogMessages.rms.mfgEqTypeAction({
                    actor,
                    action: 'deleted',
                    eqtype: cleanEqtype,
                    acronym: cleanAcronym,
                    prodline: parentProdline,
                })
            );
            const parentKey = prodlineNodeKey(cleanAcronym, parentProdline);
            const eKey = eqtypeNodeKey(cleanAcronym, parentProdline, cleanEqtype);
            setTreeData((prev) => removeChildFromNodeInTree(prev, parentKey, eKey));

            setSelectedMfgAcronym(cleanAcronym);
            setSelectedMfgProdline(parentProdline);
            setSelectedMfgEqtype('');
            setFormMode('prodline');
            formProdlineRef.current = parentProdline;
            setEnteredAcronym(cleanAcronym);
            setEnteredMfgName('');
            setEnteredProdline(parentProdline);
            setEnteredEqtype('');
            setInitialFormData({
                mode: 'prodline',
                acronym: cleanAcronym,
                mfgName: '',
                mfgURL: '',
                address: emptyAddress,
                isExisting: true,
                prodline: parentProdline,
                eqtype: '',
                relation: '',
            });
            setIsFieldsFilled(Boolean(cleanAcronym && parentProdline));

            const parentNode: ITreeNode = {
                key: parentKey,
                NodeType: 'Prodline',
                mfgAcronym: cleanAcronym,
                prodline: parentProdline,
                title: parentProdline,
                Name: parentProdline,
                NodeEntityname: null,
                NodeEntID: null,
                stepNo: 0,
                parentEntID: null,
                Description: null,
                children: [],
                treetype: '',
                Type: null,
                icon: null,
                HasChildren: null
            };
            setCommandNode(parentNode);
            setExpandedKeys((prev) => Array.from(new Set([...prev, ROOT_KEY, mfgNodeKey(cleanAcronym), parentKey])));
            setIsFormChanged(false);
            FnHideShowSaveIconForForm('hide');
            showMessageDialog(`MfgEqType "${cleanEqtype}" deleted successfully.`);
        } else if (res.error) {
            showMessageDialog(res.error);
        }
    }, [SelectedMfgProdline, deleteMfgEqtype, logMfgOrProdlineActivity, showMessageDialog]);

    const openAddMfgForm = useCallback(() => {
        setFormMode('mfg');
        formAcronymRef.current = '';
        formMfgNameRef.current = '';
        formMfgURLRef.current = '';
        formAddressRef.current = defaultAddAddress;
        setEnteredAcronym('');
        setEnteredMfgName('');
        setEnteredProdline('');
        setEnteredEqtype('');
        setInitialFormData({
            mode: 'mfg',
            acronym: '',
            mfgName: '',
            mfgURL: '',
            address: defaultAddAddress,
            isExisting: false,
            prodline: '',
            eqtype: '',
            relation: '',
        });
        setIsFieldsFilled(false);
        setIsFormChanged(false);
        FnHideShowSaveIconForForm('hide');
    }, []);

    const openAddProdlineForm = useCallback((acronym: string) => {
        const cleanAcronym = acronym.trim();
        setSelectedMfgAcronym(cleanAcronym);
        setSelectedMfgProdline('');
        setSelectedMfgEqtype('');
        setFormMode('prodline');
        formProdlineRef.current = '';
        setEnteredAcronym(cleanAcronym);
        setEnteredMfgName('');
        setEnteredProdline('');
        setEnteredEqtype('');
        setInitialFormData({
            mode: 'prodline',
            acronym: cleanAcronym,
            mfgName: '',
            mfgURL: '',
            address: emptyAddress,
            isExisting: false,
            prodline: '',
            eqtype: '',
            relation: '',
        });
        setIsFieldsFilled(false);
        setIsFormChanged(false);
        FnHideShowSaveIconForForm('hide');
    }, []);

    const confirmDeleteNode = useCallback((activeNode: ITreeNode) => {
        const nodeTypeLower = String(activeNode.NodeType ?? '').toLowerCase();
        const acronym = String(activeNode.mfgAcronym ?? SelectedMfgAcronym ?? '').trim();
        const prodline = String(activeNode.prodline ?? SelectedMfgProdline ?? '').trim();
        const eqtype = String(activeNode.eqtype ?? SelectedMfgEqtype ?? '').trim();

        if (nodeTypeLower === 'mfg' && acronym) {
            void (async () => {
                const treeChildren = activeNode.children ?? [];
                const treeProdlines = findProdlinesForMfgInTree(treeData, acronym);
                const loadedProdlines = await loadProdlines(acronym);
                if (treeChildren.length > 0 || treeProdlines.length > 0 || loadedProdlines.length > 0) {
                    showMessageDialog('Only manufacturer node having no prodline can be deleted!');
                    return;
                }
                const inUse = await isManufacturerInUse(acronym);
                if (inUse) {
                    showMessageDialog('Acronym and Mfg is in use.');
                    return;
                }
                const mfgRecord = findMfg(acronym);
                const displayName = mfgRecord?.mfgname || acronym;
                showConfirmDeleteDialog(
                    `Are you sure you want to delete manufacturer "${displayName}"?`,
                    () => { void handleDeleteMfg(acronym); }
                );
            })();
        } else if (nodeTypeLower === 'prodline' && acronym && prodline) {
            showConfirmDeleteDialog(
                `Are you sure you want to delete product line "${prodline}"?`,
                () => { void handleDeleteProdline(acronym, prodline); }
            );
        } else if (nodeTypeLower === 'mfgeqtype' && acronym && eqtype) {
            showConfirmDeleteDialog(
                `Are you sure you want to delete equipment type "${eqtype}"?`,
                () => { void handleDeleteEqtype(acronym, eqtype, prodline); }
            );
        }
    }, [
        SelectedMfgAcronym,
        SelectedMfgEqtype,
        SelectedMfgProdline,
        findMfg,
        handleDeleteEqtype,
        handleDeleteMfg,
        handleDeleteProdline,
        isManufacturerInUse,
        loadProdlines,
        showConfirmDeleteDialog,
        showMessageDialog,
        treeData,
    ]);

    // Handle kebab menu selection (switches right side form directly, prompts for delete!)
    const handleKebabMenuSelect = useCallback((selectedItem: unknown, node?: ITreeNode) => {
        const itemObj = selectedItem as { payload?: { Label?: string }; Label?: string } | undefined;
        const payload = itemObj?.payload ?? itemObj;
        const label = String(payload?.Label ?? '').trim().toLowerCase();
        const activeNode = node ?? commandNodeRef.current;
        if (!activeNode) return;

        applySelection(activeNode);
        const nodeTypeLower = String(activeNode.NodeType ?? '').toLowerCase();
        const acronym = String(activeNode.mfgAcronym ?? '').trim();
        const prodline = String(activeNode.prodline ?? '').trim();
        const eqtype = String(activeNode.eqtype ?? '').trim();

        const ancestorKeys: Key[] = [ROOT_KEY];
        if (acronym) {
            ancestorKeys.push(mfgNodeKey(acronym));
        }
        if (acronym && prodline) {
            ancestorKeys.push(prodlineNodeKey(acronym, prodline));
        }
        setExpandedKeys((prev) => Array.from(new Set([...prev, ...ancestorKeys])));
        setCommandNode(activeNode);
        setStatusMessage('');
        setFormSessionId(`kebab-${String(activeNode.key)}-${label}-${Date.now()}`);

        if (nodeTypeLower === 'mfg') {
            if (label === kebabMenuEnums.Add) {
                openAddMfgForm();
            } else if (label === kebabMenuEnums.Delete) {
                confirmDeleteNode(activeNode);
            } else if (label === kebabMenuEnums.EditMfgRelation || label === kebabMenuEnums.Relate) {
                setFormMode('mfgrelation');
                const cachedRels = rmsContext.mfgRelation[normalizeMfgKey(acronym)] ?? [];
                const firstRel = cachedRels[0] ?? '';
                formRelationRef.current = firstRel;
                setInitialFormData((prev) => ({
                    ...prev,
                    mode: 'mfgrelation',
                    acronym,
                    relation: firstRel,
                }));
                setIsFieldsFilled(Boolean(acronym && firstRel));
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
                if (acronym) {
                    void loadMfgRelations(acronym).then((loadedRels) => {
                        if (loadedRels.length > 0 && !firstRel) {
                            formRelationRef.current = loadedRels[0];
                            setInitialFormData((prev) => ({
                                ...prev,
                                mode: 'mfgrelation',
                                acronym,
                                relation: loadedRels[0],
                            }));
                            setIsFieldsFilled(true);
                        }
                    });
                }
            } else if (label === kebabMenuEnums.EditMfg || label === kebabMenuEnums.Edit) {
                setFormMode('mfg');
                const row = findMfg(acronym);
                setEnteredAcronym(acronym);
                setEnteredMfgName(row?.mfgname || '');
                setEnteredProdline('');
                setEnteredEqtype('');
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
            }
        } else if (nodeTypeLower === 'prodline') {
            if (label === kebabMenuEnums.EditProdline || label === kebabMenuEnums.Edit) {
                setFormMode('prodline');
                formProdlineRef.current = prodline;
                setEnteredAcronym(acronym);
                setEnteredMfgName('');
                setEnteredProdline(prodline);
                setEnteredEqtype('');
                setInitialFormData((prev) => ({
                    ...prev,
                    mode: 'prodline',
                    acronym,
                    prodline,
                }));
                setIsFieldsFilled(Boolean(acronym && prodline));
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
            } else if (label === kebabMenuEnums.Delete) {
                confirmDeleteNode(activeNode);
            }
        } else if (nodeTypeLower === 'mfgeqtype') {
            if (label === kebabMenuEnums.EditMfgEqType || label === kebabMenuEnums.Edit) {
                setFormMode('mfgeqtype');
                formEqtypeRef.current = eqtype;
                setEnteredAcronym(acronym);
                setEnteredMfgName('');
                setEnteredProdline(prodline);
                setEnteredEqtype(eqtype);
                setInitialFormData((prev) => ({
                    ...prev,
                    mode: 'mfgeqtype',
                    acronym,
                    prodline,
                    eqtype,
                }));
                setIsFieldsFilled(Boolean(acronym && prodline && eqtype));
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
            } else if (label === kebabMenuEnums.Delete) {
                confirmDeleteNode(activeNode);
            }
        }
    }, [
        applySelection,
        confirmDeleteNode,
        findMfg,
        loadMfgRelations,
        openAddMfgForm,
        rmsContext.mfgRelation,
        setCommandNode,
        setStatusMessage,
    ]);

    const handleTreeAIClick = useCallback((
        _e: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>,
        actionCode?: string
    ) => {
        const activeNode = commandNodeRef.current;
        const rawNodeType = String(activeNode?.NodeType ?? '').toLowerCase();
        const isRoot =
            rawNodeType === 'root' ||
            (!rawNodeType && !SelectedMfgAcronym);
        const isMfg =
            rawNodeType === 'mfg' ||
            (!isRoot && Boolean(SelectedMfgAcronym) && !SelectedMfgProdline && !SelectedMfgEqtype);

        if (actionCode === 'add') {
            setStatusMessage('');
            setFormSessionId(`add-${String(activeNode?.key ?? ROOT_KEY)}-${Date.now()}`);
            if (isMfg) {
                const acronym = String(activeNode?.mfgAcronym ?? SelectedMfgAcronym ?? '').trim();
                if (acronym) {
                    openAddProdlineForm(acronym);
                }
            } else if (isRoot) {
                openAddMfgForm();
            }
        } else if (actionCode === 'delete' && activeNode) {
            confirmDeleteNode(activeNode);
        }
    }, [
        SelectedMfgAcronym,
        SelectedMfgEqtype,
        SelectedMfgProdline,
        confirmDeleteNode,
        openAddMfgForm,
        openAddProdlineForm,
        setStatusMessage,
    ]);

    // Synchronize DOM inputs and React state when typing into form fields
    const handleFormInput = useCallback((e: React.FormEvent<HTMLDivElement>) => {
        const target = e.target as HTMLInputElement;
        if (!target || target.tagName !== 'INPUT') return;

        const identifier = (target.name || target.id || '').toLowerCase();

        if (formMode === 'mfg') {
            if (identifier.includes('acronym')) {
                const typedAcronym = target.value;
                formAcronymRef.current = typedAcronym;
                setEnteredAcronym(typedAcronym);
                setIsDirty(true);

                const match = findMfg(typedAcronym);
                const container = formContainerRef.current;
                const mfgInput = container?.querySelector<HTMLInputElement>(
                    'input[id*="MfgName" i], input[name*="MfgName" i]'
                );
                const webInput = container?.querySelector<HTMLInputElement>(
                    'input[id*="MfgURL" i], input[name*="MfgURL" i]'
                );

                if (match) {
                    const addr = parseMfgAddress(match.address);
                    const mfgURL = match.MfgURL ?? match.website ?? '';
                    formMfgNameRef.current = match.mfgname;
                    formMfgURLRef.current = mfgURL;
                    formAddressRef.current = addr;
                    setSelectedMfgAcronym(match.mfgkey);
                    setEnteredMfgName(match.mfgname);

                    if (mfgInput && mfgInput.value !== match.mfgname) {
                        setDomInputValue(mfgInput, match.mfgname);
                    }
                    if (webInput && webInput.value !== mfgURL) {
                        setDomInputValue(webInput, mfgURL);
                    }

                    setInitialFormData({
                        mode: 'mfg',
                        acronym: match.mfgkey,
                        mfgName: match.mfgname,
                        mfgURL,
                        address: addr,
                        isExisting: true,
                        prodline: '',
                        eqtype: '',
                        relation: '',
                    });
                    setIsFieldsFilled(true);
                } else {
                    const isFilled = Boolean(typedAcronym.trim() && formMfgNameRef.current.trim());
                    setIsFieldsFilled(isFilled);
                }
                const isFilled = Boolean(formAcronymRef.current.trim() && formMfgNameRef.current.trim());
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            } else if (identifier.includes('mfgname')) {
                formMfgNameRef.current = target.value;
                setEnteredMfgName(target.value);
                setIsDirty(true);
                const isFilled = Boolean(formAcronymRef.current.trim() && target.value.trim());
                setIsFieldsFilled(isFilled);
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            } else if (identifier.includes('mfgurl')) {
                formMfgURLRef.current = target.value;
                setIsDirty(true);
                const isFilled = Boolean(formAcronymRef.current.trim() && formMfgNameRef.current.trim());
                setIsFieldsFilled(isFilled);
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            }
        } else if (formMode === 'prodline') {
            if (!identifier.includes('acronym')) {
                const typedVal = target.value;
                formProdlineRef.current = typedVal;
                setEnteredProdline(typedVal);
                setIsDirty(true);
                const isFilled = Boolean(SelectedMfgAcronym?.trim() && typedVal.trim());
                setIsFieldsFilled(isFilled);
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            }
        } else if (formMode === 'mfgeqtype') {
            if (!identifier.includes('acronym') && !identifier.includes('prodline')) {
                const typedVal = target.value;
                formEqtypeRef.current = typedVal;
                setEnteredEqtype(typedVal);
                setIsDirty(true);
                const isFilled = Boolean(SelectedMfgAcronym?.trim() && SelectedMfgProdline?.trim() && typedVal.trim());
                setIsFieldsFilled(isFilled);
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            }
        }
    }, [findMfg, formMode, manufacturers, setSelectedMfgAcronym, setIsDirty, SelectedMfgAcronym, SelectedMfgProdline]);

    // Handle typing / field changes in SettingsLibForm
    const handleFormValuesChangeExternal = useCallback((values: Record<string, unknown>) => {
        setIsDirty(true);

        if (formMode === 'mfg') {
            const rawAcronym = extractFieldValue(values, 'Acronym');
            const rawName = extractFieldValue(values, 'MfgName');
            const rawMfgURL = extractFieldValue(values, 'MfgURL');

            // Address values from AddressForm or flat fields
            const rawAddr1 = extractFieldValue(values, 'Address1');
            const rawAddr2 = extractFieldValue(values, 'Address2');
            const rawCity = extractFieldValue(values, 'City');
            const rawState = extractFieldValue(values, 'State');
            const rawCountry = extractFieldValue(values, 'Country');
            const rawZip = extractFieldValue(values, 'Zip');
            const rawCountryCode = extractFieldValue(values, 'CountryCode');

            formAddressRef.current = {
                Address1: rawAddr1 !== undefined && rawAddr1 !== '' ? rawAddr1 : formAddressRef.current.Address1,
                Address2: rawAddr2 !== undefined && rawAddr2 !== '' ? rawAddr2 : formAddressRef.current.Address2,
                City: rawCity !== undefined && rawCity !== '' ? rawCity : formAddressRef.current.City,
                State: rawState !== undefined && rawState !== '' ? rawState : formAddressRef.current.State,
                Country: rawCountry !== undefined && rawCountry !== '' ? rawCountry : formAddressRef.current.Country,
                Zip: rawZip !== undefined && rawZip !== '' ? rawZip : formAddressRef.current.Zip,
                CountryCode: rawCountryCode !== undefined && rawCountryCode !== '' ? rawCountryCode : formAddressRef.current.CountryCode,
            };

            // Did Acronym change?
            if (rawAcronym !== undefined && rawAcronym !== formAcronymRef.current) {
                formAcronymRef.current = rawAcronym;
                setEnteredAcronym(rawAcronym);

                const match = findMfg(rawAcronym);
                const container = formContainerRef.current;
                const mfgInput = container?.querySelector<HTMLInputElement>(
                    'input[id*="MfgName" i], input[name*="MfgName" i]'
                );
                const webInput = container?.querySelector<HTMLInputElement>(
                    'input[id*="MfgURL" i], input[name*="MfgURL" i]'
                );

                if (match) {
                    const addr = parseMfgAddress(match.address);
                    const mfgURL = match.MfgURL ?? match.website ?? '';
                    formMfgNameRef.current = match.mfgname;
                    formMfgURLRef.current = mfgURL;
                    formAddressRef.current = addr;
                    setSelectedMfgAcronym(match.mfgkey);
                    setEnteredMfgName(match.mfgname);

                    if (mfgInput && mfgInput.value !== match.mfgname) {
                        setDomInputValue(mfgInput, match.mfgname);
                    }
                    if (webInput && webInput.value !== mfgURL) {
                        setDomInputValue(webInput, mfgURL);
                    }

                    setInitialFormData({
                        mode: 'mfg',
                        acronym: match.mfgkey,
                        mfgName: match.mfgname,
                        mfgURL,
                        address: addr,
                        isExisting: true,
                        prodline: '',
                        eqtype: '',
                        relation: '',
                    });
                    setIsFieldsFilled(true);
                } else {
                    const isFilled = Boolean(rawAcronym.trim() && formMfgNameRef.current.trim());
                    setIsFieldsFilled(isFilled);
                }
            } else {
                if (rawName !== undefined && rawName !== formMfgNameRef.current) {
                    formMfgNameRef.current = rawName;
                    setEnteredMfgName(rawName);
                    const matchByName = manufacturers.find(
                        (m) => m.mfgname.trim().toLowerCase() === rawName.trim().toLowerCase()
                    );
                    if (matchByName) {
                        const addr = parseMfgAddress(matchByName.address);
                        const mfgURL = matchByName.MfgURL ?? matchByName.website ?? '';
                        formAcronymRef.current = matchByName.mfgkey;
                        formMfgURLRef.current = mfgURL;
                        formAddressRef.current = addr;
                        setSelectedMfgAcronym(matchByName.mfgkey);
                        setEnteredAcronym(matchByName.mfgkey);
                        const acrInput = formContainerRef.current?.querySelector<HTMLInputElement>(
                            'input[id*="Acronym" i], input[name*="Acronym" i]'
                        );
                        if (acrInput && acrInput.value !== matchByName.mfgkey) {
                            setDomInputValue(acrInput, matchByName.mfgkey);
                        }
                        setInitialFormData({
                            mode: 'mfg',
                            acronym: matchByName.mfgkey,
                            mfgName: matchByName.mfgname,
                            mfgURL,
                            address: addr,
                            isExisting: true,
                            prodline: '',
                            eqtype: '',
                            relation: '',
                        });
                        setIsFieldsFilled(true);
                        return;
                    }
                }
                if (rawMfgURL !== undefined && rawMfgURL !== formMfgURLRef.current) {
                    formMfgURLRef.current = rawMfgURL;
                }
                const isFilled = Boolean(formAcronymRef.current.trim() && formMfgNameRef.current.trim());
                setIsFieldsFilled(isFilled);
            }
            return;
        }

        if (formMode === 'prodline') {
            const val = extractFieldValue(values, 'Prodline') ?? extractFieldValue(values, 'Mfg_Prodline') ?? extractFieldValue(values, 'Value') ?? '';
            formProdlineRef.current = val;
            setEnteredProdline(val);
            setIsFieldsFilled(Boolean(SelectedMfgAcronym?.trim() && val.trim()));
            return;
        }

        if (formMode === 'mfgeqtype') {
            const val = extractFieldValue(values, 'MfgEqType') ?? extractFieldValue(values, 'Mfg_MfgEqType') ?? extractFieldValue(values, 'Value') ?? '';
            formEqtypeRef.current = val;
            setEnteredEqtype(val);
            setIsFieldsFilled(Boolean(SelectedMfgAcronym?.trim() && SelectedMfgProdline?.trim() && val.trim()));
            return;
        }

        if (formMode === 'mfgrelation') {
            const val = extractFieldValue(values, 'MfgRelation') ?? extractFieldValue(values, 'Mfg_MfgRelation') ?? extractFieldValue(values, 'Value') ?? '';
            formRelationRef.current = val;
            setIsFieldsFilled(Boolean(SelectedMfgAcronym?.trim() && val.trim()));
            return;
        }
    }, [findMfg, formMode, manufacturers, setSelectedMfgAcronym, setIsDirty, SelectedMfgAcronym, SelectedMfgProdline]);

    const handleFormValueChange = useCallback((value: unknown, name?: string) => {
        setIsDirty(true);
        const val = getFieldValue(value);
        if (formMode === 'mfg') {
            if (name?.toLowerCase() === 'acronym') {
                if (val !== formAcronymRef.current) {
                    formAcronymRef.current = val;
                    setEnteredAcronym(val);
                    const match = findMfg(val);
                    const container = formContainerRef.current;
                    const mfgInput = container?.querySelector<HTMLInputElement>(
                        'input[id*="MfgName" i], input[name*="MfgName" i]'
                    );
                    const webInput = container?.querySelector<HTMLInputElement>(
                        'input[id*="MfgURL" i], input[name*="MfgURL" i]'
                    );
                    if (match) {
                        const addr = parseMfgAddress(match.address);
                        const mfgURL = match.MfgURL ?? match.website ?? '';
                        formMfgNameRef.current = match.mfgname;
                        formMfgURLRef.current = mfgURL;
                        formAddressRef.current = addr;
                        setSelectedMfgAcronym(match.mfgkey);
                        setEnteredMfgName(match.mfgname);

                        if (mfgInput && mfgInput.value !== match.mfgname) {
                            setDomInputValue(mfgInput, match.mfgname);
                        }
                        if (webInput && webInput.value !== mfgURL) {
                            setDomInputValue(webInput, mfgURL);
                        }

                        setInitialFormData({
                            mode: 'mfg',
                            acronym: match.mfgkey,
                            mfgName: match.mfgname,
                            mfgURL,
                            address: addr,
                            isExisting: true,
                            prodline: '',
                            eqtype: '',
                            relation: '',
                        });
                        setIsFieldsFilled(true);
                    } else {
                        const isFilled = Boolean(val.trim() && formMfgNameRef.current.trim());
                        setIsFieldsFilled(isFilled);
                    }
                }
            } else if (name?.toLowerCase() === 'mfgname') {
                formMfgNameRef.current = val;
                setEnteredMfgName(val);
                const isFilled = Boolean(formAcronymRef.current.trim() && val.trim());
                setIsFieldsFilled(isFilled);
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            } else if (name?.toLowerCase() === 'mfgurl') {
                formMfgURLRef.current = val;
                const isFilled = Boolean(formAcronymRef.current.trim() && formMfgNameRef.current.trim());
                setIsFieldsFilled(isFilled);
                FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
            }
        } else if (formMode === 'prodline') {
            formProdlineRef.current = val;
            setEnteredProdline(val);
            const isFilled = Boolean(SelectedMfgAcronym?.trim() && val.trim());
            setIsFieldsFilled(isFilled);
            FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
        } else if (formMode === 'mfgeqtype') {
            formEqtypeRef.current = val;
            setEnteredEqtype(val);
            const isFilled = Boolean(SelectedMfgAcronym?.trim() && SelectedMfgProdline?.trim() && val.trim());
            setIsFieldsFilled(isFilled);
            FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
        } else if (formMode === 'mfgrelation') {
            formRelationRef.current = val;
            const isFilled = Boolean(SelectedMfgAcronym?.trim() && val.trim());
            setIsFieldsFilled(isFilled);
            FnHideShowSaveIconForForm(isFilled ? 'show' : 'hide');
        }
    }, [findMfg, formMode, manufacturers, setSelectedMfgAcronym, setIsDirty, SelectedMfgAcronym, SelectedMfgProdline]);

    // Save Handlers for each mode
    const handleSaveMfg = useCallback(async (mergedProfile?: Record<string, unknown>) => {
        try {
            const acronymFromProfile = extractFieldValue(mergedProfile ?? {}, 'Acronym');
            const mfgNameFromProfile = extractFieldValue(mergedProfile ?? {}, 'MfgName');
            const mfgUrlFromProfile = extractFieldValue(mergedProfile ?? {}, 'MfgURL');

            const acronym = getFieldValue(acronymFromProfile ?? formAcronymRef.current ?? initialFormData.acronym).trim();
            const mfgName = getFieldValue(mfgNameFromProfile ?? formMfgNameRef.current ?? initialFormData.mfgName).trim();
            const mfgURL = getFieldValue(mfgUrlFromProfile ?? formMfgURLRef.current ?? initialFormData.mfgURL).trim();

            const isMfgModeAdd = !initialFormData.isExisting || isMfgUnique;

            // Extract address from mergedProfile or formAddressRef
            const rawCountryVal = getFieldValue(extractFieldValue(mergedProfile ?? {}, 'Country') ?? formAddressRef.current.Country);
            const addrData: Partial<IMfgAddressData> = {
                Address1: getFieldValue(extractFieldValue(mergedProfile ?? {}, 'Address1') ?? formAddressRef.current.Address1),
                Address2: getFieldValue(extractFieldValue(mergedProfile ?? {}, 'Address2') ?? formAddressRef.current.Address2),
                City: getFieldValue(extractFieldValue(mergedProfile ?? {}, 'City') ?? formAddressRef.current.City),
                State: getFieldValue(extractFieldValue(mergedProfile ?? {}, 'State') ?? formAddressRef.current.State),
                Country: rawCountryVal || (isMfgModeAdd ? 'United States' : ''),
                Zip: getFieldValue(extractFieldValue(mergedProfile ?? {}, 'Zip') ?? formAddressRef.current.Zip),
                CountryCode: getFieldValue(extractFieldValue(mergedProfile ?? {}, 'CountryCode') ?? formAddressRef.current.CountryCode),
            };
            const address = serializeMfgAddress(addrData);
            const addressFields = {
                address1: addrData.Address1 ?? '',
                address2: addrData.Address2 ?? '',
                city: addrData.City ?? '',
                state: addrData.State ?? '',
                country: addrData.Country ?? '',
                zip: addrData.Zip ?? '',
            };

            if (!acronym || !mfgName) {
                showMessageDialog('Enter Acronym and MfgName.');
                return;
            }

            if (!isMfgModeAdd) {
                const originalRecord = findMfg(SelectedMfgAcronym) || findMfg(acronym);
                if (!originalRecord) {
                    showMessageDialog('Manufacturer record not found.');
                    return;
                }
                const res = await updateManufacturer({ acronym, mfgName, address, ...addressFields, mfgURL }, originalRecord);
                if (res.success) {
                    logMfgOrProdlineActivity((actor) =>
                        ActivityLogMessages.rms.mfgAction({
                            actor,
                            action: 'updated',
                            mfgName,
                            acronym,
                        })
                    );
                    setSelectedMfgAcronym(acronym);
                    formAcronymRef.current = acronym;
                    formMfgNameRef.current = mfgName;
                    formMfgURLRef.current = mfgURL;
                    formAddressRef.current = addrData as IMfgAddressData;
                    setEnteredAcronym(acronym);
                    setEnteredMfgName(mfgName);
                    setInitialFormData((prev) => ({
                        ...prev,
                        acronym,
                        mfgName,
                        mfgURL,
                        address: addrData as IMfgAddressData,
                        isExisting: true,
                    }));
                    setIsFormChanged(false);
                    setIsDirty(false);
                    FnHideShowSaveIconForForm('hide');
                    showMessageDialog(`Manufacturer "${mfgName}" updated successfully.`);
                } else if (res.error) {
                    showMessageDialog(res.error);
                }
            } else {
                // Check for duplicate acronym or name
                const normKey = normalizeMfgKey(acronym);
                const normName = mfgName.toLowerCase();
                const isDup = manufacturers.some(
                    (m) => normalizeMfgKey(m.mfgkey) === normKey || m.mfgname.trim().toLowerCase() === normName
                );
                if (isDup) {
                    showMessageDialog('Acronym and Mfg already exists.');
                    return;
                }

                const res = await addManufacturer({ acronym, mfgName, address, ...addressFields, mfgURL });
                if (res.success) {
                    logMfgOrProdlineActivity((actor) =>
                        ActivityLogMessages.rms.mfgAction({
                            actor,
                            action: 'added',
                            mfgName,
                            acronym,
                        })
                    );
                    setSelectedMfgAcronym(acronym);
                    formAcronymRef.current = acronym;
                    formMfgNameRef.current = mfgName;
                    formMfgURLRef.current = mfgURL;
                    formAddressRef.current = addrData as IMfgAddressData;
                    setEnteredAcronym(acronym);
                    setEnteredMfgName(mfgName);
                    setInitialFormData((prev) => ({
                        ...prev,
                        acronym,
                        mfgName,
                        mfgURL,
                        address: addrData as IMfgAddressData,
                        isExisting: true,
                    }));
                    setExpandedKeys((prev) => Array.from(new Set([...prev, ROOT_KEY])));
                    const newMfgNode: ITreeNode = {
                        key: mfgNodeKey(acronym),
                        NodeEntityname: 'Mfg',
                        NodeEntID: acronym,
                        stepNo: 1,
                        parentEntID: ROOT_KEY,
                        Description: acronym,
                        title: mfgName,
                        children: [],
                        treetype: 'Mfg',
                        Name: mfgName,
                        TableLabel: mfgName,
                        Type: 'Mfg',
                        icon: mfgIcon,
                        HasChildren: 1,
                        isLeaf: false,
                        NodeType: 'Mfg',
                        mfgAcronym: acronym,
                        mfgName,
                    };
                    setCommandNode(newMfgNode);
                    setFormSessionId(`node-${mfgNodeKey(acronym)}`);
                    setIsFormChanged(false);
                    setIsDirty(false);
                    FnHideShowSaveIconForForm('hide');
                    showMessageDialog(`Manufacturer "${mfgName}" created successfully.`);
                } else if (res.error) {
                    showMessageDialog(res.error);
                }
            }
        } catch (err: unknown) {
            console.error('Error saving manufacturer:', err);
            const msg = err instanceof Error ? err.message : 'Failed to save manufacturer.';
            showMessageDialog(msg);
        } finally {
            if (!dirtyFlagRef.current) {
                FnHideShowSaveIconForForm('hide');
            }
        }
    }, [
        SelectedMfgAcronym,
        addManufacturer,
        findMfg,
        initialFormData.acronym,
        initialFormData.isExisting,
        initialFormData.mfgName,
        initialFormData.mfgURL,
        isMfgUnique,
        logMfgOrProdlineActivity,
        manufacturers,
        setSelectedMfgAcronym,
        showMessageDialog,
        updateManufacturer,
    ]);

    const handleSaveProdline = useCallback(async (mergedProfile?: Record<string, unknown>) => {
        try {
            const val = getFieldValue(mergedProfile?.Prodline ?? formProdlineRef.current ?? initialFormData.prodline ?? SelectedMfgProdline).trim();
            if (!SelectedMfgAcronym) {
                showMessageDialog('Select a manufacturer.');
                return;
            }
            if (!val) {
                showMessageDialog('Enter a Prodline.');
                return;
            }

            const buildProdlineTreeNode = (prodlineName: string): ITreeNode => ({
                key: prodlineNodeKey(SelectedMfgAcronym, prodlineName),
                NodeEntityname: 'Prodline',
                NodeEntID: prodlineName,
                stepNo: 2,
                parentEntID: mfgNodeKey(SelectedMfgAcronym),
                Description: `${SelectedMfgAcronym} / ${prodlineName}`,
                title: prodlineName,
                children: [],
                treetype: 'Prodline',
                Name: prodlineName,
                Type: 'Prodline',
                icon: prodlineIcon,
                HasChildren: 0,
                isLeaf: true,
                NodeType: 'Prodline',
                mfgAcronym: SelectedMfgAcronym,
                prodline: prodlineName,
            });

            const oldProdline = (initialFormData.prodline || SelectedMfgProdline || '').trim();
            const isEditingExisting = Boolean(initialFormData.isExisting && oldProdline);

            if (isEditingExisting) {
                if (val === oldProdline) {
                    setIsFormChanged(false);
                    setIsDirty(false);
                    FnHideShowSaveIconForForm('hide');
                    showMessageDialog(`Prodline "${val}" updated successfully.`);
                    return;
                }

                if (val.toLowerCase() !== oldProdline.toLowerCase()) {
                    const addRes = await addProdline(SelectedMfgAcronym, val);
                    if (!addRes.success) {
                        showMessageDialog(addRes.error || 'Failed to update Prodline.');
                        return;
                    }

                    const delRes = await deleteProdline(SelectedMfgAcronym, oldProdline);
                    if (!delRes.success) {
                        showMessageDialog(delRes.error || 'Failed to remove previous Prodline.');
                    }
                }

                const mfgKey = mfgNodeKey(SelectedMfgAcronym);
                const oldKey = prodlineNodeKey(SelectedMfgAcronym, oldProdline);
                const newNode = buildProdlineTreeNode(val);

                setTreeData((prev) => {
                    const withoutOld = removeChildFromNodeInTree(prev, mfgKey, oldKey);
                    return appendChildToNodeInTree(withoutOld, mfgKey, newNode);
                });

                logMfgOrProdlineActivity((actor) =>
                    ActivityLogMessages.rms.prodlineAction({
                        actor,
                        action: 'updated',
                        prodline: val,
                        acronym: SelectedMfgAcronym,
                    })
                );

                setSelectedMfgProdline(val);
                formProdlineRef.current = val;
                setEnteredProdline(val);
                setInitialFormData((prev) => ({ ...prev, isExisting: true, prodline: val }));
                setCommandNode(newNode);
                setFormSessionId(`node-${String(newNode.key)}`);
                setExpandedKeys((prev) => Array.from(new Set([...prev, ROOT_KEY, mfgKey])));
                setIsFormChanged(false);
                setIsDirty(false);
                FnHideShowSaveIconForForm('hide');
                showMessageDialog(`Prodline "${val}" updated successfully.`);
                return;
            }

            const res = await addProdline(SelectedMfgAcronym, val);
            if (res.success) {
                logMfgOrProdlineActivity((actor) =>
                    ActivityLogMessages.rms.prodlineAction({
                        actor,
                        action: 'added',
                        prodline: val,
                        acronym: SelectedMfgAcronym,
                    })
                );
                const newProdlineNode = buildProdlineTreeNode(val);
                setTreeData((prev) => appendChildToNodeInTree(prev, mfgNodeKey(SelectedMfgAcronym), newProdlineNode));

                setSelectedMfgProdline(val);
                formProdlineRef.current = val;
                setEnteredProdline(val);
                setInitialFormData((prev) => ({ ...prev, isExisting: true, prodline: val }));
                setCommandNode(newProdlineNode);
                setFormSessionId(`node-${String(newProdlineNode.key)}`);
                setExpandedKeys((prev) => Array.from(new Set([
                    ...prev,
                    ROOT_KEY,
                    mfgNodeKey(SelectedMfgAcronym),
                ])));
                setIsFormChanged(false);
                setIsDirty(false);
                FnHideShowSaveIconForForm('hide');
                showMessageDialog(`Prodline "${val}" created successfully.`);
            } else if (res.error) {
                showMessageDialog(res.error);
            }
        } catch (err: unknown) {
            console.error('Error saving Prodline:', err);
            const msg = err instanceof Error ? err.message : 'Failed to save Prodline.';
            showMessageDialog(msg);
        } finally {
            if (!dirtyFlagRef.current) {
                FnHideShowSaveIconForForm('hide');
            }
        }
    }, [
        SelectedMfgAcronym,
        SelectedMfgProdline,
        addProdline,
        deleteProdline,
        initialFormData.isExisting,
        initialFormData.prodline,
        logMfgOrProdlineActivity,
        prodlineIcon,
        showMessageDialog,
    ]);

    const handleSaveEqtype = useCallback(async (mergedProfile?: Record<string, unknown>) => {
        try {
            const val = getFieldValue(mergedProfile?.MfgEqType ?? formEqtypeRef.current ?? initialFormData.eqtype ?? SelectedMfgEqtype).trim();
            if (!SelectedMfgAcronym) {
                showMessageDialog('Select a manufacturer.');
                return;
            }
            if (!val) {
                showMessageDialog('Enter a MfgEqType.');
                return;
            }

            const normVal = val.toLowerCase();
            const isMatchInCombo = eqtypeOptions.some(
                (opt) => opt.value.trim().toLowerCase() === normVal ||
                    opt.label.trim().toLowerCase() === normVal
            );

            if (isMatchInCombo) {
                logMfgOrProdlineActivity((actor) =>
                    ActivityLogMessages.rms.mfgEqTypeAction({
                        actor,
                        action: 'updated',
                        eqtype: val,
                        acronym: SelectedMfgAcronym,
                        prodline: SelectedMfgProdline,
                    })
                );
                setSelectedMfgEqtype(val);
                formEqtypeRef.current = val;
                setEnteredEqtype(val);
                setInitialFormData((prev) => ({ ...prev, eqtype: val }));
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
                showMessageDialog(`MfgEqType "${val}" updated successfully.`);
            } else {
                const res = await addMfgEqtype(SelectedMfgAcronym, val);
                if (res.success) {
                    logMfgOrProdlineActivity((actor) =>
                        ActivityLogMessages.rms.mfgEqTypeAction({
                            actor,
                            action: 'added',
                            eqtype: val,
                            acronym: SelectedMfgAcronym,
                            prodline: SelectedMfgProdline,
                        })
                    );
                    const parentKey = prodlineNodeKey(SelectedMfgAcronym, SelectedMfgProdline);
                    const newEqtypeNode: ITreeNode = {
                        key: eqtypeNodeKey(SelectedMfgAcronym, SelectedMfgProdline, val),
                        NodeEntityname: 'MfgEqtype',
                        NodeEntID: val,
                        stepNo: 3,
                        parentEntID: parentKey,
                        Description: val,
                        title: val,
                        children: [],
                        treetype: 'MfgEqtype',
                        Name: val,
                        Type: 'MfgEqtype',
                        icon: eqtypeIcon,
                        HasChildren: 0,
                        isLeaf: true,
                        NodeType: 'MfgEqtype',
                        mfgAcronym: SelectedMfgAcronym,
                        prodline: SelectedMfgProdline,
                        eqtype: val,
                    };
                    setTreeData((prev) => appendChildToNodeInTree(prev, parentKey, newEqtypeNode));

                    setSelectedMfgEqtype(val);
                    formEqtypeRef.current = val;
                    setEnteredEqtype(val);
                    setInitialFormData((prev) => ({ ...prev, eqtype: val }));
                    setCommandNode(newEqtypeNode);
                    setFormSessionId(`node-${String(newEqtypeNode.key)}`);
                    setExpandedKeys((prev) => Array.from(new Set([
                        ...prev,
                        ROOT_KEY,
                        mfgNodeKey(SelectedMfgAcronym),
                        prodlineNodeKey(SelectedMfgAcronym, SelectedMfgProdline),
                    ])));
                    setIsFormChanged(false);
                    setIsDirty(false);
                    FnHideShowSaveIconForForm('hide');
                    showMessageDialog(`MfgEqType "${val}" created successfully.`);
                } else if (res.error) {
                    showMessageDialog(res.error);
                }
            }
        } catch (err: unknown) {
            console.error('Error saving MfgEqType:', err);
            const msg = err instanceof Error ? err.message : 'Failed to save MfgEqType.';
            showMessageDialog(msg);
        } finally {
            if (!dirtyFlagRef.current) {
                FnHideShowSaveIconForForm('hide');
            }
        }
    }, [
        SelectedMfgAcronym,
        SelectedMfgEqtype,
        SelectedMfgProdline,
        addMfgEqtype,
        eqtypeIcon,
        eqtypeOptions,
        initialFormData.eqtype,
        logMfgOrProdlineActivity,
        showMessageDialog,
    ]);

    const handleSaveRelation = useCallback(async (mergedProfile?: Record<string, unknown>) => {
        try {
            const val = getFieldValue(mergedProfile?.MfgRelation ?? formRelationRef.current ?? initialFormData.relation).trim();
            if (!SelectedMfgAcronym) {
                showMessageDialog('Select a manufacturer.');
                return;
            }
            if (!val) {
                showMessageDialog('Enter a MfgRelation.');
                return;
            }
            const normKey = normalizeMfgKey(SelectedMfgAcronym);
            const currentList = rmsContext.mfgRelation[normKey] ?? [];
            const exists = currentList.some((r) => r.trim().toLowerCase() === val.toLowerCase());

            if (exists) {
                logMfgOrProdlineActivity((actor) =>
                    ActivityLogMessages.rms.mfgRelationAction({
                        actor,
                        action: 'updated',
                        relation: val,
                        acronym: SelectedMfgAcronym,
                    })
                );
                formRelationRef.current = val;
                setInitialFormData((prev) => ({ ...prev, relation: val }));
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
                showMessageDialog(`MfgRelation "${val}" updated successfully.`);
            } else {
                const res = await addMfgRelation(SelectedMfgAcronym, val);
                if (res.success) {
                    logMfgOrProdlineActivity((actor) =>
                        ActivityLogMessages.rms.mfgRelationAction({
                            actor,
                            action: 'added',
                            relation: val,
                            acronym: SelectedMfgAcronym,
                        })
                    );
                    formRelationRef.current = val;
                    setInitialFormData((prev) => ({ ...prev, relation: val }));
                    setIsFormChanged(false);
                    FnHideShowSaveIconForForm('hide');
                    showMessageDialog(`MfgRelation "${val}" created successfully.`);
                } else if (res.error) {
                    showMessageDialog(res.error);
                }
            }
        } catch (err: unknown) {
            console.error('Error saving MfgRelation:', err);
            const msg = err instanceof Error ? err.message : 'Failed to save MfgRelation.';
            showMessageDialog(msg);
        } finally {
            if (!dirtyFlagRef.current) {
                FnHideShowSaveIconForForm('hide');
            }
        }
    }, [SelectedMfgAcronym, addMfgRelation, initialFormData.relation, logMfgOrProdlineActivity, rmsContext.mfgRelation, showMessageDialog]);

    // Unified Save dispatcher from SettingsLibForm
    const handleSaveCurrentForm = useCallback(async (profileData?: string) => {
        try {
            let merged: Record<string, unknown> = {};
            if (profileData) {
                merged = parseProfileString(profileData);
            }

            if (formMode === 'mfg') {
                await handleSaveMfg(merged);
            } else if (formMode === 'prodline') {
                await handleSaveProdline(merged);
            } else if (formMode === 'mfgeqtype') {
                await handleSaveEqtype(merged);
            } else if (formMode === 'mfgrelation') {
                await handleSaveRelation(merged);
            }
        } catch (err: unknown) {
            console.error('Error in handleSaveCurrentForm:', err);
            const msg = err instanceof Error ? err.message : 'Save operation failed.';
            showMessageDialog(msg);
        }
    }, [formMode, handleSaveEqtype, handleSaveMfg, handleSaveProdline, handleSaveRelation, showMessageDialog]);

    const isSelectedInFiltered = useMemo(() => {
        if (!SelectedMfgAcronym) return true;
        return filteredMfg.some((m) => normalizeMfgKey(m.mfgkey) === normalizeMfgKey(SelectedMfgAcronym));
    }, [SelectedMfgAcronym, filteredMfg]);

    const selectedKey = useMemo(() => {
        if (!isSelectedInFiltered) {
            return ROOT_KEY;
        }
        if (formMode === 'device' && commandNode?.key) {
            return commandNode.key;
        }
        if (formMode === 'mfgeqtype' && SelectedMfgEqtype && SelectedMfgProdline && SelectedMfgAcronym) {
            return eqtypeNodeKey(SelectedMfgAcronym, SelectedMfgProdline, SelectedMfgEqtype);
        }
        if (formMode === 'prodline' && SelectedMfgProdline && SelectedMfgAcronym) {
            return prodlineNodeKey(SelectedMfgAcronym, SelectedMfgProdline);
        }
        if (SelectedMfgAcronym) {
            return mfgNodeKey(SelectedMfgAcronym);
        }
        return ROOT_KEY;
    }, [SelectedMfgAcronym, SelectedMfgEqtype, SelectedMfgProdline, commandNode, formMode, isSelectedInFiltered]);

    const defaultSelectedKeys = useMemo(() => [selectedKey], [selectedKey]);

    const defaultSelectedNodeInfo = useMemo<ISelectedNodeInfo | undefined>(() => {
        if (selectedKey === ROOT_KEY && treeData.length > 0) {
            return {
                event: 'select',
                selected: true,
                node: treeData[0],
                selectedNodes: [treeData[0]],
            };
        }
        if (commandNode && commandNode.key === selectedKey) {
            return {
                event: 'auto-select',
                selected: true,
                node: commandNode,
                selectedNodes: [commandNode],
            };
        }
        return undefined;
    }, [commandNode, selectedKey, treeData]);

    // Initial load: ensure root node is set as default command node
    useEffect(() => {
        if (!SelectedMfgAcronym && treeData.length > 0 && !commandNode) {
            setCommandNode(treeData[0]);
        }
    }, [SelectedMfgAcronym, commandNode, treeData]);

    // Refresh manufacturer tree when reloadTreeFor targets this feature
    useEffect(() => {
        const reloadInfo = commonVariableContext.reloadTreeFor;
        if (!reloadInfo) return;
        if (reloadInfo.featureId === featureId) {
            loadedMfgNodesRef.current.clear();
            void loadAllMfg(true);
            commonVariableContext.setReloadTreeFor(undefined);
        }
    }, [commonVariableContext, featureId, loadAllMfg]);

    // When search is cleared, restore base expanded keys without expanding all manufacturers during search
    useEffect(() => {
        const query = spSearchFilter.trim().toLowerCase();
        const prevQuery = prevSearchTextRef.current.trim().toLowerCase();
        prevSearchTextRef.current = spSearchFilter;

        if (query) {
            setExpandedKeys([ROOT_KEY]);
        } else if (prevQuery && !query) {
            const baseKeys: Key[] = [ROOT_KEY];
            if (SelectedMfgAcronym) {
                baseKeys.push(mfgNodeKey(SelectedMfgAcronym));
                if (SelectedMfgProdline) {
                    baseKeys.push(prodlineNodeKey(SelectedMfgAcronym, SelectedMfgProdline));
                }
            }
            setExpandedKeys(Array.from(new Set(baseKeys)));
        }
    }, [SelectedMfgAcronym, SelectedMfgProdline, spSearchFilter]);

    // Handle node selection in the tree
    const handleNodeSelect = useCallback((
        _selectedKeys: Key[],
        info: ISelectedNodeInfo,
        expandedNodeKeys?: Key[]
    ) => {
        console.log('info selection ------ RMS', info)
        if (info.event === 'auto-select-expand' && expandedNodeKeys) {
            setExpandedKeys(expandedNodeKeys);
        }
        applySelection(info.node);
        setCommandNode(info.node);
        setStatusMessage('');
        setFormSessionId(`node-${String(info.node.key)}`);
    }, [applySelection, setStatusMessage]);

    /* Commented out while tree is limited to Mfg -> Product Line level
    const buildProductNodesFromRows = useCallback((
        rows: RmsRecord[],
        acronym: string,
        mfgName: string,
        prodline: string,
        eqtype: string,
        parentKey: string
    ): ITreeNode[] => {
        const nodes: ITreeNode[] = [];
        const seen = new Set<string>();
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const eqid = extractEqid(row);
            const prodNo = extractProdNo(row);
            const desc = extractMfgDesc(row);
            const displayLabel = prodNo ? (eqid ? `${prodNo} (${eqid})` : prodNo) : (eqid || desc);
            if (!displayLabel) continue;
            const nodeId = eqid || prodNo || `${i}`;
            if (seen.has(nodeId)) continue;
            seen.add(nodeId);
            nodes.push({
                key: productNodeKey(acronym, prodline, eqtype, nodeId),
                NodeEntityname: 'Product',
                NodeEntID: eqid || nodeId,
                stepNo: 4,
                parentEntID: parentKey,
                Description: desc || displayLabel,
                title: displayLabel,
                children: [],
                treetype: 'Product',
                Name: displayLabel,
                Type: 'Product',
                icon: productIcon,
                HasChildren: eqid ? 1 : 0,
                isLeaf: !eqid,
                NodeType: 'Product',
                mfgAcronym: acronym,
                mfgName,
                prodline,
                eqtype,
                EQID: eqid,
            });
        }
        return nodes.sort((a, b) => String(a.title ?? '').localeCompare(String(b.title ?? '')));
    }, [productIcon]);
    */

    // Load immediate children for a single tree node via RMS SPs
    const loadChildrenForTreeNode = useCallback(async (
        node: ITreeNode,
        searchFilterOverride?: string
    ): Promise<ITreeNode[]> => {
        const activeFilter = searchFilterOverride !== undefined ? searchFilterOverride : spSearchFilter;
        const nodeTypeLower = String(node.NodeType ?? '').toLowerCase();
        const acronym = String(node.mfgAcronym ?? node.NodeEntID ?? '').trim();
        const mfgRecord = findMfg(acronym);
        const mfgName = mfgRecord?.mfgname || String(node.mfgName || node.title || acronym);

        if (nodeTypeLower === 'mfg') {
            const mKey = mfgNodeKey(acronym);
            let prodlines: string[] = [];
            if (activeFilter) {
                const rows = await searchByKeyword(activeFilter, mfgName, 'productline');
                prodlines = Array.from(new Set(rows.map((r) => extractProdLine(r)).filter(Boolean)))
                    .sort((a, b) => a.localeCompare(b));
            } else {
                prodlines = await loadProdlines(acronym, mfgName);
            }
            return prodlines.map((p) => ({
                key: prodlineNodeKey(acronym, p),
                NodeEntityname: 'Prodline',
                NodeEntID: p,
                stepNo: 2,
                parentEntID: mKey,
                Description: `${acronym} / ${p}`,
                title: p,
                children: [],
                treetype: 'Prodline',
                Name: p,
                Type: 'Prodline',
                icon: prodlineIcon,
                HasChildren: 0,
                isLeaf: true,
                NodeType: 'Prodline',
                mfgAcronym: acronym,
                mfgName,
                prodline: p,
            }));
        }

        /* Tree limited to Mfg -> Product Line level; deeper levels commented out:
        if (nodeTypeLower === 'prodline') {
            const prodline = String(node.prodline ?? node.NodeEntID ?? '').trim();
            const pKey = prodlineNodeKey(acronym, prodline);
            if (activeFilter) {
                const deviceRows = await searchByKeyword(activeFilter, `${mfgName}|${prodline}`, 'Device');
                return buildProductNodesFromRows(deviceRows, acronym, mfgName, prodline, '', pKey);
            }
            const eqtypes = await loadEqtypes(acronym, prodline, mfgName);
            return eqtypes.map((et) => ({
                key: eqtypeNodeKey(acronym, prodline, et),
                NodeEntityname: 'MfgEqtype',
                NodeEntID: et,
                stepNo: 3,
                parentEntID: pKey,
                Description: et,
                title: et,
                children: [],
                treetype: 'MfgEqtype',
                Name: et,
                Type: 'MfgEqtype',
                icon: eqtypeIcon,
                HasChildren: 1,
                isLeaf: false,
                NodeType: 'MfgEqtype',
                mfgAcronym: acronym,
                mfgName,
                prodline,
                eqtype: et,
            }));
        }

        if (nodeTypeLower === 'mfgeqtype') {
            const prodline = String(node.prodline ?? '').trim();
            const eqtype = String(node.eqtype ?? node.NodeEntID ?? '').trim();
            const eKey = eqtypeNodeKey(acronym, prodline, eqtype);
            const prodRows = await loadProdNos(acronym, prodline, eqtype, mfgName);
            return buildProductNodesFromRows(prodRows, acronym, mfgName, prodline, eqtype, eKey);
        }

        if (nodeTypeLower === 'product') {
            const eqid = String(node.EQID ?? node.NodeEntID ?? '').trim();
            const pKey = String(node.key);
            if (!eqid) return [];
            const shapeRows: RmsRecord[] = activeFilter
                ? await searchByKeyword(activeFilter, eqid, 'shapeview')
                : await loadShapes(eqid);
            return shapeRows
                .map((row) => {
                    const shapeId = String(row.ShapeID ?? row.shapeId ?? row.ShapeName ?? row.shapeName ?? '').trim();
                    if (!shapeId) return null;
                    const shapeName = String(row.ShapeName ?? row.shapeName ?? '').trim();
                    const { shortName, label } = getShapeViewMeta(shapeName || shapeId);
                    const vKey = viewNodeKey(eqid, shapeId);
                    const iconNode = featureTreeProps.allowIcon
                        ? TreeNodeIcon(
                            {
                                key: vKey,
                                treetype: 'View',
                                NodeType: 'View',
                                ViewShortName: shortName,
                                Name: label,
                            } as ITreeNode,
                            featureTreeProps.instanceName ?? ''
                        )
                        : null;
                    return {
                        key: vKey,
                        NodeEntityname: 'View',
                        NodeEntID: shapeId,
                        stepNo: 5,
                        parentEntID: pKey,
                        Description: label,
                        title: label,
                        children: [],
                        treetype: 'View',
                        Name: label,
                        Type: 'View',
                        ViewShortName: shortName,
                        icon: iconNode,
                        HasChildren: 0,
                        isLeaf: true,
                        NodeType: 'View',
                        EQID: eqid,
                        ShapeID: shapeId,
                        mfgAcronym: node.mfgAcronym,
                        mfgName: node.mfgName,
                        prodline: node.prodline,
                        eqtype: node.eqtype,
                    } as ITreeNode;
                })
                .filter((n): n is ITreeNode => n !== null)
                .sort((a, b) =>
                    String(a.ViewShortName ?? a.Name ?? '').localeCompare(
                        String(b.ViewShortName ?? b.Name ?? '')
                    )
                );
        }
        */

        return [];
    }, [findMfg, loadProdlines, prodlineIcon, searchByKeyword, spSearchFilter]);

    // Recursively auto-expand single-child nodes by calling APIs until multiple children (>1), 0 children, or a leaf is reached
    const autoExpandSingleChildChain = useCallback(async (
        startNode: ITreeNode,
        baseKeys: Key[],
        searchFilterOverride?: string
    ): Promise<{
        keysToExpand: Key[];
        targetNode: ITreeNode;
        patches: Array<{ parentKey: Key; children: ITreeNode[] }>;
    }> => {
        const keysToExpand: Key[] = Array.from(new Set([...baseKeys, startNode.key]));
        const patches: Array<{ parentKey: Key; children: ITreeNode[] }> = [];
        let currentNode = startNode;
        let targetNode = startNode;

        while (true) {
            const children = await loadChildrenForTreeNode(currentNode, searchFilterOverride);
            patches.push({ parentKey: currentNode.key, children });

            if (children.length === 1) {
                const onlyChild = children[0];
                if (onlyChild.isLeaf) {
                    targetNode = onlyChild;
                    break;
                }
                keysToExpand.push(onlyChild.key);
                currentNode = onlyChild;
                targetNode = onlyChild;
            } else {
                targetNode = children.length > 1 ? children[0] : currentNode;
                break;
            }
        }

        return { keysToExpand, targetNode, patches };
    }, [loadChildrenForTreeNode]);

    // Search using RMS_spSearchKeyword (Name="", Type="" initially) or local fallback
    // Search handler (matches MfgEqType.tsx)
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
            setConfirmDialog({
                isOpen: true,
                title: 'Information',
                message: 'Search did not produce any results!',
                showOkButton: true,
            });
            return;
        }
        handleNodeSelect([match.foundNode.key], {
            event: 'select',
            selected: true,
            node: match.foundNode,
            selectedNodes: [match.foundNode],
        });
        setSearchHistory(result?.foundNode ? [...searchHistory, String(match.foundNode.key)] : [String(match.foundNode.key)]);
    }, [handleNodeSelect, searchHistory, searchText, treeData]);

    // Handle node expansion in the tree via RMS SPs with recursive single-child auto-expand
    const handleNodeExpand = useCallback(async (expandedNodeKeys: Key[], info: IExpandedNodeInfo) => {
        if (!info || !info.node) {
            setExpandedKeys(expandedNodeKeys);
            return;
        }

        const nodeTypeLower = String(info.node.NodeType ?? '').toLowerCase();
        const nodeKey = info.node.key;

        // Node collapsed: collapse subtree and select collapsed node
        if (!info.expanded) {
            const targetKey = String(nodeKey);
            const acronym = String(info.node.mfgAcronym ?? info.node.NodeEntID ?? '').trim();

            let updatedKeys = (expandedNodeKeys as string[]).filter((k) => k !== targetKey);
            if (nodeTypeLower === 'mfg' && acronym) {
                const normKey = normalizeMfgKey(acronym);
                updatedKeys = updatedKeys.filter(
                    (k) =>
                        !k.startsWith(`prodline__${normKey}__`) &&
                        !k.startsWith(`eqtype__${normKey}__`) &&
                        !k.startsWith(`product__${normKey}__`)
                );
            } else if (nodeTypeLower === 'prodline' && acronym) {
                const prodline = String(info.node.prodline ?? info.node.NodeEntID ?? '').trim();
                const eqPrefix = `eqtype__${normalizeMfgKey(acronym)}__${encodeURIComponent(prodline)}__`;
                const prodPrefix = `product__${normalizeMfgKey(acronym)}__${encodeURIComponent(prodline)}__`;
                updatedKeys = updatedKeys.filter((k) => !k.startsWith(eqPrefix) && !k.startsWith(prodPrefix));
            } else if (nodeTypeLower === 'mfgeqtype' && acronym) {
                const prodline = String(info.node.prodline ?? '').trim();
                const eqtype = String(info.node.eqtype ?? info.node.NodeEntID ?? '').trim();
                const prodPrefix = `product__${normalizeMfgKey(acronym)}__${encodeURIComponent(prodline)}__${encodeURIComponent(eqtype)}__`;
                updatedKeys = updatedKeys.filter((k) => !k.startsWith(prodPrefix));
            } else if (nodeTypeLower === 'root' || targetKey === ROOT_KEY) {
                updatedKeys = [];
            }
            setExpandedKeys(updatedKeys);
            applySelection(info.node);
            setCommandNode(info.node);
            setStatusMessage('');
            setFormSessionId(`node-${targetKey}`);
            return;
        }

        const baseExpanded = Array.from(new Set([...expandedNodeKeys, nodeKey]));

        startLoading();
        try {
            if (
                nodeTypeLower === 'mfg' ||
                nodeTypeLower === 'prodline' ||
                nodeTypeLower === 'mfgeqtype' ||
                nodeTypeLower === 'product'
            ) {
                const { keysToExpand, targetNode, patches } = await autoExpandSingleChildChain(
                    info.node,
                    baseExpanded
                );
                setTreeData((prev) => {
                    let next = prev;
                    for (const p of patches) {
                        next = updateNodeChildrenInTree(next, p.parentKey, p.children);
                    }
                    return next;
                });
                setExpandedKeys(Array.from(new Set(keysToExpand)));
                applySelection(targetNode);
                setCommandNode(targetNode);
                setStatusMessage('');
                setFormSessionId(`node-${String(targetNode.key)}`);
                return;
            }

            if (nodeTypeLower === 'root' || nodeKey === ROOT_KEY) {
                const keysToExpand = Array.from(new Set([...baseExpanded, ROOT_KEY]));

                if (filteredMfg.length === 1) {
                    const m0 = filteredMfg[0];
                    const m0Node: ITreeNode = {
                        key: mfgNodeKey(m0.mfgkey),
                        NodeType: 'Mfg',
                        treetype: 'Mfg',
                        NodeEntityname: 'Mfg',
                        NodeEntID: m0.mfgkey,
                        stepNo: 1,
                        parentEntID: ROOT_KEY,
                        Description: m0.mfgkey,
                        title: m0.mfgname,
                        children: [],
                        Name: m0.mfgname,
                        TableLabel: m0.mfgname,
                        Type: 'Mfg',
                        icon: mfgIcon,
                        HasChildren: 1,
                        isLeaf: false,
                        mfgAcronym: m0.mfgkey,
                        mfgName: m0.mfgname,
                    };
                    const { keysToExpand: descentKeys, targetNode, patches } = await autoExpandSingleChildChain(
                        m0Node,
                        keysToExpand
                    );
                    setTreeData((prev) => {
                        let next = prev;
                        for (const p of patches) {
                            next = updateNodeChildrenInTree(next, p.parentKey, p.children);
                        }
                        return next;
                    });
                    setExpandedKeys(Array.from(new Set(descentKeys)));
                    applySelection(targetNode);
                    setCommandNode(targetNode);
                    setStatusMessage('');
                    setFormSessionId(`node-${String(targetNode.key)}`);
                    return;
                }

                if (filteredMfg.length > 1) {
                    const m0 = filteredMfg[0];
                    const m0Key = mfgNodeKey(m0.mfgkey);
                    const m0Node: ITreeNode = {
                        key: m0Key,
                        NodeType: 'Mfg',
                        treetype: 'Mfg',
                        NodeEntityname: 'Mfg',
                        NodeEntID: m0.mfgkey,
                        stepNo: 1,
                        parentEntID: ROOT_KEY,
                        Description: m0.mfgkey,
                        title: m0.mfgname,
                        children: [],
                        Name: m0.mfgname,
                        TableLabel: m0.mfgname,
                        Type: 'Mfg',
                        icon: mfgIcon,
                        HasChildren: 1,
                        isLeaf: false,
                        mfgAcronym: m0.mfgkey,
                        mfgName: m0.mfgname,
                    };
                    setExpandedKeys(keysToExpand);
                    applySelection(m0Node);
                    setCommandNode(m0Node);
                    setStatusMessage('');
                    setFormSessionId(`node-${m0Key}`);
                    return;
                }

                // filteredMfg.length === 0
                setExpandedKeys(keysToExpand);
                applySelection(info.node);
                setCommandNode(info.node);
                setStatusMessage('');
                setFormSessionId(`node-${ROOT_KEY}`);
                return;
            }

            // Fallback for leaf nodes or other types
            setExpandedKeys(baseExpanded);
            applySelection(info.node);
            setCommandNode(info.node);
            setStatusMessage('');
            setFormSessionId(`node-${String(info.node.key)}`);
        } finally {
            stopLoading();
        }
    }, [
        applySelection,
        autoExpandSingleChildChain,
        filteredMfg,
        mfgIcon,
        setCommandNode,
        setStatusMessage,
        startLoading,
        stopLoading,
    ]);

    // Controls for current active form (derived from initialFormData so typing doesn't recreate them)
    const activeControls = useMemo(() => {
        if (formMode === 'mfg') {
            return buildMfgDetailsControls(
                initialFormData.isExisting ? 'edit-mfg' : 'add-mfg',
                initialFormData.isExisting ? {
                    mfgkey: initialFormData.acronym,
                    mfgname: initialFormData.mfgName,
                    address: serializeMfgAddress(initialFormData.address),
                    MfgURL: initialFormData.mfgURL,
                    website: initialFormData.mfgURL,
                } : null,
                acronymOptions,
                nameOptions
            );
        }
        if (formMode === 'prodline') {
            return buildProdlinePaneControls(SelectedMfgAcronym || initialFormData.acronym, initialFormData.prodline, prodlineOptions);
        }
        if (formMode === 'mfgeqtype') {
            return buildEqtypePaneControls(SelectedMfgAcronym || initialFormData.acronym, SelectedMfgProdline || initialFormData.prodline, initialFormData.eqtype, eqtypeOptions);
        }
        if (formMode === 'mfgrelation') {
            return buildRelationPaneControls(SelectedMfgAcronym || initialFormData.acronym, initialFormData.relation, relationOptions);
        }
        return [];
    }, [
        SelectedMfgAcronym,
        SelectedMfgProdline,
        acronymOptions,
        eqtypeOptions,
        formMode,
        initialFormData,
        nameOptions,
        prodlineOptions,
        relationOptions,
    ]);

    // Profile JSON string for prefilling SettingsLibForm (stable during typing)
    const activeProfileString = useMemo(() => {
        if (formMode === 'mfg') {
            return JSON.stringify([{
                Acronym: initialFormData.acronym,
                MfgName: initialFormData.mfgName,
                MfgURL: initialFormData.mfgURL,
                Address1: initialFormData.address.Address1 ?? '',
                Address2: initialFormData.address.Address2 ?? '',
                City: initialFormData.address.City ?? '',
                State: initialFormData.address.State ?? '',
                Country: initialFormData.address.Country ?? '',
                Zip: initialFormData.address.Zip ?? '',
                CountryCode: initialFormData.address.CountryCode ?? '',
                TimezoneOffset: '',
            }]);
        }
        if (formMode === 'prodline') {
            return JSON.stringify([{
                Acronym: SelectedMfgAcronym || initialFormData.acronym,
                Prodline: initialFormData.prodline,
            }]);
        }
        if (formMode === 'device' && SelectedEqid) {
            return String(commandNode?.title || SelectedEqid);
        }
        if (formMode === 'mfgeqtype') {
            return JSON.stringify([{
                Acronym: SelectedMfgAcronym || initialFormData.acronym,
                Prodline: SelectedMfgProdline || initialFormData.prodline,
                MfgEqType: initialFormData.eqtype,
            }]);
        }
        if (formMode === 'mfgrelation') {
            return JSON.stringify([{
                Acronym: SelectedMfgAcronym || initialFormData.acronym,
                MfgRelation: initialFormData.relation,
            }]);
        }
        return '';
    }, [
        SelectedMfgAcronym,
        SelectedMfgProdline,
        formMode,
        initialFormData,
    ]);

    // Form validity: true only when required fields are filled
    const isFormValid = isFieldsFilled;

    // Check whether current active form is in Edit mode (existing node)
    const isEditMode = useMemo(() => {
        if (formMode === 'mfg') {
            if (!initialFormData.isExisting) return false;
            return !isMfgUnique;
        }
        if (formMode === 'prodline') {
            return Boolean(initialFormData.isExisting && initialFormData.prodline);
        }
        if (formMode === 'device' && SelectedEqid) {
            return String(commandNode?.title || SelectedEqid);
        }
        if (formMode === 'mfgeqtype') {
            if (!initialFormData.eqtype) return false;
            return !isEqtypeUnique;
        }
        if (formMode === 'mfgrelation') return Boolean(initialFormData.relation);
        return false;
    }, [formMode, initialFormData.isExisting, initialFormData.prodline, initialFormData.eqtype, initialFormData.relation, isMfgUnique, isProdlineUnique, isEqtypeUnique]);

    // Save button visibility: in Edit mode, only ON when dirtyFlag is true; in Add mode, ON when required fields valid
    const isSaveButtonVisible = useMemo(() => {
        if (!isFormValid) return false;
        if (isEditMode) {
            return dirtyFlag;
        }
        return true;
    }, [isEditMode, dirtyFlag, isFormValid]);

    // Reset dirty flag on node selection / form session change
    useEffect(() => {
        setIsDirty(false);
    }, [formSessionId, setIsDirty]);

    // Synchronize Save icon display with dirty/valid state
    useEffect(() => {
        FnHideShowSaveIconForForm(isSaveButtonVisible ? 'show' : 'hide');
    }, [isSaveButtonVisible, formSessionId]);

    // Active form header
    const activeFormHeader = useMemo(() => {
        if (formMode === 'mfg') {
            if (initialFormData.isExisting && !isMfgUnique) {
                const mfgTitle = initialFormData.mfgName || initialFormData.acronym || SelectedMfgAcronym;
                return mfgTitle ? `Edit (${mfgTitle})` : 'Edit Manufacturer';
            }
            return 'Add Manufacturer';
        }
        if (formMode === 'prodline') {
            if (initialFormData.isExisting && initialFormData.prodline) {
                const prodlineTitle = initialFormData.prodline || SelectedMfgProdline;
                return prodlineTitle ? `Edit (${prodlineTitle})` : 'Edit ProdLine';
            }
            return 'Add ProdLine';
        }
        if (formMode === 'device' && SelectedEqid) {
            return String(commandNode?.title || SelectedEqid);
        }
        if (formMode === 'mfgeqtype') {
            if (initialFormData.eqtype && !isEqtypeUnique) {
                const eqtypeTitle = initialFormData.eqtype || SelectedMfgEqtype;
                return eqtypeTitle ? `Edit (${eqtypeTitle})` : 'Edit MfgEqType';
            }
            return 'Add MfgEqType';
        }
        if (formMode === 'mfgrelation') {
            return initialFormData.relation ? `Edit (${initialFormData.relation})` : 'Edit MfgRelation';
        }
        return '';
    }, [SelectedMfgAcronym, SelectedMfgEqtype, SelectedMfgProdline, formMode, initialFormData.acronym, initialFormData.eqtype, initialFormData.isExisting, initialFormData.mfgName, initialFormData.prodline, initialFormData.relation, isEqtypeUnique, isMfgUnique, isProdlineUnique]);

    // Selected node label for top header (always shows the selected node's name)
    const selectedNodeName = useMemo(() => {
        const rootLabel = headerText.replace(/^\[[^\]]+\]\s*/, '').trim() || 'Manufacturer';
        if (selectedKey === ROOT_KEY || (!SelectedMfgAcronym && !initialFormData.acronym)) {
            return `${rootLabel} (${filteredMfg.length})`;
        }
        if (formMode === 'device' && SelectedEqid) {
            return String(commandNode?.title || SelectedEqid);
        }
        if (formMode === 'mfgeqtype') {
            return SelectedMfgEqtype || initialFormData.eqtype || 'Add MfgEqType';
        }
        if (formMode === 'prodline') {
            return SelectedMfgProdline || initialFormData.prodline || 'Add ProdLine';
        }
        if (formMode === 'mfgrelation') {
            return `${SelectedMfgAcronym} Relations`;
        }
        if (formMode === 'mfg') {
            if (initialFormData.isExisting || SelectedMfgAcronym) {
                const row = findMfg(initialFormData.acronym || SelectedMfgAcronym);
                return row?.mfgname || initialFormData.mfgName || SelectedMfgAcronym;
            }
            return 'Add Manufacturer';
        }
        return `${rootLabel} (${filteredMfg.length})`;
    }, [SelectedMfgAcronym, SelectedMfgEqtype, SelectedMfgProdline, filteredMfg.length, findMfg, formMode, headerText, initialFormData.acronym, initialFormData.eqtype, initialFormData.isExisting, initialFormData.mfgName, initialFormData.prodline, selectedKey]);

    const showTreeLoading = loading && manufacturers.length === 0;
    const selectedNodeType = String(commandNode?.NodeType ?? '').toLowerCase();
    const isRootSelected = selectedKey === ROOT_KEY || selectedNodeType === 'root';
    const isMfgSelected =
        selectedNodeType === 'mfg' ||
        (!isRootSelected && Boolean(SelectedMfgAcronym) && !SelectedMfgProdline && !SelectedMfgEqtype);
    const disableAdd = !isRootSelected && !isMfgSelected;
    const disableDelete = isRootSelected || !commandNode || !['mfg', 'prodline', 'mfgeqtype'].includes(selectedNodeType);
    const addTooltip = isRootSelected
        ? 'Add Manufacturer'
        : isMfgSelected
            ? 'Add Product Line'
            : 'Click to Add';
    const deleteTooltip = selectedNodeType === 'mfg'
        ? 'Delete Manufacturer'
        : selectedNodeType === 'prodline'
            ? 'Delete Product Line'
            : selectedNodeType === 'mfgeqtype'
                ? 'Delete MfgEqType'
                : 'Click to Delete';

    return (
        <div className="nz-mfg-feature" key={uniqueName}>
            <Splitter className="nz-w-100 nz-h-100 nz-mfg-splitter" tabIndex={-1}>
                <SplitterPanel
                    tabIndex={-1}
                    size={28}
                    minSize={15}
                    className="nz-d-flex-column nz-mfg-tree-pane"
                >
                    <div className="nz-sub-header nz-d-flex-row nz-align-center">
                        <Label uniqueName={`${uniqueName}-header`} label={headerText} fontWeight="bold" />
                    </div>
                    <div className="nz-mfg-search">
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
                                if (!val.trim()) {
                                    setSpSearchFilter('');
                                    setSpSearchMfgs(null);
                                }
                            }}
                            handleLensMouse={handleKeywordSearch}
                            filterDirty={false}
                            handleFilterMouse={() => undefined}
                        />
                    </div>
                    <div className={`nz-mfg-tree-body${showTreeLoading ? ' nz-mfg-tree-body-loading' : ''}`}>
                        {showTreeLoading && (
                            <Label uniqueName={`${uniqueName}-loading`} label="Loading..." />
                        )}
                        {!loading && error && manufacturers.length === 0 && (
                            <div className="nz-wh-100 nz-d-flex-hv-left" style={{ paddingLeft: '12px' }}>
                                <Label uniqueName={`${uniqueName}-error`} label={error} />
                            </div>
                        )}
                        {!loading && !error && manufacturers.length === 0 && (
                            <div className="nz-mfg-empty-message">
                                <Label uniqueName={`${uniqueName}-empty`} label="No manufacturers found" />
                            </div>
                        )}
                        {manufacturers.length > 0 && (
                            <TreeForHierarchicalDataContainer
                                uniqueName={`${uniqueName}-tree`}
                                featureId={featureId}
                                apiData={treeData}
                                allowGenerateTreeData={false}
                                allowAPICallOnExpand={true}
                                allowVirtual={true}
                                featureTreeProps={featureTreeProps}
                                defaultExpandedKeys={expandedKeys}
                                defaultSelectedKeys={defaultSelectedKeys}
                                defaultSelectedNodeInfo={defaultSelectedNodeInfo}
                                autoFocus={false}
                                allowAdd={true}
                                addTooltip={addTooltip}
                                allowDelete={true}
                                deleteTooltip={deleteTooltip}
                                disableAdd={disableAdd}
                                disableDelete={disableDelete}
                                handleAIClick={handleTreeAIClick}
                                handleNodeSelect={handleNodeSelect}
                                handleNodeExpand={handleNodeExpand}
                                handleKebabMenuSelect={handleKebabMenuSelect}
                            />
                        )}
                    </div>
                </SplitterPanel>
                <SplitterPanel
                    tabIndex={-1}
                    size={72}
                    minSize={25}
                    className="nz-d-flex-column nz-mfg-detail-pane"
                >
                    {/* <div className="nz-sub-header nz-d-flex-row nz-align-center">
                        <Label
                            uniqueName={`${uniqueName}-selection`}
                            label={selectedNodeName}
                            fontWeight="bold"
                        />
                    </div> */}
                    <div className="nz-mfg-detail-body">
                        {formMode === 'device' && SelectedEqid ? (
                            <RmsEqidDevicePane
                                uniqueName={`${uniqueName}-device-pane`}
                                eqid={SelectedEqid}
                                headerText={`Edit (${SelectedEqid})`}
                            />
                        ) : (
                            <div
                                className="nz-mfg-detail-form-container"
                                ref={formContainerRef}
                                onInput={handleFormInput}
                            >
                                <SettingsLibForm
                                    key={`form-${formMode}-${formSessionId}`}
                                    uniqueName={`${uniqueName}-active-form`}
                                    featureId={featureId}
                                    id={initialFormData.isExisting ? (initialFormData.acronym || SelectedMfgAcronym) : (formMode === 'mfg' ? '' : SelectedMfgAcronym)}
                                    headerText={activeFormHeader}
                                    controls={activeControls}
                                    profileString={activeProfileString}
                                    allowShowHeader={true}
                                    allowShowSectionHeader={true}
                                    isDisableForm={false}
                                    isAddressFormRequired={formMode === 'mfg'}
                                    isAutoSave={false}
                                    isFormValueChangedExternal={isSaveButtonVisible}
                                    handleSaveForm={handleSaveCurrentForm}
                                    handleValueChange={handleFormValueChange}
                                    handleValueChangeExternal={handleFormValuesChangeExternal}
                                />
                            </div>
                        )}
                    </div>
                </SplitterPanel>
            </Splitter>

            {/* Confirmation / Message Dialog */}
            <YesNoFormContainer
                uniqueName={`${uniqueName}-confirm-dialog`}
                isOpen={confirmDialog.isOpen}
                message={confirmDialog.message}
                dialogTitle={confirmDialog.title}
                showOkButton={confirmDialog.showOkButton}
                handleYesButtonClick={() => {
                    const cb = confirmDialog.onYes;
                    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                    cb?.();
                }}
                handleNoButtonClick={() => {
                    const cb = confirmDialog.onNo;
                    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                    cb?.();
                }}
                handleOkButtonClick={() => {
                    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                }}
            />
        </div>
    );
};

export { Manufacturer };
export default Manufacturer;
