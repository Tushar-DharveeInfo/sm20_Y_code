import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useActivities, useBusinesses, useContacts, useFirestore, useProspects } from '@n20a/libfsdb';
import { createCloudRunClientService, extractClientIdentityError } from '../../allcommon/basic/FnClientIdentityService';
import { YesNoFormContainer } from '../../basic/yesnoformcontainer/YesNoFormContainer';
import { SettingsLibForm, IControl } from '../../settingsform/settingslibform/SettingsLibForm';
import { DisplayControlEnums } from '../../alldefaultprops/basic/DefaultPropsFormContainer';
import { useSmDataContext } from '../../context/hooks/SmDataHooks';
import { useStatusBarContext } from '../../context/hooks/StatusBarHooks';
import { useCommonVariableContext } from '../../context/hooks/CommonVariableHooks';
import { useMainAppContext } from '../../context/hooks/MainAppHooks';
import { FnLogActivity, formatActivityActor, resolveActivityBname } from '../../allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../allcommon/basic/ActivityLogMessages';
import type { IBusinessDoc, IContactDoc, IProspectDoc } from '@n20a/libfsdb';
import type { ITreeNode } from '../../allinterface/tree/ITreeControl';
import { FnHideShowSaveIconForForm } from '../../allcommon/basic/FnHideShowSaveIconForForm';
import './ProfileAddFormContainer.css';
import { FnGetUniqueBusinessTypeOptions } from '../../allcommon/sidebar/FnBuildPropertyFormDataFromSelectedNode';
import { FnGetClientExplorerAutoFilter, FnIsProspectMenuFeature } from '../../allcommon/searchfilter/FnGetClientExplorerAutoFilter';
import { getSalesExecutiveOptions, type SalesExecutiveOption } from '../../NZUsers';
interface IProfileAddFormContainerProps {
    uniqueName?: string;
    initialMode?: 'business' | 'contact';
    actionType?: 'add' | 'update';
    selectedNode?: ITreeNode;
    treeData?: ITreeNode[] | null;
    featureId: string;
    subTreeFeatureId?: string;
    handleReloadTree?: (featureId: string, entID?: string) => void;
    onClose?: () => void;
    showCloseButton?: boolean;
    headerText?: string;
}

/**
 * Checks if a contact is the primary contact created with a company (cid === bid or cid = bid).
 * Such primary contacts can only be deleted when the business record itself is deleted.
 */
export function isPrimaryCompanyContact(cid?: string, bid?: string): boolean {
    if (!cid || !bid) return false;
    const cleanCid = String(cid).trim().toLowerCase();
    const cleanBid = String(bid).trim().toLowerCase();
    return cleanCid === cleanBid || cleanCid === `cid_${cleanBid}` || cleanCid.startsWith(`cid_${cleanBid}_1`);
}

function flattenFormData(profileDataStr: string): Record<string, unknown> {
    let parsedData: Record<string, unknown> = {};
    try {
        const parsed = JSON.parse(profileDataStr);
        if (parsed && typeof parsed === 'object' && 'TableSections' in parsed) {
            const sections = parsed.TableSections as Record<string, Record<string, unknown>>;
            for (const sec of Object.values(sections)) {
                if (sec && typeof sec === 'object') {
                    Object.assign(parsedData, sec);
                }
            }
        } else if (Array.isArray(parsed)) {
            parsedData = parsed[0] || {};
        } else {
            parsedData = parsed || {};
        }
    } catch {
        parsedData = {};
    }

    // Normalize keys from libcountry AddressForm (Address1 -> address1, etc.),
    // letting AddressForm's PascalCase values override stale initial lowercase defaults.
    if (parsedData.Address1 !== undefined) parsedData.address1 = parsedData.Address1;
    if (parsedData.Address2 !== undefined) parsedData.address2 = parsedData.Address2;
    if (parsedData.City !== undefined) parsedData.city = parsedData.City;
    if (parsedData.State !== undefined) parsedData.state = parsedData.State;
    if (parsedData.Country !== undefined) parsedData.country = parsedData.Country;
    if (parsedData.Zip !== undefined) parsedData.zip = parsedData.Zip;

    return parsedData;
}

function normalizeFormKey(k: string): string {
    return k.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function unwrapControlValue(val: unknown): unknown {
    if (val !== null && typeof val === 'object' && 'value' in (val as Record<string, unknown>)) {
        return (val as Record<string, unknown>).value;
    }
    return val;
}

function extractValuesFromForm(values: Record<string, unknown>, controls: IControl[]): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    if (!values) return result;
    const valueEntries = Object.entries(values);

    for (const col of controls) {
        const colName = col.Name;
        const colNameLower = colName.toLowerCase();
        const normColName = normalizeFormKey(colName);
        const groupClean = normalizeFormKey(col.DisplayGroupControl ?? 'Default');

        // 1. Direct exact key match
        if (values[colName] !== undefined) {
            result[colName] = unwrapControlValue(values[colName]);
            continue;
        }

        // 2. Search entries in values
        let foundValue: unknown = undefined;
        for (const [k, v] of valueEntries) {
            if (v === undefined) continue;
            const kLower = k.toLowerCase();
            const normK = normalizeFormKey(k);

            // Case-insensitive direct match
            if (kLower === colNameLower || normK === normColName) {
                foundValue = v;
                break;
            }

            // Key starts with normalized group + colName (e.g. contactdetails_cname)
            if (normK.startsWith(`${groupClean}${normColName}`)) {
                foundValue = v;
                break;
            }

            // Key ends with _colname or contains _colname_
            if (kLower.endsWith(`_${colNameLower}`) || kLower.includes(`_${colNameLower}_`) || normK.endsWith(normColName)) {
                foundValue = v;
                break;
            }
        }

        if (foundValue !== undefined) {
            result[colName] = unwrapControlValue(foundValue);
        }
    }

    // Also extract standard address keys if provided in values
    const addrKeys = ['country', 'state', 'city', 'address1', 'address2', 'zip'];
    for (const addrKey of addrKeys) {
        if (result[addrKey] === undefined) {
            for (const [k, v] of valueEntries) {
                if (v !== undefined && (k.toLowerCase() === addrKey || normalizeFormKey(k) === addrKey)) {
                    result[addrKey] = unwrapControlValue(v);
                    break;
                }
            }
        }
    }

    return result;
}

const ALLOWED_CONTACT_FIELDS = new Set([
    'bid',
    'cid',
    'monitorupdated',
    'monitor',
    'verified',
    'contacttype',
    'role',
    'status',
    'ctag',
    'cname',
    'email',
    'phone',
    'address1',
    'address2',
    'city',
    'state',
    'country',
    'zip',
    'countrycode',
    'timezoneoffset',
    'donotcallme',
    'removemefrommailinglist',
    'smsoptin',
    'datecreated',
    'dateupdated'
]);

const ALLOWED_BUSINESS_FIELDS = new Set([
    'bid',
    'btype',
    'status',
    'tag',
    'verified',
    'salesexec',
    'bname',
    'country',
    'state',
    'daysnoticeperiod',
    'mmfinyear',
    'relatedbids',
    'datecreated',
    'dateupdated',
    'name',
    'updatedby',
    'createdby',
    'contactsupdated',
    'notesupdated',
    'ticketsupdated',
    'ticketnotesupdated',
    'activitiesupdated',
    'ordersupdated',
    'subsupdated',
    'downloadupdated',
    'amcexpirydate',
    'mcsexpirydate',
    'saasexpirydate',
    'onpremexpirydate',
    'estimatedusers',
    'estimatedracks',
    'estimateddcsites'
]);

function filterAllowedFields(raw: Record<string, unknown>, allowedSet: Set<string>): Record<string, unknown> {
    const filtered: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(raw)) {
        if (allowedSet.has(key.toLowerCase()) && val !== undefined) {
            filtered[key.toLowerCase()] = val;
        }
    }
    return filtered;
}

function todayIsoDate(): string {
    return new Date().toISOString().slice(0, 10);
}

function formatDateValue(val: unknown, fallback?: string): string {
    if (!val) return fallback ?? '';
    const str = String(val).trim();
    if (!str) return fallback ?? '';
    if (str.length >= 10 && str.charAt(4) === '-' && str.charAt(7) === '-') {
        return str.slice(0, 10);
    }
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
    }
    return str;
}

function toIsoString(val: unknown, fallback?: string): string {
    if (!val) return fallback ?? '';
    const str = String(val).trim();
    if (!str) return fallback ?? '';
    try {
        const d = new Date(str);
        return !isNaN(d.getTime()) ? d.toISOString() : str;
    } catch {
        return str;
    }
}

function toBoolean(val: unknown, defaultValue: boolean = false): boolean {
    if (val === undefined || val === null || val === '') return defaultValue;
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    const s = String(val).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    return defaultValue;
}

function generateAutoBid(existingBusinesses: Array<{ bid?: string; EntID?: string; id?: string }>): string {
    let maxNum = 100;
    for (const b of existingBusinesses) {
        const idVal = b?.bid || b?.EntID || b?.id || '';
        const match = idVal.match(/^bid_(\d+)$/i);
        if (match) {
            const num = parseInt(match[1], 10);
            if (!isNaN(num) && num > maxNum) {
                maxNum = num;
            }
        }
    }
    let candidate = `bid_${maxNum + 1}`;
    while (existingBusinesses.some((b) => {
        const idVal = (b.bid || b.EntID || b.id || '').toLowerCase();
        return idVal === candidate.toLowerCase();
    })) {
        maxNum++;
        candidate = `bid_${maxNum + 1}`;
    }
    return candidate;
}

function generateAutoCid(parentBid: string, existingContacts: Array<{ cid?: string; bid?: string; EntID?: string; id?: string }>): string {
    const cleanBid = (parentBid || 'bid_100').trim();
    let maxIndex = 0;
    const prefix = `cid_${cleanBid}_`.toLowerCase();
    for (const c of existingContacts) {
        const cidStr = (c?.cid || c?.EntID || c?.id || '').trim();
        if (cidStr.toLowerCase().startsWith(prefix)) {
            const suffix = cidStr.slice(prefix.length);
            const num = parseInt(suffix, 10);
            if (!isNaN(num) && num > maxIndex) {
                maxIndex = num;
            }
        }
    }
    let nextIndex = maxIndex + 1;
    let candidate = `cid_${cleanBid}_${nextIndex}`;
    while (existingContacts.some((c) => {
        const cidStr = (c.cid || c.EntID || c.id || '').toLowerCase();
        return cidStr === candidate.toLowerCase();
    })) {
        nextIndex++;
        candidate = `cid_${cleanBid}_${nextIndex}`;
    }
    return candidate;
}

function makeControl(partial: {
    name: string;
    label: string;
    group: string;
    sortOrder: number;
    displayControl: string;
    value?: string | boolean | number;
    isRequired?: number;
    disabled?: boolean;
    allowCustom?: boolean;
    options?: Array<{ label: string; value: string }>;
}): IControl {
    return {
        CanChange: partial.disabled ? 0 : 1,
        IsRequired: partial.isRequired ?? 0,
        GroupName: 'APForm_ProfileAdd',
        GroupNameDesc: '',
        SubGroupEntID: '',
        SubGroupName: 'FormControl',
        SubGroupNameDesc: '',
        _AP: partial.name,
        PropertyLabel: partial.label,
        NameDesc: partial.label,
        DefaultAPValue: partial.value !== undefined ? String(partial.value) : '',
        Value: partial.value !== undefined ? String(partial.value) : '',
        ValueDesc: '',
        SortOrder: partial.sortOrder,
        MaxInstances: 0,
        InputMask: '',
        RegEx: '',
        DisplayGroupControl: partial.group,
        DisplayControl: partial.displayControl,
        ChangeEvent: '',
        Secured: false,
        IsNZ: false,
        EntID: partial.name,
        RecID: partial.name,
        LastUpdated: '',
        EntityName: 'AP',
        Name: partial.name,
        disabled: partial.disabled ?? false,
        IsReadOnly: partial.disabled ?? false,
        allowCustom: partial.allowCustom,
        Options: partial.options,
    };
}

const ProfileAddFormContainer = (props: IProfileAddFormContainerProps) => {
    const smDataContext = useSmDataContext();
    const statusBarContext = useStatusBarContext();
    const commonVariableContext = useCommonVariableContext();
    const mainAppContext = useMainAppContext();

    const isUpdate = props.actionType === 'update';

    // Determine initial mode
    const [mode, setMode] = useState<'business' | 'contact'>(() => {
        if (props.initialMode) return props.initialMode;
        if (props.selectedNode) {
            const t = String(props.selectedNode.NodeEntityname || props.selectedNode.NodeType || props.selectedNode.treetype || '').toLowerCase();
            if (t === 'contact' || (Boolean(props.selectedNode.cid) && props.selectedNode.cid !== props.selectedNode.bid)) {
                return 'contact';
            }
        }
        return 'business';
    });

    useEffect(() => {
        if (props.initialMode) {
            setMode(props.initialMode);
        }
    }, [props.initialMode]);

    const isProspect = FnIsProspectMenuFeature(props.featureId);

    const activeSourceBusinesses = useMemo(
        () => (isProspect ? (smDataContext.datasets?.prospects ?? []) : (smDataContext.datasets?.businesses ?? [])),
        [isProspect, smDataContext.datasets?.prospects, smDataContext.datasets?.businesses]
    );

    // Available businesses list for contact dropdown
    const availableBusinesses = useMemo(() => {
        const list = activeSourceBusinesses;
        return list.map((b) => ({
            label: String(b.bname || (b as any).name || b.bid),
            value: b.bid,
        }));
    }, [activeSourceBusinesses]);

    // Available business types extracted from stored business/prospect data in smDataContext
    const availableBusinessTypes = useMemo(() => {
        return FnGetUniqueBusinessTypeOptions(activeSourceBusinesses);
    }, [activeSourceBusinesses]);

    // Available Sales Executives (users with toolboxRole === 'se') fetched from getNZUsers
    const [availableSalesExecutives, setAvailableSalesExecutives] = useState<SalesExecutiveOption[]>([]);

    useEffect(() => {
        if (mode !== 'business') return;
        let isCancelled = false;
        getSalesExecutiveOptions()
            .then((opts) => {
                if (!isCancelled) {
                    setAvailableSalesExecutives(opts);
                }
            })
            .catch(() => {
                // Keep empty options on fetch failure; editable combobox still allows custom input
            });
        return () => {
            isCancelled = true;
        };
    }, [mode]);

    // Default business type derived from active featureId (falls back to 'netzoom' if unmatched)
    const defaultBusinessType = useMemo(() => {
        const autoFilter = FnGetClientExplorerAutoFilter(props.featureId);
        return String(autoFilter?.btype || 'netzoom');
    }, [props.featureId]);

    // Preselected parent bid
    const defaultParentBid = useMemo(() => {
        const nodeType = String(props.selectedNode?.NodeType || props.selectedNode?.treetype || '').toLowerCase();
        const nodeBid =
            props.selectedNode?.bid ||
            (nodeType === 'contact' ? props.selectedNode?.parentEntID : undefined) ||
            (nodeType === 'business'
                ? (props.selectedNode?.NodeEntID || props.selectedNode?.EntID || props.selectedNode?.key)
                : undefined);
        if (nodeBid) {
            return String(nodeBid);
        }
        if (availableBusinesses.length > 0) {
            return availableBusinesses[0].value;
        }
        return 'bid_100';
    }, [props.selectedNode, availableBusinesses]);

    // Find existing business when updating
    const selectedBusiness = useMemo((): IBusinessDoc | undefined => {
        if (!isUpdate || !props.selectedNode) return undefined;
        const bid = String(
            props.selectedNode.bid ||
            props.selectedNode.NodeEntID ||
            props.selectedNode.EntID ||
            props.selectedNode.key ||
            ''
        );
        const list = activeSourceBusinesses;
        return list.find(
            (b) =>
                b.bid?.toLowerCase() === bid.toLowerCase() ||
                (b.bname || (b as any).name || '').toLowerCase() === (props.selectedNode?.Name || props.selectedNode?.bname || '').toLowerCase()
        );
    }, [isUpdate, props.selectedNode, activeSourceBusinesses]);

    // Find existing contact when updating
    const selectedContact = useMemo((): IContactDoc | undefined => {
        if (!isUpdate || !props.selectedNode) return undefined;
        const cid = String(
            props.selectedNode.cid ||
            props.selectedNode.NodeEntID ||
            props.selectedNode.EntID ||
            props.selectedNode.key ||
            ''
        );
        const list = smDataContext.datasets?.contacts ?? [];
        return list.find(
            (c: any) =>
                c.cid?.toLowerCase() === cid.toLowerCase() ||
                (c.cname || c.contact || '').toLowerCase() === (props.selectedNode?.Name || props.selectedNode?.contact || '').toLowerCase()
        ) as IContactDoc | undefined;
    }, [isUpdate, props.selectedNode, smDataContext.datasets?.contacts]);

    // Form changed state to control Save button visibility (starts false, set true on user edit)
    const [isFormChanged, setIsFormChanged] = useState<boolean>(false);
    const [errorPopup, setErrorPopup] = useState<{ isOpen: boolean; message: string }>({
        isOpen: false,
        message: '',
    });

    useEffect(() => {
        setIsFormChanged(false);
        FnHideShowSaveIconForForm('hide');
    }, [mode, isUpdate, props.selectedNode]);

    // Selected parent business for contact
    const [selectedParentBid, setSelectedParentBid] = useState<string>(() => {
        if (isUpdate && selectedContact?.bid) return selectedContact.bid;
        return defaultParentBid;
    });

    useEffect(() => {
        if (!isUpdate && defaultParentBid) {
            setSelectedParentBid(defaultParentBid);
            contactValuesRef.current.bid = defaultParentBid;
        }
    }, [isUpdate, defaultParentBid]);

    // Entity IDs
    const [businessId, setBusinessId] = useState<string>(() => {
        if (isUpdate && selectedBusiness?.bid) return selectedBusiness.bid;
        if (!isUpdate) return generateAutoBid(activeSourceBusinesses);
        return '';
    });

    const [contactId, setContactId] = useState<string>(() => {
        if (isUpdate && selectedContact?.cid) return selectedContact.cid;
        if (!isUpdate) return generateAutoCid(defaultParentBid, smDataContext.datasets?.contacts ?? []);
        return '';
    });

    // Draft values store
    const businessValuesRef = useRef<Record<string, unknown>>({
        bid: isUpdate ? businessId : (businessId || generateAutoBid(smDataContext.datasets?.businesses ?? [])),
        bname: '',
        btype: defaultBusinessType,
        status: 'Active',
        verified: false,
        salesexec: '',
        country: 'United States',
        state: 'CA',
        address1: '',
        address2: '',
        city: '',
        zip: '',
        daysnoticeperiod: 30,
        mmfinyear: 12,
        relatedbids: '',
        datecreated: todayIsoDate(),
        dateupdated: todayIsoDate(),
        amcexpirydate: '',
        mcsexpirydate: '',
        saasexpirydate: '',
        onpremexpirydate: '',
        // First contact fields (used when adding a company)
        first_contact_cname: '',
        first_contact_email: '',
        first_contact_phone: '',
        first_contact_type: 'contact',
    });

    const contactValuesRef = useRef<Record<string, unknown>>({
        cid: isUpdate ? contactId : (contactId || generateAutoCid(selectedParentBid || defaultParentBid, smDataContext.datasets?.contacts ?? [])),
        bid: defaultParentBid,
        cname: '',
        contacttype: 'contact',
        status: 'Active',
        monitor: false,
        verified: false,
        email: '',
        phone: '',
        address1: '',
        address2: '',
        city: '',
        state: '',
        zip: '',
        country: 'United States',
        datecreated: todayIsoDate(),
        dateupdated: todayIsoDate(),
        monitorupdated: todayIsoDate(),
    });

    // Populate existing business data in update mode, or auto-generate bid in add mode
    useEffect(() => {
        if (isUpdate && selectedBusiness) {
            const sb = selectedBusiness as any;
            const bid = selectedBusiness.bid || businessId;
            setBusinessId(bid);
            businessValuesRef.current = {
                bid,
                bname: selectedBusiness.bname || sb.name || '',
                btype: selectedBusiness.btype || 'consultant',
                status: sb.status || 'Active',
                verified: toBoolean(sb.verified, false),
                salesexec: sb.salesexec || '',
                country: sb.country || 'United States',
                state: sb.state || 'CA',
                address1: sb.address1 || sb.address_street || '',
                address2: sb.address2 || sb.address_line2 || '',
                city: sb.city || sb.address_city || '',
                zip: sb.zip || sb.address_zip || '',
                daysnoticeperiod: selectedBusiness.daysnoticeperiod ?? 30,
                mmfinyear: selectedBusiness.mmfinyear ?? 12,
                relatedbids: Array.isArray(selectedBusiness.relatedbids)
                    ? selectedBusiness.relatedbids.join(', ')
                    : String(selectedBusiness.relatedbids ?? ''),
                datecreated: formatDateValue(selectedBusiness.datecreated, todayIsoDate()),
                dateupdated: formatDateValue(selectedBusiness.dateupdated, todayIsoDate()),
                amcexpirydate: formatDateValue(selectedBusiness.amcexpirydate, ''),
                mcsexpirydate: formatDateValue(selectedBusiness.mcsexpirydate, ''),
                saasexpirydate: formatDateValue(selectedBusiness.saasexpirydate, ''),
                onpremexpirydate: formatDateValue(selectedBusiness.onpremexpirydate, ''),
            };
        } else if (!isUpdate) {
            const autoBid = generateAutoBid(activeSourceBusinesses);
            const currentBid = String(businessValuesRef.current.bid || businessId || '').trim();
            const isTaken = activeSourceBusinesses.some(
                (b) => String(b.bid || (b as any).EntID || (b as any).id || '').trim().toLowerCase() === currentBid.toLowerCase()
            );
            if (!currentBid || currentBid === 'bid_101' || !currentBid.startsWith('bid_') || isTaken || businessId !== autoBid) {
                setBusinessId(autoBid);
                businessValuesRef.current.bid = autoBid;
            }
            businessValuesRef.current.btype = defaultBusinessType;
        }
    }, [isUpdate, selectedBusiness, activeSourceBusinesses, mode, props.selectedNode, defaultBusinessType]);

    // Populate existing contact data in update mode
    useEffect(() => {
        if (isUpdate && selectedContact) {
            const sc = selectedContact as any;
            const cid = selectedContact.cid || contactId;
            const bid = selectedContact.bid || selectedParentBid;
            setContactId(cid);
            if (selectedContact.bid) {
                setSelectedParentBid(selectedContact.bid);
            }
            contactValuesRef.current = {
                cid,
                bid,
                cname: selectedContact.cname || sc.contact || '',
                contacttype: sc.contacttype || sc.ctype || 'contact',
                status: sc.status || 'Active',
                monitor: toBoolean(selectedContact.monitor ?? (selectedContact as any).verified, false),
                verified: toBoolean((selectedContact as any).verified ?? selectedContact.monitor, false),
                email: selectedContact.email || '',
                phone: selectedContact.phone || (selectedContact as any).phone1 || '',
                address1: selectedContact.address1 || (selectedContact as any).address_street || '',
                address2: selectedContact.address2 || '',
                city: selectedContact.city || (selectedContact as any).address_city || '',
                state: selectedContact.state || (selectedContact as any).address_state || '',
                zip: selectedContact.zip || (selectedContact as any).address_zip || '',
                country: selectedContact.country || (selectedContact as any).address_country || 'United States',
                datecreated: formatDateValue(selectedContact.datecreated, todayIsoDate()),
                dateupdated: formatDateValue(selectedContact.dateupdated, todayIsoDate()),
                monitorupdated: formatDateValue(selectedContact.monitorupdated, todayIsoDate()),
            };
        }
    }, [isUpdate, selectedContact]);

    useEffect(() => {
        if (!isUpdate && defaultParentBid) {
            setSelectedParentBid(defaultParentBid);
            contactValuesRef.current.bid = defaultParentBid;
        }
    }, [isUpdate, defaultParentBid]);

    // In Add mode, dynamically update auto CID when selectedParentBid or contacts change
    useEffect(() => {
        if (!isUpdate && selectedParentBid) {
            const nodeChildren = (props.selectedNode?.children ?? []).map((ch) => ({
                cid: String((ch as any).cid || ch.NodeEntID || ch.EntID || ch.key || ''),
                bid: String((ch as any).bid || ch.parentEntID || selectedParentBid),
                EntID: String(ch.NodeEntID || ch.EntID || ch.key || ''),
                id: String(ch.key || ''),
            }));
            const autoCid = generateAutoCid(selectedParentBid, [
                ...(smDataContext.datasets?.contacts ?? []),
                ...nodeChildren,
            ]);
            setContactId(autoCid);
            contactValuesRef.current.cid = autoCid;
            contactValuesRef.current.bid = selectedParentBid;
        }
    }, [isUpdate, selectedParentBid, smDataContext.datasets?.contacts, props.selectedNode?.children]);

    // Hooks from libfsdb
    const firestore = useFirestore();
    const { createBusiness, updateBusiness } = useBusinesses();
    const { createProspect, updateProspect } = useProspects();
    const { createContact, updateContact } = useContacts(selectedParentBid || 'bid_100');
    const { createActivity } = useActivities(
        mode === 'contact'
            ? (selectedParentBid || defaultParentBid || 'bid_100')
            : (businessId || defaultParentBid || 'bid_100')
    );

    // Business Controls for SettingsLibForm
    const businessControls: IControl[] = useMemo(() => {
        const groupCompany = 'Company Details';
        const groupFirstContact = 'First Contact Details';

        const controls: IControl[] = [
            ...(isUpdate
                ? [
                    makeControl({
                        name: 'bid',
                        label: 'Business ID',
                        group: groupCompany,
                        sortOrder: 1,
                        displayControl: DisplayControlEnums.EditTextControl,
                        value: businessId,
                        isRequired: 1,
                        disabled: true,
                    }),
                ]
                : []),
            makeControl({
                name: 'bname',
                label: 'Company Name',
                group: groupCompany,
                sortOrder: 2,
                displayControl: DisplayControlEnums.EditTextControl,
                isRequired: 1,
                value: String(businessValuesRef.current.bname ?? ''),
            }),
            makeControl({
                name: 'btype',
                label: 'Business Type',
                group: groupCompany,
                sortOrder: 3,
                displayControl: DisplayControlEnums.ComboBoxControl,
                options: availableBusinessTypes,
                value: String(businessValuesRef.current.btype ?? defaultBusinessType),
            }),
            makeControl({
                name: 'status',
                label: 'Status',
                group: groupCompany,
                sortOrder: 4,
                displayControl: DisplayControlEnums.ComboBoxControl,
                options: [
                    { label: 'Active', value: 'Active' },
                    { label: 'Inactive', value: 'Inactive' },
                ],
                value: String(businessValuesRef.current.status ?? 'Active'),
            }),
            makeControl({
                name: 'verified',
                label: 'Verified',
                group: groupCompany,
                sortOrder: 5,
                displayControl: DisplayControlEnums.TrueFalseControl,
                value: toBoolean(businessValuesRef.current.verified, false) ? 'true' : 'false',
            }),
            makeControl({
                name: 'salesexec',
                label: 'Sales Executive',
                group: groupCompany,
                sortOrder: 6,
                displayControl: DisplayControlEnums.EditComboControl,
                allowCustom: true,
                options: availableSalesExecutives,
                value: String(businessValuesRef.current.salesexec ?? ''),
            }),
            makeControl({
                name: 'daysnoticeperiod',
                label: 'Notice Period (Days)',
                group: groupCompany,
                sortOrder: 7,
                displayControl: DisplayControlEnums.SpinControl,
                value: String(businessValuesRef.current.daysnoticeperiod ?? '30'),
            }),
            makeControl({
                name: 'mmfinyear',
                label: 'Financial Year Month',
                group: groupCompany,
                sortOrder: 8,
                displayControl: DisplayControlEnums.SpinControl,
                value: String(businessValuesRef.current.mmfinyear ?? '12'),
            }),
            makeControl({
                name: 'relatedbids',
                label: 'Related BIDs',
                group: groupCompany,
                sortOrder: 9,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(businessValuesRef.current.relatedbids ?? ''),
            }),
        ];

        // When adding a new company, also collect First Contact info in the same form
        if (!isUpdate) {
            controls.push(
                makeControl({
                    name: 'first_contact_cname',
                    label: 'First Contact Name',
                    group: groupFirstContact,
                    sortOrder: 10,
                    displayControl: DisplayControlEnums.EditTextControl,
                    isRequired: 1,
                    value: String(businessValuesRef.current.first_contact_cname ?? ''),
                }),
                makeControl({
                    name: 'first_contact_email',
                    label: 'First Contact Email',
                    group: groupFirstContact,
                    sortOrder: 11,
                    displayControl: DisplayControlEnums.EmailControl,
                    isRequired: 1,
                    value: String(businessValuesRef.current.first_contact_email ?? ''),
                }),
                makeControl({
                    name: 'first_contact_phone',
                    label: 'First Contact Phone',
                    group: groupFirstContact,
                    sortOrder: 12,
                    displayControl: DisplayControlEnums.EditTextControl,
                    isRequired: 1,
                    value: String(businessValuesRef.current.first_contact_phone ?? ''),
                }),
                makeControl({
                    name: 'first_contact_type',
                    label: 'Contact Type',
                    group: groupFirstContact,
                    sortOrder: 13,
                    displayControl: DisplayControlEnums.ComboBoxControl,
                    options: [
                        { label: 'Primary Contact', value: 'primary' },
                        { label: 'Representative', value: 'representative' },
                        { label: 'Admin', value: 'admin' },
                        { label: 'Billing', value: 'billing' },
                        { label: 'Technical', value: 'technical' },
                    ],
                    value: String(businessValuesRef.current.first_contact_type ?? 'contact'),
                })
            );
        }

        // Address controls (processed by SettingsLibForm via libcountry AddressForm)
        const groupAddress = 'Address Details';
        controls.push(
            makeControl({
                name: 'address1',
                label: 'Street Address',
                group: groupAddress,
                sortOrder: 20,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(businessValuesRef.current.address1 ?? ''),
            }),
            makeControl({
                name: 'address2',
                label: 'Suite / Apt',
                group: groupAddress,
                sortOrder: 21,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(businessValuesRef.current.address2 ?? ''),
            }),
            makeControl({
                name: 'city',
                label: 'City',
                group: groupAddress,
                sortOrder: 22,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(businessValuesRef.current.city ?? ''),
            }),
            makeControl({
                name: 'state',
                label: 'State',
                group: groupAddress,
                sortOrder: 23,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(businessValuesRef.current.state ?? 'CA'),
            }),
            makeControl({
                name: 'country',
                label: 'Country',
                group: groupAddress,
                sortOrder: 24,
                displayControl: DisplayControlEnums.EditTextControl,
                isRequired: 1,
                value: String(businessValuesRef.current.country ?? 'United States'),
            }),
            makeControl({
                name: 'zip',
                label: 'Zip Code',
                group: groupAddress,
                sortOrder: 25,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(businessValuesRef.current.zip ?? ''),
            })
        );

        return controls;
    }, [isUpdate, businessId, availableBusinessTypes, availableSalesExecutives]);

    // Contact Controls for SettingsLibForm:
    // Requires 5 fields when adding/updating contact: business (bid), name (cname), email, phone, country
    const contactControls: IControl[] = useMemo(() => {
        const group = 'Contact Details';
        return [
            ...(isUpdate
                ? [
                    makeControl({
                        name: 'cid',
                        label: 'Contact ID',
                        group,
                        sortOrder: 1,
                        displayControl: DisplayControlEnums.EditTextControl,
                        value: contactId,
                        isRequired: 1,
                        disabled: true,
                    }),
                ]
                : []),
            makeControl({
                name: 'bid',
                label: 'Parent Business',
                group,
                sortOrder: 2,
                displayControl: DisplayControlEnums.ComboBoxControl,
                isRequired: 1, // 1. Business required
                options: availableBusinesses,
                value: selectedParentBid,
                disabled: true,
            }),
            makeControl({
                name: 'cname',
                label: 'Contact Name',
                group,
                sortOrder: 3,
                displayControl: DisplayControlEnums.EditTextControl,
                isRequired: 1, // 2. Name required
                value: String(contactValuesRef.current.cname ?? ''),
            }),
            makeControl({
                name: 'email',
                label: 'Email',
                group,
                sortOrder: 4,
                displayControl: DisplayControlEnums.EmailControl,
                isRequired: 1, // 3. Email required
                value: String(contactValuesRef.current.email ?? ''),
            }),
            makeControl({
                name: 'phone',
                label: 'Phone',
                group,
                sortOrder: 5,
                displayControl: DisplayControlEnums.EditTextControl,
                isRequired: 1, // 4. Phone required
                value: String(contactValuesRef.current.phone ?? ''),
            }),
            makeControl({
                name: 'country',
                label: 'Country',
                group,
                sortOrder: 6,
                displayControl: DisplayControlEnums.EditTextControl,
                isRequired: 1, // 5. Country required
                value: String(contactValuesRef.current.country ?? 'United States'),
            }),
            makeControl({
                name: 'contacttype',
                label: 'Contact Type',
                group,
                sortOrder: 7,
                displayControl: DisplayControlEnums.ComboBoxControl,
                options: [
                    { label: 'Contact', value: 'contact' },
                    { label: 'Representative', value: 'representative' },
                    { label: 'Admin', value: 'admin' },
                    { label: 'Billing', value: 'billing' },
                    { label: 'Technical', value: 'technical' },
                ],
                value: String(contactValuesRef.current.contacttype ?? 'contact'),
            }),
            makeControl({
                name: 'status',
                label: 'Status',
                group,
                sortOrder: 8,
                displayControl: DisplayControlEnums.ComboBoxControl,
                options: [
                    { label: 'Active', value: 'Active' },
                    { label: 'Inactive', value: 'Inactive' },
                ],
                value: String(contactValuesRef.current.status ?? 'Active'),
            }),
            makeControl({
                name: 'verified',
                label: 'Verified',
                group,
                sortOrder: 9,
                displayControl: DisplayControlEnums.TrueFalseControl,
                value: toBoolean(contactValuesRef.current.verified !== undefined ? contactValuesRef.current.verified : contactValuesRef.current.monitor, false) ? 'true' : 'false',
            }),
            makeControl({
                name: 'address1',
                label: 'Street Address',
                group,
                sortOrder: 10,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(contactValuesRef.current.address1 ?? ''),
            }),
            makeControl({
                name: 'address2',
                label: 'Suite / Apt',
                group,
                sortOrder: 11,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(contactValuesRef.current.address2 ?? ''),
            }),
            makeControl({
                name: 'city',
                label: 'City',
                group,
                sortOrder: 12,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(contactValuesRef.current.city ?? ''),
            }),
            makeControl({
                name: 'state',
                label: 'State',
                group,
                sortOrder: 13,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(contactValuesRef.current.state ?? ''),
            }),
            makeControl({
                name: 'zip',
                label: 'Zip Code',
                group,
                sortOrder: 14,
                displayControl: DisplayControlEnums.EditTextControl,
                value: String(contactValuesRef.current.zip ?? ''),
            }),
        ];
    }, [contactId, availableBusinesses, selectedParentBid, isUpdate]);

    // Initial profile strings for SettingsLibForm
    const businessProfileString = useMemo(() => {
        return JSON.stringify([businessValuesRef.current]);
    }, [businessId, isUpdate, selectedBusiness]);

    const contactProfileString = useMemo(() => {
        return JSON.stringify([contactValuesRef.current]);
    }, [contactId, isUpdate, selectedContact, selectedParentBid]);

    const checkIsBusinessValid = useCallback(() => {
        const bid = String(businessValuesRef.current.bid ?? businessId ?? '').trim();
        const bname = String(businessValuesRef.current.bname ?? '').trim();
        const country = String(businessValuesRef.current.country ?? businessValuesRef.current.Country ?? 'United States').trim();

        if (!bid || !bname) return false;

        const existingBusinesses = activeSourceBusinesses;
        if (!isUpdate) {
            const duplicateBid = existingBusinesses.some(
                (b) => (b.bid || (b as any).EntID || (b as any).id || '').toLowerCase() === bid.toLowerCase()
            );
            if (duplicateBid) return false;
        }

        if (!isUpdate) {
            const firstContactName = String(businessValuesRef.current.first_contact_cname ?? '').trim();
            const firstContactEmail = String(businessValuesRef.current.first_contact_email ?? '').trim();
            const firstContactPhone = String(businessValuesRef.current.first_contact_phone ?? '').trim();
            if (!firstContactName || !firstContactEmail || !firstContactPhone || !country) {
                return false;
            }
        }
        return true;
    }, [businessId, isUpdate, activeSourceBusinesses]);

    const checkIsContactValid = useCallback(() => {
        const parentBid = String(contactValuesRef.current.bid ?? selectedParentBid ?? '').trim();
        const cname = String(contactValuesRef.current.cname ?? '').trim();
        const email = String(contactValuesRef.current.email ?? '').trim();
        const phone = String(contactValuesRef.current.phone ?? '').trim();
        const country = String(contactValuesRef.current.country ?? contactValuesRef.current.Country ?? 'United States').trim();

        if (!parentBid || !cname || !email || !phone || !country) {
            return false;
        }

        const existingContacts = smDataContext.datasets?.contacts ?? [];
        if (!isUpdate) {
            const cid = String(contactValuesRef.current.cid ?? contactId ?? '').trim();
            if (cid) {
                const duplicateCid = existingContacts.some(
                    (c: any) => (c.cid || c.EntID || c.id || '').toLowerCase() === cid.toLowerCase()
                );
                if (duplicateCid) return false;
            }
        }
        return true;
    }, [contactId, isUpdate, selectedParentBid, smDataContext.datasets?.contacts]);

    const handleBusinessValuesChangeExternal = useCallback((values: Record<string, unknown>) => {
        const extracted = extractValuesFromForm(values, businessControls);
        Object.assign(businessValuesRef.current, extracted);
        const valid = checkIsBusinessValid();
        setIsFormChanged(valid);
        FnHideShowSaveIconForForm(valid ? 'show' : 'hide');
    }, [businessControls, checkIsBusinessValid]);

    const handleContactValuesChangeExternal = useCallback((values: Record<string, unknown>) => {
        const extracted = extractValuesFromForm(values, contactControls);
        Object.assign(contactValuesRef.current, extracted);
        if (extracted.verified !== undefined || extracted.monitor !== undefined) {
            const v = extracted.verified !== undefined ? extracted.verified : extracted.monitor;
            const b = toBoolean(v, false);
            contactValuesRef.current.verified = b;
            contactValuesRef.current.monitor = b;
        }
        if (extracted.bid) {
            setSelectedParentBid(String(extracted.bid));
        }
        const valid = checkIsContactValid();
        setIsFormChanged(valid);
        FnHideShowSaveIconForForm(valid ? 'show' : 'hide');
    }, [contactControls, checkIsContactValid]);

    const handleBusinessValueChange = useCallback((value: any, name: string | undefined) => {
        if (!name) return;
        let normalizedValue = value;
        if (value === 'true' || value === true || value === 1 || value === '1') {
            normalizedValue = true;
        } else if (value === 'false' || value === false || value === 0 || value === '0') {
            normalizedValue = false;
        } else if (value !== null && typeof value === 'object' && 'value' in value) {
            normalizedValue = value.value;
        }
        businessValuesRef.current[name] = normalizedValue;
        const valid = checkIsBusinessValid();
        setIsFormChanged(valid);
        FnHideShowSaveIconForForm(valid ? 'show' : 'hide');
    }, [checkIsBusinessValid]);

    const handleContactValueChange = useCallback((value: any, name: string | undefined) => {
        if (!name) return;
        let normalizedValue = value;
        if (value === 'true' || value === true || value === 1 || value === '1') {
            normalizedValue = true;
        } else if (value === 'false' || value === false || value === 0 || value === '0') {
            normalizedValue = false;
        } else if (value !== null && typeof value === 'object' && 'value' in value) {
            normalizedValue = value.value;
        }
        contactValuesRef.current[name] = normalizedValue;
        if (name === 'verified' || name === 'monitor') {
            contactValuesRef.current.verified = normalizedValue;
            contactValuesRef.current.monitor = normalizedValue;
        }

        if (name === 'bid' && normalizedValue) {
            setSelectedParentBid(String(normalizedValue));
        }
        const valid = checkIsContactValid();
        setIsFormChanged(valid);
        FnHideShowSaveIconForForm(valid ? 'show' : 'hide');
    }, [checkIsContactValid]);

    // Save Business (Add or Update)
    // When a company is added, also creates the first contact in the same form with cid = bid (contacted = bid)
    const handleSaveBusiness = useCallback(async (profileDataStr: string) => {
        const parsedData = flattenFormData(profileDataStr);

        const effectiveBid = isUpdate
            ? (businessId || String(selectedBusiness?.bid ?? ''))
            : String(parsedData.bid ?? businessValuesRef.current.bid ?? businessId ?? '').trim();

        if (!effectiveBid) {
            statusBarContext.setFetchError(['Business ID is required']);
            return;
        }

        const bname = String(parsedData.bname ?? businessValuesRef.current.bname ?? '').trim();
        if (!bname) {
            statusBarContext.setFetchError(['Company Name is required']);
            return;
        }

        const existingBusinesses = activeSourceBusinesses;
        if (!isUpdate) {
            const existingBid = existingBusinesses.some(
                (b) => (b.bid || (b as any).EntID || (b as any).id || '').toLowerCase() === effectiveBid.toLowerCase()
            );
            if (existingBid) {
                statusBarContext.setFetchError([`Business ID "${effectiveBid}" already exists. Please enter a unique Business ID.`]);
                return;
            }
        }

        // When adding a new company, validate required first contact fields
        const firstContactName = String(
            parsedData.first_contact_cname ?? businessValuesRef.current.first_contact_cname ?? ''
        ).trim();
        const firstContactEmail = String(
            parsedData.first_contact_email ?? businessValuesRef.current.first_contact_email ?? ''
        ).trim();
        const firstContactPhone = String(
            parsedData.first_contact_phone ?? businessValuesRef.current.first_contact_phone ?? ''
        ).trim();
        const country = String(
            parsedData.country ?? businessValuesRef.current.country ?? ''
        ).trim();

        if (!isUpdate) {
            if (!firstContactName) {
                statusBarContext.setFetchError(['First Contact Name is required']);
                return;
            }
            if (!firstContactEmail) {
                statusBarContext.setFetchError(['First Contact Email is required']);
                return;
            }
            if (!firstContactPhone) {
                statusBarContext.setFetchError(['First Contact Phone is required']);
                return;
            }
            if (!country) {
                statusBarContext.setFetchError(['Country is required']);
                return;
            }
        }

        const merged: Record<string, unknown> = {
            ...businessValuesRef.current,
            ...parsedData,
            bid: effectiveBid,
            bname,
        };

        const rawData: Record<string, unknown> = {
            bid: effectiveBid,
            bname,
            name: bname,
            btype: String(merged.btype ?? 'consultant'),
            status: String(merged.status ?? 'Active'),
            verified: toBoolean(merged.verified, false),
            salesexec: String(merged.salesexec ?? '').trim(),
            country: isUpdate ? (country || 'United States') : '',
            state: isUpdate ? String(merged.state ?? '').trim() : '',
            daysnoticeperiod: Number(merged.daysnoticeperiod) || 0,
            mmfinyear: Number(merged.mmfinyear) || 0,
            relatedbids: merged.relatedbids
                ? (Array.isArray(merged.relatedbids)
                    ? merged.relatedbids
                    : String(merged.relatedbids).split(',').map((s) => s.trim()).filter(Boolean))
                : [],
            datecreated: toIsoString(merged.datecreated, new Date().toISOString()),
            dateupdated: new Date().toISOString(),
            amcexpirydate: merged.amcexpirydate ? toIsoString(merged.amcexpirydate) : undefined,
            mcsexpirydate: merged.mcsexpirydate ? toIsoString(merged.mcsexpirydate) : undefined,
            saasexpirydate: merged.saasexpirydate ? toIsoString(merged.saasexpirydate) : undefined,
            onpremexpirydate: merged.onpremexpirydate ? toIsoString(merged.onpremexpirydate) : undefined,
        };

        const fsdbPayload = filterAllowedFields(rawData, ALLOWED_BUSINESS_FIELDS);

        statusBarContext.setIsLoading(true);
        statusBarContext.setLoadingLabel(isUpdate ? 'Updating business...' : 'Creating business...');

        try {
            if (isUpdate) {
                const res = isProspect
                    ? await updateProspect(effectiveBid, fsdbPayload as unknown as Partial<IProspectDoc>)
                    : await updateBusiness(effectiveBid, fsdbPayload);
                if (res && !res.success) {
                    console.error(isProspect ? 'updateProspect error:' : 'updateBusiness error:', res.error);
                    statusBarContext.setFetchError([res.error ?? (isProspect ? 'Failed to update prospect' : 'Failed to update business')]);
                }
            } else {
                let targetBid = effectiveBid;
                if (!isProspect) {
                    const clientService = createCloudRunClientService();
                    const tenantRes = await clientService.createTenant({
                        displayName: bname,
                        allowPasswordSignup: true,
                        enableEmailLinkSignin: false,
                        enableAnonymousUser: false,
                    });
                    if (!tenantRes?.success) {
                        const errMsg = extractClientIdentityError(tenantRes, 'Failed to create tenant.');
                        console.error('createTenant error:', tenantRes?.error ?? errMsg);
                        statusBarContext.setFetchError([errMsg]);
                        setErrorPopup({ isOpen: true, message: errMsg });
                        return;
                    }
                    targetBid = String(tenantRes.data?.tenantId || effectiveBid).trim();
                    rawData.bid = targetBid;
                    fsdbPayload.bid = targetBid;
                }

                const res = isProspect
                    ? await createProspect(fsdbPayload as unknown as IProspectDoc)
                    : await createBusiness(fsdbPayload as unknown as IBusinessDoc);
                if (res && !res.success) {
                    console.error(isProspect ? 'createProspect error:' : 'createBusiness error:', res.error);
                    statusBarContext.setFetchError([res.error ?? (isProspect ? 'Failed to create prospect' : 'Failed to create business')]);
                    return;
                }
            }

            const newDoc: IBusinessDoc = {
                ...(rawData as unknown as IBusinessDoc),
            };

            let updatedContacts = smDataContext.datasets?.contacts ?? [];

            // In Add Company mode, create the first contact with cid = cid_bid_uniq_1 and bid = bid
            if (!isUpdate) {
                const activeBid = String(rawData.bid || effectiveBid).trim();
                const primaryCid = generateAutoCid(activeBid, smDataContext.datasets?.contacts ?? []);
                const firstContactType = String(
                    parsedData.first_contact_type ?? businessValuesRef.current.first_contact_type ?? 'contact'
                ).trim();

                const firstContactDoc = {
                    bid: activeBid,
                    cid: primaryCid, // Unique primary contact ID, e.g. cid_bid_544_1
                    cname: firstContactName,
                    email: firstContactEmail,
                    phone: firstContactPhone,
                    contacttype: firstContactType,
                    status: 'Active',
                    monitor: false,
                    verified: false,
                    ctag: 'primary',
                    address1: String(merged.address1 ?? '').trim(),
                    address2: String(merged.address2 ?? '').trim(),
                    city: String(merged.city ?? '').trim(),
                    state: String(merged.state ?? '').trim(),
                    country: country || 'United States',
                    zip: String(merged.zip ?? '').trim(),
                    datecreated: new Date().toISOString(),
                    dateupdated: new Date().toISOString(),
                    monitorupdated: new Date().toISOString(),
                    role: '',
                    countrycode: '',
                    timezoneoffset: 0,
                    donotcallme: false,
                    removemefrommailinglist: false,
                    smsoptin: false
                } as unknown as IContactDoc & { verified?: boolean };

                try {
                    await firestore.createDocument({
                        pathSegments: [isProspect ? 'prospects' : 'businesses', effectiveBid, 'contacts'],
                        docId: primaryCid,
                        data: filterAllowedFields(firstContactDoc as unknown as Record<string, unknown>, ALLOWED_CONTACT_FIELDS),
                    });
                } catch (cErr) {
                    console.warn('createDocument for primary contact in add company:', cErr);
                }

                updatedContacts = [
                    ...updatedContacts.filter((c) => c.cid !== effectiveBid),
                    firstContactDoc,
                ];
            }

            if (smDataContext?.updateDataset) {
                const datasetKey = isProspect ? 'prospects' : 'businesses';
                const existingBusinesses = activeSourceBusinesses.filter(
                    (b) => (b.bid || (b as any).EntID || (b as any).id) !== newDoc.bid
                );
                smDataContext.updateDataset(datasetKey, [
                    ...existingBusinesses,
                    newDoc,
                ]);
                smDataContext.updateDataset('contacts', updatedContacts);
            }

            const userCid = String(
                mainAppContext.authSession?.cid ||
                mainAppContext.authSession?.username ||
                'User'
            ).trim();
            const userBid = String(mainAppContext.authSession?.bid || effectiveBid).trim();
            const logAction = isUpdate ? 'updated' : 'created';
            const actor = formatActivityActor(userCid, userBid, {
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                contacts: smDataContext?.datasets?.contacts,
                authSession: mainAppContext.authSession,
            }, true);
            const businessDisplay = resolveActivityBname(effectiveBid, {
                bname: newDoc.bname,
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                isProspect,
            });
            const logMsg = ActivityLogMessages.business.savedWithPrimaryContact({
                actor,
                action: logAction,
                businessDisplay,
                isProspect,
            });
            void FnLogActivity({
                bid: effectiveBid,
                cid: userCid,
                message: logMsg,
                isProspect,
                firestore,
                createActivity: createActivity as unknown as (activity: Record<string, unknown>) => Promise<unknown>,
                createActivityLog: mainAppContext.createActivityLog,
                updateDataset: smDataContext?.updateDataset,
                currentActivities: smDataContext?.datasets?.activities,
            });

            commonVariableContext.setReloadTreeFor({ featureId: props.featureId, entId: effectiveBid });
            props.handleReloadTree?.(props.featureId, effectiveBid);

            if (!isUpdate) {
                const nextBid = generateAutoBid([
                    ...activeSourceBusinesses,
                    newDoc,
                ]);
                setBusinessId(nextBid);
                businessValuesRef.current = {
                    bid: nextBid,
                    bname: '',
                    btype: 'consultant',
                    status: 'Active',
                    verified: false,
                    salesexec: '',
                    country: 'United States',
                    state: 'CA',
                    address1: '',
                    address2: '',
                    city: '',
                    zip: '',
                    daysnoticeperiod: 30,
                    mmfinyear: 12,
                    relatedbids: '',
                    datecreated: todayIsoDate(),
                    dateupdated: todayIsoDate(),
                    amcexpirydate: '',
                    mcsexpirydate: '',
                    saasexpirydate: '',
                    onpremexpirydate: '',
                    first_contact_cname: '',
                    first_contact_email: '',
                    first_contact_phone: '',
                    first_contact_type: 'contact',
                };
            }

            setIsFormChanged(false);
            FnHideShowSaveIconForForm('hide');
            props.onClose?.();
        } catch (err) {
            console.error('Failed to save business:', err);
            statusBarContext.setFetchError([isUpdate ? 'Failed to update business' : 'Failed to create business']);
        } finally {
            statusBarContext.setIsLoading(false);
            statusBarContext.setLoadingLabel(undefined);
        }
    }, [businessId, isUpdate, isProspect, activeSourceBusinesses, selectedBusiness, createBusiness, updateBusiness, createProspect, updateProspect, createContact, createActivity, mainAppContext, smDataContext, statusBarContext, commonVariableContext, props]);

    // Save Contact (Add or Update)
    // Enforces the 5 required fields: business, name, email, phone, country
    const handleSaveContact = useCallback(async (profileDataStr: string) => {
        const parsedData = flattenFormData(profileDataStr);

        const parentBid = String(parsedData.bid ?? contactValuesRef.current.bid ?? selectedParentBid ?? '').trim();
        const cname = String(parsedData.cname ?? contactValuesRef.current.cname ?? '').trim();
        const email = String(parsedData.email ?? contactValuesRef.current.email ?? '').trim();
        const phone = String(parsedData.phone ?? contactValuesRef.current.phone ?? '').trim();
        const country = String(parsedData.country ?? contactValuesRef.current.country ?? '').trim();

        // Enforce 5 required fields for contact: business, name, email, phone, country
        if (!parentBid) {
            statusBarContext.setFetchError(['Business is required']);
            return;
        }
        if (!cname) {
            statusBarContext.setFetchError(['Contact Name is required']);
            return;
        }
        if (!email) {
            statusBarContext.setFetchError(['Email is required']);
            return;
        }
        if (!phone) {
            statusBarContext.setFetchError(['Phone is required']);
            return;
        }
        if (!country) {
            statusBarContext.setFetchError(['Country is required']);
            return;
        }

        let effectiveCid = isUpdate
            ? (contactId || String(selectedContact?.cid ?? ''))
            : String(parsedData.cid ?? contactValuesRef.current.cid ?? contactId ?? '').trim();

        if (!isUpdate) {
            const nodeChildren = (props.selectedNode?.children ?? []).map((ch) => ({
                cid: String((ch as any).cid || ch.NodeEntID || ch.EntID || ch.key || ''),
                bid: String((ch as any).bid || ch.parentEntID || parentBid),
                EntID: String(ch.NodeEntID || ch.EntID || ch.key || ''),
                id: String(ch.key || ''),
            }));
            effectiveCid = generateAutoCid(parentBid, [
                ...(smDataContext.datasets?.contacts ?? []),
                ...nodeChildren,
            ]);
        }

        if (!effectiveCid) {
            statusBarContext.setFetchError(['Contact ID is required']);
            return;
        }

        const merged: Record<string, unknown> = {
            ...contactValuesRef.current,
            ...parsedData,
            bid: parentBid,
            cid: effectiveCid,
            cname,
            email,
            phone,
            country,
        };

        const isVerified = toBoolean(
            merged.verified !== undefined ? merged.verified : merged.monitor,
            false
        );

        const rawData: Record<string, unknown> = {
            bid: parentBid,
            cid: effectiveCid,
            cname,
            contacttype: String(merged.contacttype ?? 'contact'),
            status: String(merged.status ?? 'Active'),
            verified: isVerified,
            monitor: isVerified,
            monitorupdated: toIsoString(merged.monitorupdated, new Date().toISOString()),
            email,
            phone,
            address1: String(merged.address1 ?? '').trim(),
            address2: String(merged.address2 ?? '').trim(),
            city: String(merged.city ?? '').trim(),
            state: String(merged.state ?? '').trim(),
            zip: String(merged.zip ?? '').trim(),
            country,
            datecreated: toIsoString(merged.datecreated, new Date().toISOString()),
            dateupdated: new Date().toISOString(),
        };

        const fsdbPayload = filterAllowedFields(rawData, ALLOWED_CONTACT_FIELDS);

        statusBarContext.setIsLoading(true);
        statusBarContext.setLoadingLabel(isUpdate ? 'Updating contact...' : 'Creating contact...');

        try {
            if (isProspect) {
                if (isUpdate) {
                    let res = await firestore.updateDocument({
                        pathSegments: ['prospects', parentBid, 'contacts', effectiveCid],
                        data: fsdbPayload,
                        allowedKeys: Object.keys(fsdbPayload),
                    }).catch(() => null);
                    if (!res || !res.success) {
                        const qRes = await firestore.queryDocuments({
                            pathSegments: ['prospects', parentBid, 'contacts'],
                            filters: [{ field: 'cid', op: '==', value: effectiveCid }],
                            limit: 1,
                        }).catch(() => null);
                        const doc = qRes?.data?.[0] as Record<string, unknown> | undefined;
                        const realDocId = String(doc?.id ?? doc?.docId ?? doc?._id ?? '').trim();
                        if (realDocId && realDocId !== effectiveCid) {
                            res = await firestore.updateDocument({
                                pathSegments: ['prospects', parentBid, 'contacts', realDocId],
                                data: fsdbPayload,
                                allowedKeys: Object.keys(fsdbPayload),
                            });
                        }
                    }
                    if (!res || !res.success) {
                        console.error('updateProspectContact error:', res?.error);
                        statusBarContext.setFetchError([res?.error ?? 'Failed to update contact']);
                        return;
                    }
                } else {
                    const res = await firestore.createDocument({
                        pathSegments: ['prospects', parentBid, 'contacts'],
                        docId: effectiveCid,
                        data: fsdbPayload,
                    });
                    if (!res || !res.success) {
                        console.error('createProspectContact error:', res?.error);
                        statusBarContext.setFetchError([res?.error ?? 'Failed to create contact']);
                        return;
                    }
                }
            } else if (isUpdate) {
                const res = await updateContact(effectiveCid, fsdbPayload);
                if (!res || !res.success) {
                    console.error('updateContact error:', res?.error);
                    statusBarContext.setFetchError([res?.error ?? 'Failed to update contact']);
                    return;
                }
            } else {
                const clientService = createCloudRunClientService();
                const userRes = await clientService.createUser(parentBid, {
                    email,
                    displayName: cname,
                    ...(phone ? { phoneNumber: phone } : {}),
                });
                if (!userRes?.success) {
                    const errMsg = extractClientIdentityError(userRes, 'Failed to create user.');
                    console.error('createUser error:', userRes?.error ?? errMsg);
                    statusBarContext.setFetchError([errMsg]);
                    setErrorPopup({ isOpen: true, message: errMsg });
                    return;
                }
                const resolvedCid = String(userRes.data?.uid || effectiveCid).trim();
                rawData.cid = resolvedCid;
                fsdbPayload.cid = resolvedCid;

                const res = await createContact(fsdbPayload as unknown as IContactDoc);
                if (!res || !res.success) {
                    console.error('createContact error:', res?.error);
                    statusBarContext.setFetchError([res?.error ?? 'Failed to create contact']);
                    return;
                }
            }

            const newDoc: IContactDoc & { verified?: boolean } = {
                ...(rawData as unknown as IContactDoc),
                verified: isVerified,
                monitor: isVerified,
            };

            if (smDataContext?.updateDataset) {
                const existingContacts = (smDataContext.datasets?.contacts ?? []).filter(
                    (c) => (c.cid || (c as any).EntID || (c as any).id) !== newDoc.cid
                );
                smDataContext.updateDataset('contacts', [
                    ...existingContacts,
                    newDoc,
                ]);
            }

            const userCid = String(
                mainAppContext.authSession?.cid ||
                mainAppContext.authSession?.username ||
                'User'
            ).trim();
            const userBid = String(mainAppContext.authSession?.bid || parentBid).trim();
            const logAction = isUpdate ? 'updated' : 'created';
            const actor = formatActivityActor(userCid, userBid, {
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                contacts: smDataContext?.datasets?.contacts,
                authSession: mainAppContext.authSession,
            }, true);
            const businessDisplay = resolveActivityBname(parentBid, {
                businesses: smDataContext?.datasets?.businesses,
                prospects: smDataContext?.datasets?.prospects,
                isProspect,
            });
            const contactName = String(
                newDoc.cname ||
                (rawData as Record<string, unknown>)?.cname ||
                ''
            ).trim();
            const logMsg = ActivityLogMessages.contacts.saved({
                actor,
                action: logAction,
                cid: effectiveCid,
                contactName,
                businessDisplay,
                isProspect,
            });
            void FnLogActivity({
                bid: parentBid,
                cid: userCid,
                message: logMsg,
                isProspect,
                firestore,
                createActivity: createActivity as unknown as (activity: Record<string, unknown>) => Promise<unknown>,
                createActivityLog: mainAppContext.createActivityLog,
                updateDataset: smDataContext?.updateDataset,
                currentActivities: smDataContext?.datasets?.activities,
            });

            commonVariableContext.setReloadTreeFor({
                featureId: props.featureId,
                entId: effectiveCid,
                dropNodeEntId: parentBid,
            });
            props.handleReloadTree?.(props.featureId, effectiveCid);

            if (!isUpdate) {
                const nextCid = generateAutoCid(parentBid, [
                    ...(smDataContext.datasets?.contacts ?? []),
                    newDoc,
                ]);
                setContactId(nextCid);
                contactValuesRef.current = {
                    cid: nextCid,
                    bid: parentBid,
                    cname: '',
                    contacttype: 'contact',
                    status: 'Active',
                    monitor: false,
                    verified: false,
                    email: '',
                    phone: '',
                    address1: '',
                    address2: '',
                    city: '',
                    state: '',
                    zip: '',
                    country: 'United States',
                    datecreated: todayIsoDate(),
                    dateupdated: todayIsoDate(),
                    monitorupdated: todayIsoDate(),
                };
            }

            setIsFormChanged(false);
            FnHideShowSaveIconForForm('hide');
            props.onClose?.();
        } catch (err) {
            console.error('Failed to save contact:', err);
            statusBarContext.setFetchError([isUpdate ? 'Failed to update contact' : 'Failed to create contact']);
        } finally {
            statusBarContext.setIsLoading(false);
            statusBarContext.setLoadingLabel(undefined);
        }
    }, [contactId, selectedParentBid, isUpdate, selectedContact, createContact, updateContact, createActivity, mainAppContext, smDataContext, statusBarContext, commonVariableContext, props]);

    return (
        <div className="nz-profile-add-container">
            {mode === 'business' ? (
                <SettingsLibForm
                    key={`profile-${isUpdate ? `update-${businessId}` : 'add-business'}`}
                    uniqueName={`${props.uniqueName || 'profile-add'}-business-form`}
                    id={isUpdate ? businessId : undefined}
                    controls={businessControls}
                    profileString={businessProfileString}
                    allowShowHeader={true}
                    allowShowSectionHeader={true}
                    allowClose={props.showCloseButton}
                    handleClose={props.onClose}
                    headerText={props.headerText || (isUpdate ? 'Update Business' : 'Add Business')}
                    isDisableForm={false}
                    isAutoSave={false}
                    isAddressFormRequired={true}
                    isFormValueChangedExternal={isFormChanged}
                    handleValueChange={handleBusinessValueChange}
                    handleValueChangeExternal={handleBusinessValuesChangeExternal}
                    handleSaveForm={handleSaveBusiness}
                />
            ) : (
                <SettingsLibForm
                    key={`profile-${isUpdate ? `update-${contactId}` : 'add-contact'}`}
                    uniqueName={`${props.uniqueName || 'profile-add'}-contact-form`}
                    id={isUpdate ? contactId : undefined}
                    controls={contactControls}
                    profileString={contactProfileString}
                    allowShowHeader={true}
                    allowShowSectionHeader={true}
                    allowClose={props.showCloseButton}
                    handleClose={props.onClose}
                    headerText={props.headerText || (isUpdate ? 'Update Contact' : 'Add Contact')}
                    isDisableForm={false}
                    isAutoSave={false}
                    isAddressFormRequired={true}
                    isFormValueChangedExternal={isFormChanged}
                    handleValueChange={handleContactValueChange}
                    handleValueChangeExternal={handleContactValuesChangeExternal}
                    handleSaveForm={handleSaveContact}
                />
            )}
            <YesNoFormContainer
                isOpen={errorPopup.isOpen}
                uniqueName={`${props.uniqueName || 'profile-add'}-error-popup`}
                dialogTitle="Error"
                message={errorPopup.message}
                showOkButton={true}
                handleOkButtonClick={() => setErrorPopup({ isOpen: false, message: '' })}
            />
        </div>
    );
};

export { ProfileAddFormContainer };
export type { IProfileAddFormContainerProps };
