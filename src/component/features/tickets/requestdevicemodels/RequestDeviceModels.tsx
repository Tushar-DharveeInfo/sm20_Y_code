
import { useEffect, useMemo, useRef, useState } from 'react';
import { Splitter } from 'primereact/splitter';
import { DeviceModel } from '../devicelibrary/devicemodel/DeviceModel';
import { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import { Helptip } from '../../../shared/help/Help';
import { useHelpTipContext } from '../../../shared/context/hooks/HelptipHooks';
import { RequestShapeFormContainer } from './requestshapeformcontainer/RequestShapeFormContainer';
import { Label } from '../../../shared/basic/label/Label';
import { useBusinessTickets } from '@n20a/libfsdb';
import type { ITicketDoc } from '@n20a/libfsdb';
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks';
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks';
import { useSmDataContext } from '../../../shared/context/hooks/SmDataHooks';
import { useCommonVariableContext } from '../../../shared/context/hooks/CommonVariableHooks';
import { TicketsEnums } from '../../../constants/Feature';
import { addTicketToStore } from '../allcommon/TicketsDataStore';
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import { ActionImage } from '../../../shared/basic/actionimage/ActionImage';
import { IImage } from '../../../shared/allinterface/basic/IImage';
import { Delete24x24 } from '@n20a/libicon';
import { FnGetCssVariable } from '../../../appcontainer/allcommon/FnGetCssVariable';
import { formatActivityActor } from '../../../shared/allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../shared/allcommon/basic/ActivityLogMessages';
export interface IRequestShapeFormData {
    searchText: string;
    AndOr: "AND" | "OR";
    Mfg: string;
    EqType: string;
    ProdNo: string;
    MoreInfo: string;
}

export interface IRequestShape {
    formData: IRequestShapeFormData;
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
    helpTipText?: string;
    isShowHelptip?: boolean;
    bid?: string;
    cid?: string;
    onBack?: () => void;
    onRequestClick?: () => void;
    onSearchClick: (searchText?: string, AndOr?: "AND" | "OR", mfg?: string, eqtype?: string, pno?: string) => void;
    onSubmitRequest?: (formData: IRequestShapeFormData) => void | Promise<void>;
}

const DEFAULT_HELP_TIP =
    'Use the **Device Model** pane to browse and search the NetZoom device library for Visio stencil shapes. Request and Download panes will support stencil request workflows.';

/** Minimal explorer node so DeviceModel SearchTab can mount outside an tree. */
const EMPTY_SELECTED_NODE: ITreeNode = {
    key: 'request-device-models-root',
    NodeEntityname: null,
    NodeEntID: null,
    stepNo: 0,
    parentEntID: null,
    NodeState: null,
    Description: null,
    title: 'Request Visio Stencils',
    children: [],
    treetype: 'Feature',
    Name: 'Request Visio Stencils',
    Type: 'Feature',
    icon: null,
    HasChildren: 0,
};

const RequestDeviceModels = (props: IRequestShape) => {
    const rawHeaderText = props.headerText ?? 'Request Device Models';
    const headerTitle = rawHeaderText.startsWith('[')
        ? rawHeaderText
        : ` ${rawHeaderText}`
    const uniqueName = props.uniqueName ?? 'request-visio-stencils';
    const featureId = props.featureId;
    const showHelptip = props.isShowHelptip !== false;
    const { onRequestClick } = props;
    const helpTipsContext = useHelpTipContext();

    const helpTipText = useMemo(() => {
        if (props.helpTipText) {
            return props.helpTipText;
        }
        const tip = helpTipsContext.helpTipRecords?.find((item) =>
            item.featureid.startsWith(`${featureId}_`)
        );
        return tip?.tip ?? DEFAULT_HELP_TIP;
    }, [props.helpTipText, helpTipsContext.helpTipRecords, featureId]);
    const closeImage: IImage = {
        uniqueName: 'reminder-close-icon',
        source: (
            <Delete24x24
                size={FnGetCssVariable('--image-size-2')}
                fill="none"
                strokeWidth={1}
            />
        ),
        w: 'var(--image-size-2)',
        type: 'svg',
        tooltip: 'Click to Close',
    };
    return (
        <div className="nz-request-visio-stencils nz-wh-100 nz-d-flex-column" id={uniqueName}>
            <div className="nz-sub-header">
                <div className="nz-d-flex-row nz-align-center">
                    <Label
                        uniqueName={`${uniqueName}-main-header`}
                        label={headerTitle}
                        fontWeight="600"
                    />
                </div>
                <ActionImage uniqueName={'clase'}
                    image={closeImage} w={'20'} actionCode={'close'}
                    handleMouse={function (event: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>, actionCode?: string, payload?: Record<string, any>): void {
                        props.onBack && props.onBack();
                    }} />
            </div>
            {showHelptip && (
                <div className="nz-request-visio-helptip-div">
                    <Helptip
                        uniqueName={`${uniqueName}-helptip`}
                        mdString={helpTipText}
                    />
                </div>
            )}
            <div className="nz-request-visio-panes">
                <Splitter
                    tabIndex={-1}
                    className="nz-w-100 nz-h-100 nz-feature-container-splitter"
                    layout="horizontal"
                >
                    <div
                        tabIndex={-1} style={{ flex: '0 0 40%', minHeight: '20%' }} className="nz-d-flex-column nz-pane-1 nz-request-visio-pane">
                        <DeviceModel
                            uniqueName={`${uniqueName}-device-model`}
                            featureId={featureId as string}
                            selectedNode={EMPTY_SELECTED_NODE}
                            treeData={null}
                            ShowOnlyLibraryRadioB={true}

                            saveSearchCriteria={props.onSearchClick}
                        />
                    </div>
                </Splitter>
            </div>
            <div className="request-button-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '24px', marginTop: 'auto', gap: '6px' }}>
                <label className="request-link-label" style={{ lineHeight: '24px', margin: 0 }}>
                    Can't Find the Device/Stencil you are looking for?
                </label>
                <button className="request-link-btn" onClick={onRequestClick} style={{ height: '24px', lineHeight: '1', padding: '0 8px', backgroundColor: '#ffff99', color: '#333' }}>
                    Request it here
                </button>
            </div>
        </div>
    );
};


// ---------- RequestDeviceModelsContainer ----------
type RenderPage = 'searchPage' | 'requestPage';

const RequestDeviceModelsContainer = (props: IRequestShape) => {
    console.log('props RequestDeviceModelsContainer', props)
    const [renderPage, setRenderPage] = useState<RenderPage>('searchPage');
    const [requestformData, setRequestFormData] = useState<IRequestShape>(props);
    const [popupOpen, setPopupOpen] = useState(false);
    const [popupMessage, setPopupMessage] = useState('');

    const mainAppContext = useMainAppContext();
    const statusBarContext = useStatusBarContext();
    const smDataContext = useSmDataContext();
    const commonVariableContext = useCommonVariableContext();
    const { authSession, createActivityLog } = mainAppContext;
    const bid = String(props.bid || authSession?.bid || '0').trim();
    const cid = String(props.cid ?? (props.bid ? '' : authSession?.cid ?? '')).trim();
    const noteby = authSession?.displayName || authSession?.username || 'User';

    const { createTicket } = useBusinessTickets(bid);

    const createActivityLogRef = useRef(createActivityLog);
    useEffect(() => {
        createActivityLogRef.current = createActivityLog;
    }, [createActivityLog]);

    const handleSearchClick = (searchText?: string, AndOr?: "AND" | "OR", mfg?: string, eqtype?: string, pno?: string) => {
        if (searchText && typeof searchText === 'string' && searchText.trim().startsWith('{')) {
            try {
                const parsed = JSON.parse(searchText);
                const data: IRequestShapeFormData = parsed.formData ?? parsed;
                if (data && (data.Mfg !== undefined || data.ProdNo !== undefined || data.MoreInfo !== undefined)) {
                    void handleSubmitRequest(data);
                    return;
                }
            } catch {
                // Not JSON, continue with normal search criteria
            }
        }
        setRequestFormData(prev => ({
            ...prev,
            formData: {
                searchText: searchText ?? '',
                AndOr: AndOr ?? "AND",
                Mfg: mfg ?? '',
                EqType: eqtype ?? '',
                ProdNo: pno ?? '',
                MoreInfo: ''
            }
        }));
    };

    const handleRequestClick = () => {
        setRenderPage('requestPage');
    };

    const handleSubmitRequest = async (data: IRequestShapeFormData) => {
        const mfg = (data.Mfg ?? '').trim();
        const prodno = (data.ProdNo ?? '').trim();
        const moreinfo = (data.MoreInfo ?? '').trim();
        const eqtype = (data.EqType ?? '').trim();

        if (!mfg && !prodno && !moreinfo) {
            setPopupMessage('Please enter Manufacturer, Product Number, or More Information before submitting your request.');
            setPopupOpen(true);
            return;
        }

        const now = new Date().toISOString();
        const ticketid = `ticket_${Date.now()}`;

        const newTicket: ITicketDoc = {
            bid,
            cid: cid || noteby,
            ticketid,
            tickettype: 'Device Model Request',
            subscription: '',
            mfg,
            eqtype,
            prodno,
            moreinfo,
            status: 'New',
            daterequested: now,
            datereleased: '',
            lastupdated: now,
            monitorupdated: now,
            monitor: false,
        };

        try {
            statusBarContext?.setIsLoading?.(true);
            statusBarContext?.setLoadingLabel?.('Submitting ticket request...');

            const result = await createTicket(newTicket);
            if (result && result.success !== false) {
                const resultRecord = result as unknown as Record<string, unknown>;
                const resultData = resultRecord?.data as Record<string, unknown> | undefined;
                const createdTicketId = String(resultData?.ticketid || resultRecord?.ticketid || resultRecord?.id || ticketid).trim();
                const createdTicket: ITicketDoc = createdTicketId === ticketid
                    ? newTicket
                    : { ...newTicket, ticketid: createdTicketId };

                addTicketToStore(createdTicket);
                if (smDataContext.datasets?.tickets) {
                    smDataContext.updateDataset?.('tickets', [createdTicket, ...smDataContext.datasets.tickets]);
                }
                const targetFeatureId = String(props.featureId || TicketsEnums.RequestsReceived);
                commonVariableContext.setReloadTreeFor({
                    featureId: targetFeatureId,
                    entId: cid || bid,
                    dropNodeEntId: bid,
                    timestamp: Date.now(),
                });

                try {
                    const actor = formatActivityActor(cid || noteby, bid, {
                        businesses: smDataContext?.datasets?.businesses,
                        prospects: smDataContext?.datasets?.prospects,
                        contacts: smDataContext?.datasets?.contacts,
                    });
                    const actorLogin = formatActivityActor(authSession.cid, authSession.bid, {
                        authSession,
                    });
                    await createActivityLogRef.current?.(
                        ActivityLogMessages.tickets.created({
                            actorLogin,
                            actor,
                            ticketId: createdTicketId,
                        })
                    );
                } catch (logErr) {
                    console.error('RequestDeviceModels: createActivityLog failed', logErr);
                }



                setRequestFormData(prev => ({
                    ...prev,
                    formData: {
                        searchText: '',
                        AndOr: 'AND',
                        Mfg: '',
                        EqType: '',
                        ProdNo: '',
                        MoreInfo: ''
                    }
                }));
                setPopupMessage(`Ticket created successfully. Ticket ID: ${createdTicketId}`);
                setPopupOpen(true);
            } else {
                console.error('RequestDeviceModels: createTicket failed', result?.error);
                setPopupMessage(`Failed to submit ticket: ${result?.error || result?.message || 'Unknown error'}`);
                setPopupOpen(true);
            }
        } catch (err: any) {
            console.error('RequestDeviceModels: createTicket error', err);
            setPopupMessage(`Failed to submit ticket: ${err?.message || 'Unknown error'}`);
            setPopupOpen(true);
        } finally {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.('');
        }
    };

    return (
        <div className="nz-wh-100 nz-d-flex-column">

            <div className="nz-wh-100 nz-d-flex-column" style={{ display: renderPage === 'searchPage' ? 'flex' : 'none' }}>
                <RequestDeviceModels
                    {...props}
                    onSearchClick={handleSearchClick}
                    onRequestClick={handleRequestClick}
                />
            </div>
            {renderPage === 'requestPage' && (
                <div className="nz-wh-100 nz-d-flex-column">
                    <RequestShapeFormContainer
                        {...requestformData}
                        onSearchClick={handleSearchClick}
                        onSubmitRequest={handleSubmitRequest}
                        onBack={() => setRenderPage('searchPage')}
                    />
                </div>
            )}
            <YesNoFormContainer
                isOpen={popupOpen}
                uniqueName="request-device-models-dialog"
                message={popupMessage}
                showOkButton={true}
                handleYesButtonClick={() => setPopupOpen(false)}
                handleNoButtonClick={() => setPopupOpen(false)}
                handleOkButtonClick={() => setPopupOpen(false)}
            />
        </div>
    );
};

export { RequestDeviceModels, RequestDeviceModelsContainer };
export default RequestDeviceModelsContainer
