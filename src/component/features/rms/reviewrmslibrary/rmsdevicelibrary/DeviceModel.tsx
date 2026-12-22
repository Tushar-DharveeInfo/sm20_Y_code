
import { useEffect, useMemo, useRef, useState } from 'react'
import { Splitter, SplitterPanel } from 'primereact/splitter';

import { Key } from 'rc-tree/lib/interface';
import { useStatusBarContext } from '../../../../shared/context/hooks/StatusBarHooks';
import { useMainAppContext } from '../../../../shared/context/hooks/MainAppHooks';
import '../../../tickets/devicelibrary/devicemodel/DeviceModel.css'
import { deviceModelTabs } from '../../../../constants/Feature';
import { IFeatureTree, ITreeForHierarchicalDataContainer } from '../../../../shared/allinterface/tree/ITreeForHierarchicalDataContainer';
import { IExpandedNodeInfo, ISelectedNodeInfo } from '../../../../shared/allinterface/tree/ITreeControl';
import { ITreeNode } from '../../../../shared/allinterface/tree/ITreeControl';
import { ResultTab } from '../../../tickets/devicelibrary/devicemodel/ResultTab';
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
	IDeviceWildSearchItem,
	IExternalSearch,
	IFilterMfgEntry,
	IFlatTreeFormattedRow,
	IFileObject,
	IJsonDataMap,
	IMfgAcronymItem,
	IPropertyTabData,
	IShapeRecord,
	JsonRecord,
} from './IDeviceModel';
import { DeviceModelFEnums } from '../../../alldefaultprops/devicemodel/DeviceModelEnums'
import {
	RmsRecord,
	extractAttributes,
	extractEqType,
	extractEqid,
	extractMfgAcronym,
	extractMfgDesc,
	extractMfgName,
	extractProdLine,
	extractProdNo,
	extractRelatedEqid,
	getAllMfg,
	getEQIDDetails,
	getRelatedEQID,
	getShape,
	getMfgEQTypes,
	getMfgProdNo,
	getMfgProductLine,
	searchKeyword,
	downloadRmsFileText,
	buildShapeSvgPath,
} from './RmsDeviceLibraryApi';
import { FnGetSearchResults, transformDeviceData } from '../../../../shared/allcommon/devicemodel/FnExtractKeyObjects';
import { FnGetKeyFromEntId } from '../../../../shared/allcommon/tree/FnGetKeyFromEntId';
import { FnGetEnvVariableByKey } from '../../../../appcontainer/allcommon/FnGetEnvVariableByKey';
import { envVarEnums } from '../../../../appcontainer/alldefaultprops/DefaultPropsAppContainer';
import { YesNoFormContainer } from '../../../../shared/basic/yesnoformcontainer/YesNoFormContainer';
import '@n20a/libform/style.css'
import { NodeDragEventParams } from 'rc-tree/lib/contextTypes';
import { Label } from '../../../../shared/basic/label/Label';

/* Maps a ShapeID or ViewShortName to its short code and display label (Front, Rear, Top, Icon, 3D, etc.). */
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
};

const getShapeViewMeta = (shapeIdOrShort: string): { shortName: string; label: string } => {
	const trimmed = shapeIdOrShort?.trim() ?? '';
	if (!trimmed) return { shortName: 'F', label: 'Front' };
	const upper = trimmed.toUpperCase();
	if (SHAPE_VIEW_MAP[upper]) return SHAPE_VIEW_MAP[upper];
	if (!/\s/.test(trimmed)) {
		const suffix = upper.slice(-1);
		if (SHAPE_VIEW_MAP[suffix]) return SHAPE_VIEW_MAP[suffix];
	}
	return { shortName: trimmed, label: trimmed };
};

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

/* Reads a string value from a profile combo field (string or option object), treating "All" as empty. */
const getProfileComboString = (
	raw: IDeviceFormFieldValue | undefined,
	fieldKey: 'prodLine' | 'mty' | 'pno'
): string => {
	if (!raw) return '';
	if (typeof raw === 'string') {
		return raw === 'All' ? '' : raw;
	}
	const option = toDeviceSearchOption(raw);
	if (!option) return '';
	const val = option.value ?? option[fieldKey] ?? option.label ?? '';
	return val === 'All' ? '' : String(val);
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
	const [isDeviceUrlValidated, setIsDeviceUrlValidated] = useState<boolean>(true);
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
	const [isLoadingViews, setIsLoadingViews] = useState<boolean>(false)
	const viewRequestIdRef = useRef<number>(0)
	const eqidDetailsCacheRef = useRef<Map<string, RmsRecord[]>>(new Map())
	const shapeRowsCacheRef = useRef<Map<string, RmsRecord[]>>(new Map())
	const resolvedShapesCacheRef = useRef<Map<string, IShapeRecord[]>>(new Map())
	const svgTextCacheRef = useRef<Map<string, string>>(new Map())
	const relatedTreeCacheRef = useRef<Map<string, ITreeNode[]>>(new Map())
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
	const activeSearchFilterRef = useRef<string>('')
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

	/* Maps RMS EQIDDetails sections (DeviceJson, URLJson, AttrJson, DimJson, etc.) or flat fields into PropertyTab groups. */
	const buildFlatPropertiesGroup = (row: RmsRecord): IPropertyTabData => {
		const sectionLabels: Array<{ key: string; label: string }> = [
			{ key: 'DeviceJson', label: 'Device' },
			{ key: 'AttrJson', label: 'Attributes' },
			{ key: 'DimJson', label: 'Dimensions' },
			{ key: 'PwrHeatTempJson', label: 'Power / Heat / Temp' },
			{ key: 'RackDimJson', label: 'Rack Dimensions' },
			{ key: 'ConnectorsJson', label: 'Connectors' },
			{ key: 'URLJson', label: 'URL' },
		];

		const groups: IPropertyTabData = [];
		for (const { key, label } of sectionLabels) {
			const sectionVal = row[key];
			if (!Array.isArray(sectionVal) || !sectionVal.length) continue;
			const rawFields: Array<{ PName: string; PropertyValue: string; PropertyDescription: string; PropertyLabel: string }> = [];
			sectionVal.forEach((entry, idx) => {
				if (!entry || typeof entry !== 'object') return;
				for (const [fieldKey, fieldVal] of Object.entries(entry as RmsRecord)) {
					if (fieldVal === null || fieldVal === undefined || fieldVal === '') continue;
					const suffix = sectionVal.length > 1 ? ` (${idx + 1})` : '';
					rawFields.push({
						PName: `${fieldKey}${suffix}`,
						PropertyValue: String(fieldVal),
						PropertyDescription: fieldKey,
						PropertyLabel: `${fieldKey}${suffix}`,
					});
				}
			});
			if (rawFields.length) {
				groups.push({
					TableName: key,
					TableLabel: label,
					Description: label,
					Properties: JSON.stringify(rawFields),
				});
			}
		}
		if (groups.length) return groups;

		const rawFields = Object.entries(row)
			.filter(([key, val]) =>
				!['Properties', 'Views', 'Shapes', 'Related', 'RelatedDevices', 'RelatedEQIDs', 'Details'].includes(key) &&
				val !== null &&
				val !== undefined &&
				typeof val !== 'object'
			)
			.map(([key, val]) => ({
				PName: key,
				PropertyValue: String(val),
				PropertyDescription: key,
				PropertyLabel: key,
			}));
		if (!rawFields.length) return [];
		return [
			{
				TableName: 'EQIDDetails',
				TableLabel: 'EQID Details',
				Description: 'EQID Details',
				Properties: JSON.stringify(rawFields),
			},
		];
	};

	/* Cached wrappers to avoid redundant SP / file-server calls when switching between Product and View nodes. */
	const getCachedEqidDetails = async (eqid: string): Promise<RmsRecord[]> => {
		const cached = eqidDetailsCacheRef.current.get(eqid);
		if (cached) return cached;
		const rows = await getEQIDDetails(eqid);
		if (rows.length > 0) {
			eqidDetailsCacheRef.current.set(eqid, rows);
		}
		return rows;
	};

	const getCachedShapeRows = async (eqid: string): Promise<RmsRecord[]> => {
		const cached = shapeRowsCacheRef.current.get(eqid);
		if (cached) return cached;
		const rows = await getShape(eqid);
		shapeRowsCacheRef.current.set(eqid, rows);
		return rows;
	};

	const getCachedSvgText = async (fileName: string): Promise<string | null> => {
		const key = fileName.trim();
		if (!key) return null;
		const cached = svgTextCacheRef.current.get(key);
		if (cached !== undefined) return cached;
		const svg = await downloadRmsFileText(key);
		if (svg) {
			svgTextCacheRef.current.set(key, svg);
		}
		return svg;
	};

	const getCachedResolvedShapes = async (eqid: string): Promise<IShapeRecord[] | undefined> => {
		const cached = resolvedShapesCacheRef.current.get(eqid);
		if (cached) return cached;
		const shapeRows = await getCachedShapeRows(eqid);
		if (!shapeRows.length) return undefined;
		const resolved = (
			await Promise.all(
				shapeRows.map(async (row) => {
					const shapeId = String(row.ShapeID ?? row.shapeId ?? '').trim();
					if (!shapeId) return null;
					const svgContent = await getCachedSvgText(buildShapeSvgPath(shapeId));
					if (!svgContent) return null;
					const shapeName = String(row.ShapeName ?? row.shapeName ?? '').trim();
					const { shortName } = getShapeViewMeta(shapeName || shapeId);
					return {
						ShapeID: shapeId,
						ViewShortName: shortName,
						bSVG: svgContent,
					} as IShapeRecord;
				})
			)
		).filter((s): s is IShapeRecord => s !== null);
		if (resolved.length) {
			resolvedShapesCacheRef.current.set(eqid, resolved);
		}
		return resolved;
	};

	/* Loads property data, views, and related devices for the selected tree node. */
	const handleShowPropertyTab = async (info: ISelectedNodeInfo, _selectedTabName: string, updatedTreeData?: ITreeNode[]) => {
		try {
			if (info.node.DetailsJson || info.node.NodeType === "Product" || info.node.treetype === "Product" || (!info.node.DetailsJson && info.node.treetype === "View")) {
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

				const eqid = String(info.node.EQID ?? info.node.NodeEntID ?? '');
				const viewRequestId = ++viewRequestIdRef.current;
				const hasCachedShapes = Boolean(eqid && resolvedShapesCacheRef.current.has(eqid));
				if (eqid && !hasCachedShapes) {
					setIsLoadingViews(true);
					if (!selectedTabViewName) {
						setSelectedTabViewName("F");
					}
				} else {
					setIsLoadingViews(false);
				}

				// Kick off EQID details, shapes+SVGs, and Related tree in parallel for fast loading
				const detailsPromise = (!details && eqid)
					? getCachedEqidDetails(eqid).catch((error) => {
						console.error('DeviceModel: RMS_spGetEQIDDetails failed', error);
						return [] as RmsRecord[];
					})
					: Promise.resolve(null);

				const shapesPromise: Promise<IShapeRecord[] | undefined> = eqid
					? getCachedResolvedShapes(eqid).catch((err) => {
						console.error('DeviceModel: RMS_spGetShape failed', err);
						return undefined;
					})
					: Promise.resolve(undefined);

				const isProductNoNode =
					info.node.treetype === 'Product' ||
					info.node.treetype === 'ProductNumber' ||
					info.node.NodeType === 'Product';
				if (_selectedTabName !== 'related') {
					if (eqid && isProductNoNode) {
						void loadRelatedEqidTree(eqid);
					} else {
						void loadRelatedEqidTree('');
					}
				}

				const spDetails = await detailsPromise;
				if (!details && spDetails && spDetails.length > 0) {
					details = spDetails;
				}

				if (details && isRecord(details) && details.Details) {
					details = details.Details as JsonRecord[] | JsonRecord
				}
				const detailArray = Array.isArray(details) ? details : details ? [details] : [];
				if (detailArray.length) {
					const firstDetail = detailArray[0] as RmsRecord;

					if (firstDetail.Properties) {
						let property: unknown = typeof firstDetail.Properties === "string" ? parseJsonString(firstDetail.Properties as string) : firstDetail.Properties
						if (Array.isArray(property) && property.length) {
							const propertyJson = typeof property[0].PropertyJSON === "string" ? parseJsonString(property[0].PropertyJSON as string) : property[0].PropertyJSON
							let data = transformDeviceData(propertyJson)
							setPropertyTabData(data)
						} else {
							setPropertyTabData(buildFlatPropertiesGroup(firstDetail))
						}
					} else {
						setPropertyTabData(buildFlatPropertiesGroup(firstDetail))
					}

					// Populate Views & Shapes via parallel RMS_spGetShape -> buildShapeSvgPath -> fileServerApi
					let name = info.node.Name
					if (info.node.treetype === "View" && updatedTreeData && info.node.parentEntID) {
						const parentNode = FnGetKeyFromEntId(updatedTreeData, info.node.parentEntID, true)
						if (parentNode.node && parentNode.node.node.Name) {
							name = parentNode.node.node.Name as string
						}
					}

					let shapes = await shapesPromise;

					// Resolve any shape whose bSVG or FileName/SVGFile points to an .svg file on the file server
					if (shapes?.length) {
						shapes = await Promise.all(
							shapes.map(async (shape) => {
								const rec = shape as unknown as RmsRecord;
								const inlineSvg = shape.bSVG?.trim() ?? '';
								if (inlineSvg.startsWith('<')) {
									return shape;
								}
								const svgFileName =
									(inlineSvg.toLowerCase().endsWith('.svg') ? inlineSvg : '') ||
									String(rec.SVGFile ?? rec.FileName ?? rec.ShapeFile ?? rec.ShapePath ?? '');
								if (svgFileName) {
									const downloadedSvg = await getCachedSvgText(svgFileName);
									if (downloadedSvg) {
										return { ...shape, bSVG: downloadedSvg };
									}
								}
								return shape;
							})
						);
					} else {
						// Direct SVG file fields on the EQID detail record (e.g. FrontSVG / RearSVG / SVGFile)
						const directSvgFields: Array<{ key: string; view: string }> = [
							{ key: 'FrontSVG', view: 'F' },
							{ key: 'RearSVG', view: 'R' },
							{ key: 'SVGFile', view: 'F' },
							{ key: 'FileName', view: 'F' },
						];
						const resolvedDirectShapes = (
							await Promise.all(
								directSvgFields.map(async ({ key, view }) => {
									const val = typeof firstDetail[key] === 'string' ? (firstDetail[key] as string).trim() : '';
									if (!val) return null;
									const svgContent = val.startsWith('<') ? val : await getCachedSvgText(val);
									if (!svgContent) return null;
									return {
										ShapeID: `${eqid}_${view}`,
										ViewShortName: view,
										bSVG: svgContent,
									} as IShapeRecord;
								})
							)
						).filter((s): s is IShapeRecord => s !== null);
						if (resolvedDirectShapes.length) {
							shapes = resolvedDirectShapes;
							resolvedShapesCacheRef.current.set(eqid, resolvedDirectShapes);
						}
					}

					if (shapes?.length) {
						const viewTabs = createViewsForShape(shapes, (name as string) || eqid)
						const frontTabLabel = viewTabs.find((v) => v.tab.label.toLowerCase().includes('front'))?.tab.label;
						if (info.node.treetype === "View") {
							const viewMeta = getShapeViewMeta(String(info.node.ViewShortName ?? info.node.Name ?? 'F'));
							setSelectedTabViewName(viewMeta.label || frontTabLabel || viewTabs[0]?.tab.label || '2D Front View')
						} else {
							setSelectedTabViewName(frontTabLabel || viewTabs[0]?.tab.label || '2D Front View')
						}
						setView([...viewTabs])
					} else {
						setSelectedTabViewName("2D Front View")
						setView([])
					}
					if (viewRequestId === viewRequestIdRef.current && isMountedRef.current) {
						setIsLoadingViews(false);
					}
				} else {
					setPropertyTabData([])
					setTreeDataRelated([])
					setDefaultExpandedKeysRelated([])
					setDefaultSelectedKeysRelated([])
					setView([])
					if (viewRequestId === viewRequestIdRef.current && isMountedRef.current) {
						setIsLoadingViews(false);
					}
				}
			} else {
				setPropertyTabData([])
				setView([])
				if (_selectedTabName !== 'related') {
					void loadRelatedEqidTree('')
				}
			}
		} catch (error) {
			console.error('DeviceModel: handleShowPropertyTab failed', error)
			if (isMountedRef.current) {
				setIsLoadingViews(false);
			}
		}
	}

	/* Maps shape records into view tabs for the Property panel. */
	function createViewsForShape(data: IShapeRecord[], selectedEqid: string): IView[] {
		return data
			.filter((item): item is IShapeRecord & { ViewShortName: string } =>
				typeof item.ViewShortName === 'string' && item.ViewShortName.length > 0
			)
			.sort((a, b) => a.ViewShortName.localeCompare(b.ViewShortName))
			.map(item => {
				const { label } = getShapeViewMeta(item.ViewShortName);
				return {
					svg: item.bSVG?.trim() ?? "",
					viewTitle: selectedEqid,
					uniqueName: `svg_${item.ShapeID}_${item.ViewShortName}`,
					tab: {
						label,
						tooltip: label,
					},
				};
			});
	}

	/* Maps RMS_spGetEQIDDetails rows into an IDeviceEqTypeRecord for tree building. */
	const mapEqidDetailsToRecord = (relEqid: string, detailsRows: RmsRecord[]): IDeviceEqTypeRecord | null => {
		if (!detailsRows.length) return null;
		let firstDetail: RmsRecord = detailsRows[0];
		if (firstDetail.Details && typeof firstDetail.Details === 'object' && !Array.isArray(firstDetail.Details)) {
			firstDetail = firstDetail.Details as RmsRecord;
		} else if (Array.isArray(firstDetail.Details) && firstDetail.Details.length > 0) {
			firstDetail = firstDetail.Details[0] as RmsRecord;
		}

		let deviceObj: RmsRecord = firstDetail;
		const rawDeviceJson = firstDetail.DeviceJson;
		if (typeof rawDeviceJson === 'string' && rawDeviceJson.trim()) {
			try {
				const parsed = JSON.parse(rawDeviceJson);
				if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object') {
					deviceObj = parsed[0] as RmsRecord;
				} else if (parsed && typeof parsed === 'object') {
					deviceObj = parsed as RmsRecord;
				}
			} catch {
				// Fallback to firstDetail
			}
		} else if (Array.isArray(rawDeviceJson) && rawDeviceJson.length > 0 && typeof rawDeviceJson[0] === 'object') {
			deviceObj = rawDeviceJson[0] as RmsRecord;
		} else if (rawDeviceJson && typeof rawDeviceJson === 'object' && !Array.isArray(rawDeviceJson)) {
			deviceObj = rawDeviceJson as RmsRecord;
		}

		const resolvedEqid = extractEqid(deviceObj) || extractEqid(firstDetail) || relEqid;
		const mfg = extractMfgName(deviceObj) || extractMfgName(firstDetail) || 'Unknown';
		const pl = extractProdLine(deviceObj) || extractProdLine(firstDetail);
		const mty = extractEqType(deviceObj) || extractEqType(firstDetail) || 'Equipment';
		const pno = extractProdNo(deviceObj) || extractProdNo(firstDetail) || resolvedEqid;
		const md = extractMfgDesc(deviceObj) || extractMfgDesc(firstDetail);
		const attrib = extractAttributes(deviceObj) || extractAttributes(firstDetail);
		const entid = String(deviceObj.EntID ?? firstDetail.EntID ?? resolvedEqid);

		return {
			id: resolvedEqid,
			mfg,
			pl,
			mty,
			pno,
			md,
			Attrib: attrib,
			ty: 'Equipment',
			entid,
			details: JSON.stringify(detailsRows),
		};
	};

	/* Fetches related EQIDs, calls RMS_spGetEQIDDetails in parallel, and builds the Related tab tree. */
	const loadRelatedEqidTree = async (eqid: string) => {
		const requestId = ++relatedRequestIdRef.current;
		if (!eqid) {
			setTreeDataRelated([]);
			setDefaultExpandedKeysRelated([]);
			setDefaultSelectedKeysRelated([]);
			setIsLoadingRelated(false);
			if (leftPaneSelectedTab === 'Related') {
				setLeftPaneSelectedTab(deviceModelTabs.Result);
			}
			return;
		}

		const cachedRelatedTree = relatedTreeCacheRef.current.get(eqid);
		if (cachedRelatedTree) {
			if (cachedRelatedTree.length === 1) {
				const expandedKeysData = await FnGetAutoExpandNodeKeys(cachedRelatedTree);
				if (requestId !== relatedRequestIdRef.current || !isMountedRef.current) return;
				setDefaultExpandedKeysRelated(expandedKeysData?.keysToExpand ?? []);
				setDefaultSelectedKeysRelated(expandedKeysData?.nodeToSelect ? [expandedKeysData.nodeToSelect.key] : []);
			} else {
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated(cachedRelatedTree[0] ? [cachedRelatedTree[0].key] : []);
			}
			setTreeDataRelated(cachedRelatedTree);
			setIsLoadingRelated(false);
			if (!cachedRelatedTree.length && leftPaneSelectedTab === 'Related') {
				setLeftPaneSelectedTab(deviceModelTabs.Result);
			}
			return;
		}

		setIsLoadingRelated(true);
		try {
			const parsedRelated = await getRelatedEQID(eqid);
			if (requestId !== relatedRequestIdRef.current || !isMountedRef.current) return;

			const uniqueRelatedEqids = Array.from(
				new Set(parsedRelated.map(extractRelatedEqid).filter(Boolean))
			);

			if (!uniqueRelatedEqids.length) {
				relatedTreeCacheRef.current.set(eqid, []);
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
				if (leftPaneSelectedTab === 'Related') {
					setLeftPaneSelectedTab(deviceModelTabs.Result);
				}
				return;
			}

			const detailResults = await Promise.all(
				uniqueRelatedEqids.map((relEqid) =>
					getCachedEqidDetails(relEqid)
						.then((rows) => ({ relEqid, rows }))
						.catch((err) => {
							console.error(`DeviceModel: RMS_spGetEQIDDetails failed for ${relEqid}`, err);
							return { relEqid, rows: [] as RmsRecord[] };
						})
				)
			);
			if (requestId !== relatedRequestIdRef.current || !isMountedRef.current) return;

			const relatedRecords = detailResults
				.map(({ relEqid, rows }) => mapEqidDetailsToRecord(relEqid, rows))
				.filter((rec): rec is IDeviceEqTypeRecord => rec !== null);

			if (!relatedRecords.length) {
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
				if (leftPaneSelectedTab === 'Related') {
					setLeftPaneSelectedTab(deviceModelTabs.Result);
				}
				return;
			}

			const flatRows = await formatDataForFlatTree(relatedRecords);
			const hierarchyData = await FnConvertFlatDataToHierarchyData({ deviceModel: flatRows }, null);
			if (requestId !== relatedRequestIdRef.current || !isMountedRef.current) return;

			if (hierarchyData) {
				const updatedTreeData = FnUpdateNodeWithTitleAndIcon(hierarchyData, treeProps.featureTreeProps, props.featureId);
				relatedTreeCacheRef.current.set(eqid, updatedTreeData);
				if (updatedTreeData.length === 1) {
					const expandedKeysData = await FnGetAutoExpandNodeKeys(updatedTreeData);
					if (requestId !== relatedRequestIdRef.current || !isMountedRef.current) return;
					setDefaultExpandedKeysRelated(expandedKeysData?.keysToExpand ?? []);
					setDefaultSelectedKeysRelated(expandedKeysData?.nodeToSelect ? [expandedKeysData.nodeToSelect.key] : []);
				} else {
					setDefaultExpandedKeysRelated([]);
					setDefaultSelectedKeysRelated(updatedTreeData[0] ? [updatedTreeData[0].key] : []);
				}
				setTreeDataRelated(updatedTreeData);
			} else {
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
			}
		} catch (err) {
			console.error('DeviceModel: loadRelatedEqidTree failed', err);
			if (requestId === relatedRequestIdRef.current && isMountedRef.current) {
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
			}
		} finally {
			if (requestId === relatedRequestIdRef.current && isMountedRef.current) {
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
			setDefaultExpandedKeysRelated(expandedKeys);
			setDefaultSelectedKeysRelated([info.node.key]);
		} else {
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
				void loadRelatedEqidTree('')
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
	const handleValueChange = (value: string, name: string, isDefault?: boolean | undefined) => {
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

				if (!nodeObj.details && data.length === 1 && unicMfgEQType.length === 1 && element.id) {
					let detailsObj: JsonRecord[] | null = null;
					try {
						const spDetails = await getEQIDDetails(element.id);
						if (spDetails.length > 0) {
							detailsObj = spDetails;
						}
					} catch (error) {
						console.error('DeviceModel: failed to fetch RMS details for flat tree', error);
						detailsObj = null;
					}
					if (detailsObj && Array.isArray(detailsObj) && detailsObj.length) {
						const detail = detailsObj[0];
						nodeObj = { ...nodeObj, Views: detail.Views as string, details: JSON.stringify(detailsObj) }
					}
				}
				if (nodeObj) {
					const prodLine = String(nodeObj.pl ?? '').trim();
					const eqTypeParentId = prodLine ? `${nodeObj.mfg}##${prodLine}` : `${nodeObj.mfg}`;
					const eqTypeEntId = prodLine ? `${nodeObj.mfg}##${prodLine}##${nodeObj.mty}` : `${nodeObj.mfg}##${nodeObj.mty}`;
					formattedData.push({
						ManufacturerName: nodeObj.mfg,
						ManufacturerNodeType: "Manufacturer",
						ManufacturerEntID: `${nodeObj.mfg}`,
						ManufacturerHasChildren: Boolean(prodLine || nodeObj.mty),
						...(prodLine
							? {
								ProductLineName: prodLine,
								ProductLineNodeType: "EqType",
								ProductLineEntID: `${nodeObj.mfg}##${prodLine}`,
								ProductLineParentID: `${nodeObj.mfg}`,
								ProductLineHasChildren: nodeObj.mty ? true : false,
							}
							: {}),
						EqtypeName: nodeObj.mty,
						EqtypeNodeType: nodeObj.ty,
						EqtypeEntID: eqTypeEntId,
						EqtypeParentID: eqTypeParentId,
						EqtypeHasChildren: nodeObj.pno ? true : false,
						EqtypeDeviceEntId: nodeObj.entid,
						ProductEntID: nodeObj.id,
						ProductEQID: nodeObj.id,
						ProductEQType: nodeObj.ty,
						ProductName: nodeObj.pno,
						ProductDescription: nodeObj.md,
						ProductAttrib: nodeObj.Attrib,
						ProductDetailsJson: nodeObj.details,
						ProductParentID: eqTypeEntId,
						ProductNodeType: "Product",
						ProductHasChildren: true,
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
			void loadRelatedEqidTree('');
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
	/* Converts RMS_spGetMfgProdNo rows into IDeviceEqTypeRecord[] for Result tree. */
	const mapRmsProdNoRowsToRecords = (
		rows: RmsRecord[],
		fallbackMfg: string,
		fallbackEqType: string,
		fallbackProdLine?: string
	): IDeviceEqTypeRecord[] =>
		rows.map((row) => {
			const eqid = extractEqid(row);
			return {
				id: eqid,
				mfg: extractMfgName(row) || fallbackMfg,
				pl: extractProdLine(row) || fallbackProdLine || '',
				mty: extractEqType(row) || fallbackEqType,
				pno: extractProdNo(row),
				md: extractMfgDesc(row),
				Attrib: extractAttributes(row),
				ty: 'Equipment',
				entid: eqid,
			};
		});

	/* Fetches all Equipment Types and Product Numbers for one Product Line in parallel. */
	const fetchRecordsForProdLine = async (mfg: string, plName: string): Promise<IDeviceEqTypeRecord[]> => {
		const eqTypeRows = await getMfgEQTypes(mfg, plName);
		const perEqType = await Promise.all(
			eqTypeRows.map(async (eqRow) => {
				const rowEqid = extractEqid(eqRow);
				const rowMty = extractEqType(eqRow);
				if (rowEqid) {
					return mapRmsProdNoRowsToRecords([eqRow], mfg, rowMty, plName);
				}
				if (rowMty) {
					const prodRows = await getMfgProdNo(mfg, plName, rowMty);
					return mapRmsProdNoRowsToRecords(prodRows, mfg, rowMty, plName);
				}
				return [];
			})
		);
		return perEqType.flat();
	};

	/* Builds Manufacturer tree nodes from RMS_spSearchKeyword (Name="", Type=""). */
	const buildSearchMfgNodes = (rows: RmsRecord[]): ITreeNode[] => {
		const seen = new Set<string>();
		const rawNodes: ITreeNode[] = [];
		for (const row of rows) {
			const mfgName = extractMfgName(row);
			if (!mfgName || seen.has(mfgName)) continue;
			seen.add(mfgName);
			rawNodes.push({
				key: `search_mfg##${mfgName}`,
				title: mfgName,
				Name: mfgName,
				NodeEntID: mfgName,
				NodeEntityname: mfgName,
				parentEntID: null,
				treetype: 'Manufacturer',
				NodeType: 'Manufacturer',
				Type: 'Manufacturer',
				Description: String(row.Description ?? mfgName),
				icon: null,
				HasChildren: 1,
				isLeaf: false,
				children: [],
				stepNo: 1,
			});
		}
		rawNodes.sort((a, b) => String(a.Name ?? '').localeCompare(String(b.Name ?? '')));
		return rawNodes.length
			? FnUpdateNodeWithTitleAndIcon(rawNodes, treeProps.featureTreeProps, props.featureId)
			: [];
	};

	/* Builds ProductLine tree nodes from RMS_spSearchKeyword (Type="productline"). */
	const buildSearchProdLineNodes = (rows: RmsRecord[], mfgName: string, parentKey: Key): ITreeNode[] => {
		const seen = new Set<string>();
		const rawNodes: ITreeNode[] = [];
		for (const row of rows) {
			const plName = extractProdLine(row);
			if (!plName || seen.has(plName)) continue;
			seen.add(plName);
			rawNodes.push({
				key: `search_pl##${mfgName}##${plName}`,
				title: plName,
				Name: plName,
				NodeEntID: `${mfgName}##${plName}`,
				NodeEntityname: mfgName,
				parentEntID: String(parentKey),
				treetype: 'ProductLine',
				NodeType: 'EqType',
				Type: 'ProductLine',
				Description: plName,
				icon: null,
				HasChildren: 1,
				isLeaf: false,
				children: [],
				stepNo: 2,
				prodLine: plName,
				mfgName,
			} as ITreeNode);
		}
		rawNodes.sort((a, b) => String(a.Name ?? '').localeCompare(String(b.Name ?? '')));
		return rawNodes.length
			? FnUpdateNodeWithTitleAndIcon(rawNodes, treeProps.featureTreeProps, props.featureId)
			: [];
	};

	/* Builds Product/Device tree nodes from RMS_spSearchKeyword (Type="Device"). */
	const buildSearchDeviceNodes = (rows: RmsRecord[], mfgName: string, parentKey: Key): ITreeNode[] => {
		const seen = new Set<string>();
		const rawNodes: ITreeNode[] = [];
		for (const row of rows) {
			const eqid = extractEqid(row);
			const prodNo = extractProdNo(row);
			const eqType = extractEqType(row);
			const desc = extractMfgDesc(row);
			const label = prodNo || eqid;
			if (!label) continue;
			const uniq = eqid || label;
			if (seen.has(uniq)) continue;
			seen.add(uniq);
			rawNodes.push({
				key: `search_dev##${uniq}`,
				title: label,
				Name: label,
				NodeEntID: eqid || uniq,
				NodeEntityname: mfgName,
				parentEntID: String(parentKey),
				EQID: eqid,
				EQType: eqType,
				treetype: 'Product',
				NodeType: 'Product',
				Type: 'Product',
				Description: desc || label,
				icon: null,
				HasChildren: eqid ? 1 : 0,
				isLeaf: !eqid,
				children: [],
				stepNo: 3,
			});
		}
		rawNodes.sort((a, b) => String(a.Name ?? '').localeCompare(String(b.Name ?? '')));
		return rawNodes.length
			? FnUpdateNodeWithTitleAndIcon(rawNodes, treeProps.featureTreeProps, props.featureId)
			: [];
	};

	/* Recursively auto-expands single-child nodes in RMS_spSearchKeyword Result tree until >1 children or Product is reached. */
	const autoExpandKeywordNode = async (
		startNode: ITreeNode,
		filter: string,
		baseKeys: Key[]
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
			let children: ITreeNode[] = [];
			if (currentNode.treetype === 'Manufacturer') {
				const mfgName = String(currentNode.Name ?? currentNode.NodeEntID ?? '').trim();
				const rows = await searchKeyword(filter, mfgName, 'productline');
				children = buildSearchProdLineNodes(rows, mfgName, currentNode.key);
			} else if (currentNode.treetype === 'ProductLine') {
				const mfgName = String((currentNode as unknown as { mfgName?: string }).mfgName ?? currentNode.NodeEntityname ?? '').trim();
				const plName = String((currentNode as unknown as { prodLine?: string }).prodLine ?? currentNode.Name ?? '').trim();
				const rows = await searchKeyword(filter, `${mfgName}|${plName}`, 'Device');
				children = buildSearchDeviceNodes(rows, mfgName, currentNode.key);
			} else {
				break;
			}

			patches.push({ parentKey: currentNode.key, children });

			if (children.length === 1) {
				const onlyChild = children[0];
				if (onlyChild.treetype === 'Product') {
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
	};

	/* Runs keyword or filtered search via RMS SPs and populates the Result tab tree. */
	const handleLensMouse = async (selectedRtmValue: string, searchKeywords?: string) => {
		try {
			setLeftPaneSelectedTab(deviceModelTabs.Result)
			const mfg = getProfileManufacturerValue(profileString)
			const prodLineFromProfile = getProfileComboString(profileString["Product Line"], 'prodLine')
			const eqtype = getProfileComboString(profileString["Equipment Type"], 'mty')
			const prod = getProfileComboString(profileString["Product Number"], 'pno')
			const keywordsToSearch = (searchKeywords ?? searchText)?.trim() ?? ""
			const andOrFlag: "AND" | "OR" = selectedRtmValue.toLowerCase() === 'or' ? "OR" : "AND"

			props.saveSearchCriteria?.(keywordsToSearch, andOrFlag, mfg, eqtype, prod)

			SetDisableFromWhileSearching(true)
			statusBarContext.setIsLoading(true)
			statusBarContext.setLoadingLabel?.('Searching...')

			if (keywordsToSearch) {
				const filterParts = [keywordsToSearch];
				if (prod) {
					filterParts.push(`P:${prod}`);
				}
				const effectiveFilter = filterParts.join(';');
				activeSearchFilterRef.current = effectiveFilter;

				let rootNodes: ITreeNode[] = [];
				let expandedKeys: Key[] = [];
				let targetNode: ITreeNode | null = null;

				if (mfg && prodLineFromProfile) {
					// Both Manufacturer and Product Line selected -> pass Name="mfg|prodLine", Type="Device"
					const mfgNodeList = buildSearchMfgNodes([{ Name: mfg }]);
					const mfgNode = mfgNodeList[0];
					const plNodeList = buildSearchProdLineNodes([{ MfgProdLine: prodLineFromProfile }], mfg, mfgNode.key);
					const plNode = plNodeList[0];
					const devRows = await searchKeyword(effectiveFilter, `${mfg}|${prodLineFromProfile}`, 'Device');
					let devNodes = buildSearchDeviceNodes(devRows, mfg, plNode.key);
					if (eqtype) {
						devNodes = devNodes.filter((n) => String(n.EQType ?? '').toLowerCase() === eqtype.toLowerCase());
					}
					if (devNodes.length > 0) {
						let tree = attachViewChildrenToProductNode([mfgNode], mfgNode.key, [plNode]);
						tree = attachViewChildrenToProductNode(tree, plNode.key, devNodes);
						rootNodes = tree;
						expandedKeys = [mfgNode.key, plNode.key];
						targetNode = devNodes[0];
					}
				} else if (mfg) {
					// Manufacturer selected -> pass Name=mfg, Type="productline"
					const mfgNodeList = buildSearchMfgNodes([{ Name: mfg }]);
					const mfgNode = mfgNodeList[0];
					const plRows = await searchKeyword(effectiveFilter, mfg, 'productline');
					const plNodes = buildSearchProdLineNodes(plRows, mfg, mfgNode.key);
					if (plNodes.length === 1) {
						const { keysToExpand, targetNode: autoTarget, patches } = await autoExpandKeywordNode(
							plNodes[0],
							effectiveFilter,
							[mfgNode.key, plNodes[0].key]
						);
						let tree = attachViewChildrenToProductNode([mfgNode], mfgNode.key, plNodes);
						for (const p of patches) {
							tree = attachViewChildrenToProductNode(tree, p.parentKey, p.children);
						}
						rootNodes = tree;
						expandedKeys = keysToExpand;
						targetNode = autoTarget;
					} else if (plNodes.length > 1) {
						rootNodes = attachViewChildrenToProductNode([mfgNode], mfgNode.key, plNodes);
						expandedKeys = [mfgNode.key];
						targetNode = plNodes[0];
					}
				} else {
					// No Manufacturer selected -> pass Name="", Type=""
					const mfgRows = await searchKeyword(effectiveFilter, '', '');
					const mfgNodes = buildSearchMfgNodes(mfgRows);
					if (mfgNodes.length === 1) {
						const { keysToExpand, targetNode: autoTarget, patches } = await autoExpandKeywordNode(
							mfgNodes[0],
							effectiveFilter,
							[mfgNodes[0].key]
						);
						let tree = mfgNodes;
						for (const p of patches) {
							tree = attachViewChildrenToProductNode(tree, p.parentKey, p.children);
						}
						rootNodes = tree;
						expandedKeys = keysToExpand;
						targetNode = autoTarget;
					} else if (mfgNodes.length > 1) {
						rootNodes = mfgNodes;
						expandedKeys = [];
						targetNode = mfgNodes[0];
					}
				}

				if (!rootNodes.length || !targetNode) {
					setTreeDataResult([]);
					setPropertyTabData([]);
					setTreeDataRelated([]);
					setDefaultExpandedKeysRelated([]);
					setDefaultSelectedKeysRelated([]);
					setView([]);
					setConfirmMessage("No search result found !");
					setShowOkButtonOnly(true);
					setDeleteOpen(true);
					setIsLensDirty(false);
					statusBarContext.setIsLoading(false);
					statusBarContext.setLoadingLabel?.(undefined);
					SetDisableFromWhileSearching(false);
					return;
				}

				const selectedInfo: ISelectedNodeInfo = {
					event: 'auto-select',
					selected: true,
					node: targetNode,
					selectedNodes: [targetNode],
				};
				setTreeDataResult(rootNodes);
				setDefaultExpandedKeysResult(expandedKeys);
				setDefaultSelectedKeysResult([targetNode.key]);
				setDefaultSelectedNodeInfo(selectedInfo);
				if (targetNode.treetype === 'Product') {
					await handleShowPropertyTab(selectedInfo, 'result', rootNodes);
				} else {
					setPropertyTabData([]);
					setView([]);
				}

				setIsLensDirty(false);
				statusBarContext.setIsLoading(false);
				statusBarContext.setLoadingLabel?.(undefined);
				SetDisableFromWhileSearching(false);
				return;
			}

			activeSearchFilterRef.current = '';

			let records: IDeviceEqTypeRecord[] = eqTypeApiDataRef.current ?? [];

			if (mfg && !records.length) {
				if (prodLineFromProfile && eqtype) {
					const prodRows = await getMfgProdNo(mfg, prodLineFromProfile, eqtype);
					records = mapRmsProdNoRowsToRecords(prodRows, mfg, eqtype, prodLineFromProfile);
				} else if (prodLineFromProfile) {
					records = await fetchRecordsForProdLine(mfg, prodLineFromProfile);
				} else {
					const plRows = await getMfgProductLine(mfg);
					const plNames = plRows.map(extractProdLine).filter(Boolean);
					const perProdLine = await Promise.all(
						plNames.map((plName) => fetchRecordsForProdLine(mfg, plName))
					);
					records = perProdLine.flat();
				}
				eqTypeApiDataRef.current = records;
			}

			if (keywordsToSearch && records.length) {
				const tokens = keywordsToSearch.toLowerCase().split(/\s+/).filter(Boolean);
				records = records.filter((item) => {
					const haystack = `${item.mfg ?? ''} ${item.mty ?? ''} ${item.pno ?? ''} ${item.id ?? ''} ${item.md ?? ''}`.toLowerCase();
					return andOrFlag === 'AND'
						? tokens.every((t) => haystack.includes(t))
						: tokens.some((t) => haystack.includes(t));
				});
			}

			if (!records.length) {
				setTreeDataResult([]);
				setPropertyTabData([]);
				setTreeDataRelated([]);
				setDefaultExpandedKeysRelated([]);
				setDefaultSelectedKeysRelated([]);
				setView([]);
				setConfirmMessage("No search result found !");
				setShowOkButtonOnly(true);
				setDeleteOpen(true);
				setIsLensDirty(false);
				statusBarContext.setIsLoading(false);
				SetDisableFromWhileSearching(false);
				return;
			}

			await makeResultTree(records, eqtype, prod, filterMfg)
			setIsLensDirty(false)
			statusBarContext.setIsLoading(false)
			SetDisableFromWhileSearching(false)
		} catch (error) {
			console.error('DeviceModel: handleLensMouse failed', error)
			statusBarContext.setIsLoading(false)
			SetDisableFromWhileSearching(false)
		}
	}

	/* Populates Equipment Type combo via RMS_spGetMfgEQTypes and optionally chains to Product Number. */
	const loadEqTypesForProductLine = async (
		mfgName: string,
		prodLineVal: string,
		propfileData: IDeviceModelProfileString
	) => {
		const eqTypeRows = await getMfgEQTypes(mfgName, prodLineVal);
		const mtyNames = Array.from(new Set(eqTypeRows.map(extractEqType).filter(Boolean))).sort((a, b) => a.localeCompare(b));
		const baseOptions = optionDataRef.current.filter((item) => !item.mty && !item.pno);
		const eqTypeOptions = mtyNames.map((mty) => ({ label: mty, mty, value: mty }));

		if (mtyNames.length === 1) {
			propfileData["Equipment Type"] = mtyNames[0];
			optionDataRef.current = [...baseOptions, ...eqTypeOptions, { mty: "All" }];
			await loadProdNosForEqType(mfgName, prodLineVal, mtyNames[0], propfileData);
		} else {
			propfileData["Equipment Type"] = "All";
			propfileData["Product Number"] = "All";
			eqTypeApiDataRef.current = null;
			optionDataRef.current = [{ mty: "All", pno: "All" }, ...baseOptions, ...eqTypeOptions];
		}
	};

	/* Populates Product Number combo via RMS_spGetMfgProdNo and caches records for Result tree. */
	const loadProdNosForEqType = async (
		mfgName: string,
		prodLineVal: string,
		eqTypeVal: string,
		propfileData: IDeviceModelProfileString
	) => {
		const prodRows = await getMfgProdNo(mfgName, prodLineVal, eqTypeVal);
		const mappedRecords = mapRmsProdNoRowsToRecords(prodRows, mfgName, eqTypeVal, prodLineVal);
		eqTypeApiDataRef.current = mappedRecords;

		const pnoNames = Array.from(new Set(mappedRecords.map((r) => r.pno ?? '').filter(Boolean))).sort((a, b) => a.localeCompare(b));
		const baseOptions = optionDataRef.current.filter((item) => !item.pno);
		const prodOptions = pnoNames.map((pno) => ({ label: pno, pno, value: pno }));

		if (pnoNames.length === 1) {
			propfileData["Product Number"] = pnoNames[0];
			optionDataRef.current = [...baseOptions, ...prodOptions, { pno: "All" }];
		} else {
			propfileData["Product Number"] = "All";
			optionDataRef.current = [{ pno: "All" }, ...baseOptions, ...prodOptions];
		}
	};

	/* Handles Manufacturer -> Product Line -> Equipment Type -> Product Number cascading changes. */
	const handleValueChangeForForm = async (value: IDeviceFormFieldValue, name: string | undefined, isDefault?: boolean | undefined) => {
		try {
			if (!isDefault) {
				setShowMessage(false)
				setIsLensDirty(false)

				let propfileData: IDeviceModelProfileString = { ...profileString };
				if (name === "Manufacturer" && value && (value !== "All" && (typeof value === 'string' || value.value !== "All"))) {
					propfileData = {}
				} else if (name === "Manufacturer" && (!value || value === "All" || (typeof value !== 'string' && value.value === "All"))) {
					setProfileString({})
					eqTypeApiDataRef.current = null
					setFilterMfg(null)
					optionDataRef.current = [
						...optionDataRef.current.filter((item) => item.mfg != null && item.mfg !== ''),
						{ label: "All", prodLine: "All", mty: "All", pno: "All", value: "All" },
					]
					return;
				}
				if (name) {
					propfileData[name] = value
					setProfileString(propfileData)
				}

				if (name === "Manufacturer" && value) {
					const mfgOnlyOptions = optionDataRef.current.filter(
						(item) => item.mfg != null && item.mfg !== ''
					);
					const selectedMfgOption = typeof value === 'string'
						? optionDataRef.current.find((item) => item.mfg === value)
						: optionDataRef.current.find((item) => item.mfg === value.mfg);

					const mfgName = getMfgNameFromFormValue(value, selectedMfgOption)
					setFilterMfg(mfgName ? [{ Manufacturer: mfgName }] : null)
					eqTypeApiDataRef.current = null

					const plRows = await getMfgProductLine(mfgName);
					const plNames = Array.from(new Set(plRows.map(extractProdLine).filter(Boolean))).sort((a, b) => a.localeCompare(b));
					const plOptions = plNames.map((prodLine) => ({ label: prodLine, prodLine, value: prodLine }));

					if (plNames.length === 1) {
						propfileData["Product Line"] = plNames[0];
						optionDataRef.current = [...mfgOnlyOptions, ...plOptions, { prodLine: "All" }];
						await loadEqTypesForProductLine(mfgName, plNames[0], propfileData);
					} else {
						propfileData["Product Line"] = "All";
						propfileData["Equipment Type"] = "All";
						propfileData["Product Number"] = "All";
						optionDataRef.current = [{ prodLine: "All", mty: "All", pno: "All" }, ...mfgOnlyOptions, ...plOptions];
					}
					setIsLensDirty(true)
				} else if (name === "Product Line" && value) {
					const mfgName = getProfileManufacturerValue(propfileData);
					const prodLineVal = typeof value === 'string' ? value : (value.prodLine ?? value.value ?? '');
					if (!prodLineVal || prodLineVal === 'All') {
						propfileData["Equipment Type"] = "All";
						propfileData["Product Number"] = "All";
						eqTypeApiDataRef.current = null;
						optionDataRef.current = [
							...optionDataRef.current.filter((item) => !item.mty && !item.pno),
							{ mty: "All", pno: "All" },
						];
					} else if (mfgName) {
						await loadEqTypesForProductLine(mfgName, prodLineVal, propfileData);
					}
					setIsLensDirty(true)
				} else if (name === "Equipment Type" && value) {
					const mfgName = getProfileManufacturerValue(propfileData);
					const prodLineVal = propfileData["Product Line"] && propfileData["Product Line"] !== "All"
						? String(propfileData["Product Line"])
						: "";
					const eqTypeVal = typeof value === 'string' ? value : (value.mty ?? value.value ?? '');
					if (!eqTypeVal || eqTypeVal === 'All') {
						propfileData["Product Number"] = "All";
						eqTypeApiDataRef.current = null;
						optionDataRef.current = [
							...optionDataRef.current.filter((item) => !item.pno),
							{ pno: "All" },
						];
					} else if (mfgName) {
						await loadProdNosForEqType(mfgName, prodLineVal, eqTypeVal, propfileData);
					}
					setIsLensDirty(true)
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


	/* Switches left-pane Search/Found in Library tabs. */
	const handleMouseEventForLeftPaneTabs = (actionCode: string) => {
		setLeftPaneSelectedTab(actionCode)
	}
	/* Switches right-pane Property tab. */
	const handleMouseEventForRightPaneTabs = (actionCode: string) => {
		setRightPaneSelectedTab(actionCode)
	}


	/* Loads manufacturer dropdown options via RMS_spGetAllMfg. */
	const GetManufacturers = async (keyword: string) => {
		optionDataRef.current = []
		let rawMfgRows: RmsRecord[] = [];
		try {
			rawMfgRows = await getAllMfg();
		} catch (error) {
			console.error('DeviceModel: failed to fetch manufacturers via RMS_spGetAllMfg', error);
			rawMfgRows = [];
		}
		if (!isMountedRef.current) return;

		const mappedMfgs: IMfgAcronymItem[] = rawMfgRows
			.map((row) => ({
				...row,
				mfg: extractMfgName(row),
				ma: extractMfgAcronym(row),
			}))
			.filter((item) => Boolean(item.mfg));

		const Manufacturer = mappedMfgs.filter(
			(item, index, self) =>
				index === self.findIndex((t) => t.mfg === item.mfg)
		);

		if (Manufacturer.length === 1) {
			const mfgOption = { label: Manufacturer[0].mfg, ...Manufacturer[0], value: Manufacturer[0].mfg }
			profileString["Manufacturer"] = mfgOption
			setProfileString({ ...profileString })
			optionDataRef.current = [...Manufacturer]
			void handleValueChangeForForm(mfgOption, "Manufacturer", false)
		} else if (Manufacturer.length > 0) {
			const AllObject = [{
				mfg: "All",
				prodLine: "All",
				mty: "All",
				pno: "All",
			}]
			if (keyword && keyword !== "") {
				const filteredManufacturer = Manufacturer.filter((item) => item.mfg?.toLowerCase().includes(keyword.toLowerCase()))
				if (filteredManufacturer.length === 1) {
					const mfgOption = { label: filteredManufacturer[0].mfg, ...filteredManufacturer[0], value: filteredManufacturer[0].mfg }
					profileString["Manufacturer"] = mfgOption
					setProfileString({ ...profileString })
					optionDataRef.current = [...filteredManufacturer]
					void handleValueChangeForForm(mfgOption, "Manufacturer", false)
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


	/* Device MFG: wait for HEAD check so we don't fetch local then remote. */
	useEffect(() => {
		void GetManufacturers("");
	}, [selectedRadio, isDeviceURLAvailable, isDeviceUrlValidated])



	/* Attaches View child nodes to a Product node by key in treeDataResult. */
	const attachViewChildrenToProductNode = (
		nodes: ITreeNode[],
		productKey: Key,
		viewChildren: ITreeNode[]
	): ITreeNode[] =>
		nodes.map((node) => {
			if (node.key === productKey) {
				return {
					...node,
					HasChildren: viewChildren.length,
					isLeaf: viewChildren.length === 0,
					children: viewChildren,
				};
			}
			if (node.children?.length) {
				return {
					...node,
					children: attachViewChildrenToProductNode(node.children, productKey, viewChildren),
				};
			}
			return node;
		});

	/* Expands manufacturer/productline/product nodes, using RMS_spSearchKeyword when a keyword search is active. */
	const handleNodeExpand = async (expandedNodeKeys: Key[], info: IExpandedNodeInfo, selectedTabName: string) => {
		try {
			const isRelatedTab = selectedTabName === 'related';
			const activeFilter = activeSearchFilterRef.current;

			if (!isRelatedTab && activeFilter && info.expanded && (info?.node.treetype === 'Manufacturer' || info?.node.treetype === 'ProductLine')) {
				if (!info.node.children || info.node.children.length === 0) {
					statusBarContext.setIsLoading(true);
					statusBarContext.setLoadingLabel?.('Loading...');
					try {
						const { keysToExpand, targetNode, patches } = await autoExpandKeywordNode(
							info.node,
							activeFilter,
							expandedNodeKeys
						);
						let updatedTree = treeDataResult;
						for (const p of patches) {
							updatedTree = attachViewChildrenToProductNode(updatedTree, p.parentKey, p.children);
						}
						setTreeDataResult(updatedTree);
						setDefaultExpandedKeysResult(keysToExpand);
						const seletedNodeInfo: ISelectedNodeInfo = {
							event: 'auto-select',
							selected: true,
							node: targetNode,
							selectedNodes: [targetNode],
						};
						setDefaultSelectedKeysResult([targetNode.key]);
						setDefaultSelectedNodeInfo(seletedNodeInfo);
						await handleShowPropertyTab(seletedNodeInfo, 'result', updatedTree);
					} finally {
						statusBarContext.setIsLoading(false);
						statusBarContext.setLoadingLabel?.(undefined);
					}
					return;
				}
			}

			if (info?.node.treetype === "Product") {
				if (isRelatedTab) {
					setDefaultExpandedKeysRelated(expandedNodeKeys);
				} else {
					setDefaultExpandedKeysResult(expandedNodeKeys);
				}
				const eqid = String(info.node.EQID ?? info.node.NodeEntID ?? '');
				if (info.expanded && eqid && (!info.node.children || info.node.children.length === 0)) {
					const viewRequestId = ++viewRequestIdRef.current;
					const hasCachedShapes = resolvedShapesCacheRef.current.has(eqid);
					if (!hasCachedShapes) {
						setIsLoadingViews(true);
					}
					try {
						const shapeRows = !isRelatedTab && activeFilter
							? await searchKeyword(activeFilter, eqid, 'shapeview')
							: await getCachedShapeRows(eqid);
						const rawViewNodes: ITreeNode[] = shapeRows
							.map((row) => {
								const shapeId = String(row.ShapeID ?? row.shapeId ?? '').trim();
								if (!shapeId) return null;
								const shapeName = String(row.ShapeName ?? row.shapeName ?? '').trim();
								const { shortName, label } = getShapeViewMeta(shapeName || shapeId);
								return {
									key: `${eqid}##${shapeId}`,
									title: label,
									Name: label,
									NodeEntID: `${eqid}##${shapeId}`,
									NodeEntityname: null,
									parentEntID: String(info.node.NodeEntID ?? info.node.key),
									EQID: eqid,
									ShapeID: shapeId,
									ViewShortName: shortName,
									treetype: 'View',
									NodeType: 'View',
									Type: 'View',
									Description: label,
									icon: null,
									HasChildren: 0,
									isLeaf: true,
									children: [],
									stepNo: 4,
								} as ITreeNode;
							})
							.filter((n): n is ITreeNode => n !== null)
							.sort((a, b) =>
								String(a.ViewShortName ?? a.Name ?? '').localeCompare(
									String(b.ViewShortName ?? b.Name ?? '')
								)
							);

						const updatedViewNodes = rawViewNodes.length
							? FnUpdateNodeWithTitleAndIcon(rawViewNodes, treeProps.featureTreeProps, props.featureId)
							: [];

						if (isRelatedTab) {
							setTreeDataRelated((prev) =>
								attachViewChildrenToProductNode(prev, info.node.key, updatedViewNodes)
							);
						} else {
							setTreeDataResult((prev) =>
								attachViewChildrenToProductNode(prev, info.node.key, updatedViewNodes)
							);
						}

						// Load SVGs for the shapes and display in Device View (using cache when available)
						const resolvedShapes = (await getCachedResolvedShapes(eqid)) ?? [];

						if (resolvedShapes.length) {
							const builtViews = createViewsForShape(resolvedShapes, String(info.node.Name || eqid));
							const frontTabLabel = builtViews.find((v) => v.tab.label.toLowerCase().includes('front'))?.tab.label;
							setView(builtViews);
							setSelectedTabViewName(frontTabLabel || builtViews[0]?.tab.label || '2D Front View');
						}
					} finally {
						if (viewRequestId === viewRequestIdRef.current && isMountedRef.current) {
							setIsLoadingViews(false);
						}
					}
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
						{(treeDataResult.length > 0 || disableFromWhileSearching) ?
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
							<div className={`nz-search-tab ${leftPaneSelectedTab === deviceModelTabs.Result ? "nz-display-block" : "nz-display-none"}`}>
								{disableFromWhileSearching ?
									<div className='nz-result-pane-loading'>
										<Label uniqueName={'Loading'} label={'Loading...'} />
									</div>
									:
									<div className="nz-result-tab-layout">
										<div className="nz-result-tree-wrapper">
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
										</div>
										{showMessage && <div className="nz-info-result-tab">
											More than 50 records found. Please narrow your search.
										</div>}
									</div>}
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
										isLoadingViews={isLoadingViews}
										selectedRadio={selectedRadio}
										selectedTabName={getShapeViewMeta(selectedTabViewName).label} featureId={''} />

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
