
import { useEffect, useMemo, useRef, useState } from 'react'
import { Splitter, SplitterPanel } from 'primereact/splitter';

import { Key } from 'rc-tree/lib/interface';
import { useStatusBarContext } from '../../../../shared/context/hooks/StatusBarHooks';
import { useMainAppContext } from '../../../../shared/context/hooks/MainAppHooks';
import './DeviceModel.css'
import { deviceModelTabs } from '../../../../constants/Feature';
import { IFeatureTree, ITreeForHierarchicalDataContainer } from '../../../../shared/allinterface/tree/ITreeForHierarchicalDataContainer';
import { IExpandedNodeInfo, ISelectedNodeInfo } from '../../../../shared/allinterface/tree/ITreeControl';
import { ITreeNode } from '../../../../shared/allinterface/tree/ITreeControl';

import { ResultTab } from './ResultTab';
import { SearchTab } from './SearchTab';
import { ActionLabelTabs } from '../../../../shared/basic/actionlabeltabs/ActionLabelTabs';
import { OverlayTab } from '../../../../shared/basic/overlaytab/OverlayTab';
import { PropertyTab } from './PropertyTab';
import { formControls } from '../../../../shared/allcommon/devicemodel/formControlsJsonDeviceModel';
import { FnConvertFlatDataToHierarchyData } from '../../../../shared/allcommon/tree/FnConvertFlatDataToHierarchyData';
import { FnGetAutoExpandNodeKeys } from '../../../../shared/allcommon/tree/FnGetAutoExpandNodeKeys';
import { FnUpdateNodeWithTitleAndIcon } from '../../../../shared/allcommon/tree/FnUpdateNodeWithTitleAndIcon';
import { IView } from '../../../../shared/allinterface/deviceview/IView';
import { IActionLabelTabs } from '../../../../shared/allinterface/basic/IActionLabelTabs';
import {
	IDeviceEqTypeRecord,
	IDeviceFormFieldValue,
	IDeviceModel,
	IDeviceModelProfileString,
	IDeviceSearchOption,
	IDeviceViewRecord,
	IDeviceWildSearchItem,
	IExternalSearch,
	IFilterMfgEntry,
	IFlatTreeFormattedRow,
	IFileObject,
	IJsonDataMap,
	IMatchScoreTreeGroup,
	IMfgAcronymItem,
	IPropertyTabData,
	IShapeRecord,
	JsonRecord,
} from './IDeviceModel';
import { DeviceModelFEnums, Lib } from '../../../alldefaultprops/devicemodel/DeviceModelEnums'
import { FnGetLibJson } from '../../../../shared/allcommon/devicemodel/FnGetLibJson';
import { FnGetSearchResults, transformDeviceData } from '../../../../shared/allcommon/devicemodel/FnExtractKeyObjects';
import { FnGetKeyFromEntId } from '../../../../shared/allcommon/tree/FnGetKeyFromEntId';
import { FnProcessMfgAcronym } from '../../../../shared/allcommon/devicemodel/FnProcessMfgAcronym';
import { FnGetEnvVariableByKey } from '../../../../appcontainer/allcommon/FnGetEnvVariableByKey';
import { envVarEnums } from '../../../../appcontainer/alldefaultprops/DefaultPropsAppContainer';
import { wildSearch } from '@n20a/libmiscfn';
import { YesNoFormContainer } from '../../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import '@n20a/libform/style.css'
import { NodeDragEventParams } from 'rc-tree/lib/contextTypes';
import { Label } from '../../../../shared/basic/label/Label';

/* True when DeviceModel is searching the local NetZoom device or cable library. */
const isLocalLibRadio = (radio: string): boolean =>
	radio === DeviceModelFEnums.NetZoomDeviceLibrary

const rightPaneTabs: IActionLabelTabs = {
	labels: [
		{
			label: 'Property',
			tooltip: 'Property tab'
		}
	],
	handleMouse: () => {
	},
	allowStatusIcon: false
};

const onlySearchTab: IActionLabelTabs = {
	labels: [
		{
			label: 'Search library',
			tooltip: 'Search library tab'
		}

	],
	handleMouse: () => {
	},
	allowStatusIcon: false
};
const leftPaneTabs: IActionLabelTabs = {
	labels: [
		{
			label: 'Search library',
			tooltip: 'Search library tab'
		},
		{
			label: 'Found in Library',
			tooltip: 'Found in Library tab'
		}

	],
	handleMouse: () => {
	},
	allowStatusIcon: false
};
/* Returns true when value is a plain object (not null or array). */
const isRecord = (value: unknown): value is JsonRecord =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

/* Parses a JSON string; returns null on failure. */
const parseJsonString = (value: string): unknown => {
	try {
		return JSON.parse(value);
	} catch (error) {
		console.error('DeviceModel: failed to parse JSON string', error);
		return null;
	}
};


/* Coerces an unknown value to a device search option object. */
const toDeviceSearchOption = (value: unknown): IDeviceSearchOption | null =>
	isRecord(value) ? value as IDeviceSearchOption : null;

/* Reads manufacturer name from profile, treating "All" as empty. */
const getProfileManufacturerValue = (
	profile: IDeviceModelProfileString
): string => {
	const manufacturer = profile.Manufacturer;
	if (typeof manufacturer === 'string') {
		return manufacturer === 'All' ? '' : manufacturer;
	}
	const option = toDeviceSearchOption(manufacturer);
	if (!option) {
		return '';
	}
	const optionValue = option.value ?? option.mfg;
	return optionValue === 'All' ? '' : (optionValue ?? '');
};

/* Extracts manufacturer name from a form field value or selected option. */
const getMfgNameFromFormValue = (
	formValue: IDeviceFormFieldValue,
	selectedOption?: IDeviceSearchOption
): string =>
	(typeof formValue !== 'string' ? formValue.mfg : undefined) ?? selectedOption?.mfg ?? '';

const DeviceModel = (props: IDeviceModel) => {
	const BASE_URL_DEVICE_MODEL = useMemo(() => {
		const resolved = FnGetEnvVariableByKey(envVarEnums.BASE_URL_LIB);
		if (resolved?.trim()) return resolved.trim();
		const cfg = (window as Window & { APP_CONFIG?: Record<string, any>; appSettings?: Record<string, any> }).APP_CONFIG
			?? (window as Window & { appSettings?: Record<string, any> }).appSettings;
		return cfg?.CLOUDRUN_URL ?? cfg?.CLOUDRUN_API_URL ?? null;
	}, []);
	const isDeviceURLAvailable = Boolean(BASE_URL_DEVICE_MODEL);
	const isDeviceUrlValidated = true;
	const [leftPaneSelectedTab, setLeftPaneSelectedTab] = useState<string>(deviceModelTabs.Search)
	const [rightPaneSelectedTab, setRightPaneSelectedTab] = useState<string>(deviceModelTabs.Property)
	const [wildsearchData, setWildsearchData] = useState<IDeviceWildSearchItem[] | null>(null)

	const [disableFromWhileSearching, SetDisableFromWhileSearching] = useState<boolean>(false)
	// search tabs state start
	const [selectedRadio, setSelectedRadio] = useState<string>(
		DeviceModelFEnums.NetZoomDeviceLibrary
	)
	const [searchText, setSearchText] = useState<string>('')
	const optionDataRef = useRef<IDeviceSearchOption[]>([])
	const isMountedRef = useRef(true);
	useEffect(() => {
		isMountedRef.current = true;
		return () => {
			isMountedRef.current = false;
		};
	}, []);
	const [profileString, setProfileString] = useState<IDeviceModelProfileString>({})
	const [views, setView] = useState<IView[]>([])
	const [selectedTabViewName, setSelectedTabViewName] = useState<string>("")
	// search tabs state end 
	// property tab state start
	const [propertyTabData, setPropertyTabData] = useState<IPropertyTabData>([])
	// property tab state end
	// related tab state start
	const [treeDataRelated, setTreeDataRelated] = useState<ITreeNode[]>([]);
	const [defaultExpandedKeysRelated, setDefaultExpandedKeysRelated] = useState<Key[]>([]);
	const [defaultSelectedKeysRelated, setDefaultSelectedKeysRelated] = useState<Key[]>([]);
	const [isLoadingRelated, setIsLoadingRelated] = useState<boolean>(false);
	const relatedRequestIdRef = useRef<number>(0);
	const selectedResultNodeInfoRef = useRef<ISelectedNodeInfo | undefined>(undefined);
	const selectedRelatedNodeInfoRef = useRef<ISelectedNodeInfo | undefined>(undefined);
	// related tab state end
	//Result Tab State start 
	const [treeDataResult, setTreeDataResult] = useState<ITreeNode[]>([]);
	const [defaultExpandedKeysResult, setDefaultExpandedKeysResult] = useState<Key[]>([]);
	const [defaultSelectedKeysResult, setDefaultSelectedKeysResult] = useState<Key[]>([]);
	const [defaultSelectedNodeInfo, setDefaultSelectedNodeInfo] = useState<ISelectedNodeInfo | null>(null);
	const [filterMfg, setFilterMfg] = useState<IFilterMfgEntry[] | null>(null)
	const [errorMessage, setErrorMessage] = useState<string>("");
	const [isLensDirty, setIsLensDirty] = useState<boolean>(false);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [confirmMessage, setConfirmMessage] = useState("");
	const [showOkButtonOnly, setShowOkButtonOnly] = useState(false);
	const [showMessage, setShowMessage] = useState(false);

	const statusBarContext = useStatusBarContext()
	const mainAppContext = useMainAppContext();

	// const { setDragItem, reloadTreeFor } = useDragContext()
	const allowDrag = true;

	const eqTypeApiDataRef = useRef<IDeviceEqTypeRecord[] | null>(null)
	let featureTreeProps: IFeatureTree = {
		instanceName: "nz-device-model-tree",
		hideKebabMenu: true,
		allowCheckbox: false,
		allowIcon: true,
		isAllowDrag: false,
		hideCopyIcon: false,
		reuseFromCache: false,
		isAllowDrop: false,
		allowInternalDrag: isLocalLibRadio(selectedRadio) ? allowDrag : true,
		openAllNodes: false,
		allowCheckStrictly: false,
		// onAddReminderwnloadCart: (node: ITreeNode) => {
		// 	const { mfg, prodno, EQID } = getProductDownloadCartPayload(node)
		// 	if (props.addReminderwnloadCart) {
		// 		props.addReminderwnloadCart(mfg, prodno, EQID)
		// 	} else {
		// 		alert(`mfg: ${mfg}\nprodno: ${prodno}\nEQID: ${EQID}`)
		// 	}
		// },
	};

	// useEffect(() => {
	// 	const validateDeviceUrl = async () => {
	// 		setIsDeviceUrlValidated(false);
	// 		if (
	// 			!mainAppContext.isInternetAvailable ||
	// 			!BASE_URL_DEVICE_MODEL?.trim()
	// 		) {
	// 			setIsDeviceURLAvailable(false);
	// 			setIsDeviceUrlValidated(true);
	// 			return;
	// 		}
	// 		try {
	// 			await axiosInterceptorForHead({
	// 				url: BASE_URL_DEVICE_MODEL,
	// 				onHeadersReceived: (
	// 					_headers: Record<string, string> | null,
	// 					isReachable: boolean,
	// 					error: string | unknown
	// 				) => {
	// 					setIsDeviceURLAvailable(isReachable);
	// 					setIsDeviceUrlValidated(true);
	// 					if (!isReachable) {
	// 						console.error(
	// 							"Remote Device Model Library is not available.",
	// 							error
	// 						);

	// 					}
	// 				}
	// 			});

	// 		} catch (error) {
	// 			console.error(
	// 				"Failed to validate Device Model URL.",
	// 				error
	// 			);
	// 			setIsDeviceURLAvailable(false);
	// 			setIsDeviceUrlValidated(true);
	// 		}
	// 	};

	// 	void validateDeviceUrl();

	// }, [
	// 	BASE_URL_DEVICE_MODEL,
	// 	mainAppContext.isInternetAvailable
	// ]);

	/* Device Library only when ShowOnlyLibraryRadioB (hides radios in SearchTab). */
	useEffect(() => {
		if (props.ShowOnlyLibraryRadioB) {
			setSelectedRadio(DeviceModelFEnums.NetZoomDeviceLibrary);
		}
	}, [
		props.ShowOnlyLibraryRadioB,
	]);

	const libraryDocumentSource = useMemo(() => {
		// if (selectedRadio !== DeviceModelFEnums.NetZoomDeviceLibrary) {
		// 	return {
		// 		label: `API (${selectedRadio})`,
		// 		tooltip: `Device data is loaded from the ${selectedRadio} API.`,
		// 	};
		// }

		if (!isDeviceUrlValidated) {
			return {
				label: 'Loading...',
				tooltip: 'Validating remote device library availability.',
			};
		}

		if (
			!isDeviceURLAvailable &&
			!mainAppContext.isInternetAvailable &&
			!BASE_URL_DEVICE_MODEL?.trim()
		) {
			return {
				label: 'Local Library',
				tooltip: 'Library documents are loaded from the local privatelib folder.',
			};
		}


	}, [
		selectedRadio,
		isDeviceURLAvailable,
		isDeviceUrlValidated,
		mainAppContext.isInternetAvailable,
		BASE_URL_DEVICE_MODEL,
	]);

	/* Returns true when internal tree drag is allowed for view/product nodes. */
	const canAllowTreeDrag = (sourceNode: ITreeNode) =>
		!!featureTreeProps.allowInternalDrag &&
		["view", "product"].includes(sourceNode.treetype?.toLowerCase());

	const treeProps: ITreeForHierarchicalDataContainer = {
		uniqueName: "ResultTree", // Unique identifier
		featureId: props.featureId, // Feature ID
		featureTreeProps: featureTreeProps, // Tree control properties
		allowGenerateTreeData: false, // indicates whether need to generate treedata from API data
		defaultExpandedKeys: [], // default expanded keys to set if already tree data generated
		defaultSelectedKeys: [], // default selected keys to set if already tree data generated
		defaultCheckedKeys: [], // default checked keys to set if already tree data generated
		defaultSelectedNodeInfo: undefined, // default selected node set if needed
		isFloorTree: false, // Indicates this is not a Floor Pane tree
		allowAPICallOnExpand: false, // Enables API calls on node expansion
		allowAdd: false, // Allows adding new nodes
		allowEdit: false, // Allows editing nodes
		allowDelete: false, // Allows deleting nodes
		disableAdd: true, // disable adding new nodes
		disableEdit: false, // disable editing nodes
		disableDelete: false, // disable deleting nodes
		allowMultiple: true, // Allows multiple selections
		className: "tree-container", // Custom CSS class
		selectedNodeExplorer: undefined,
		apiData: undefined
	};
	// Result tabs state end

	/* Loads property data and views for the selected tree node. */
	const handleShowPropertyTab = async (info: ISelectedNodeInfo, _selectedTabName: string, updatedTreeData?: ITreeNode[]) => {
		try {
			if (info.node.DetailsJson || info.node.NodeType === "Product" || (!info.node.DetailsJson && info.node.treetype === "View")) {
				setRightPaneSelectedTab(deviceModelTabs.Property)
				let details: JsonRecord[] | JsonRecord | null = null
				if (info.node.DetailsJson) {
					try {
						details = parseJsonString(info.node.DetailsJson as string) as JsonRecord[] | JsonRecord | null
					} catch (error) {
						setDeleteOpen(true)
						setShowOkButtonOnly(true)
						setConfirmMessage('Remote Device Library is not available!')
						console.error('DeviceModel: failed to parse DetailsJson', error)
						details = null
					}
				}

				if (!info.node.DetailsJson) {
					const eqidsSortName = FnProcessMfgAcronym(info.node.EQID as string)
					if (isLocalLibRadio(selectedRadio)) {
						try {
							details = await FnGetLibJson('details/' + eqidsSortName + '/' + info.node.EQID, isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/single` : undefined) as JsonRecord[] | JsonRecord | null
						} catch (error) {

							console.error('DeviceModel: failed to fetch lib device details', error);
							details = null;
						}

					}
				}
				if (details && isRecord(details) && details.Details) {
					details = details.Details as JsonRecord[] | JsonRecord
				}
				if (Array.isArray(details) && details.length) {

					if (details[0].Properties) {
						let property: unknown = typeof details[0].Properties === "string" ? parseJsonString(details[0].Properties as string) : details[0].Properties
						if (Array.isArray(property) && property.length) {
							const propertyJson = typeof property[0].PropertyJSON === "string" ? parseJsonString(property[0].PropertyJSON as string) : property[0].PropertyJSON
							let data = transformDeviceData(propertyJson)
							setPropertyTabData(data)

						}
					} else {
						setPropertyTabData([])
					}

					const eqid = String(info.node.EQID ?? info.node.NodeEntID ?? '');
					const rawRelated =
						details[0].EQIDRelation ??
						details[0].Related ??
						details[0].RelatedDevices ??
						details[0].RelatedEQIDs;
					const isProductOrViewNode =
						info.node.treetype === 'Product' ||
						info.node.treetype === 'ProductNumber' ||
						info.node.NodeType === 'Product' ||
						info.node.treetype === 'View';
					if (_selectedTabName !== 'related') {
						if (eqid && isProductOrViewNode) {
							void loadRelatedTreeData(eqid, rawRelated);
						} else {
							clearRelatedTabState();
						}
					}

					if (details[0].Views) {

						let Views: IDeviceViewRecord[] = typeof details[0].Views === "string" ? parseJsonString(details[0].Views as string) as IDeviceViewRecord[] : details[0].Views as IDeviceViewRecord[]
						let name = info.node.Name
						if (info.node.treetype === "View" && updatedTreeData && info.node.parentEntID) {
							const parentNode = FnGetKeyFromEntId(updatedTreeData, info.node.parentEntID, true)
							if (parentNode.node && parentNode.node.node.Name) {
								name = parentNode.node.node.Name as string
							}
						}
						if (Views.length) {

							let viewTabs: IView[] = []
							let shapes: IShapeRecord[] | undefined;
							if (isLocalLibRadio(selectedRadio)) {
								try {
									const eqidsSortName = FnProcessMfgAcronym(Views[0].EQID as string)
									shapes = await FnGetLibJson('shapes/' + eqidsSortName + '/' + Views[0].EQID, isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/single` : undefined) as IShapeRecord[] | undefined;
								} catch (error) {
									console.error('DeviceModel: failed to fetch lib shapes', error);
									shapes = [];
								}

							}

							const viewObj = createViewsForShape(shapes ?? [], name as string)

							viewTabs = viewObj
							if (info.node.treetype === "View") {
								setSelectedTabViewName(info.node.Name as string)
							} else {
								setSelectedTabViewName("F")
							}
							setView([...viewTabs])
						}
					} else {
						setView([])
					}
				} else {
					setPropertyTabData([])
					clearRelatedTabState()
					setView([])
				}
			} else {
				setPropertyTabData([])
				clearRelatedTabState()
				setView([])
			}
		} catch (error) {
			console.error('DeviceModel: handleShowPropertyTab failed', error)
		}
	}

	/* Maps shape records into Front/Rear view tabs for the Property panel. */
	function createViewsForShape(data: IShapeRecord[], selectedEqid: string): IView[] {
		return data
			.filter((item): item is IShapeRecord & { ViewShortName: string } =>
				typeof item.ViewShortName === 'string' && item.ViewShortName.length > 0
			)
			.sort((a, b) => a.ViewShortName.localeCompare(b.ViewShortName))
			.map(item => ({
				svg: item.bSVG?.trim() ?? "",
				viewTitle: selectedEqid,
				uniqueName: `svg_${item.ShapeID}_${item.ViewShortName}`,
				tab: {
					label: item.ViewShortName === "F" || item.ViewShortName === "Front" ? "Front" : "Rear",
					tooltip: item.ViewShortName === "F" || item.ViewShortName === "Front" ? "Front" : "Rear",
				},
			}));
	}

	const clearRelatedTabState = () => {
		relatedRequestIdRef.current += 1;
		selectedRelatedNodeInfoRef.current = undefined;
		setTreeDataRelated([]);
		setDefaultExpandedKeysRelated([]);
		setDefaultSelectedKeysRelated([]);
		setIsLoadingRelated(false);
		if (leftPaneSelectedTab === 'Related') {
			setLeftPaneSelectedTab(deviceModelTabs.Result);
		}
	};

	/* Builds the Related tab tree from details[0].EQIDRelation / Related using search/{prefix} data. */
	const loadRelatedTreeData = async (eqid: string, rawRelated: unknown) => {
		const requestId = ++relatedRequestIdRef.current;
		let parsedRelated: unknown[] = [];
		if (typeof rawRelated === 'string' && rawRelated.trim()) {
			const parsed = parseJsonString(rawRelated);
			if (Array.isArray(parsed)) parsedRelated = parsed;
		} else if (Array.isArray(rawRelated)) {
			parsedRelated = rawRelated;
		}

		const relatedEqids: string[] = [];
		const seenEqids = new Set<string>();
		const rowByEqid = new Map<string, Record<string, unknown>>();
		for (const item of parsedRelated) {
			const row = (item && typeof item === 'object') ? (item as Record<string, unknown>) : null;
			const relEqid = typeof item === 'string'
				? item.trim()
				: String(row?.EQIDRelation ?? row?.EQID ?? row?.eqid ?? row?.id ?? '').trim();
			if (!relEqid || relEqid.toUpperCase() === eqid.toUpperCase()) continue;
			const key = relEqid.toUpperCase();
			if (seenEqids.has(key)) continue;
			seenEqids.add(key);
			relatedEqids.push(relEqid);
			if (row) rowByEqid.set(key, row);
		}

		if (!relatedEqids.length) {
			selectedRelatedNodeInfoRef.current = undefined;
			setTreeDataRelated([]);
			setDefaultExpandedKeysRelated([]);
			setDefaultSelectedKeysRelated([]);
			setIsLoadingRelated(false);
			return;
		}

		setIsLoadingRelated(true);
		try {
			const uniquePrefixes = [...new Set(
				relatedEqids
					.map((id) => FnProcessMfgAcronym(id)?.trim())
					.filter((prefix): prefix is string => Boolean(prefix))
			)];

			let allSearchData: IDeviceEqTypeRecord[] = [];
			if (isLocalLibRadio(selectedRadio) && uniquePrefixes.length > 0) {
				if (isDeviceURLAvailable) {
					const searchFiles = uniquePrefixes.map((p) => `search/${p}.json`);
					try {
						const resultTree = await FnGetLibJson(
							searchFiles,
							`${BASE_URL_DEVICE_MODEL}/api/files/download/multiple`,
							undefined,
							true
						);
						if (resultTree && typeof resultTree === 'object' && 'files' in resultTree && resultTree?.files) {
							const jsonObjOfFile = convertFilesToJsonMap(resultTree.files as IFileObject[]);
							allSearchData = getCombinedSearchArray(jsonObjOfFile);
						}
					} catch (error) {
						console.error('DeviceModel: failed to fetch remote lib search files for related tree', error);
					}
				}

				if (allSearchData.length === 0) {
					const searchArrays = await Promise.all(
						uniquePrefixes.map(async (p) => {
							try {
								const fileData = await FnGetLibJson(`search/${p}`) as { Search?: IDeviceEqTypeRecord[] };
								return fileData?.Search ?? [];
							} catch (err) {
								console.error(`DeviceModel: failed to load local search/${p}`, err);
								return [];
							}
						})
					);
					allSearchData = searchArrays.flat();
				}
			}

			if (requestId !== relatedRequestIdRef.current) return;

			const byId = new Map<string, IDeviceEqTypeRecord>();
			for (const item of allSearchData) {
				if (item.id) byId.set(String(item.id).toUpperCase(), item);
			}
			for (const item of eqTypeApiDataRef.current ?? []) {
				if (item.id && !byId.has(String(item.id).toUpperCase())) {
					byId.set(String(item.id).toUpperCase(), item);
				}
			}

			const relatedRecords: IDeviceEqTypeRecord[] = [];
			for (const relEqid of relatedEqids) {
				const key = relEqid.toUpperCase();
				const existing = byId.get(key);
				if (existing) {
					relatedRecords.push(existing);
				} else {
					const row = rowByEqid.get(key);
					if (row && (row.Manufacturer || row.mfg || row.MfgProdNo || row.pno)) {
						relatedRecords.push({
							id: relEqid,
							mfg: String(row.Manufacturer ?? row.mfg ?? ''),
							pl: String(row.MfgProdLine ?? row.pl ?? ''),
							mty: String(row.MfgEQType ?? row.MfgEqtype ?? row.mty ?? ''),
							pno: String(row.MfgProdNo ?? row.pno ?? ''),
							md: String(row.Description ?? row.MfgDesc ?? row.md ?? ''),
							ty: 'Equipment',
							entid: String(row.EntID ?? row.entid ?? relEqid),
						});
					}
				}
			}

			if (!relatedRecords.length) {
				selectedRelatedNodeInfoRef.current = undefined;
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
				return;
			}

			const flatRows = await formatDataForFlatTree(relatedRecords);
			const hierarchyData = await FnConvertFlatDataToHierarchyData({ deviceModel: flatRows }, null);
			if (requestId !== relatedRequestIdRef.current) return;

			if (hierarchyData) {
				const updatedTreeData = FnUpdateNodeWithTitleAndIcon(hierarchyData, treeProps.featureTreeProps, props.featureId);
				if (updatedTreeData.length === 1) {
					const expandedKeysData = await FnGetAutoExpandNodeKeys(updatedTreeData);
					if (requestId !== relatedRequestIdRef.current) return;
					setDefaultExpandedKeysRelated(expandedKeysData?.keysToExpand ?? []);
					setDefaultSelectedKeysRelated(expandedKeysData?.nodeToSelect ? [expandedKeysData.nodeToSelect.key] : []);
					selectedRelatedNodeInfoRef.current = expandedKeysData?.nodeToSelect
						? {
							event: 'auto-select',
							selected: true,
							node: expandedKeysData.nodeToSelect,
							selectedNodes: [expandedKeysData.nodeToSelect],
						}
						: undefined;
				} else {
					setDefaultExpandedKeysRelated([]);
					setDefaultSelectedKeysRelated(updatedTreeData[0] ? [updatedTreeData[0].key] : []);
					selectedRelatedNodeInfoRef.current = updatedTreeData[0]
						? {
							event: 'auto-select',
							selected: true,
							node: updatedTreeData[0],
							selectedNodes: [updatedTreeData[0]],
						}
						: undefined;
				}
				setTreeDataRelated(updatedTreeData);
			} else {
				selectedRelatedNodeInfoRef.current = undefined;
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
			}
		} catch (error) {
			console.error('DeviceModel: loadRelatedTreeData failed', error);
			if (requestId === relatedRequestIdRef.current) {
				selectedRelatedNodeInfoRef.current = undefined;
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
			}
		} finally {
			if (requestId === relatedRequestIdRef.current) {
				setIsLoadingRelated(false);
			}
		}
	};

	/* Handles tree node selection on the Result and Related tabs. */
	const handleNodeSelectTree = (_selectedKeys: Key[], info: ISelectedNodeInfo, expandedKeys: Key[], selectedTabName: string) => {
		const isRelatedTab = selectedTabName === 'related';
		const currentSelectedKeys = isRelatedTab ? defaultSelectedKeysRelated : defaultSelectedKeysResult;
		if (currentSelectedKeys?.length && currentSelectedKeys[0] === info.node.key) return;

		if (isRelatedTab) {
			selectedRelatedNodeInfoRef.current = info;
			setDefaultExpandedKeysRelated(expandedKeys);
			setDefaultSelectedKeysRelated([info.node.key]);
		} else {
			selectedResultNodeInfoRef.current = info;
			setDefaultExpandedKeysResult(expandedKeys);
			setDefaultSelectedKeysResult([info.node.key]);
		}
		setDefaultSelectedNodeInfo(info);
		if (info.node.EQID && info.node.treetype === "View") {
			setView([])
		}
		if (info.node.NodeEntID && (info.node.treetype === "Product" || info.node.treetype === "ProductNumber" || info.node.treetype === "View")) {
			handleShowPropertyTab(info, selectedTabName, isRelatedTab ? treeDataRelated : treeDataResult)
		} else {
			setPropertyTabData([])
			setView([])
			if (!isRelatedTab) {
				clearRelatedTabState()
			}
		}
	}

	// resust tabs code end 

	// below code for default selection value of tabs
	useEffect(() => {
		if (!leftPaneSelectedTab) {
			setLeftPaneSelectedTab(leftPaneTabs.labels[0].label)
		} else if (treeDataResult.length === 0 && !disableFromWhileSearching && leftPaneSelectedTab === deviceModelTabs.Result) {
			setLeftPaneSelectedTab(deviceModelTabs.Search)
		}
		if (!rightPaneSelectedTab) {
			setRightPaneSelectedTab(rightPaneTabs.labels[0].label)
		}
	}, [leftPaneSelectedTab, rightPaneSelectedTab, treeDataResult.length, disableFromWhileSearching])



	useEffect(() => {
		const source = props.externalSearch?.Source;
		// if (typeof source === "string") {
		const timer = setTimeout(() => {
			if (!isMountedRef.current) return;
			handleValueChange(source as string, "Source", false);
		}, 1000);
		return () => clearTimeout(timer);
		// }

	}, [props.externalSearch]);

	useEffect(() => {
		if (props.externalSearch?.Keywords && selectedRadio) {

			const keywords = props.externalSearch?.Keywords as string;
			const andOrValue =
				props.externalSearch?.AndOrFlag === undefined
					? ""
					: props.externalSearch?.AndOrFlag
						? "OR"
						: "AND";
			const timer = setTimeout(() => {
				if (!isMountedRef.current) return;
				setTreeDataResult([])
				setTreeDataRelated([])
				setDefaultExpandedKeysRelated([])
				setDefaultSelectedKeysRelated([])
				setPropertyTabData([])
				setLeftPaneSelectedTab(deviceModelTabs.Search)
				setSearchText(keywords)
				handleLensMouse(andOrValue, keywords)
			}, 1000);
			return () => clearTimeout(timer);
		}
	}, [props.externalSearch?.Keywords, props.externalSearch?.AndOrFlag, selectedRadio])

	// below code for search tabs Start
	/* Updates search source radio selection and resets profile when source changes. */
	const handleValueChange = (value: string, _name: string, isDefault?: boolean | undefined) => {
		if (!isDefault) {
			setWildsearchData(null)
			setProfileString({})
			setSelectedRadio(value ?? DeviceModelFEnums.NetZoomDeviceLibrary)
			if (!isLocalLibRadio(value ?? "")) {
				setFilterMfg(null)
			}
		}
	}
	/* Converts device search records into flat rows for hierarchy tree building.
	 * Product nodes only — Front/Rear view nodes are not added to the Result tree. */
	const formatDataForFlatTree = async (data: IDeviceEqTypeRecord[]): Promise<IFlatTreeFormattedRow[]> => {
		let formattedData: IFlatTreeFormattedRow[] = [];
		try {
			for (let index = 0; index < data.length; index++) {
				const element = data[index];
				let nodeObj: IDeviceEqTypeRecord = { ...element }
				const unicMfgEQType = data.filter((item) => item.mty === element.mty);

				if (data.length === 1 && unicMfgEQType.length === 1) {

					const eqidsSortName = element.id && FnProcessMfgAcronym(element.id)
					let detailsObj;
					if (isLocalLibRadio(selectedRadio)) {
						try {
							detailsObj = await FnGetLibJson('details/' + eqidsSortName + '/' + element.id, isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/single` : undefined)
							setPropertyTabData(detailsObj as IPropertyTabData)
						} catch (error) {
							console.error('DeviceModel: failed to fetch lib details for flat tree', error);
							detailsObj = null;
						}

					}
					if (detailsObj && Array.isArray(detailsObj) && detailsObj.length) {
						const detail = detailsObj[0];
						nodeObj = { ...nodeObj, Views: detail.Views, details: JSON.stringify(detailsObj) }
					}
				}
				if (nodeObj) {
					formattedData.push({
						ManufacturerName: nodeObj.mfg,
						ManufacturerNodeType: "Manufacturer",
						ManufacturerEntID: `${nodeObj.mfg}`,
						ManufacturerHasChildren: nodeObj.mty ? true : false,
						EqtypeName: nodeObj.mty,
						EqtypeNodeType: nodeObj.ty,
						EqtypeEntID: `${nodeObj.mfg}##${nodeObj.mty}`,
						EqtypeParentID: `${nodeObj.mfg}`,
						EqtypeHasChildren: nodeObj.pno ? true : false,
						EqtypeDeviceEntId: nodeObj.entid,
						ProductEntID: nodeObj.id,
						ProductEQID: nodeObj.id,
						ProductEQType: nodeObj.ty,
						ProductName: nodeObj.pno,
						ProductDescription: nodeObj.md,
						ProductAttrib: nodeObj.Attrib,
						ProductDetailsJson: nodeObj.details,
						ProductParentID: `${nodeObj.mfg}##${nodeObj.mty}`,
						ProductNodeType: "Product",
						ProductHasChildren: false,
						ProductDeviceEntId: nodeObj.entid,
					})
				}
			}

		} catch (error) {
			console.error('DeviceModel: formatDataForFlatTree failed', error);
		}

		return formattedData
	}
	// 	sort z to a on rank field
	// get top 50 records
	// find distinct ranks
	// 	for each rank to fatch matching records 
	// sort them by mfg
	// append to final list
	/* Returns top 50 wild-search matches and their distinct match scores. */
	function getHighestMatchScoreRecords(
		dataArray: IDeviceWildSearchItem[]
	): {
		top50: IDeviceWildSearchItem[];
		distinctMatchScores: number[];
	} {
		if (!Array.isArray(dataArray) || dataArray.length === 0) {
			return { top50: [], distinctMatchScores: [] };
		}

		// Step 1: sort by matchScore (n ->  1)
		const sorted = [...dataArray].sort(
			(a, b) => b.matchScore - a.matchScore
		);

		// Step 2: take first 50 records (matchScore >= 3)
		const top50 = sorted
			.slice(0, 50)
			.map(item => {
				// Step 6: get prefix from id
				const prefixMatch = item.id?.slice(0, -3) ?? "";
				return {
					...item,
					mfgprefix: prefixMatch.toUpperCase(),
				};
			});

		// Step 3 & 4: get distinct matchScore list
		const distinctMatchScores = [
			...new Set(top50.map((item) => item.matchScore)),
		];

		return { top50, distinctMatchScores };
	}
	/* Decodes base64 lib search files into a map keyed by file name. */
	function convertFilesToJsonMap(files: IFileObject[]): IJsonDataMap {
		if (!Array.isArray(files) || files.length === 0) {
			return {};
		}

		const result: IJsonDataMap = {};

		for (const file of files) {
			try {
				const fileName = file.filePath.split("/").pop()?.replace(".json", "") ?? "unknown";
				const decodedContent = atob(file.content); // decode base64
				const jsonData = JSON.parse(decodedContent);
				result[fileName] = jsonData;
			} catch (error) {
				console.error(`Error decoding or parsing file: ${file.filePath}`, error);
			}
		}

		return result;
	}
	/* Merges Search arrays from all lib JSON files into one list. */
	function getCombinedSearchArray(jsonMap: IJsonDataMap): IDeviceEqTypeRecord[] {
		const combined: IDeviceEqTypeRecord[] = [];

		for (const key in jsonMap) {
			if (jsonMap[key]?.Search && Array.isArray(jsonMap[key].Search)) {
				combined.push(...jsonMap[key].Search!);
			}
		}

		return combined;
	}
	/* Filters search data and builds the Result tab hierarchy tree. */
	const makeResultTree = async (ApiData: IDeviceEqTypeRecord[] | null, eqtype: string, prod: string, filterMfgData: IFilterMfgEntry[] | null, disableSort?: boolean) => {
		console.log('ApiData makeResultTree', ApiData)
		try {
			clearRelatedTabState()
			let filterData: IDeviceEqTypeRecord[] = []
			filterData = ApiData
				? FnGetSearchResults(
					ApiData,
					filterMfgData ?? undefined,
					eqtype === 'All' ? '' : eqtype,
					prod === 'All' ? '' : prod,
					disableSort
				)
				: []
			if (filterData) {
				if (filterData.length > 50) {
					setShowMessage(true)
				}

				const apiData = await formatDataForFlatTree(filterData)
				const hierarchyData = await FnConvertFlatDataToHierarchyData({ "deviceModel": apiData }, null, disableSort)
				if (hierarchyData) {
					const updatedTreeData = FnUpdateNodeWithTitleAndIcon(hierarchyData, treeProps.featureTreeProps, props.featureId)

					if (updatedTreeData.length > 1) {
						const selectednode = updatedTreeData[0]
						const seletedNodeInfo: ISelectedNodeInfo = {
							event: "auto-select",
							selected: true,
							node: selectednode,
							selectedNodes: [selectednode],
						}
						selectedResultNodeInfoRef.current = seletedNodeInfo
						setDefaultSelectedNodeInfo(seletedNodeInfo)
						handleShowPropertyTab(seletedNodeInfo, "result", updatedTreeData)
						setDefaultExpandedKeysResult([])
						setDefaultSelectedKeysResult([selectednode.key])
					} else {
						const expandedKeysData = await FnGetAutoExpandNodeKeys(updatedTreeData)
						if (expandedKeysData && expandedKeysData.nodeToSelect && expandedKeysData.nodeToSelect) {
							const autoSelectedNode = (expandedKeysData.nodeToSelect as ITreeNode);
							const seletedNodeInfo: ISelectedNodeInfo = {
								event: "auto-select",
								selected: true,
								node: expandedKeysData.nodeToSelect,
								selectedNodes: [expandedKeysData.nodeToSelect],
							}

							selectedResultNodeInfoRef.current = seletedNodeInfo
							setDefaultSelectedNodeInfo(seletedNodeInfo)
							handleShowPropertyTab(seletedNodeInfo, "result", updatedTreeData)

							setDefaultSelectedKeysResult([autoSelectedNode.key])
							setDefaultExpandedKeysResult(expandedKeysData.keysToExpand)
						}
					}

					setTreeDataResult(updatedTreeData)
				}

			}

			setLeftPaneSelectedTab(deviceModelTabs.Result)
		} catch (error) {
			console.error('DeviceModel: makeResultTree failed', error)
			setLeftPaneSelectedTab(deviceModelTabs.Result)
		}
	}
	/* Runs keyword or filtered search and populates the Result tab tree. */
	const handleLensMouse = async (selectedRtmValue: string, searchKeywords?: string) => {
		try {

			const mfg = getProfileManufacturerValue(profileString)
			const eqtypeFromProfile = profileString["Equipment Type"]
				? profileString["Equipment Type"] === "All"
					? ""
					: profileString["Equipment Type"]
				: ""
			// Cable library searches must restrict results to eqtype == Cable
			const eqtype = eqtypeFromProfile
			const prod = profileString["Product Number"] ? profileString["Product Number"] === "All" ? "" : profileString["Product Number"] : ""
			const keywordsToSearch = (searchKeywords ?? searchText)?.trim() ?? ""
			const andOrFlag: "AND" | "OR" = selectedRtmValue.toLowerCase() === 'or' ? "OR" : "AND"

			props.saveSearchCriteria?.(keywordsToSearch, andOrFlag, mfg, eqtype, prod)
			if (keywordsToSearch) {
				SetDisableFromWhileSearching(true)
				setFilterMfg(null)
				statusBarContext.setIsLoading(true)
				let searchData: Record<string, any>[] | null = wildsearchData;
				if (!wildsearchData) {
					if (isLocalLibRadio(selectedRadio)) {
						try {
							const wildsearchDataSet = await FnGetLibJson('wildsearch', isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/single` : undefined)
							if (wildsearchDataSet && typeof wildsearchDataSet === "object" && "WildSearch" in wildsearchDataSet) {
								setWildsearchData(wildsearchDataSet.WildSearch as IDeviceWildSearchItem[])
								searchData = wildsearchDataSet?.WildSearch as IDeviceWildSearchItem[]
							}
						} catch (error) {
							console.error('DeviceModel: failed to fetch wildsearch lib data', error);
							searchData = null;
						}
					}

				}
				const searchTextArray = []
				if (mfg) {
					searchTextArray.push(mfg)
				}
				if (eqtype) {
					searchTextArray.push(eqtype)
				}
				if (prod) {
					searchTextArray.push(prod)
				}
				searchTextArray.push(...keywordsToSearch.toLocaleLowerCase().replace(/[_;,]+/g, ' ').split(/\s+/).filter(Boolean))
				let searchResult = searchData ? wildSearch(searchData, searchTextArray as string[], andOrFlag === "AND") : []

				if (searchResult.length > 50 && mfg) {
					setShowMessage(true)

				}
				if (searchResult.length) {
					setIsLensDirty(true)
					const highestMatchScoreRecords = getHighestMatchScoreRecords(searchResult)

					if (highestMatchScoreRecords.distinctMatchScores) {
						const treeDataObject: IMatchScoreTreeGroup[] = []
						const preFixmatch: string[][] = []
						const uniquePrefixes: string[][] = [];
						const groupedData: Record<number, IDeviceWildSearchItem[]> = {};

						for (const score of highestMatchScoreRecords.distinctMatchScores) {
							const filterData = highestMatchScoreRecords.top50.filter(
								item => item.matchScore === score
							);

							groupedData[score] = filterData;

							const prefixes = [...new Set(
								filterData
									.map(item => item.mfgprefix?.trim())
									.filter((prefix): prefix is string => Boolean(prefix))
							)];

							uniquePrefixes.push(prefixes);
						}

						if (uniquePrefixes.length !== 0) {
							preFixmatch.push(...uniquePrefixes);

							if (isLocalLibRadio(selectedRadio)) {
								const flatPrefixes = uniquePrefixes.flat();
								const searchFiles = [...new Set(flatPrefixes)].map(p => `search/${p}.json`);

								try {
									const resultTree = await FnGetLibJson(
										searchFiles,
										isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/multiple` : undefined,
										undefined,
										true
									);
									debugger
									if (resultTree && typeof resultTree === "object" && "files" in resultTree && resultTree?.files) {
										const JsonObjOfFile = convertFilesToJsonMap(resultTree.files as IFileObject[]);
										const fileDataTreeApiData = getCombinedSearchArray(JsonObjOfFile);

										const dataMap = new Map(
											fileDataTreeApiData.map((item) => [item.id, item])
										);

										for (const score of highestMatchScoreRecords.distinctMatchScores) {
											const filterData = groupedData[score];

											const filterDataTree: IDeviceEqTypeRecord[] = [];

											for (const element of filterData) {
												const found = dataMap.get(element.id);
												if (found) {
													filterDataTree.push(found);
												}
											}

											treeDataObject.push({ matchScore: score, apiData: filterDataTree });
										}
									}
								} catch (error) {

									console.error('DeviceModel: failed to fetch lib search files', error);
								}
							}
						}
						if (preFixmatch.length === 0) {
							setIsLensDirty(false);
							statusBarContext.setIsLoading(false)
							setConfirmMessage("No search result found !");
							setShowOkButtonOnly(true);
							setDeleteOpen(true);
							SetDisableFromWhileSearching(false)

						} else {

							if (isLocalLibRadio(selectedRadio)) {
								const finalTreeDataObject: IDeviceEqTypeRecord[] = [];

								for (let index = 0; index < treeDataObject.length; index++) {
									const element = treeDataObject[index];

									const updatedApiData = element.apiData.map((item) => ({
										...item,
										matchScore: element.matchScore,
									}));

									finalTreeDataObject.push(...updatedApiData);
								}
								await makeResultTree(finalTreeDataObject, eqtype, prod, [], true)
								statusBarContext.setIsLoading(false)
								SetDisableFromWhileSearching(false)
							}
						}
					}


				} else {
					statusBarContext.setIsLoading(false)
					setConfirmMessage("No search result found !");
					setShowOkButtonOnly(true);
					setDeleteOpen(true);
					setIsLensDirty(false);
					SetDisableFromWhileSearching(false)
				}

			} else {
				await makeResultTree(eqTypeApiDataRef.current, eqtype, prod, filterMfg)
				setIsLensDirty(false)
				SetDisableFromWhileSearching(false)
			}


		} catch (error) {
			console.error('DeviceModel: handleLensMouse failed', error)
			statusBarContext.setIsLoading(false)
			SetDisableFromWhileSearching(false)
		}
	}

	/* Handles manufacturer, equipment type, and product number filter changes. */
	const handleValueChangeForForm = async (value: IDeviceFormFieldValue, name: string | undefined, isDefault?: boolean | undefined) => {
		try {
			if (!isDefault) {
				setShowMessage(false)
				setIsLensDirty(false)

				let propfileData = profileString
				if (name === "Manufacturer" && value && (value !== "All" && (typeof value === 'string' || value.value !== "All"))) {
					propfileData = {}
				} else if (name === "Manufacturer" && (!value || value === "All" || (typeof value !== 'string' && value.value === "All"))) {

					setProfileString({})
					optionDataRef.current = [...optionDataRef.current, { label: "All", mty: "All", value: "All" }, { label: "All", pno: "All", value: "All" }]
				}
				if (name) {
					propfileData[name] = value
					setProfileString(propfileData)
				}

				if (name === "Manufacturer" && value) {

					// Keep manufacturer rows only; drop prior eqtype/product options
					// (product rows have pno but no mty, so filtering !mty alone left stale pnos)
					let removeEqType = optionDataRef.current.filter(
						(item) => item.mfg != null && item.mfg !== ''
					);
					let selectedMfgOption = typeof value === 'string'
						? optionDataRef.current.find((item) => item.mfg === value)
						: optionDataRef.current.find((item) => item.mfg === value.mfg);

					if (isLocalLibRadio(selectedRadio)) {
						const mfgName = getMfgNameFromFormValue(value, selectedMfgOption)
						setFilterMfg(mfgName ? [{ Manufacturer: mfgName }] : null)
					}
					let equipmentType: { Search: IDeviceEqTypeRecord[] } = { Search: [] }
					let eqids: IDeviceEqTypeRecord[] = []
					const mfgAcronym = (typeof value !== 'string' ? value.ma : undefined) ?? selectedMfgOption?.ma ?? '';

					if (isLocalLibRadio(selectedRadio)) {
						try {
							equipmentType = await FnGetLibJson(`search/${mfgAcronym}`, isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/single` : undefined) as { Search: IDeviceEqTypeRecord[] } ?? { Search: [] }
						} catch (error) {

							console.error('DeviceModel: failed to fetch lib equipment type', error);
							equipmentType = { Search: [] };
						}
					}

					if (equipmentType && equipmentType.Search) {
						eqids = equipmentType.Search

						eqTypeApiDataRef.current = eqids
						setIsLensDirty(true)
					}

					const mtyAll = [{ mty: "All" }]
					eqids = eqids
						.sort((a, b) => (a.mty ?? '').localeCompare(b.mty ?? ''))
						.filter((item, index, self) => index === self.findIndex((t) => t.mty === item.mty));
					if (eqids.length === 1) {

						let productNumber = eqTypeApiDataRef.current && eqTypeApiDataRef.current.filter((item) => item.mty === eqids[0].mty)
						productNumber = productNumber && productNumber.sort((a, b) => (a.pno ?? '').localeCompare(b.pno ?? '')).filter(
							(item, index, self) =>
								index === self.findIndex((t) => t.pno === item.pno)
						);
						if (productNumber && productNumber.length === 1) {
							propfileData["Product Number"] = productNumber[0].pno;
						} else {
							propfileData["Product Number"] = "All"
						}
						let productNumberFiltered = []
						if (productNumber) {
							for (let index = 0; index < productNumber.length; index++) {
								const element = productNumber[index];
								productNumberFiltered.push({ label: element.pno, pno: element.pno, value: element.pno })
							}
						}
						let eqtypeFilter = []
						if (productNumber) {
							for (let index = 0; index < productNumber.length; index++) {
								const element = productNumber[index];
								eqtypeFilter.push({ label: element.mty, mty: element.mty, value: element.mty })
							}
						}
						propfileData["Equipment Type"] = eqids[0].mty

						const optionsDataObj = [...removeEqType, ...eqtypeFilter, ...productNumberFiltered, ...mtyAll]
						optionDataRef.current = optionsDataObj
					} else {

						const eqTypeAll = [{ mty: "All", pno: "All" }]
						propfileData["Equipment Type"] = "All";
						propfileData["Product Number"] = "All";
						let equipmentTypeFiltered = []
						for (let index = 0; index < eqids.length; index++) {
							const element = eqids[index];
							equipmentTypeFiltered.push({ label: element.mty, mty: element.mty, value: element.mty })
						}
						const optionsDataObj = [...eqTypeAll, ...removeEqType, ...equipmentTypeFiltered]
						optionDataRef.current = optionsDataObj
					}
				}
				else if (name === "Equipment Type" && value) {

					let removeProduct = optionDataRef.current.filter((item) => !item.pno)
					const eqTypeValue = typeof value === 'string' ? value : (value.mty ?? value.value ?? '');
					let productNumber = eqTypeApiDataRef.current && eqTypeApiDataRef.current.filter((item) => item.mty === eqTypeValue)
					productNumber = productNumber && productNumber.sort((a, b) => (a.pno ?? '').localeCompare(b.pno ?? '')).filter(
						(item, index, self) =>
							index === self.findIndex((t) => t.pno === item.pno)
					);
					if (productNumber) {
						if (productNumber.length === 1) {
							propfileData["Product Number"] = productNumber[0].pno;
						} else {
							propfileData["Product Number"] = "All"
						}
						const productAll = [{ pno: "All", mty: "All" }]
						let productNumberFiltered = []
						for (let index = 0; index < productNumber.length; index++) {
							const element = productNumber[index];
							productNumberFiltered.push({ label: element.pno, pno: element.pno, value: element.pno })
						}
						const optionsDataObj = [...productAll, ...removeProduct, ...productNumberFiltered]
						optionDataRef.current = optionsDataObj
						setIsLensDirty(true)
					}
				} else if (name === "Product Number" && value) {
					setIsLensDirty(true)
				}
				setProfileString({ ...propfileData })
			}
		} catch (error) {
			console.error('DeviceModel: handleValueChangeForForm failed', error)
		}
	}
	// search tabs code end


	/* Switches left-pane Search/Found in Library/Related tabs and syncs Property & Preview to the active tab's selection. */
	const handleMouseEventForLeftPaneTabs = (actionCode: string) => {
		setLeftPaneSelectedTab(actionCode);
		if (actionCode === deviceModelTabs.Result) {
			const info = selectedResultNodeInfoRef.current;
			setDefaultSelectedNodeInfo(info ?? null);
			if (info?.node?.NodeEntID && (info.node.treetype === 'Product' || info.node.treetype === 'ProductNumber' || info.node.treetype === 'View')) {
				void handleShowPropertyTab(info, 'result', treeDataResult);
			} else {
				setPropertyTabData([]);
				setView([]);
			}
		} else if (actionCode === 'Related') {
			const info = selectedRelatedNodeInfoRef.current;
			setDefaultSelectedNodeInfo(info ?? null);
			if (info?.node?.NodeEntID && (info.node.treetype === 'Product' || info.node.treetype === 'ProductNumber' || info.node.treetype === 'View')) {
				void handleShowPropertyTab(info, 'related', treeDataRelated);
			} else {
				setPropertyTabData([]);
				setView([]);
			}
		}
	}
	/* Switches right-pane Property tab. */
	const handleMouseEventForRightPaneTabs = (actionCode: string) => {
		setRightPaneSelectedTab(actionCode)
	}


	/* Loads manufacturer dropdown options for the selected search source. */
	const GetManufacturers = async (keyword: string) => {
		optionDataRef.current = []
		let searchText: { MfgAcronym: IMfgAcronymItem[] } = { MfgAcronym: [] };
		try {

			if (DeviceModelFEnums.NetZoomDeviceLibrary === selectedRadio) {
				searchText = await FnGetLibJson(Lib.mfgacronym, isDeviceURLAvailable ? `${BASE_URL_DEVICE_MODEL}/api/files/download/single` : undefined) as { MfgAcronym: IMfgAcronymItem[] }
			}
		} catch (error) {


			console.error('DeviceModel: failed to fetch manufacturers', error);
			searchText.MfgAcronym = []
		}
		if (!isMountedRef.current) return;
		// setSerchJson(searchText.Search)
		if (searchText && searchText.MfgAcronym) {
			let Manufacturer = searchText.MfgAcronym.filter(
				(item, index, self) =>
					index === self.findIndex((t) => t.mfg === item.mfg)
			);
			// await FnExtractKeyObjects(searchText.MfgAcronym, "mfg")

			if (Manufacturer.length === 1) {
				const String = { label: Manufacturer[0].mfg, ...Manufacturer[0], value: Manufacturer[0].mfg }
				profileString["Manufacturer"] = String
				setProfileString(profileString)
				optionDataRef.current = [...Manufacturer]
				handleValueChangeForForm(String, "Manufacturer", false)
			} else {
				const AllObject = [{
					mfg: "All",
					mty: "All",
					pno: "All",
				}]
				if (keyword && keyword !== "") {
					const filteredManufacturer = Manufacturer.filter((item) => item.mfg?.toLowerCase().includes(keyword?.toLowerCase()))
					if (filteredManufacturer.length === 1) {
						const String = { label: filteredManufacturer[0].mfg, ...filteredManufacturer[0], value: filteredManufacturer[0].mfg }
						profileString["Manufacturer"] = String
						setProfileString(profileString)
						optionDataRef.current = [...filteredManufacturer]
						handleValueChangeForForm(String, "Manufacturer", false)
					} else {
						const orderMfg = filteredManufacturer.sort((a, b) => (a.mfg ?? '').localeCompare(b.mfg ?? ''));
						if (filteredManufacturer.length === 0) {
							setErrorMessage("No Manufacturer found for the given keyword. Please try again with a different keyword.")
						}
						optionDataRef.current = [...AllObject, ...orderMfg]
						setProfileString({ ...profileString })
					}
				} else {
					const orderMfg = Manufacturer.sort((a, b) => (a.mfg ?? '').localeCompare(b.mfg ?? ''));
					optionDataRef.current = [...AllObject, ...orderMfg]
					setProfileString({ ...profileString })
				}

			}
		}

	}


	/* Device MFG: wait for HEAD check so we don't fetch local then remote. */
	useEffect(() => {
		void GetManufacturers("");
	}, [selectedRadio, isDeviceURLAvailable, isDeviceUrlValidated])



	/* Expands manufacturer/eqtype nodes; product nodes have no Front/Rear view children. */
	const handleNodeExpand = async (expandedNodeKeys: Key[], info: IExpandedNodeInfo, selectedTabName: string) => {
		try {
			if (info?.node.treetype === "Product") {
				if (selectedTabName === 'related') {
					setDefaultExpandedKeysRelated(expandedNodeKeys);
				} else {
					setDefaultExpandedKeysResult(expandedNodeKeys);
				}
				return;
			}

			const nodeInfo = info.node.children.length ? info.node.children[0] : info.node
			const seletedNodeInfo: ISelectedNodeInfo = {
				event: "auto-select",
				selected: true,
				node: nodeInfo,
				selectedNodes: [nodeInfo],
			}
			handleNodeSelectTree([nodeInfo.key], seletedNodeInfo, expandedNodeKeys, selectedTabName)
		} catch (error) {
			console.error('DeviceModel: handleNodeExpand failed', error)
		}
	}

	/* Placeholder for confirm-dialog yes action (no-op). */
	function handleConfirmYesClick(): void {
	}

	/* Closes the no-results confirm dialog. */
	function handleConfirmDialogClose(): void {
		setDeleteOpen(false);
	}

	/* Starts drag from Result tree or sets inbound asset transfer data. */
	const handleDragStart = (info: NodeDragEventParams<ITreeNode>) => {
		if (info.event) {
			if (info.event.dataTransfer) {
				const data = {
					eqid: info.node.EQID,
					id: 'EQID',
				}
				info.event.dataTransfer.setData("application/json", JSON.stringify(data));

				return;
			}

		}
		// setDragItem(
		// 	{
		// 		source: "devicemodel",
		// 		node: info.node,
		// 		subSource: selectedRadio ?? DeviceModelFEnums.NetZoomDeviceLibrary,
		// 		sourceTreeData: treeDataResult,
		// 		MorePropertyData: propertyTabData
		// 	}
		// )
	}



	/* Clears drag state when tree drag ends (handled by drag context). */
	const handleDragEnd = () => {
	}

	const effectiveLeftPaneTabs = useMemo<IActionLabelTabs>(() => ({
		...leftPaneTabs,
		labels: treeDataRelated.length > 0
			? [...leftPaneTabs.labels, { label: 'Related', tooltip: 'Related tab' }]
			: leftPaneTabs.labels,
	}), [treeDataRelated.length]);

	return (
		<div className='nz-device-model' key={props.uniqueName} >
			<Splitter className='nz-device-model-splitter' >
				<SplitterPanel size={50} minSize={50} className='nz-left-side-pane' >
					<div className='nz-left-side-container'>
						{treeDataResult.length > 0 ?
							<ActionLabelTabs {...effectiveLeftPaneTabs} selectedTabName={leftPaneSelectedTab} handleMouse={handleMouseEventForLeftPaneTabs} />
							: <ActionLabelTabs {...onlySearchTab} selectedTabName={leftPaneSelectedTab} handleMouse={handleMouseEventForLeftPaneTabs} />}
						{libraryDocumentSource && <div className='nz-device-model-overlay-pane' title={libraryDocumentSource.tooltip}>
							<OverlayTab
								uniqueName={`${props.uniqueName}-device-model-source-overlay`}
								tabs={[]}
								selectedTabName=''
								tabAlignment='horizontal'
								headerText={libraryDocumentSource.label}
								hideDrager={true}
							/>
						</div>}
						<div className={`nz-tabs-output-container`}>
							<div className={`nz-search-tab ${leftPaneSelectedTab === deviceModelTabs.Search ? "nz-display-block" : "nz-display-none"}`}>
								{profileString && optionDataRef.current && props.selectedNode && <SearchTab
									uniqueName="searchTab"
									optionData={optionDataRef.current}
									formControls={formControls}
									profileString={profileString}
									searchTypeValue={selectedRadio}
									errorMessage={errorMessage}
									selectedNode={props.selectedNode}
									featureId={props.featureId}
									treeData={props.treeData}
									isLensDirty={isLensDirty}
									ShowOnlyLibraryRadioB={props.ShowOnlyLibraryRadioB ?? false}
									isDisableForm={disableFromWhileSearching}
									handleValueChangeRadio={handleValueChange}
									handleLensMouse={handleLensMouse}
									searchValueChange={(value: string) => {

										setShowMessage(false)
										setErrorMessage('')
										if (value === '') {
											GetManufacturers("")
										}
										setLeftPaneSelectedTab(deviceModelTabs.Search)
										setSearchText(value)
									}}
									handeleValueChangeForForm={handleValueChangeForForm}
									searchText={searchText} />}
							</div>
							<div className={`nz-search-tab nz-search-tab-container ${leftPaneSelectedTab === deviceModelTabs.Result ? "nz-display-flex" : "nz-display-none"}`}>
								{disableFromWhileSearching ?
									<div className='nz-result-pane-loading'>
										<Label uniqueName={'Loading'} label={'Loading...'} />
									</div>
									:
									<>
										{treeDataResult && <ResultTab
											uniqueName={`${props.uniqueName}-result-tab`}
											treeData={treeDataResult}
											defaultExpandedKeys={defaultExpandedKeysResult}
											defaultSelectedKeys={defaultSelectedKeysResult}
											treeProps={treeProps}
											handleNodeSelect={(selectedKeys: Key[], info: ISelectedNodeInfo, expandedKeys: Key[]) => {
												handleNodeSelectTree(selectedKeys, info, expandedKeys, "result")
											}}
											handleNodeExpand={(expandedNodeKeys: Key[], info: IExpandedNodeInfo) => {
												handleNodeExpand(expandedNodeKeys, info, "result")
											}}
											canAllowDragDrop={canAllowTreeDrag}
											handleDragStart={handleDragStart}
											handleDragEnd={handleDragEnd}
										/>}
										{showMessage && <div className="nz-info-result-tab">
											More than 50 records found. Please narrow your search.
										</div>}
									</>}
							</div>
							<div className={`nz-search-tab ${leftPaneSelectedTab === 'Related' ? "nz-display-block" : "nz-display-none"}`}>
								{isLoadingRelated ? (
									<div className='nz-result-pane-loading'>
										<Label uniqueName={`${props.uniqueName}-related-loading`} label={'Loading...'} />
									</div>
								) : treeDataRelated.length > 0 ? (
									<ResultTab
										uniqueName={`${props.uniqueName}-related-tab`}
										treeData={treeDataRelated}
										defaultExpandedKeys={defaultExpandedKeysRelated}
										defaultSelectedKeys={defaultSelectedKeysRelated}
										treeProps={treeProps}
										handleNodeSelect={(selectedKeys: Key[], info: ISelectedNodeInfo, expandedKeys: Key[]) => {
											handleNodeSelectTree(selectedKeys, info, expandedKeys, "related")
										}}
										handleNodeExpand={(expandedNodeKeys: Key[], info: IExpandedNodeInfo) => {
											handleNodeExpand(expandedNodeKeys, info, "related")
										}}
										canAllowDragDrop={canAllowTreeDrag}
										handleDragStart={handleDragStart}
										handleDragEnd={handleDragEnd}
									/>
								) : (
									<div className='nz-wh-100 nz-d-flex-hv-left'>
										<Label uniqueName={`${props.uniqueName}-related-nodata`} label='No related data found' />
									</div>
								)}
							</div>
						</div>
					</div>

				</SplitterPanel>
				<SplitterPanel minSize={10}>
					<div className='nz-result-pane-container'>
						{propertyTabData.length > 0 && <ActionLabelTabs {...rightPaneTabs} selectedTabName={rightPaneSelectedTab} handleMouse={handleMouseEventForRightPaneTabs} />}
						<div className={`nz-tabs-output-container`}>
							<div className={`nz-Property-tab ${rightPaneSelectedTab === deviceModelTabs.Property ? "nz-display-block" : "nz-display-none"}`}>
								{propertyTabData && selectedTabViewName && defaultSelectedNodeInfo && (defaultSelectedNodeInfo?.node.treetype === "Product" || defaultSelectedNodeInfo?.node.treetype === "View")
									&& <PropertyTab
										uniqueName={`${props.uniqueName}-Property-tab`}
										propertyData={propertyTabData}
										views={views}
										selectedRadio={selectedRadio}
										selectedTabName={selectedTabViewName === "F" || selectedTabViewName === "Front" ? 'Front' : "Rear"} featureId={''} />

								}
							</div>
						</div>
					</div>
				</SplitterPanel>
			</Splitter>
			<YesNoFormContainer
				isOpen={deleteOpen}
				uniqueName={props.uniqueName}
				message={confirmMessage}
				showOkButton={showOkButtonOnly}
				handleYesButtonClick={handleConfirmYesClick}
				handleNoButtonClick={handleConfirmDialogClose}
				handleOkButtonClick={() => {
					setConfirmMessage("");
					setDeleteOpen(false);
				}}
			/>
		</div >
	)
}

export { DeviceModel };
export type { IDeviceModel, IExternalSearch };
