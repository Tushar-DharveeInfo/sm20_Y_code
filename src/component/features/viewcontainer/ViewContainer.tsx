
import { useCallback, useEffect, useMemo, useState } from 'react'
import './ViewContainer.css'
import { IView } from '../../shared/allinterface/deviceview/IView';
import { IImage } from '../../shared/allinterface/basic/IImage';
import { ITreeNode } from '../../shared/allinterface/tree/ITreeControl';
import { DevicePreview } from './devicepreview/DevicePreview';
import { ITab } from '../../shared/allinterface/deviceview/ITab';
import { OverlayTab } from '../../shared/basic/overlaytab/OverlayTab';
import { F24x24, N, R24x24, ThreeD24x24 } from '@n20a/libicon';
import { FnGetCssVariable } from '../../appcontainer/allcommon/FnGetCssVariable';

function getDeviceViewTabOrder(text: string): number {
    const lower = (text || '').toLowerCase();
    if (lower.includes('3d')) return 0;
    if (lower.includes('front') || /\bf\b/.test(lower)) return 1;
    if (lower.includes('rear') || /\br\b/.test(lower)) return 2;
    return 3;
}

function getDeviceViewTabIcon(text: string): React.ReactNode {
    const lower = (text || '').toLowerCase();
    const size = FnGetCssVariable('--image-size-2');
    if (lower.includes('3d')) {
        return <ThreeD24x24 size={size} fill="none" strokeWidth={1} />;
    }
    if (lower.includes('front') || /\bf\b/.test(lower)) {
        return <F24x24 size={size} fill="none" strokeWidth={1} />;
    }
    if (lower.includes('rear') || /\br\b/.test(lower)) {
        return <R24x24 size={size} fill="none" strokeWidth={1} />;
    }
    return <N size={size} fill="none" strokeWidth={1} />;
}

interface IViewImageItem {
    uniqueName: string;
    label: string;
    tabName: string;
    image: IImage;
    className?: string;
}

interface IViewContainer {
    uniqueName: string; // uniqueName for the control and required
    entID?: string; // entID for the control
    views?: IView[]; // views array to show svg and title
    viewType?: "device" | "mounted";
    viewLabel?: string | undefined;
    SvgParentJSONForThreeD?: any;
    featureId?: string;
    title?: string; // title of the control;
    selectedTabName?: string; // selected Tab name;
    responsive?: boolean; // if passed true then device view will be responsive
    disableZoom?: boolean; // disable zoom in and zoom out
    deviceProps?: any; // Basic props of device 
    capacityProps?: any; // PowerThermal props of device
    tabIndex?: string;
    statusProps?: any; // Status props of device 
    selectedNode?: ITreeNode;
    selectedDeviceViewId?: string; // entid selected device
    isEncrypted?: boolean;
    hideSignalTabHeader?: boolean;
    hideChartAndAsk?: boolean;
    hideChart?: boolean;
    AvailableSvgViews?: any;
    hideTreeDView?: boolean;
    MountedRackProps?: any;
    ReckPositions?: any;
    handleSelectedTabChanges?: (selectedTabName: string, selectedTabData: any) => void;
    handleMouseDoubleClick?: (event: React.MouseEvent, actionCode?: string) => void; // selected action code 
    handleMouse?: (event: React.MouseEvent | null, actionCode?: string) => void; // selected action code 
}

const createSvgViewItem = (view: IView, svg: string, fallbackUniqueName: string): IViewImageItem => {
	const uniqueName = view?.uniqueName ? view.uniqueName : fallbackUniqueName;

	return {
		uniqueName,
		label: view.viewTitle,
		tabName: view.tab.label,
		image: {
			uniqueName,
			source: svg,
			h: "100%",
			w: "100%",
			type: "svg"
		},
		className: view.customClassName
	};
};

const ViewContainer = (props: IViewContainer) => {
	const [selectedTabName, setSelectedTabName] = useState<string>('')

	const { tabsObj, SvgImageObj, defaultSelectedTab } = useMemo(() => {
		if (!props.views?.length) {
			return {
				tabsObj: undefined as ITab[] | undefined,
				SvgImageObj: undefined as IViewImageItem[] | undefined,
				defaultSelectedTab: '',
			};
		}

		const tabs: ITab[] = []
		const deviceView: IViewImageItem[] = []
		let defaultSelectedTab = ''

		for (let index = 0; index < props.views.length; index++) {
			const element = props.views[index];
			let svg = element?.svg ? element.svg : ''

			if (props.isEncrypted) {
				svg = element.svg ? window.atob(element.svg) : ''
			}

			if (index === 0) {
				defaultSelectedTab = element.tab.label
			}

			deviceView.push(createSvgViewItem(element, svg, props.uniqueName))
			tabs.push(element.tab)
		}

		tabs.sort((a, b) => {
			const orderDiff =
				getDeviceViewTabOrder(`${a.label || ''} ${a.tooltip || ''}`) -
				getDeviceViewTabOrder(`${b.label || ''} ${b.tooltip || ''}`);
			if (orderDiff !== 0) return orderDiff;
			return (a.label || '').localeCompare(b.label || '');
		});

		const frontTab = tabs.find((t) => `${t.label || ''} ${t.tooltip || ''}`.toLowerCase().includes('front'));
		defaultSelectedTab = frontTab?.label ?? tabs[0]?.label ?? '';

		return {
			tabsObj: tabs.length > 1 ? tabs : undefined,
			SvgImageObj: deviceView,
			defaultSelectedTab,
		};
	}, [props.isEncrypted, props.uniqueName, props.views])

	useEffect(() => {
		if (!props.views?.length) return;
		const requested = (props.selectedTabName || '').trim();
		if (requested) {
			const exact = props.views.find((v) => v.tab.label === requested);
			if (exact) {
				setSelectedTabName(exact.tab.label);
				return;
			}
			const reqLower = requested.toLowerCase();
			if (reqLower === 'f' || reqLower.includes('front')) {
				const frontView = props.views.find((v) => `${v.tab.label || ''} ${v.tab.tooltip || ''}`.toLowerCase().includes('front'));
				if (frontView) {
					setSelectedTabName(frontView.tab.label);
					return;
				}
			}
			if (reqLower === 'r' || reqLower.includes('rear')) {
				const rearView = props.views.find((v) => `${v.tab.label || ''} ${v.tab.tooltip || ''}`.toLowerCase().includes('rear'));
				if (rearView) {
					setSelectedTabName(rearView.tab.label);
					return;
				}
			}
		}
		setSelectedTabName(defaultSelectedTab);
	}, [defaultSelectedTab, props.selectedTabName, props.views])

	const handleSelectedTab = useCallback((actionCode: string[]) => {
		if (actionCode?.[0]) {
			setSelectedTabName(actionCode[0])
		}
	}, [])

	const activeTabName = useMemo(() => {
		if (!SvgImageObj?.length) return '';
		if (SvgImageObj.some((item) => item.tabName === selectedTabName)) {
			return selectedTabName;
		}
		return SvgImageObj[0].tabName;
	}, [SvgImageObj, selectedTabName]);

	const activeSvgViews = useMemo(() => {
		if (!SvgImageObj?.length) return [];
		if (SvgImageObj.length === 1) return SvgImageObj;
		const matched = SvgImageObj.filter((item) => item.tabName === activeTabName);
		return matched.length ? matched : [SvgImageObj[0]];
	}, [SvgImageObj, activeTabName]);

	const shouldRenderSvgViews = Boolean(activeSvgViews.length);

	return (
		<div className='nz-two-d-view-container'>
			{props.title && <div className='nz-sub-header '>
				{tabsObj && tabsObj.length > 1 ? <OverlayTab
					uniqueName={`${props.uniqueName}-replacement-overlay`}
					tabs={tabsObj.map((t, index) => ({
						uniqueName: `${props.uniqueName}-overlay-tab-${index}`,
						label: {
							uniqueName: `${props.uniqueName}-overlay-tab-${index}-label`,
							label: t.label,
							tooltip: t.tooltip
						},
						iconSource: getDeviceViewTabIcon(`${t.label || ''} ${t.tooltip || ''}`),
						w: "auto",
						h: "calc(var(--node_height) - var(--spacing-1))",
						actionCode: t.label,
						handleMouse: function (): void {
						}
					}))}
					ShowOnlyIcon={true}
					selectedTabName={selectedTabName ?? ""}
					tabAlignment={"horizontal"}
					headerText={props.title}
					useContainer={false}
					handleSelectedTab={handleSelectedTab}
				/> : props.title}
			</div>}

			<div className={`nz-svg-container ${SvgImageObj && SvgImageObj.length === 1 ? "nz-single-svg" : ""}`}>
				{shouldRenderSvgViews && activeSvgViews.map((item) => (
					<div
						className="nz-svg-device-preview"
						key={item.uniqueName || item.tabName}
					>
						<DevicePreview
							{...item}
							label={props.viewLabel ?? item.label}
							allowZoom={props.disableZoom}
							handleMouse={(event) => props.handleMouse?.(event, props.entID)}
						/>
					</div>
				))}
			</div>
		</div>
	)
}

export { ViewContainer };
export type { IViewContainer, IViewImageItem };
