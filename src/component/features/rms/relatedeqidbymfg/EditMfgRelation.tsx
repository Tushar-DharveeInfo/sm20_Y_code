import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from '@mui/material';
import { RadioButtonGroupControl } from '@n20a/libform';
import { Splitter, SplitterPanel } from 'primereact/splitter';
import { Label } from '../../../shared/basic/label/Label';
import { CheckedListPanel } from '../../../shared/basic/checkedlistpanel/CheckedListPanel';
import { SearchControl } from '../../../shared/searchfilter/searchcontrol/SearchControl';
import type { IListItem } from '../../../shared/allinterface/basic/ICheckedListPanel';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { logActivityWithActor } from '../../../shared/allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../shared/allcommon/basic/ActivityLogMessages';
import {
    deleteMfgRelation,
    extractMfgAcronym,
    extractMfgName,
    getAllMfg,
    getMfgRelations,
    setMfgRelation,
    type RmsRecord,
} from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import './EditMfgRelation.css';

interface IEditMfgRelationProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
}

interface IMfgItem {
    acronym: string;
    mfgname: string;
    display: string;
}

const RELATION_TYPES = [
    { value: '0', label: 'Acquired' },
    { value: '1', label: 'Extended' },
] as const;

function pickField(row: RmsRecord, keys: string[]): string {
    for (const key of keys) {
        const val = row[key];
        if (typeof val === 'string' && val.trim().length > 0) return val.trim();
        if (typeof val === 'number') return String(val);
    }
    return '';
}

const EditMfgRelation: React.FC<IEditMfgRelationProps> = ({
    uniqueName = 'feature-rms-relate',
    headerText = 'Relate Manufacturers',
}) => {
    const statusBarContext = useStatusBarContext();
    const statusBarRef = useRef(statusBarContext);
    statusBarRef.current = statusBarContext;
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();
    const mainAppContextRef = useRef(mainAppContext);
    const smDataContextRef = useRef(smDataContext);
    mainAppContextRef.current = mainAppContext;
    smDataContextRef.current = smDataContext;

    const logMfgRelationActivity = useCallback((action: 'added' | 'deleted', relation: string, acronym: string) => {
        logActivityWithActor({
            authSession: mainAppContextRef.current?.authSession,
            businesses: smDataContextRef.current?.datasets?.businesses,
            prospects: smDataContextRef.current?.datasets?.prospects,
            contacts: smDataContextRef.current?.datasets?.contacts,
            buildMessage: (actor) => ActivityLogMessages.rms.mfgRelationAction({ actor, action, relation, acronym }),
            createActivityLog: mainAppContextRef.current?.createActivityLog,
            updateDataset: smDataContextRef.current?.updateDataset,
            currentActivities: smDataContextRef.current?.datasets?.activities,
        });
    }, []);

    const [mfgList, setMfgList] = useState<IMfgItem[]>([]);
    const [selectedMfg, setSelectedMfg] = useState<IMfgItem | null>(null);
    const [relationMap, setRelationMap] = useState<Record<string, string>>({});
    const [pane1Filter, setPane1Filter] = useState<string>('');
    const [pane2Filter, setPane2Filter] = useState<string>('');
    const [isLoadingMfg, setIsLoadingMfg] = useState<boolean>(false);
    const [isLoadingRelations, setIsLoadingRelations] = useState<boolean>(false);

    const [relationModal, setRelationModal] = useState<{
        isOpen: boolean;
        targetMfg: IMfgItem | null;
        relationType: string;
    }>({
        isOpen: false,
        targetMfg: null,
        relationType: RELATION_TYPES[0].value,
    });

    const [errorDialog, setErrorDialog] = useState<{
        isOpen: boolean;
        message: string;
    }>({
        isOpen: false,
        message: '',
    });

    useEffect(() => {
        let isActive = true;
        setIsLoadingMfg(true);
        statusBarRef.current?.setIsLoading?.(true);
        statusBarRef.current?.setLoadingLabel?.('Loading manufacturers...');

        void getAllMfg()
            .then((rows) => {
                if (!isActive) return;
                const seen = new Set<string>();
                const items: IMfgItem[] = [];
                for (const row of rows) {
                    const acronym = extractMfgAcronym(row).trim();
                    const mfgname = extractMfgName(row).trim();
                    if (!acronym && !mfgname) continue;
                    const key = (acronym || mfgname).toUpperCase();
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const display = acronym && mfgname ? `${acronym} - ${mfgname}` : acronym || mfgname;
                    items.push({
                        acronym: acronym || mfgname,
                        mfgname: mfgname || acronym,
                        display,
                    });
                }
                items.sort((a, b) =>
                    a.display.localeCompare(b.display, undefined, { sensitivity: 'base' })
                );
                setMfgList(items);
                if (items.length > 0) {
                    setSelectedMfg((prev) => prev ?? items[0]);
                }
            })
            .catch((err) => {
                console.error('EditMfgRelation: getAllMfg failed:', err);
                if (isActive) {
                    setErrorDialog({ isOpen: true, message: 'Failed to load manufacturers.' });
                }
            })
            .finally(() => {
                if (isActive) {
                    setIsLoadingMfg(false);
                    statusBarRef.current?.setIsLoading?.(false);
                    statusBarRef.current?.setLoadingLabel?.(undefined);
                }
            });

        return () => {
            isActive = false;
        };
    }, []);

    const loadRelations = useCallback(async (mfgAcronym: string) => {
        const clean = mfgAcronym.trim();
        if (!clean) {
            setRelationMap({});
            return;
        }
        setIsLoadingRelations(true);
        statusBarRef.current?.setIsLoading?.(true);
        statusBarRef.current?.setLoadingLabel?.('Loading manufacturer relations...');
        try {
            const rows = await getMfgRelations(clean);
            const nextMap: Record<string, string> = {};
            for (const row of rows) {
                const linked = pickField(row, ['LinkToMfg', 'linkToMfg', 'RelatedMfg', 'MfgAcronym', 'Acronym']);
                if (!linked) continue;
                const relType = pickField(row, ['MfgRelationType', 'mfgRelationType', 'RelationType', 'relationType']);
                nextMap[linked.toUpperCase()] = relType;
            }
            setRelationMap(nextMap);
        } catch (err) {
            console.error(`EditMfgRelation: getMfgRelations failed for ${clean}:`, err);
            setRelationMap({});
        } finally {
            setIsLoadingRelations(false);
            statusBarRef.current?.setIsLoading?.(false);
            statusBarRef.current?.setLoadingLabel?.(undefined);
        }
    }, []);

    useEffect(() => {
        if (!selectedMfg) {
            setRelationMap({});
            return;
        }
        void loadRelations(selectedMfg.acronym);
    }, [selectedMfg, loadRelations]);

    const filteredPane1List = useMemo(() => {
        const q = pane1Filter.trim().toLowerCase();
        if (!q) return mfgList;
        return mfgList.filter((item) => item.display.toLowerCase().includes(q));
    }, [mfgList, pane1Filter]);

    const pane2Items = useMemo(() => {
        if (!selectedMfg) return { checked: [] as IMfgItem[], unchecked: [] as IMfgItem[] };
        const selectedKey = selectedMfg.acronym.toUpperCase();
        const q = pane2Filter.trim().toLowerCase();

        const checked: IMfgItem[] = [];
        const unchecked: IMfgItem[] = [];

        for (const item of mfgList) {
            const itemAcrKey = item.acronym.toUpperCase();
            const itemNameKey = item.mfgname.toUpperCase();
            if (itemAcrKey === selectedKey) continue;
            if (q && !item.display.toLowerCase().includes(q)) continue;

            const hasRelation =
                Object.prototype.hasOwnProperty.call(relationMap, itemAcrKey) ||
                Object.prototype.hasOwnProperty.call(relationMap, itemNameKey);
            if (hasRelation) {
                checked.push(item);
            } else {
                unchecked.push(item);
            }
        }
        checked.sort((a, b) =>
            a.display.localeCompare(b.display, undefined, { sensitivity: 'base' })
        );
        unchecked.sort((a, b) =>
            a.display.localeCompare(b.display, undefined, { sensitivity: 'base' })
        );
        return { checked, unchecked };
    }, [mfgList, selectedMfg, relationMap, pane2Filter]);

    const handleToggleRelation = async (target: IMfgItem, isCurrentlyChecked: boolean) => {
        if (!selectedMfg) return;

        if (!isCurrentlyChecked) {
            setRelationModal({
                isOpen: true,
                targetMfg: target,
                relationType: RELATION_TYPES[0].value,
            });
            return;
        }

        statusBarRef.current?.setIsLoading?.(true);
        statusBarRef.current?.setLoadingLabel?.('Removing manufacturer relation...');
        try {
            const res = await deleteMfgRelation(selectedMfg.acronym, target.acronym);
            if (!res.success) {
                setErrorDialog({
                    isOpen: true,
                    message: res.errorMsg || 'Failed to delete manufacturer relation.',
                });
                return;
            }
            logMfgRelationActivity('deleted', target.acronym, selectedMfg.acronym);
            await loadRelations(selectedMfg.acronym);
        } catch (err) {
            console.error('EditMfgRelation: deleteMfgRelation failed:', err);
            setErrorDialog({
                isOpen: true,
                message: 'Failed to delete manufacturer relation.',
            });
        } finally {
            statusBarRef.current?.setIsLoading?.(false);
            statusBarRef.current?.setLoadingLabel?.(undefined);
        }
    };

    const handleConfirmAddRelation = async () => {
        if (!selectedMfg || !relationModal.targetMfg) return;
        const target = relationModal.targetMfg;
        const relType = relationModal.relationType || RELATION_TYPES[0].value;

        setRelationModal((prev) => ({ ...prev, isOpen: false }));
        statusBarRef.current?.setIsLoading?.(true);
        statusBarRef.current?.setLoadingLabel?.('Saving manufacturer relation...');
        try {
            const res = await setMfgRelation({
                MfgAcronym: selectedMfg.acronym,
                LinkToMfg: target.acronym,
                MfgRelationType: relType,
                Remarks: '',
            });
            if (!res.success) {
                setErrorDialog({
                    isOpen: true,
                    message: res.errorMsg || 'Failed to save manufacturer relation.',
                });
                return;
            }
            logMfgRelationActivity('added', target.acronym, selectedMfg.acronym);
            await loadRelations(selectedMfg.acronym);
        } catch (err) {
            console.error('EditMfgRelation: setMfgRelation failed:', err);
            setErrorDialog({
                isOpen: true,
                message: 'Failed to save manufacturer relation.',
            });
        } finally {
            statusBarRef.current?.setIsLoading?.(false);
            statusBarRef.current?.setLoadingLabel?.(undefined);
        }
    };

    const mfgByAcronym = useMemo(() => {
        const map: Record<string, IMfgItem> = {};
        for (const item of mfgList) {
            map[item.acronym.toUpperCase()] = item;
        }
        return map;
    }, [mfgList]);

    const pane1ListItems: IListItem[] = useMemo(() => {
        return filteredPane1List.map((item) => ({
            id: item.acronym,
            label: item.display,
            selected: selectedMfg?.acronym.toUpperCase() === item.acronym.toUpperCase(),
        }));
    }, [filteredPane1List, selectedMfg]);

    const pane2ListItems: IListItem[] = useMemo(() => {
        const toListItem = (item: IMfgItem, isChecked: boolean): IListItem => {
            const relType =
                relationMap[item.acronym.toUpperCase()] ??
                relationMap[item.mfgname.toUpperCase()] ??
                '';
            return {
                id: item.acronym,
                label: isChecked && relType ? `${item.display} (${relType})` : item.display,
                checked: isChecked,
            };
        };
        return [
            ...pane2Items.checked.map((item) => toListItem(item, true)),
            ...pane2Items.unchecked.map((item) => toListItem(item, false)),
        ];
    }, [pane2Items, relationMap]);

    const handlePane2CustomCheck = useCallback(
        (_value: string, name: string) => {
            const target = mfgByAcronym[String(name || '').toUpperCase()];
            if (!target || !selectedMfg) return;
            const isCurrentlyChecked =
                Object.prototype.hasOwnProperty.call(relationMap, target.acronym.toUpperCase()) ||
                Object.prototype.hasOwnProperty.call(relationMap, target.mfgname.toUpperCase());
            void handleToggleRelation(target, isCurrentlyChecked);
        },
        [mfgByAcronym, selectedMfg, relationMap, handleToggleRelation]
    );

    return (
        <div key={uniqueName} className="nz-edit-mfg-relation">
            <Splitter className="nz-edit-mfg-relation-splitter" tabIndex={-1}>
                <SplitterPanel size={35} minSize={20} className="nz-edit-mfg-relation-pane">
                    <div className="nz-edit-mfg-relation-header nz-sub-header">
                        <Label uniqueName={`${uniqueName}-p1-h`} label={headerText} fontWeight="bold" />
                    </div>
                    <div className="nz-edit-mfg-relation-search">
                        <SearchControl
                            uniqueName={`${uniqueName}-pane1-search`}
                            searchInputValue={pane1Filter}
                            hideSearchControl={false}
                            hideRightMouseMenu={true}
                            isShowFilterControl={false}
                            lensDirty={pane1Filter.trim().length > 0}
                            filterDirty={false}
                            searchValueChange={setPane1Filter}
                            handleFilterMouse={() => undefined}
                            handleLensMouse={() => undefined}
                        />
                    </div>
                    <div className="nz-edit-mfg-relation-list" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
                        {isLoadingMfg && mfgList.length === 0 ? (
                            <div className="nz-edit-mfg-relation-empty">Loading manufacturers...</div>
                        ) : pane1ListItems.length === 0 ? (
                            <div className="nz-edit-mfg-relation-empty">No manufacturers found.</div>
                        ) : (
                            <CheckedListPanel
                                uniqueName={`${uniqueName}-pane1-list`}
                                listItems={pane1ListItems}
                                allowCheckbox={false}
                                allowRightIcon={false}
                                allowMulticheck={false}
                                allowCustomCheckLogic={true}
                                handleItemSelect={(item) => {
                                    const matched = mfgByAcronym[String(item.id || '').toUpperCase()];
                                    if (matched) setSelectedMfg(matched);
                                }}
                            />
                        )}
                    </div>
                </SplitterPanel>

                <SplitterPanel size={65} minSize={30} className="nz-edit-mfg-relation-pane">
                    <div className="nz-edit-mfg-relation-header nz-sub-header">
                        <Label
                            uniqueName={`${uniqueName}-p2-h`}
                            label={
                                selectedMfg
                                    ? `Related Manufacturers for ${selectedMfg.display}`
                                    : 'Related Manufacturers'
                            }
                            fontWeight="bold"
                        />
                    </div>
                    <div className="nz-edit-mfg-relation-search">
                        <SearchControl
                            uniqueName={`${uniqueName}-pane2-search`}
                            searchInputValue={pane2Filter}
                            hideSearchControl={false}
                            hideRightMouseMenu={true}
                            isShowFilterControl={false}
                            lensDirty={pane2Filter.trim().length > 0}
                            filterDirty={false}
                            searchValueChange={setPane2Filter}
                            handleFilterMouse={() => undefined}
                            handleLensMouse={() => undefined}
                        />
                    </div>
                    <div className="nz-edit-mfg-relation-list" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
                        {!selectedMfg ? (
                            <div className="nz-edit-mfg-relation-empty">
                                Select a manufacturer from the left list.
                            </div>
                        ) : isLoadingRelations ? (
                            <div className="nz-edit-mfg-relation-empty">Loading relations...</div>
                        ) : pane2ListItems.length === 0 ? (
                            <div className="nz-edit-mfg-relation-empty">No manufacturers found.</div>
                        ) : (
                            <CheckedListPanel
                                uniqueName={`${uniqueName}-pane2-list`}
                                listItems={pane2ListItems}
                                allowCheckbox={true}
                                allowRightIcon={false}
                                allowMulticheck={true}
                                allowCustomCheckLogic={true}
                                handleCustomCheck={handlePane2CustomCheck}
                            />
                        )}
                    </div>
                </SplitterPanel>
            </Splitter>

            <Dialog
                open={relationModal.isOpen}
                hideBackdrop={true}
                maxWidth="xs"
                fullWidth
                sx={{
                    zIndex: 1400,
                    '& .MuiDialog-paper': {
                        borderRadius: '8px',
                        padding: '16px',
                        backgroundColor: 'var(--bgfeaturepane1, #ffffff)',
                        color: 'var(--textprimary, #333333)',
                    },
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <span style={{ fontWeight: 600, fontSize: '14px' }}>Select Relation Type</span>
                    <button
                        type="button"
                        aria-label="Close"
                        onClick={() => setRelationModal((prev) => ({ ...prev, isOpen: false }))}
                        style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer' }}
                    >
                        ✕
                    </button>
                </div>
                <div style={{ fontSize: '13px', marginBottom: '12px' }}>
                    {selectedMfg?.display} related to {relationModal.targetMfg?.display}
                </div>
                <div style={{ marginBottom: '16px' }}>
                    <RadioButtonGroupControl
                        id="relation-type-radio"
                        name="relationType"
                        label="Relation Type"
                        value={relationModal.relationType}
                        options={RELATION_TYPES.map((type) => ({ value: type.value, label: type.label }))}
                        layout="horizontal"
                        onChange={(val) =>
                            setRelationModal((prev) => ({
                                ...prev,
                                relationType: String(val ?? RELATION_TYPES[0].value),
                            }))
                        }
                    />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                    <button
                        type="button"
                        className="nz-secondary-button"
                        onClick={() => setRelationModal((prev) => ({ ...prev, isOpen: false }))}
                        style={{ padding: '6px 14px', cursor: 'pointer' }}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="nz-primary-button"
                        onClick={() => void handleConfirmAddRelation()}
                        style={{ padding: '6px 14px', cursor: 'pointer' }}
                    >
                        Save
                    </button>
                </div>
            </Dialog>

            <YesNoFormContainer
                uniqueName={`${uniqueName}-error`}
                isOpen={errorDialog.isOpen}
                dialogTitle="Information"
                message={errorDialog.message}
                showOkButton={true}
                handleOkButtonClick={() => setErrorDialog({ isOpen: false, message: '' })}
            />
        </div>
    );
};

export { EditMfgRelation };
export default EditMfgRelation;
