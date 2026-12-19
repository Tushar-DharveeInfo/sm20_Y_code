import { useCallback, useEffect, useMemo, useState } from 'react'
import './MyProfile.css'
import { Label } from '../../../shared/basic/label/Label'
import { SettingsLibForm } from '../../../shared/settingsform/settingslibform/SettingsLibForm'
import { useMainAppContext } from '../../../shared/context/hooks/MainAppHooks'
import { useStatusBarContext } from '../../../shared/context/hooks/StatusBarHooks'
import { myProfileControls } from './MyProfileControls'
import { FnBuildMyProfileString } from '../../allcommon/FnBuildMyProfileProfileString'
import { IContactDoc, useContacts } from '@n20a/libfsdb'
import { YesNoFormContainer } from '../../../shared/basic/yesnoformcontainer/YesNoFormContainer'
import { FnHideShowSaveIconForForm } from '../../../shared/allcommon/basic/FnHideShowSaveIconForForm'
import { formatActivityActor } from '../../../shared/allcommon/basic/FnLogActivity'
import { ActivityLogMessages } from '../../../shared/allcommon/basic/ActivityLogMessages'

interface IMyProfile {
    uniqueName: string;//uniqueName for the control and required
    featureId: string;// feature id
    headerText?: string;// header text coming from the selected menu item
    handleShowUserMessage?: (messageText: string) => void;
}

const MyProfile = (myProfileProps: IMyProfile) => {
    const mainAppContext = useMainAppContext();
    const statusBarContext = useStatusBarContext();
    const headerTitle = myProfileProps.headerText ?? "My Profile";
    const authUser = mainAppContext.authSession;
    const bid = String(authUser?.bid ?? '').trim();
    const cid = String(authUser?.cid ?? '').trim();

    const [popupOpen, setPopupOpen] = useState(false);
    const [popupMessage, setPopupMessage] = useState("");
    const [isFormChanged, setIsFormChanged] = useState(false);

    const handleFormValueChange = useCallback(() => {
        setIsFormChanged(true);
    }, []);

    const { contacts, loading, error, getContact, updateContact, createContact } = useContacts(bid);

    useEffect(() => {
        if (bid && cid) {
            getContact(cid);
        }
    }, [bid, cid, getContact]);

    useEffect(() => {
        if (loading) {
            statusBarContext?.setIsLoading?.(true);
            statusBarContext?.setLoadingLabel?.('Loading contacts...');
        } else {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.('');
        }
        return () => {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.('');
        };
    }, [loading, statusBarContext]);

    useEffect(() => {
        if (error) {
            console.error("MyProfile: error loading contacts", error);
            myProfileProps.handleShowUserMessage?.(`Error loading contacts: ${error}`);
        }
    }, [error, myProfileProps]);

    const profileString = useMemo(() => {
        if (contacts) {
            return authUser ? FnBuildMyProfileString(authUser, contacts as unknown as IContactDoc) : "[]";
        }
        return "[]";
    }, [authUser, contacts]);

    useEffect(() => {
        setIsFormChanged(false);
    }, [profileString]);

    const handleSaveProfile = async (formDataString?: string) => {
        if (!formDataString) return;

        let mergedData: Record<string, any> = {};
        try {
            const parsed = JSON.parse(formDataString);
            if (parsed?.TableSections) {
                for (const secKey of Object.keys(parsed.TableSections)) {
                    mergedData = { ...mergedData, ...parsed.TableSections[secKey] };
                }
            } else if (Array.isArray(parsed) && parsed[0]) {
                mergedData = parsed[0];
            } else if (typeof parsed === 'object' && parsed !== null) {
                mergedData = parsed;
            }
        } catch (err) {
            console.error("MyProfile: failed to parse formDataString", err);
            return;
        }

        if (!bid || !cid) {
            console.error("MyProfile: missing bid or cid", { bid, cid });
            setPopupMessage("Failed to save address: user session not found.");
            setPopupOpen(true);
            myProfileProps.handleShowUserMessage?.("Failed to save address: user session not found.");
            return;
        }

        const now = new Date().toISOString();

        const toBoolean = (value: unknown): boolean => {
            if (typeof value === "boolean") {
                return value;
            }
            const raw = String(value ?? "").trim().toLowerCase();
            return raw === "true" || raw === "1";
        };

        // Build contact document updates
        const contactUpdates: Record<string, any> = {
            title: String(mergedData.Title ?? mergedData.title ?? ''),
            department: String(mergedData.Department ?? mergedData.department ?? ''),
            website: String(mergedData.Website ?? mergedData.website ?? ''),
            tagline: String(mergedData.Tagline ?? mergedData.tagline ?? ''),
            address1: String(mergedData.Address1 ?? mergedData.address1 ?? ''),
            address2: String(mergedData.Address2 ?? mergedData.address2 ?? ''),
            city: String(mergedData.City ?? mergedData.city ?? ''),
            state: String(mergedData.State ?? mergedData.state ?? ''),
            country: String(mergedData.Country ?? mergedData.country ?? ''),
            zip: String(mergedData.Zip ?? mergedData.zip ?? ''),
            countrycode: String(mergedData.CountryCode ?? mergedData.countrycode ?? ''),
            timezoneoffset: mergedData.TimezoneOffset !== undefined && mergedData.TimezoneOffset !== ''
                ? Number(mergedData.TimezoneOffset)
                : mergedData.timezoneoffset !== undefined && mergedData.timezoneoffset !== ''
                    ? Number(mergedData.timezoneoffset)
                    : 0,
            donotcallme: toBoolean(mergedData.donotcallme !== undefined ? mergedData.donotcallme : mergedData.Donotcallme),
            removemefrommailinglist: toBoolean(mergedData.removemefrommailinglist !== undefined ? mergedData.removemefrommailinglist : mergedData.Removemefrommailinglist),
            smsoptin: toBoolean(mergedData.smsoptin !== undefined ? mergedData.smsoptin : mergedData.Smsoptin),
            dateupdated: now,
            monitorupdated: now,
        };

        const phoneVal = mergedData.Phone ?? mergedData.phone;
        if (phoneVal !== undefined && phoneVal !== '') {
            contactUpdates.phone = String(phoneVal);
        }
        const emailVal = mergedData.Email ?? mergedData.email;
        if (emailVal !== undefined && emailVal !== '') {
            contactUpdates.email = String(emailVal);
        }
        const nameVal = mergedData.Name ?? mergedData.name ?? mergedData.cname;
        if (nameVal !== undefined && nameVal !== '') {
            contactUpdates.cname = String(nameVal);
        }

        try {
            statusBarContext?.setIsLoading?.(true);
            statusBarContext?.setLoadingLabel?.('Saving profile...');

            let result: any = null;
            if (contacts && (Array.isArray(contacts) ? contacts.length > 0 : Object.keys(contacts).length > 0)) {
                result = await updateContact(cid, contactUpdates);
            } else {
                result = await createContact({
                    bid,
                    cid,
                    cname: authUser?.displayName ?? authUser?.username ?? "User",
                    email: authUser?.email ?? "",
                    phone: authUser?.phoneNumber ?? "",
                    role: "User",
                    status: "Active",
                    contacttype: "User",
                    monitor: false,
                    datecreated: now,
                    dateupdated: now,
                    monitorupdated: now,
                    ...contactUpdates,
                });
            }

            if (result && result.success !== false) {
                try {
                    const actor = formatActivityActor(cid, bid, {
                        cname: contactUpdates.cname,
                        contacts,
                        authSession: mainAppContext.authSession,
                    });
                    await mainAppContext.createActivityLog?.(ActivityLogMessages.profile.updated({ actor }));
                } catch (logErr) {
                    console.error("MyProfile: createActivityLog failed", logErr);
                }
                setPopupMessage("Profile saved successfully.");
                setPopupOpen(true);
                setIsFormChanged(false);
                FnHideShowSaveIconForForm('hide');
                await getContact(cid);
            } else {
                console.error("MyProfile: updateContact failed", result?.error);
                const errMsg = `Failed to save profile: ${result?.error || 'Unknown error'}`;
                setPopupMessage(errMsg);
                setPopupOpen(true);
                myProfileProps.handleShowUserMessage?.(errMsg);
            }
        } catch (err: any) {
            console.error("MyProfile: saveProfile exception", err);
            const errMsg = `Failed to save profile: ${err?.message || 'Unknown error'}`;
            setPopupMessage(errMsg);
            setPopupOpen(true);
            myProfileProps.handleShowUserMessage?.(errMsg);
        } finally {
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.('');
        }
    };

    return (
        <div key={myProfileProps.uniqueName} className='nz-my-profile-container nz-wh-100'>
            <div className='nz-sub-header'>
                <Label
                    uniqueName={`${myProfileProps.uniqueName}-header`}
                    label={headerTitle}
                    fontWeight='600' />
            </div>
            <div className='nz-my-profile-form'>
                <SettingsLibForm
                    id={`${myProfileProps.uniqueName}-profile`}
                    uniqueName={`${myProfileProps.uniqueName}-profile-form`}
                    controls={myProfileControls}
                    profileString={profileString}
                    featureId={myProfileProps.featureId}
                    allowShowHeader={true}
                    allowShowSectionHeader={true}
                    isDisableForm={false}
                    isAddressFormRequired={true}
                    isAutoSave={false}
                    isFormValueChangedExternal={isFormChanged}
                    handleValueChange={handleFormValueChange}
                    handleValueChangeExternal={handleFormValueChange}
                    handleSaveForm={handleSaveProfile} />
            </div>
            <YesNoFormContainer
                isOpen={popupOpen}
                uniqueName="my-profile-dialog"
                message={popupMessage}
                showOkButton={true}
                handleYesButtonClick={() => setPopupOpen(false)}
                handleNoButtonClick={() => setPopupOpen(false)}
                handleOkButtonClick={() => setPopupOpen(false)}
            />
        </div>
    )
}

export { MyProfile }
export default MyProfile
