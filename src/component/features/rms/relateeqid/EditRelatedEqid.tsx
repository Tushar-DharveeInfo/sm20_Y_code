import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RelatedEQIDGrid, type IEqidRelation } from '@n20a/libform';
import '@n20a/libform/style.css';
import { Close24x24, Save24x24 } from '@n20a/libicon';
import { Label } from '../../../shared/basic/label/Label';
import { ActionImage } from '../../../shared/basic/actionimage/ActionImage';
import { FnGetCssVariable } from '../../../shared/allcommon/FnGetCssVariable';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { setRelatedEQID } from '../reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import './EditRelatedEqid.css';

interface IEditRelatedEqidProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
    /** EQID whose relations are being managed; used as the default EQID for new/blank grid rows. */
    eqid?: string;
    /** Caller-supplied rows used to seed the grid (e.g. loaded via RMS_spGetRelatedEQID by the parent). */
    initialRecords?: IEqidRelation[];
    /** Controls whether the panel is rendered. Defaults to true so the component can be embedded directly. */
    isOpen?: boolean;
    /** Called when the user cancels (X) or after a successful save; discards unsaved changes. */
    onClose?: () => void;
    /** Called with the rows that were successfully saved (rows having a filled RelatedEQID). */
    onSave?: (savedRecords: IEqidRelation[]) => void;
}

const EMPTY_RECORDS: IEqidRelation[] = [];

const EditRelatedEqid: React.FC<IEditRelatedEqidProps> = ({
    uniqueName = 'feature-rms-edit-related-eqid',
    headerText = 'Manage EqidRelation',
    eqid = '',
    initialRecords = EMPTY_RECORDS,
    isOpen = true,
    onClose,
    onSave,
}) => {
    const statusBarContext = useStatusBarContext();
    const statusBarRef = useRef(statusBarContext);
    statusBarRef.current = statusBarContext;

    const [rows, setRows] = useState<IEqidRelation[]>(initialRecords);
    const initialSnapshotRef = useRef<string>(JSON.stringify(initialRecords));

    const [errorDialog, setErrorDialog] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: '',
    });

    // Reset the grid to the caller-supplied rows whenever the popup is (re)opened.
    useEffect(() => {
        if (isOpen) {
            setRows(initialRecords);
            initialSnapshotRef.current = JSON.stringify(initialRecords);
        }
    }, [isOpen, initialRecords]);

    const isDirty = useMemo(() => JSON.stringify(rows) !== initialSnapshotRef.current, [rows]);

    const handleGridChange = useCallback((value: IEqidRelation[]) => {
        setRows(value);
    }, []);

    const handleCancel = useCallback(() => {
        setRows(initialRecords);
        onClose?.();
    }, [initialRecords, onClose]);

    const handleSave = useCallback(async () => {
        const rowsToSubmit = rows.filter((row) => row.RelatedEQID && row.RelatedEQID.trim().length > 0);

        if (rowsToSubmit.length === 0) {
            setErrorDialog({ isOpen: true, message: 'Enter at least one Related EQID before saving.' });
            return;
        }

        statusBarRef.current?.setIsLoading?.(true);
        statusBarRef.current?.setLoadingLabel?.('Saving EQID relations...');
        try {
            const results = await Promise.all(
                rowsToSubmit.map((row) =>
                    setRelatedEQID({
                        EQID: (row.EQID || eqid).trim(),
                        RelatedEQID: row.RelatedEQID.trim(),
                        RelationType: row.RelationType,
                        Remarks: row.Remarks,
                    })
                )
            );

            const failed = results.find((res) => !res.success);
            if (failed) {
                setErrorDialog({ isOpen: true, message: failed.errorMsg || 'Failed to save EQID relations.' });
                return;
            }

            initialSnapshotRef.current = JSON.stringify(rowsToSubmit);
            onSave?.(rowsToSubmit);
            onClose?.();
        } catch (err) {
            console.error('EditRelatedEqid: setRelatedEQID failed:', err);
            setErrorDialog({ isOpen: true, message: 'Failed to save EQID relations.' });
        } finally {
            statusBarRef.current?.setIsLoading?.(false);
            statusBarRef.current?.setLoadingLabel?.(undefined);
        }
    }, [rows, eqid, onSave, onClose]);

    if (!isOpen) {
        return null;
    }

    return (
        <div key={uniqueName} className="nz-edit-related-eqid">
            <div className="nz-edit-related-eqid-header nz-sub-header">
                <div className="nz-edit-related-eqid-header-title">
                    <Label uniqueName={`${uniqueName}-header-title`} label={headerText} fontWeight="bold" />
                </div>
                <div className="nz-edit-related-eqid-header-actions">
                    <ActionImage
                        uniqueName={`${uniqueName}-save-ai`}
                        image={{
                            uniqueName: `${uniqueName}-save-image`,
                            source: (
                                <Save24x24
                                    size={FnGetCssVariable('--image-size-2')}
                                    fill="none"
                                    strokeWidth={1}
                                />
                            ),
                            w: 'var(--image-size-2)',
                            tooltip: 'Save',
                            type: 'svg',
                        }}
                        w="var(--node_height)"
                        h="var(--node_height)"
                        actionCode="save"
                        disabled={!isDirty}
                        handleMouse={() => void handleSave()}
                    />
                    <ActionImage
                        uniqueName={`${uniqueName}-close-ai`}
                        image={{
                            uniqueName: `${uniqueName}-close-image`,
                            source: (
                                <Close24x24
                                    size={FnGetCssVariable('--image-size-2')}
                                    fill="none"
                                    strokeWidth={1}
                                />
                            ),
                            w: 'var(--image-size-2)',
                            tooltip: 'Cancel',
                            type: 'svg',
                        }}
                        w="var(--node_height)"
                        h="var(--node_height)"
                        actionCode="close"
                        handleMouse={handleCancel}
                    />
                </div>
            </div>

            <div className="nz-edit-related-eqid-body">
                <RelatedEQIDGrid
                    id={`${uniqueName}-grid`}
                    name={`${uniqueName}-grid`}
                    EqidRelationRecords={rows}
                    onChange={handleGridChange}
                />
            </div>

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

export { EditRelatedEqid };
export default EditRelatedEqid;
export type { IEditRelatedEqidProps };
