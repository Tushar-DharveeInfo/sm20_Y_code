import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Key } from 'rc-tree/lib/interface';
import {
    deleteMfgEQType as deleteMfgEQTypeSp,
    extractEqType,
    getMfgEQTypes,
    setMfgEQType as setMfgEQTypeSp,
} from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { RmsEnums } from '../../../constants/Feature';
import type { ISelectedNodeInfo, ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import type { IFeatureTree } from '../../../shared/allinterface/tree/ITreeForHierarchicalDataContainer';
import { FnSearchKeywordInLocalTree } from '../../../shared/allcommon/tree/FnSearchKeywordInLocalTree';
import { FnSearchByKeyValueInTree } from '../../../shared/allcommon/tree/FnSearchByKeyValueInTree';
import { FnHideShowSaveIconForForm } from '../../../shared/allcommon/basic/FnHideShowSaveIconForForm';
import { Label } from '../../../shared/basic/label/Label';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { useRmsContext } from '../../../shared/context/hooks/RmsHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { logActivityWithActor } from '../../../shared/allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../shared/allcommon/basic/ActivityLogMessages';
import { SearchControl } from '../../../shared/searchfilter/searchcontrol/SearchControl';
import { SettingsLibForm } from '../../../shared/settingsform/settingslibform/SettingsLibForm';
import { TreeForHierarchicalDataContainer } from '../../../shared/tree/treeforhierarchicaldatacontainer/TreeForHierarchicalDataContainer';
import { TreeNodeIcon } from '../../../shared/tree/treenodeicon/TreeNodeIcon';
import { DisplayControlEnums } from '../../../shared/alldefaultprops/basic/DefaultPropsFormContainer';
import { createMfgControl } from '../manufacturer/ManufacturerControls';
import { normalizeMfgKey } from '../manufacturer/useManufacturer';
import '../manufacturer/Manufacturer.css';

interface IMfgEqTypeProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
}

const ROOT_KEY = 'rms-mfgeqtype-root';
const expandedKeys: Key[] = [ROOT_KEY];
const featureTreeProps: IFeatureTree = {
    hideKebabMenu: true,
    hideCopyIcon: true,
    allowIcon: true,
    instanceName: 'nz-mfgeqtype-tree',
};

const ZTYPE_OPTIONS: Array<{ value: string; label: string }> = [
    '',
    'Accessory',
    'Device',
    'Chassis',
    'zAccessory',
    'zModule',
    'zLogical',
    'PDU',
].map((z) => ({ value: z, label: z }));

interface IMfgEqTypeMeta {
    description: string;
    zType: string;
}

type FormMode = 'add' | 'edit';

const MfgEqType = (props: IMfgEqTypeProps) => {
    const {
        uniqueName = 'feature-rms-mfgeqtype',
        featureId = RmsEnums.MfgEqType,
        headerText = 'MfgEqType',
    } = props;

    const rmsContext = useRmsContext();
    const statusBarContext = useStatusBarContext();
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();

    const logMfgEqTypeActivity = useCallback((action: 'added' | 'updated' | 'deleted', eqtype: string) => {
        logActivityWithActor({
            authSession: mainAppContext?.authSession,
            businesses: smDataContext?.datasets?.businesses,
            prospects: smDataContext?.datasets?.prospects,
            contacts: smDataContext?.datasets?.contacts,
            buildMessage: (actor) => ActivityLogMessages.rms.mfgEqTypeAction({ actor, action, eqtype }),
            createActivityLog: mainAppContext?.createActivityLog,
            updateDataset: smDataContext?.updateDataset,
            currentActivities: smDataContext?.datasets?.activities,
        });
    }, [
        mainAppContext?.authSession,
        mainAppContext?.createActivityLog,
        smDataContext?.datasets?.activities,
        smDataContext?.datasets?.businesses,
        smDataContext?.datasets?.contacts,
        smDataContext?.datasets?.prospects,
        smDataContext?.updateDataset,
    ]);

    // List of eqtypes loaded from RMS_spGetMfgEQTypes
    const [eqtypesList, setEqtypesList] = useState<string[]>([]);
    const [eqtypeMetaMap, setEqtypeMetaMap] = useState<Record<string, IMfgEqTypeMeta>>({});
    const [isLoading, setIsLoading] = useState<boolean>(true);

    const [formMode, setFormMode] = useState<FormMode>('add');
    const [selectedMfgEqtype, setSelectedMfgEqtype] = useState<string>('');
    const [enteredValue, setEnteredValue] = useState<string>('');
    const enteredValueRef = useRef<string>('');
    const [enteredDescription, setEnteredDescription] = useState<string>('');
    const enteredDescriptionRef = useRef<string>('');
    const [enteredZType, setEnteredZType] = useState<string>('');
    const enteredZTypeRef = useRef<string>('');
    const [formSessionId, setFormSessionId] = useState<string>('init');

    const [searchText, setSearchText] = useState('');
    const [searchHistory, setSearchHistory] = useState<string[]>([]);

    // Confirmation / Information dialog state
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
    }, []);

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

    // Save helper: updates state and localStorage
    const saveEqtypesList = useCallback((list: string[]) => {
        setEqtypesList(list);

        if (rmsContext?.setMfgEqType) {
            rmsContext.setMfgEqType(list.map((name) => ({ eqtype: name })));
        }
    }, [rmsContext]);

    // Load MfgEqTypes via RMS_spGetMfgEQTypes on mount
    useEffect(() => {
        let isActive = true;
        setIsLoading(true);
        statusBarContext?.setIsLoading?.(true);
        statusBarContext?.setLoadingLabel?.('Loading...');
        void getMfgEQTypes('', '')
            .then((rows) => {
                if (!isActive) return;
                const names = new Map<string, string>();
                const meta: Record<string, IMfgEqTypeMeta> = {};
                for (const row of rows) {
                    const value = extractEqType(row).trim();
                    if (!value) continue;
                    const norm = normalizeMfgKey(value);
                    if (!names.has(norm)) {
                        names.set(norm, value);
                    }
                    const desc = String(row.Description ?? row.description ?? '').trim();
                    const zVal = String(row.zType ?? row.ZType ?? row.ztype ?? '').trim();
                    meta[norm] = { description: desc || value, zType: zVal.toUpperCase() === 'NULL' ? '' : zVal };
                }
                const sorted = [...names.values()].sort((a, b) => a.localeCompare(b));
                setEqtypesList(sorted);
                setEqtypeMetaMap(meta);
                if (rmsContext?.setMfgEqType) {
                    rmsContext.setMfgEqType(sorted.map((name) => ({ eqtype: name })));
                }
            })
            .catch((err) => {
                console.error('MfgEqType: RMS_spGetMfgEQTypes failed:', err);
            })
            .finally(() => {
                if (isActive) {
                    setIsLoading(false);
                }
                statusBarContext?.setIsLoading?.(false);
                statusBarContext?.setLoadingLabel?.(undefined);
            });
        return () => {
            isActive = false;
        };
    }, []);

    const eqtypeIcon = useMemo(() => TreeNodeIcon({ NodeType: 'MfgEqtype' } as ITreeNode, featureTreeProps.instanceName ?? ''), []);

    // Tree data built dynamically from eqtypesList
    const treeData = useMemo<ITreeNode[]>(() => {
        const query = searchText.trim().toLowerCase();
        const children: ITreeNode[] = eqtypesList
            .filter((name) => !query || name.toLowerCase().includes(query))
            .map((name) => ({
                key: `mfgeqtype__${encodeURIComponent(name)}`,
                NodeEntityname: 'MfgEqtype',
                NodeEntID: name,
                stepNo: 1,
                parentEntID: ROOT_KEY,
                Description: name,
                title: name,
                children: [],
                treetype: 'MfgEqtype',
                Name: name,
                TableLabel: name,
                Type: 'MfgEqtype',
                NodeType: 'MfgEqtype',
                icon: eqtypeIcon,
                HasChildren: 0,
                isLeaf: true,
                eqtype: name,
                MfgEqType: name,
            }));

        const rootLabel = headerText.replace(/^\[[^\]]+\]\s*/, '').trim() || 'MfgEqtype';
        return [{
            key: ROOT_KEY,
            NodeEntityname: 'Root',
            NodeEntID: ROOT_KEY,
            stepNo: 0,
            parentEntID: null,
            Description: rootLabel,
            title: rootLabel,
            children,
            treetype: 'Root',
            Name: `${rootLabel} (${children.length})`,
            TableLabel: `${rootLabel} (${children.length})`,
            Type: 'Root',
            NodeType: 'Root',
            icon: null,
            HasChildren: children.length,
            isLeaf: children.length === 0,
        }];
    }, [eqtypesList, eqtypeIcon, headerText, searchText]);

    // Active selection
    const selectedKey = useMemo(() => {
        if (formMode === 'edit' && selectedMfgEqtype) {
            return `mfgeqtype__${encodeURIComponent(selectedMfgEqtype)}`;
        }
        return ROOT_KEY;
    }, [formMode, selectedMfgEqtype]);

    const selectedNode = useMemo(() => {
        if (selectedKey === ROOT_KEY) return treeData[0];
        return treeData[0].children.find((node) => node.eqtype === selectedMfgEqtype) ?? treeData[0];
    }, [selectedKey, selectedMfgEqtype, treeData]);

    const defaultSelectedKeys = useMemo(() => [selectedKey], [selectedKey]);
    const defaultSelectedNodeInfo = useMemo<ISelectedNodeInfo>(() => ({
        event: 'select',
        selected: true,
        node: selectedNode,
        selectedNodes: [selectedNode],
    }), [selectedNode]);

    // Form controls: MfgEqType, Description, and zType dropdown
    const selectedMeta = useMemo<IMfgEqTypeMeta>(() => {
        if (formMode === 'add' || !selectedMfgEqtype) {
            return { description: '', zType: '' };
        }
        return eqtypeMetaMap[normalizeMfgKey(selectedMfgEqtype)] ?? { description: selectedMfgEqtype, zType: '' };
    }, [eqtypeMetaMap, formMode, selectedMfgEqtype]);

    const activeControls = useMemo(() => {
        const val = formMode === 'add' ? '' : selectedMfgEqtype;
        const descVal = formMode === 'add' ? '' : selectedMeta.description;
        const zVal = formMode === 'add' ? '' : selectedMeta.zType;
        return [
            createMfgControl('MfgEqType', 'MfgEqType', DisplayControlEnums.EditTextControl, 1, {
                IsRequired: 1,
                Value: val,
                DefaultAPValue: val,
                GroupName: 'MfgEqType',
                GroupNameDesc: 'MfgEqType',
                DisplayGroupControl: 'MfgEqType',
                EntityName: 'MfgEqType',
            }),
            createMfgControl('Description', 'Description', DisplayControlEnums.EditTextControl, 2, {
                IsRequired: 0,
                Value: descVal,
                DefaultAPValue: descVal,
                GroupName: 'MfgEqType',
                GroupNameDesc: 'MfgEqType',
                DisplayGroupControl: 'MfgEqType',
                EntityName: 'MfgEqType',
            }),
            createMfgControl('zType', 'zType', DisplayControlEnums.EditComboControl, 3, {
                IsRequired: 0,
                allowCustom: false,
                Options: ZTYPE_OPTIONS,
                Value: zVal,
                DefaultAPValue: zVal,
                GroupName: 'MfgEqType',
                GroupNameDesc: 'MfgEqType',
                DisplayGroupControl: 'MfgEqType',
                EntityName: 'MfgEqType',
            }),
        ];
    }, [formMode, selectedMeta, selectedMfgEqtype]);

    const activeProfileString = useMemo(() => JSON.stringify([{
        MfgEqType: formMode === 'add' ? '' : selectedMfgEqtype,
        Description: formMode === 'add' ? '' : selectedMeta.description,
        zType: formMode === 'add' ? '' : selectedMeta.zType,
    }]), [formMode, selectedMeta, selectedMfgEqtype]);

    // Determine save button visibility
    const isSaveButtonVisible = useMemo(() => {
        const trimmed = enteredValue.trim();
        if (!trimmed) return false;
        if (formMode === 'add') {
            return true;
        }
        return (
            trimmed.toLowerCase() !== selectedMfgEqtype.trim().toLowerCase() ||
            enteredDescription.trim() !== selectedMeta.description.trim() ||
            enteredZType.trim() !== selectedMeta.zType.trim()
        );
    }, [enteredDescription, enteredValue, enteredZType, formMode, selectedMeta.description, selectedMeta.zType, selectedMfgEqtype]);

    // Synchronize save icon in header
    useEffect(() => {
        FnHideShowSaveIconForForm(isSaveButtonVisible ? 'show' : 'hide');
    }, [isSaveButtonVisible, formSessionId]);

    // Add button handler
    const handleAddClick = useCallback(() => {
        setSelectedMfgEqtype('');
        setFormMode('add');
        setEnteredValue('');
        enteredValueRef.current = '';
        setEnteredDescription('');
        enteredDescriptionRef.current = '';
        setEnteredZType('');
        enteredZTypeRef.current = '';
        setFormSessionId(`add-${Date.now()}`);
        FnHideShowSaveIconForForm('hide');
    }, []);

    // Delete button handler using RMS_spDeleteMfgEQType
    const handleDeleteClick = useCallback(() => {
        if (!selectedMfgEqtype || formMode === 'add') {
            return;
        }
        showConfirmDeleteDialog(
            `Are you sure you want to delete MfgEqType '${selectedMfgEqtype}'?`,
            () => {
                const target = selectedMfgEqtype;
                statusBarContext?.setIsLoading?.(true);
                statusBarContext?.setLoadingLabel?.('Deleting...');
                void deleteMfgEQTypeSp(target)
                    .then((res) => {
                        if (!res.success) {
                            showMessageDialog(res.errorMsg || `Failed to delete MfgEqType "${target}".`);
                            return;
                        }
                        logMfgEqTypeActivity('deleted', target);
                        const updatedList = eqtypesList.filter(
                            (item) => item.trim().toLowerCase() !== target.toLowerCase()
                        );
                        saveEqtypesList(updatedList);
                        setEqtypeMetaMap((prev) => {
                            const next = { ...prev };
                            delete next[normalizeMfgKey(target)];
                            return next;
                        });

                        setSelectedMfgEqtype('');
                        setFormMode('add');
                        setEnteredValue('');
                        enteredValueRef.current = '';
                        setEnteredDescription('');
                        enteredDescriptionRef.current = '';
                        setEnteredZType('NULL');
                        enteredZTypeRef.current = 'NULL';
                        setFormSessionId(`root-${Date.now()}`);
                        FnHideShowSaveIconForForm('hide');
                        showMessageDialog(`MfgEqType "${target}" deleted successfully.`);
                    })
                    .catch((err) => {
                        showMessageDialog(err instanceof Error ? err.message : 'Delete operation failed.');
                    })
                    .finally(() => {
                        statusBarContext?.setIsLoading?.(false);
                        statusBarContext?.setLoadingLabel?.(undefined);
                    });
            }
        );
    }, [eqtypesList, formMode, logMfgEqTypeActivity, saveEqtypesList, selectedMfgEqtype, showConfirmDeleteDialog, showMessageDialog, statusBarContext]);

    // Tree action panel handler: Add and Delete buttons below tree
    const handleTreeAIClick = useCallback((_e: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>, actionCode?: string) => {
        if (actionCode === 'add') {
            handleAddClick();
        } else if (actionCode === 'delete') {
            handleDeleteClick();
        }
    }, [handleAddClick, handleDeleteClick]);

    // Node select handler:
    // Requirement 2: selecting MfgEqtype child shows edit textbox with edit MfgEqtype
    // Requirement 3: selecting Root node shows Add form with edit textbox to create new MfgEqtype
    const handleNodeSelect = useCallback((_keys: Key[], info: ISelectedNodeInfo) => {
        const node = info.node;
        if (!node) return;

        const isRoot = node.NodeType === 'Root' || node.key === ROOT_KEY;
        if (isRoot) {
            handleAddClick();
            return;
        }

        const val = String(node.eqtype ?? node.NodeEntID ?? node.Name ?? '').trim();
        const meta = eqtypeMetaMap[normalizeMfgKey(val)] ?? { description: val, zType: '' };
        setSelectedMfgEqtype(val);
        setFormMode('edit');
        setEnteredValue(val);
        enteredValueRef.current = val;
        setEnteredDescription(meta.description);
        enteredDescriptionRef.current = meta.description;
        setEnteredZType(meta.zType);
        enteredZTypeRef.current = meta.zType;
        setFormSessionId(`node-${val}-${Date.now()}`);
        FnHideShowSaveIconForForm('hide');
    }, [eqtypeMetaMap, handleAddClick]);

    // Search handler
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
        handleNodeSelect([match.foundNode.key], { event: 'select', selected: true, node: match.foundNode, selectedNodes: [match.foundNode] });
        setSearchHistory(result?.foundNode ? [...searchHistory, String(match.foundNode.key)] : [String(match.foundNode.key)]);
    }, [handleNodeSelect, searchHistory, searchText, treeData]);

    // Form value changes
    const extractComboOrStr = (raw: unknown): string => {
        if (typeof raw === 'string') return raw;
        if (raw && typeof raw === 'object' && 'value' in (raw as Record<string, unknown>)) {
            return String((raw as Record<string, unknown>).value ?? '');
        }
        return String(raw ?? '');
    };

    const handleFormValueChangeExternal = useCallback((values: Record<string, unknown>) => {
        if ('MfgEqType' in values || 'mfgeqtype' in values) {
            const val = extractComboOrStr(values['MfgEqType'] ?? values['mfgeqtype']);
            setEnteredValue(val);
            enteredValueRef.current = val;
        }
        if ('Description' in values || 'description' in values) {
            const desc = extractComboOrStr(values['Description'] ?? values['description']);
            setEnteredDescription(desc);
            enteredDescriptionRef.current = desc;
        }
        if ('zType' in values || 'ztype' in values) {
            const z = extractComboOrStr(values['zType'] ?? values['ztype']);
            setEnteredZType(z);
            enteredZTypeRef.current = z;
        }
    }, []);

    const handleFormValueChange = useCallback((value: unknown, name?: string) => {
        const lower = (name ?? '').toLowerCase();
        const val = extractComboOrStr(value);
        if (!lower || lower === 'mfgeqtype') {
            setEnteredValue(val);
            enteredValueRef.current = val;
        } else if (lower === 'description') {
            setEnteredDescription(val);
            enteredDescriptionRef.current = val;
        } else if (lower === 'ztype') {
            setEnteredZType(val);
            enteredZTypeRef.current = val;
        }
    }, []);

    const handleFormInput = useCallback((e: React.FormEvent<HTMLDivElement>) => {
        const target = e.target as HTMLInputElement;
        if (!target) return;
        const name = (target.name || target.id || '').toLowerCase();
        const val = target.value;
        if (name.includes('description')) {
            setEnteredDescription(val);
            enteredDescriptionRef.current = val;
        } else if (name.includes('ztype')) {
            setEnteredZType(val);
            enteredZTypeRef.current = val;
        } else if (name.includes('mfgeqtype') || target.tagName === 'INPUT') {
            setEnteredValue(val);
            enteredValueRef.current = val;
        }
    }, []);

    // Save form handler: Add new or Edit existing via RMS_spSetMfgEQType
    const handleSaveForm = useCallback(async (profileDataJson?: string) => {
        try {
            let val = enteredValueRef.current.trim();
            let desc = enteredDescriptionRef.current.trim();
            let zType = enteredZTypeRef.current.trim();

            if (profileDataJson) {
                try {
                    const parsed = JSON.parse(profileDataJson);
                    const row = Array.isArray(parsed) ? parsed[0] : parsed;
                    if (!val) val = String(row?.MfgEqType || row?.mfgeqtype || '').trim();
                    if (!desc) desc = String(row?.Description || row?.description || '').trim();
                    if (!zType) zType = String(row?.zType || row?.ztype || '').trim();
                } catch {
                    // Ignore
                }
            }

            if (!val) {
                showMessageDialog('Enter an MfgEqType name.');
                return;
            }

            const effectiveDesc = desc || val;
            const effectiveZType = !zType || zType.toUpperCase() === 'NULL' ? null : zType;

            if (formMode === 'add') {
                const exists = eqtypesList.some(
                    (item) => item.trim().toLowerCase() === val.toLowerCase()
                );
                if (exists) {
                    showMessageDialog(`MfgEqType "${val}" already exists.`);
                    return;
                }

                statusBarContext?.setIsLoading?.(true);
                statusBarContext?.setLoadingLabel?.('Saving...');
                try {
                    const res = await setMfgEQTypeSp({
                        Name: val,
                        Description: effectiveDesc,
                        zType: effectiveZType,
                    });
                    if (!res.success) {
                        showMessageDialog(res.errorMsg || `Failed to save MfgEqType "${val}".`);
                        return;
                    }
                } finally {
                    statusBarContext?.setIsLoading?.(false);
                    statusBarContext?.setLoadingLabel?.(undefined);
                }

                const updatedList = [...eqtypesList, val].sort((a, b) => a.localeCompare(b));
                saveEqtypesList(updatedList);
                logMfgEqTypeActivity('added', val);
                setEqtypeMetaMap((prev) => ({
                    ...prev,
                    [normalizeMfgKey(val)]: { description: effectiveDesc, zType: effectiveZType ?? '' },
                }));

                setSelectedMfgEqtype(val);
                setFormMode('edit');
                setEnteredValue(val);
                enteredValueRef.current = val;
                setEnteredDescription(effectiveDesc);
                enteredDescriptionRef.current = effectiveDesc;
                setEnteredZType(effectiveZType ?? '');
                enteredZTypeRef.current = effectiveZType ?? '';
                setFormSessionId(`node-${val}-${Date.now()}`);
                FnHideShowSaveIconForForm('hide');
                showMessageDialog(`MfgEqType "${val}" created successfully.`);
            } else if (formMode === 'edit') {
                const exists = eqtypesList.some(
                    (item) =>
                        item.trim().toLowerCase() !== selectedMfgEqtype.toLowerCase() &&
                        item.trim().toLowerCase() === val.toLowerCase()
                );
                if (exists) {
                    showMessageDialog(`MfgEqType "${val}" already exists.`);
                    return;
                }

                statusBarContext?.setIsLoading?.(true);
                statusBarContext?.setLoadingLabel?.('Saving...');
                try {
                    const res = await setMfgEQTypeSp({
                        Name: val,
                        Description: effectiveDesc,
                        zType: effectiveZType,
                    });
                    if (!res.success) {
                        showMessageDialog(res.errorMsg || `Failed to update MfgEqType "${val}".`);
                        return;
                    }
                } finally {
                    statusBarContext?.setIsLoading?.(false);
                    statusBarContext?.setLoadingLabel?.(undefined);
                }

                const oldVal = selectedMfgEqtype;
                const updatedList = eqtypesList.map((item) =>
                    item.trim().toLowerCase() === oldVal.toLowerCase() ? val : item
                ).sort((a, b) => a.localeCompare(b));
                saveEqtypesList(updatedList);
                logMfgEqTypeActivity('updated', val);
                setEqtypeMetaMap((prev) => {
                    const next = { ...prev };
                    if (normalizeMfgKey(oldVal) !== normalizeMfgKey(val)) {
                        delete next[normalizeMfgKey(oldVal)];
                    }
                    next[normalizeMfgKey(val)] = { description: effectiveDesc, zType: effectiveZType ?? '' };
                    return next;
                });

                setSelectedMfgEqtype(val);
                setEnteredValue(val);
                enteredValueRef.current = val;
                setEnteredDescription(effectiveDesc);
                enteredDescriptionRef.current = effectiveDesc;
                setEnteredZType(effectiveZType ?? '');
                enteredZTypeRef.current = effectiveZType ?? '';
                setFormSessionId(`node-${val}-${Date.now()}`);
                FnHideShowSaveIconForForm('hide');
                showMessageDialog(`MfgEqType "${val}" updated successfully.`);
            }
        } catch (err) {
            console.error('Error saving MfgEqType:', err);
            showMessageDialog(err instanceof Error ? err.message : 'Save operation failed.');
        }
    }, [eqtypesList, formMode, saveEqtypesList, selectedMfgEqtype, showMessageDialog, statusBarContext]);

    const activeFormHeader = useMemo(() => {
        if (formMode === 'add') {
            return 'Add MfgEqType';
        }
        return selectedMfgEqtype ? `Edit (${selectedMfgEqtype})` : 'Edit MfgEqType';
    }, [formMode, selectedMfgEqtype]);

    const selectedHeaderLabel = useMemo(() => {
        if (formMode === 'add') {
            return headerText;
        }
        return selectedMfgEqtype || headerText;
    }, [formMode, headerText, selectedMfgEqtype]);

    return (
        <div className="nz-mfg-feature" key={uniqueName}>
            <Splitter className="nz-w-100 nz-h-100 nz-mfg-splitter" tabIndex={-1}>
                <SplitterPanel tabIndex={-1} size={28} minSize={15} className="nz-d-flex-column nz-mfg-tree-pane">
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
                            searchValueChange={(value) => { setSearchText(value); setSearchHistory([]); }}
                            handleLensMouse={handleKeywordSearch}
                            filterDirty={false}
                            handleFilterMouse={() => undefined}
                        />
                    </div>
                    <div
                        className={`nz-mfg-tree-body${isLoading && eqtypesList.length === 0 ? ' nz-mfg-tree-body-loading' : ''}`}
                        style={isLoading && eqtypesList.length === 0 ? undefined : { display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
                    >
                        {isLoading && eqtypesList.length === 0 && (
                            <Label uniqueName={`${uniqueName}-loading`} label="Loading..." />
                        )}
                        {!isLoading && treeData[0].children.length === 0 && (
                            <div className="nz-no-data-found nz-wh-100 nz-d-flex-hv-left">
                                <Label uniqueName={`${uniqueName}-empty`} label="No MfgEqTypes found" />
                            </div>
                        )}
                        {!(isLoading && eqtypesList.length === 0) && (
                            <TreeForHierarchicalDataContainer
                                uniqueName={`${uniqueName}-tree`}
                                featureId={featureId}
                                apiData={treeData}
                                allowGenerateTreeData={false}
                                featureTreeProps={featureTreeProps}
                                defaultExpandedKeys={expandedKeys}
                                defaultSelectedKeys={defaultSelectedKeys}
                                defaultSelectedNodeInfo={defaultSelectedNodeInfo}
                                autoFocus={false}
                                allowAdd={true}
                                allowVirtual={true}
                                allowDelete={true}
                                disableAdd={false}
                                disableDelete={!selectedMfgEqtype || formMode === 'add'}
                                handleAIClick={handleTreeAIClick}
                                handleNodeSelect={handleNodeSelect}
                            />
                        )}
                    </div>
                </SplitterPanel>
                <SplitterPanel tabIndex={-1} size={72} minSize={25} className="nz-d-flex-column nz-mfg-detail-pane">

                    <div className="nz-mfg-detail-body">
                        <div
                            className="nz-mfg-detail-form-container"
                            onInput={handleFormInput}
                        >
                            <SettingsLibForm
                                key={`form-${formMode}-${selectedMfgEqtype}-${formSessionId}`}
                                uniqueName={`${uniqueName}-active-form`}
                                featureId={featureId}
                                id={formMode === 'add' ? '' : selectedMfgEqtype}
                                headerText={activeFormHeader}
                                controls={activeControls}
                                profileString={activeProfileString}
                                allowShowHeader={true}
                                allowShowSectionHeader={true}
                                isDisableForm={false}
                                isAddressFormRequired={false}
                                isAutoSave={false}
                                isFormValueChangedExternal={isSaveButtonVisible}
                                handleSaveForm={handleSaveForm}
                                handleValueChange={handleFormValueChange}
                                handleValueChangeExternal={handleFormValueChangeExternal}
                            />
                        </div>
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

export { MfgEqType };
export default MfgEqType;
