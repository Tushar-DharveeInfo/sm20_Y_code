import React, { useEffect, useMemo, useState } from 'react';
import EQIDStyles, { type IStyleRecord } from '../rmscollection/EQIDStyles';
import StyleRecords from '../rmscollection/Style.json';
import { Label } from '../../../basic/label/Label';
import { YesNoFormContainer } from '../../../basic/yesnoformcontainer/YesNoFormContainer';
import { useRmsContext } from '../../../context/hooks/RmsHooks';
import { useStatusBarContext } from '../../../context/hooks/StatusBarHooks';
import { useMainAppContext } from '../../../context/hooks/MainAppHooks';
import { useSmDataContext } from '../../../context/hooks/SmDataHooks';
import { extractShapeStylesForEqid } from '../../../../features/rms/eqidbymfg/EqidByMfgTree';
import { deleteShapeStyle, getShape, setShapeStyles, type IShapeStyleSpItem } from '../../../../features/rms/reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi';
import { logActivityWithActor } from '../../../allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../allcommon/basic/ActivityLogMessages';
import { ITreeNode } from '../../../allinterface/tree/ITreeControl';

export interface IEQIDStylesContainerProps {
    uniqueName: string;
    label?: string;
    eqid?: string;
    ticket?: any;
    selectedNode?: ITreeNode;
    featureId?: string;
}

export const EQIDStylesContainer: React.FC<IEQIDStylesContainerProps> = ({
    uniqueName,
    label = 'Shape Styles',
    eqid: propEqid,
    ticket,
    selectedNode,
}) => {
    const rmsContext = useRmsContext();
    const statusBarContext = useStatusBarContext();
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();
    const [dialogState, setDialogState] = useState<{ isOpen: boolean; title: string; message: string }>({
        isOpen: false,
        title: 'Information',
        message: '',
    });

    const effectiveEqid = useMemo(() => {
        return String(
            propEqid ||
            ticket?.EQID ||
            ticket?.eqid ||
            ticket?.eqId ||
            ticket?.ticketid ||
            (selectedNode as any)?.EQID ||
            (selectedNode as any)?.eqid ||
            (selectedNode as any)?.parentEqid ||
            (selectedNode as any)?.shapeStyleData?.eqid ||
            ''
        ).trim();
    }, [propEqid, ticket, selectedNode]);

    const [spStyles, setSpStyles] = useState<string[] | null>(null);

    useEffect(() => {
        let cancelled = false;
        setSpStyles(null);

        if (!effectiveEqid) {
            return () => {
                cancelled = true;
            };
        }

        const loadShapeStyles = async () => {
            try {
                const rows = await getShape(effectiveEqid);
                if (cancelled) return;
                const mapped = Array.from(
                    new Set(
                        (rows ?? [])
                            .map((row: any) => {
                                const rawId = String(
                                    row?.ShapeID ??
                                    row?.shapeId ??
                                    row?.ShapeStyle ??
                                    row?.shapeStyle ??
                                    row?.id ??
                                    ''
                                ).trim();
                                return rawId.replace(/:'([HV])'$/, ':$1');
                            })
                            .filter(Boolean)
                    )
                );
                setSpStyles(mapped);
            } catch (error) {
                if (!cancelled) {
                    console.error('Failed to load shape styles from RMS_spGetShape:', error);
                    setSpStyles(null);
                }
            }
        };

        void loadShapeStyles();

        return () => {
            cancelled = true;
        };
    }, [effectiveEqid]);

    const fallbackInitialStyles = useMemo(() => {
        if (!effectiveEqid) return [];
        const record = (rmsContext?.eqid ?? []).find(
            (e: any) => String(e.EQID || e.eqid || e.id || '').trim().toLowerCase() === effectiveEqid.toLowerCase()
        ) ?? ticket ?? selectedNode;
        const styles = extractShapeStylesForEqid(record, effectiveEqid);
        const styleIds = styles.map((s) => s.id).filter(Boolean);
        if (styleIds.length > 0) {
            return styleIds;
        }
        return [`${effectiveEqid}F:H`];
    }, [effectiveEqid, rmsContext?.eqid, ticket, selectedNode]);

    const initialStyles = useMemo(() => {
        if (spStyles && spStyles.length > 0) {
            return spStyles;
        }
        return fallbackInitialStyles;
    }, [spStyles, fallbackInitialStyles]);

    const handleSave = async (savedStyles: string[]) => {
        if (!effectiveEqid) return;
        statusBarContext?.setIsLoading?.(true);
        statusBarContext?.setLoadingLabel?.('Saving shape styles...');
        try {
            const savedSet = new Set(savedStyles.map((s) => String(s).trim().toLowerCase()));
            const removedShapeIds = Array.from(
                new Set(
                    initialStyles
                        .filter((s) => !savedSet.has(String(s).trim().toLowerCase()))
                        .map((s) => String(s).trim().replace(/:[hv]$/i, '').trim())
                        .filter(Boolean)
                )
            );

            for (const shapeId of removedShapeIds) {
                const delRes = await deleteShapeStyle(shapeId);
                if (!delRes.success) {
                    setDialogState({
                        isOpen: true,
                        title: 'Error',
                        message: delRes.errorMsg || `Failed to delete shape style ${shapeId}.`,
                    });
                    return;
                }
            }

            const eqidLower = effectiveEqid.toLowerCase();
            const shapeStylePayload: IShapeStyleSpItem[] = (StyleRecords as IStyleRecord[]).map((record) => {
                const acronymLower = record.StyleAcronym.toLowerCase();
                const isSelected =
                    savedSet.has(`${eqidLower}${acronymLower}:h`) ||
                    savedSet.has(`${eqidLower}${acronymLower}:v`);
                return {
                    style: record.Style,
                    styleAcronym: record.StyleAcronym,
                    description: record.Description,
                    selected: isSelected ? 1 : 0,
                };
            });

            const spResult = await setShapeStyles(effectiveEqid, shapeStylePayload);
            if (!spResult.success) {
                setDialogState({
                    isOpen: true,
                    title: 'Error',
                    message: spResult.errorMsg || 'Failed to save shape styles.',
                });
                return;
            }

            logActivityWithActor({
                authSession: mainAppContext?.authSession,
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                contacts: smDataContext?.datasets?.contacts,
                buildMessage: (actor) => ActivityLogMessages.rms.shapeStylesSaved({ actor, eqid: effectiveEqid }),
                createActivityLog: mainAppContext?.createActivityLog,
                updateDataset: smDataContext?.updateDataset,
                currentActivities: smDataContext?.datasets?.activities,
            });

            setSpStyles(savedStyles);

            if (rmsContext?.setEqid) {
                rmsContext.setEqid((prev: any[]) => {
                    return (prev ?? []).map((e: any) => {
                        const eEqid = String(e.EQID || e.eqid || e.id || '').trim().toLowerCase();
                        if (eEqid === effectiveEqid.toLowerCase()) {
                            return {
                                ...e,
                                ShapeStyles: savedStyles,
                                shapeStyles: savedStyles,
                                lastupdated: new Date().toISOString(),
                            };
                        }
                        return e;
                    });
                });
            }
            if (rmsContext?.loadEqid) {
                await rmsContext.loadEqid();
            }
            setDialogState({
                isOpen: true,
                title: 'Information',
                message: `Shape styles for EQID "${effectiveEqid}" saved successfully.`,
            });
        } catch (error) {
            console.error('Failed to save shape styles:', error);
            setDialogState({
                isOpen: true,
                title: 'Error',
                message: 'Failed to save shape styles. Please try again.',
            });
        } finally {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.(undefined);
        }
    };

    return (
        <div key={`${uniqueName}-${effectiveEqid}`} className='nz-eqid-styles-container' style={{ height: '100%', width: '100%', display: 'flex', flexDirection: 'column' }}>
            <div className='nz-sub-header'>
                <Label uniqueName={`${uniqueName}-header`} label={label} />
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
                <EQIDStyles
                    key={`styles-${effectiveEqid}`}
                    initialStyles={initialStyles}
                    onSave={handleSave}
                />
            </div>
            <YesNoFormContainer
                uniqueName={`${uniqueName}-dialog`}
                isOpen={dialogState.isOpen}
                dialogTitle={dialogState.title}
                message={dialogState.message}
                showOkButton={true}
                handleOkButtonClick={() => setDialogState((prev) => ({ ...prev, isOpen: false }))}
            />
        </div>
    );
};
