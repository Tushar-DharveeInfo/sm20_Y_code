import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Key } from "rc-tree/lib/interface";
import type { CheckInfo } from "rc-tree/lib/Tree";
import { handleContainerKeyDown } from "../../../shared/allcommon/basic/FnHandleContainerKeyDown";
import { Splitter, SplitterPanel } from "primereact/splitter";
import { INote, Notes } from "@n20a/libavnotes";
import "@n20a/libavnotes/style.css";
import "./Notify.css";
import { YesNoFormContainer } from "../../../shared/basic/yesnoformcontainer/YesNoFormContainer";
import { Label } from "../../../shared/basic/label/Label";
import { FnConvertBase64Blob } from "../../../shared/allcommon/sidebar/FnConvertBase64Blob";
import { FnGenerateUID } from "../../../shared/allcommon/settingsform/FnGenerateUID";
import { ComboBoxControl, IOptionItem } from "@n20a/libform";
import { TreeExplorerContainer } from "../../../shared/treeexplorercontainer/TreeExplorerContainer";
import type { TNodeCheckState } from "../../../shared/treeexplorercontainer/ITreeExplorerContainer";
import type { ITreeNode } from "../../../shared/allinterface/tree/ITreeControl";
import { useMainAppContext } from "../../../shared/context/hooks/MainAppHooks";
import { useStatusBarContext } from "../../../shared/context/hooks/StatusBarHooks";
import { useSmDataContext } from "../../../shared/context/hooks/SmDataHooks";
import type { IBusinessDoc, IContactDoc } from "@n20a/libfsdb";
import { FnResolvedHtmlVariable } from "../allcommon/FnResolvedHtmlVariable";
import { FnResolveEmailTemplate } from "../../../shared/allcommon/FnGetEmailVars";
import { useContacts, useFileDownload, useFirestore } from "@n20a/libfsdb";
import { getFullContactsCached, loadAllContacts, mergeContactsIntoDataset } from "../../../shared/allcommon/dataset/ContactsDataStore";
import { Attach24x24, Close24x24, Send24x24 } from "@n20a/libicon";
import prettier from 'prettier/standalone';
// @ts-ignore
import parserHtml from 'prettier/parser-html';
import { Highlight, themes } from 'prism-react-renderer';
import parse from 'html-react-parser';

const DEFAULT_SEVERITY_OPTIONS: IOptionItem[] = [
    { label: "Critical", value: "Critical" },
    { label: "Warning", value: "Warning" },
    { label: "Normal", value: "Normal" },
    { label: "Info", value: "Info" },
];

const DEFAULT_ALERT_PROFILES: any[] = [
    {
        GroupName: "Message",
        _AlertProfile: "SendMessage",
        UserName: "Admin",
        EscalationLevel: 1,
        AttemptCount: 1,
        AlertSeverity: "Critical",
        Duration: "0",
        HTML: '<div id="messageContent"></div><form id="userList"></form>',
        Keywords: "",
        DateCreated: "2026-01-01T00:00:00",
        LastUpdatedBy: "Admin",
        Secured: false,
        IsNZ: true,
        EntID: "ALERT-PROFILE-SEND-MESSAGE",
        RecID: "ALERT-PROFILE-SEND-MESSAGE-REC",
        LastUpdated: "2026-01-01T00:00:00",
        EntityName: "AlertProfile",
    },
];

interface IAppqaNotify {
    uniqueName: string;
    headerText: string;
    handleShowUserMessage?: (messageText: string) => void;
}

interface IEmailTemplateItem {
    title: string;
    markdown: string;
    comboLabel: string;
    dataSource: string;
    fileName: string;
    raw: Record<string, unknown>;
}

function unwrapEmailTemplates(data: unknown): IEmailTemplateItem[] {
    if (!data) return [];

    let list: unknown[] = [];
    if (Array.isArray(data)) {
        list = data;
    } else if (typeof data === "object" && data !== null) {
        const obj = data as Record<string, unknown>;
        if (Array.isArray(obj.EmailTemplates)) list = obj.EmailTemplates;
        else if (Array.isArray(obj.EmailTemplateProfile)) list = obj.EmailTemplateProfile;
        else if (Array.isArray(obj._EmailTemplateProfile)) list = obj._EmailTemplateProfile;
        else if (Array.isArray(obj.emailtemplates)) list = obj.emailtemplates;
        else if (Array.isArray(obj.Templates)) list = obj.Templates;
        else if (Array.isArray(obj.templates)) list = obj.templates;
        else if (Array.isArray(obj.items)) list = obj.items;
        else if (Array.isArray(obj.EntityData) && obj.EntityData[0]?.Dataset) {
            const ds = obj.EntityData[0].Dataset as Record<string, unknown>;
            const found = ds.EmailTemplates || ds.EmailTemplateProfile || ds._EmailTemplateProfile || ds.Templates;
            if (Array.isArray(found)) list = found;
        }
    }

    const items: IEmailTemplateItem[] = list.map((item) => {
        if (typeof item === "string") {
            const clean = item.replace(/\.html$/i, "");
            return {
                title: clean,
                markdown: "",
                comboLabel: clean,
                dataSource: "",
                fileName: item.endsWith(".html") ? item : `${item}.html`,
                raw: { name: item },
            };
        }
        const r = (item ?? {}) as Record<string, unknown>;
        const title = String(
            r.Title ?? r.title ??
            r.Topic ?? r.topic ??
            r.EmailTemplateName ?? r.emailtemplatename ??
            r.TemplateName ?? r.templateName ??
            r.Name ?? r.name ??
            r.GroupName ?? r.groupName ??
            r._EmailTemplateProfile ?? r.EmailTemplate ?? ""
        ).trim();
        const markdown = String(
            r.Markdown ?? r.markdown ??
            r.Description ?? r.description ??
            r.Desc ?? r.desc ??
            r.Tooltip ?? r.tooltip ?? ""
        ).trim();

        // Format as {Title} – {Markdown}
        const comboLabel = title && markdown ? `${title} – ${markdown}` : title || markdown;

        const dataSource = String(
            r.DataSource ?? r.dataSource ??
            r.Datasource ?? r.datasource ?? ""
        ).trim();

        let fileName = String(
            r.Filename ?? r.filename ??
            r.FileName ?? r.fileName ??
            r.TemplateFileName ?? r.templateFileName ??
            r.HtmlFile ?? r.htmlFile ??
            r.File ?? r.file ?? ""
        ).trim();
        if (!fileName && title) {
            fileName = title.toLowerCase().endsWith(".html") ? title : `${title}.html`;
        } else if (fileName && !fileName.toLowerCase().endsWith(".html")) {
            fileName = `${fileName}.html`;
        }
        return {
            title,
            markdown,
            comboLabel,
            dataSource,
            fileName,
            raw: r,
        };
    }).filter((t) => Boolean(t.comboLabel));

    // Deduplicate by comboLabel to ensure unique ComboBox options
    const seen = new Set<string>();
    return items.filter((item) => {
        const key = item.comboLabel.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

const AppqaNotify = (appqaMessageProps: IAppqaNotify) => {
    const mainAppContext = useMainAppContext();
    const statusBarContext = useStatusBarContext();
    const smDataContext = useSmDataContext();
    const authSession = mainAppContext?.authSession;
    const bucketName = authSession?.bucketName ?? "n20-bucket-01";
    const userBid = String(authSession?.bid ?? "").trim();
    const userCid = String(authSession?.cid ?? "").trim();
    const { contacts: profileContacts, getContact: getProfileContact } = useContacts(userBid);

    const [checkedContactKeys, setCheckedContactKeys] = useState<Key[]>([]);
    const [checkedContacts, setCheckedContacts] = useState<ITreeNode[]>([]);
    const [severity, setSeverity] = useState<string>("Critical");
    const [alertProfiles, setAlertProfiles] = useState<any[]>();
    const [confirmDialog, setConfirmDialog] = useState<{
        isOpen: boolean;
        message: string;
        showOkButton: boolean;
        onYes?: () => void;
        onOk?: () => void;
        onNo?: () => void;
    }>({
        isOpen: false,
        message: "",
        showOkButton: true,
    });
    const [noteDetails, setNoteDetails] = useState<INote>();
    const [optionData, setOptionData] = useState<IOptionItem[]>();
    const [refreshToken, setRefreshToken] = useState(0);
    const [maxRecordingTime, setMaxRecordingTime] = useState<{
        maxAudioRecordingTime: number;
        maxVideoRecordingTime: number;
    }>();

    // Email templates and attachment state
    const [emailTemplates, setEmailTemplates] = useState<IEmailTemplateItem[]>([]);
    const [selectedTemplateName, setSelectedTemplateName] = useState<string>("");
    const [htmlContent, setHtmlContent] = useState<string>("");
    const [formattedHtml, setFormattedHtml] = useState<string>("");
    const isUserEditingRef = useRef<boolean>(false);
    const firestore = useFirestore();
    const [loadingHtml, setLoadingHtml] = useState<boolean>(false);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [attachedFiles, setAttachedFiles] = useState<File[]>([]);

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const files = Array.from(e.target.files);
            setAttachedFiles((prev) => [...prev, ...files]);
        }
    };

    const handleRemoveAttachedFile = (index: number) => {
        setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
    };

    // Ensure logged-in user's profile contact is loaded for signature Title and Phone
    useEffect(() => {
        if (userBid && userCid) {
            void getProfileContact(userCid);
        }
    }, [userBid, userCid, getProfileContact]);

    // Ensure businesses and contacts are available for resolving signature company name & user Title
    useEffect(() => {
        if (!smDataContext?.isBusinessesLoaded) {
            smDataContext?.loadBusinessesOnce?.();
        }
        let cancelled = false;
        const fallbackBids = (smDataContext?.datasets?.businesses ?? [])
            .map((b) => String(b.bid || (b as unknown as Record<string, unknown>).id || "").trim())
            .filter(Boolean);
        void loadAllContacts(firestore, false, fallbackBids).then((fetchedContacts) => {
            if (cancelled || !fetchedContacts || fetchedContacts.length === 0) return;
            smDataContext?.setDatasets?.((prev) => {
                const existing = prev.contacts ?? [];
                const merged = mergeContactsIntoDataset(existing, fetchedContacts);
                if (merged.length === existing.length) return prev;
                return { ...prev, contacts: merged };
            });
        });
        return () => {
            cancelled = true;
        };
    }, [firestore, smDataContext?.isBusinessesLoaded, smDataContext?.loadBusinessesOnce, smDataContext?.datasets?.businesses, smDataContext?.setDatasets]);

    // 1. Use Prettier in the browser to fix indentation and clean up syntax (skip when user is typing)
    useEffect(() => {
        if (isUserEditingRef.current) {
            isUserEditingRef.current = false;
            return;
        }
        if (!htmlContent) {
            setFormattedHtml("");
            return;
        }
        prettier
            .format(htmlContent, {
                parser: "html",
                plugins: [parserHtml],
                printWidth: 120,
                tabWidth: 2,
            })
            .then((cleanHtml: string) => setFormattedHtml(cleanHtml.trim()))
            .catch((err: unknown) => {
                console.warn("Prettier formatting error, fallback to raw html:", err);
                setFormattedHtml(htmlContent);
            });
    }, [htmlContent]);

    // Functions to open and close the popup modal
    const openModal = () => dialogRef.current?.showModal();
    const closeModal = () => dialogRef.current?.close();

    const { downloadSingleFile } = useFileDownload();

    const FnGetJsonFromStorage = useCallback(async (filePath: string) => {
        const path = filePath.startsWith(bucketName) ? filePath : `${bucketName}/${filePath.replace(/^\/+/, "")}`;
        const result = await downloadSingleFile(path);
        if (!result?.success || !result.blobUrl) {
            throw new Error(result?.message || result?.error || `Failed to fetch ${filePath}`);
        }

        try {
            const response = await fetch(result.blobUrl);
            if (!response.ok) {
                throw new Error(`Failed to load ${filePath} (${response.status})`);
            }

            return await response.json();
        } finally {
            if (result.blobUrl) {
                URL.revokeObjectURL(result.blobUrl);
            }
        }
    }, [downloadSingleFile, bucketName]);

    const FnGetHtmlFromStorage = useCallback(async (filePath: string) => {
        const path = filePath.startsWith(bucketName) ? filePath : `${bucketName}/${filePath.replace(/^\/+/, "")}`;
        const result = await downloadSingleFile(path);
        if (!result?.success || !result.blobUrl) {
            throw new Error(result?.message || result?.error || `Failed to fetch ${filePath}`);
        }

        try {
            const response = await fetch(result.blobUrl);
            if (!response.ok) {
                throw new Error(`Failed to load ${filePath} (${response.status})`);
            }

            return await response.text();
        } finally {
            if (result.blobUrl) {
                URL.revokeObjectURL(result.blobUrl);
            }
        }
    }, [downloadSingleFile, bucketName]);

    const handleContactNodeCheck = (
        checked: TNodeCheckState,
        info: CheckInfo<ITreeNode>
    ) => {
        const keys = Array.isArray(checked) ? checked : (checked?.checked ?? []);
        setCheckedContactKeys(keys);

        if (info?.checkedNodes) {
            const contacts = info.checkedNodes.filter(
                (n) => String(n.NodeType ?? '').toLowerCase() === 'contact'
            );
            setCheckedContacts(contacts);
        } else if (info?.node) {
            setCheckedContacts((prev) => {
                const isChecked = info.checked;
                const nodeKey = String(info.node.key);
                if (isChecked) {
                    if (!prev.some((n) => String(n.key) === nodeKey)) {
                        return [...prev, info.node];
                    }
                    return prev;
                } else {
                    return prev.filter((n) => String(n.key) !== nodeKey);
                }
            });
        }
    };

    // Calculate unique contacts with valid email addresses from checked tree nodes/keys
    const emailContacts = useMemo(() => {
        const allKnownContacts: IContactDoc[] = (
            smDataContext?.datasets?.contacts ?? []
        ) as IContactDoc[];

        const result: Array<{ name: string; email: string; cid?: string }> = [];
        const seen = new Set<string>();

        const addContact = (name?: string, email?: string, cid?: string) => {
            const cleanEmail = String(email ?? "").trim();
            if (!cleanEmail || !cleanEmail.includes("@")) return;
            const lowerEmail = cleanEmail.toLowerCase();
            if (seen.has(lowerEmail)) return;
            seen.add(lowerEmail);
            result.push({
                name: String(name || "Contact").trim(),
                email: cleanEmail,
                cid,
            });
        };

        // 1. From checkedContacts state
        for (const node of checkedContacts) {
            const nodeRec = node as Record<string, unknown>;
            const email = String(node.email ?? nodeRec.email ?? "").trim();
            const name = String(node.Name ?? nodeRec.cname ?? nodeRec.contact ?? "Contact");
            const cid = String(node.cid ?? nodeRec.cid ?? node.NodeEntID ?? node.key ?? "").trim();

            if (email) {
                addContact(name, email, cid);
            } else if (cid) {
                const found: any = allKnownContacts.find(
                    (c) => String(c.cid).toLowerCase() === cid.toLowerCase()
                );
                if (found?.email) {
                    addContact(found.cname || found.contact || name, found.email, found.cid);
                }
            }

            // If business node was checked, add its child contacts
            const nodeType = String(node.NodeType ?? nodeRec.treetype ?? "").toLowerCase();
            if (nodeType === "business") {
                const bid = String(nodeRec.bid ?? node.NodeEntID ?? node.key ?? "").trim();
                if (bid) {
                    const busContacts = allKnownContacts.filter(
                        (c) => String(c.bid).toLowerCase() === bid.toLowerCase()
                    );
                    for (const bc of busContacts) {
                        addContact(bc.cname, bc.email, bc.cid);
                    }
                }
            }
        }

        // 2. From checkedContactKeys (contact keys only)
        for (const key of checkedContactKeys) {
            const strKey = String(key).trim().toLowerCase();
            const found = allKnownContacts.find(
                (c) => String(c.cid).toLowerCase() === strKey
            );
            if (found?.email) {
                addContact(found.cname, found.email, found.cid);
            }
        }

        return result;
    }, [checkedContacts, checkedContactKeys, smDataContext?.datasets?.contacts]);

    // Tooltip string for Send icon
    const sendButtonTooltip = useMemo(() => {
        if (emailContacts.length === 0) {
            return "You must have emails in right pane already checked";
        }
        if (emailContacts.length > 9) {
            return "You cannot send email to more than 9 contacts.";
        }
        return `Send email to all ${emailContacts.length} contacts`;
    }, [emailContacts.length]);

    // Send button disabled state
    const isSendDisabled = useMemo(() => {
        if (emailContacts.length === 0) return true;
        if (selectedTemplateName && !htmlContent.trim()) return true;
        return false;
    }, [emailContacts.length, selectedTemplateName, htmlContent]);

    useEffect(() => {
        const apAudio =
            mainAppContext?.getApValue?.("maxAudioRecordingTimeSec") ??
            mainAppContext?.getApValue?.("maxaudiorecordingtimesec");
        const apVideo =
            mainAppContext?.getApValue?.("maxVideoRecordingTimeSec") ??
            mainAppContext?.getApValue?.("maxvideorecordingtimesec");

        const parsedAudio = apAudio ? parseInt(apAudio, 10) : 60;
        const parsedVideo = apVideo ? parseInt(apVideo, 10) : 60;

        const maxAudioRecordingTime =
            (Number.isFinite(parsedAudio) && parsedAudio > 0 ? parsedAudio : 60) * 1000;
        const maxVideoRecordingTime =
            (Number.isFinite(parsedVideo) && parsedVideo > 0 ? parsedVideo : 60) * 1000;

        setMaxRecordingTime({
            maxAudioRecordingTime,
            maxVideoRecordingTime,
        });
        setNoteDetails({
            maxAudioRecordingTime,
            maxVideoRecordingTime,
            noteId: "1",
            noteTitle: "",
            notecontent: "",
            notefile: undefined,
            noteaudio: undefined,
            notevideo: undefined,
            noteCreatedAt: new Date(),
        });
    }, [mainAppContext]);

    // Load alert profiles from cloud storage or fallback to default
    useEffect(() => {
        let isMounted = true;
        const fetchAlertProfiles = async () => {
            try {
                const parsed = await FnGetJsonFromStorage("sm/alertprofile/alertprofile.json");
                if (!isMounted) return;

                const profiles = Array.isArray(parsed)
                    ? parsed
                    : Array.isArray((parsed as Record<string, unknown>)?.alertProfiles)
                        ? (parsed as Record<string, unknown>).alertProfiles
                        : Array.isArray((parsed as Record<string, unknown>)?.sampleNotifyAlertProfiles)
                            ? (parsed as Record<string, unknown>).sampleNotifyAlertProfiles
                            : undefined;

                if (profiles && Array.isArray(profiles) && profiles?.length > 0) {
                    setAlertProfiles(profiles);
                    return;
                }
            } catch {
                // Ignore storage failure, use default SendMessage alert profile
            }

            if (isMounted) {
                setAlertProfiles(DEFAULT_ALERT_PROFILES);
            }
        };

        void fetchAlertProfiles();

        return () => {
            isMounted = false;
        };
    }, [FnGetJsonFromStorage]);

    // Load severity options from cloud storage or fallback to default
    useEffect(() => {
        let isMounted = true;
        const fetchSeverityOptions = async () => {
            try {
                const parsed = await FnGetJsonFromStorage("sm/ref/refAlertSeverity.json");
                if (!isMounted) return;

                const options = Array.isArray(parsed)
                    ? parsed
                    : Array.isArray((parsed as Record<string, unknown>)?.options)
                        ? (parsed as Record<string, unknown>).options
                        : Array.isArray((parsed as Record<string, unknown>)?.sampleNotifySeverityOptions)
                            ? (parsed as Record<string, unknown>).sampleNotifySeverityOptions
                            : undefined;

                if (options && Array.isArray(options) && options?.length > 0) {
                    setOptionData(options as any);
                    return;
                }
            } catch {
                // Ignore storage failure, use default severity options
            }

            if (isMounted) {
                setOptionData(DEFAULT_SEVERITY_OPTIONS);
            }
        };

        void fetchSeverityOptions();

        return () => {
            isMounted = false;
        };
    }, [FnGetJsonFromStorage]);

    // Load email templates profile using useFileDownload hook
    useEffect(() => {
        let isMounted = true;
        const fetchProfiles = async () => {
            try {
                const parsed = await FnGetJsonFromStorage("sm/emailtemplates/emailtemplatesprofile.json");
                if (!isMounted) return;

                const templates = unwrapEmailTemplates(parsed);
                if (templates.length > 0) {
                    console.log("Notify: loaded email templates:", templates);
                    setEmailTemplates(templates);
                    return;
                }
            } catch (err) {
                console.error("Notify: Failed to load emailtemplatesprofile.json", err);
            }

            if (isMounted) {
                // No fallback - keep email templates list empty if not retrieved from API
                setEmailTemplates([]);
            }
        };

        void fetchProfiles();

        return () => {
            isMounted = false;
        };
    }, [FnGetJsonFromStorage]);

    // Populate template options formatted as {Title} – {Markdown}
    const templateOptions = useMemo<IOptionItem[]>(() => {
        return emailTemplates.map((t) => ({
            label: t.comboLabel,
            value: t.comboLabel,
            tooltip: t.markdown ? `${t.title} – ${t.markdown}` : t.title,
        }));
    }, [emailTemplates]);

    // Handle template selection in combo
    const handleTemplateChange = async (templateComboValue: string) => {
        setSelectedTemplateName(templateComboValue);
        if (!templateComboValue) {
            setHtmlContent("");
            setFormattedHtml("");
            return;
        }

        // Parse Title from formatted "{Title} – {Markdown}" to get to filename
        const parsedTitle = templateComboValue.includes("–")
            ? templateComboValue.split("–")[0].trim()
            : templateComboValue.includes("-")
                ? templateComboValue.split("-")[0].trim()
                : templateComboValue.trim();

        const template = emailTemplates.find(
            (t) => t.comboLabel === templateComboValue || t.title.toLowerCase() === parsedTitle.toLowerCase()
        );
        const fileName = template?.fileName || (parsedTitle.toLowerCase().endsWith(".html") ? parsedTitle : `${parsedTitle}.html`);
        const templatePath = `sm/emailtemplates/${fileName}`;

        setLoadingHtml(true);
        statusBarContext?.setIsLoading?.(true);
        statusBarContext?.setLoadingLabel?.("Loading email template...");
        try {
            const content = await FnGetHtmlFromStorage(templatePath);

            if (content != null) {
                // If datasource is missing then do not try to resolve variables;
                // Otherwise fn will produce value for vars used in email template.
                // Finally resolve #Signature# using PlainEmailSignature.
                const userBidLower = String(authSession?.bid ?? "").trim().toLowerCase();
                const userCidLower = String(authSession?.cid ?? "").trim().toLowerCase();
                const userEmailLower = String(authSession?.email ?? "").trim().toLowerCase();

                const businessSources = [
                    ...(smDataContext?.datasets?.businesses ?? []),
                    ...(smDataContext?.datasets?.prospects ?? []),
                ];
                const matchedOurBusiness = userBidLower
                    ? businessSources.find((b) => String(b.bid || (b as unknown as Record<string, unknown>).id || "").trim().toLowerCase() === userBidLower)
                    : undefined;
                const ourCompanyName = String(
                    matchedOurBusiness?.bname ||
                    (matchedOurBusiness as unknown as Record<string, unknown> | undefined)?.Name ||
                    ""
                ).trim();

                const profileContactsList = Array.isArray(profileContacts)
                    ? profileContacts
                    : profileContacts
                        ? [profileContacts as unknown as IContactDoc]
                        : [];
                const matchedProfileContact =
                    profileContactsList.find((c) => {
                        const cCid = String(c?.cid || "").trim().toLowerCase();
                        const cEmail = String(c?.email || "").trim().toLowerCase();
                        return (userCidLower && cCid === userCidLower) || (userEmailLower && cEmail === userEmailLower);
                    }) ?? profileContactsList[0];

                const allKnownContacts = [
                    ...getFullContactsCached(),
                    ...(smDataContext?.datasets?.contacts ?? []),
                ];
                const matchedUserContact =
                    matchedProfileContact ??
                    allKnownContacts.find((c) => {
                        const cBid = String(c.bid || "").trim().toLowerCase();
                        const cCid = String(c.cid || "").trim().toLowerCase();
                        const cEmail = String(c.email || "").trim().toLowerCase();
                        const bidMatches = !userBidLower || !cBid || cBid === userBidLower;
                        return bidMatches && ((userCidLower && cCid === userCidLower) || (userEmailLower && cEmail === userEmailLower));
                    }) ??
                    allKnownContacts.find((c) => {
                        const cCid = String(c.cid || "").trim().toLowerCase();
                        const cEmail = String(c.email || "").trim().toLowerCase();
                        return (userCidLower && cCid === userCidLower) || (userEmailLower && cEmail === userEmailLower);
                    });

                const contactRec = matchedUserContact as unknown as Record<string, unknown> | undefined;
                const userTitle = String(
                    contactRec?.title ??
                    contactRec?.Title ??
                    matchedUserContact?.ctitle ??
                    contactRec?.jobtitle ??
                    (authSession as unknown as Record<string, unknown> | undefined)?.title ??
                    ""
                ).trim();
                const userPhone = String(
                    contactRec?.phone ??
                    contactRec?.Phone ??
                    contactRec?.mobile ??
                    authSession?.phoneNumber ??
                    ""
                ).trim();

                const resolvedContent = await FnResolveEmailTemplate(
                    content,
                    template?.dataSource,
                    {
                        authSession,
                        contacts: checkedContacts,
                        contact: checkedContacts?.[0],
                        signatureProps: {
                            ...(ourCompanyName ? { company: ourCompanyName } : {}),
                            ...(userTitle ? { title: userTitle } : {}),
                            ...(userPhone ? { phone: userPhone } : {}),
                        },
                    }
                );
                isUserEditingRef.current = false;
                setHtmlContent(resolvedContent);
            } else {
                // API not working in HTML if no response
                setHtmlContent("<p>Template file is corrupted or not found or API could not fetch the template correctly</p>");
            }
        } catch (err) {
            console.error("Notify: Failed to load template file", err);
            // API not working in HTML
            setHtmlContent("<p>API not working</p>");
        } finally {
            setLoadingHtml(false);
            statusBarContext?.setIsLoading?.(false);
            statusBarContext?.setLoadingLabel?.("");
        }
    };

    const handleValueChange = (newValue: string, _name: string) => {
        setSeverity(newValue);
    };

    const handleApiForMessageSending = async (
        EntID: string,
        messageText: string,
        _AlertProfile: unknown,
        fileUID?: string,
        fileType?: string
    ) => {
        void EntID;
        void fileUID;
        void fileType;

        if (!checkedContactKeys?.length && !checkedContacts?.length) {
            appqaMessageProps.handleShowUserMessage?.(
                "Something went wrong in create message from template."
            );
            return;
        }

        try {
            const alertProfile = alertProfiles?.find(
                (item) => item._AlertProfile === "SendMessage"
            );
            const html = alertProfile?.HTML ?? "<div id=\"messageContent\"></div>";
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, "text/html");

            let form = doc.querySelector("#userList");
            if (!form) {
                form = doc.createElement("form");
                form.id = "userList";
                doc.body.appendChild(form);
            }
            checkedContacts.forEach((contact, index) => {
                const contactName = String(contact.cname ?? contact.Name ?? `Contact ${index + 1}`);
                const extraHTML = `<input type="hidden" name="user${index + 1}" value="${contactName}" />`;
                form!.insertAdjacentHTML("beforeend", extraHTML);
            });

            let msgDiv = doc.querySelector("#messageContent");
            if (!msgDiv) {
                msgDiv = doc.createElement("div");
                msgDiv.id = "messageContent";
                doc.body.appendChild(msgDiv);
            }

            // Save whatever is edited into the same field where msg is saved
            if (selectedTemplateName) {
                msgDiv.innerHTML = messageText;
            } else {
                msgDiv.textContent = messageText;
            }

            // Static success path (no AddToAlertQueue API).
            void _AlertProfile;
            void severity;
            setConfirmDialog({
                isOpen: true,
                message: "Message sent successfully.",
                showOkButton: true,
                onOk: handleOkButtonClick,
            });
        } catch (error) {
            console.error("Error in create alert message :", error);
            appqaMessageProps.handleShowUserMessage?.(
                "Something went wrong in create message from template."
            );
        }
    };

    const executeSendPlainMessage = async (message: INote) => {
        if (emailContacts.length > 10) {
            return;
        }
        const alertProfile = alertProfiles?.find(
            (item) => item._AlertProfile === "SendMessage"
        );
        if (!alertProfile || !alertProfile.HTML || !alertProfile.EntID) {
            appqaMessageProps.handleShowUserMessage?.(
                "Alert profile record not found to send message"
            );
            return;
        }

        function getFirst10Chars(text: string): string {
            if (!text) return "";
            return text.substring(0, 10);
        }
        let base64String;
        let fileName;
        let fileType: string = "Message";
        let fileObject;
        if (message.notevideo) {
            base64String = await FnConvertBase64Blob(
                message.notevideo,
                "toBase64",
                message.notevideo.type
            );
            fileName = getFirst10Chars(message.notecontent);
            fileType = "Video";
            fileObject = message.notevideo;
        } else if (message.notefile) {
            base64String = await FnConvertBase64Blob(
                message.notefile,
                "toBase64",
                message.notefile.type
            );
            fileName =
                message.notefile &&
                    (message.notefile as Record<string, any>).name
                    ? String((message.notefile as Record<string, any>).name)
                    : getFirst10Chars(message.notecontent);

            fileType = "image";
            fileObject = message.notefile;
        } else if (message.noteaudio) {
            base64String = await FnConvertBase64Blob(
                message.noteaudio,
                "toBase64",
                message.noteaudio.type
            );
            fileName = getFirst10Chars(message.notecontent);

            fileType = "Audio";
            fileObject = message.noteaudio;
        }

        if (!message.notefile && !message.notevideo && !message.noteaudio) {
            await handleApiForMessageSending(
                alertProfile.EntID,
                message.notecontent,
                alertProfile._AlertProfile
            );
        } else {
            function getExtensionFromMime(
                mimeType: string,
                name: string
            ): string {
                if (!mimeType) return "";

                if (mimeType.startsWith("audio/") || mimeType.startsWith("video/")) {
                    const parts = mimeType.split("/");
                    return parts[1]?.toLowerCase() ?? "";
                }

                if (name) {
                    const lastDot = name.lastIndexOf(".");
                    if (lastDot !== -1) {
                        return name.substring(lastDot + 1).toLowerCase();
                    }
                }

                return "";
            }
            function getFileCategoryFromFile(file: Blob): string {
                if (!file?.type) return "unknown";

                const mime = file.type?.toLowerCase();

                if (mime.startsWith("image/")) return "image";
                if (mime === "application/pdf") return "pdf";
                if (mime === "text/plain") return "Text";

                if (mime.includes("spreadsheet") || mime.includes("excel"))
                    return "other";
                if (mime.includes("word")) return "other";
                if (mime.includes("powerpoint")) return "other";

                if (mime.startsWith("audio/")) return "audio";
                if (mime.startsWith("video/")) return "video";

                return "unknown";
            }
            const entid = FnGenerateUID();

            void getFileCategoryFromFile;
            void getExtensionFromMime;
            void base64String;
            void fileName;
            void entid;
            void fileObject;

            const sampleFileUID = `SAMPLE-FILE-${FnGenerateUID()}`;
            await handleApiForMessageSending(
                alertProfile.EntID,
                message.notecontent,
                alertProfile._AlertProfile,
                sampleFileUID,
                fileType
            );
        }
    };

    const handleSendMessage = async (message: INote) => {
        if (emailContacts.length === 0) {
            setNoteDetails(message);
            appqaMessageProps.handleShowUserMessage?.(
                "You must have emails in right pane already checked"
            );
            setRefreshToken((prev) => prev + 1);
            return;
        }

        if (emailContacts.length > 9) {
            setConfirmDialog({
                isOpen: true,
                message: "You cannot send email to more than 9 contacts.",
                showOkButton: true,
                onOk: () => {
                    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                },
            });
            return;
        }

        const emails = emailContacts.map((c) => c.email).join(", ");
        const count = emailContacts.length;
        setConfirmDialog({
            isOpen: true,
            message: `Are you sure you wish to send email to all ${count} contacts? ${emails}`,
            showOkButton: false,
            onYes: () => {
                setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                void executeSendPlainMessage(message);
            },
            onNo: () => {
                setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            },
        });
    };

    // Send HTML template message
    const executeSendHtmlMessage = async () => {
        if (emailContacts.length > 10) {
            return;
        }
        const alertProfile = alertProfiles?.find(
            (item) => item._AlertProfile === "SendMessage"
        );
        if (!alertProfile || !alertProfile.HTML || !alertProfile.EntID) {
            appqaMessageProps.handleShowUserMessage?.(
                "Alert profile record not found to send message"
            );
            return;
        }

        // Retrieve BS and Subscription datasets
        const allBusinesses: IBusinessDoc[] = smDataContext?.datasets?.businesses ?? [];

        const primaryContact = checkedContacts[0] || (emailContacts[0] as any) || {};
        const primaryBid = primaryContact.bid || (primaryContact as any).parentEntID || "";
        const matchedBusiness = allBusinesses.find(
            (b) => b.bid === primaryBid || (b as any).EntID === primaryBid
        );

        // Prepare variables array (including BS information, contact information, subscription details, etc.)
        const variablesArray: Array<Record<string, unknown>> = [
            // Business (BS) Information
            {
                key: "BS_INFO",
                bid: matchedBusiness?.bid ?? primaryBid,
                businessid: matchedBusiness?.bid ?? primaryBid,
                bname: matchedBusiness?.bname ?? "",
                businessname: matchedBusiness?.bname ?? "",
                company: matchedBusiness?.bname ?? "",
                companyname: matchedBusiness?.bname ?? "",
                btype: matchedBusiness?.btype ?? "",
                businesstype: matchedBusiness?.btype ?? "",
                status: matchedBusiness?.bstatus ?? "",
                businessstatus: matchedBusiness?.bstatus ?? "",
                salesexec: matchedBusiness?.bsalesexec ?? "",
                country: matchedBusiness?.bcountry ?? "",
                state: matchedBusiness?.bstate ?? "",
                amcexpirydate: matchedBusiness?.amcexpirydate ? new Date(matchedBusiness.amcexpirydate).toLocaleDateString() : "",
                saasexpirydate: matchedBusiness?.saasexpirydate ? new Date(matchedBusiness.saasexpirydate).toLocaleDateString() : "",
            },
            // Contact Information
            {
                key: "CONTACT_INFO",
                cid: primaryContact.cid ?? "",
                contactid: primaryContact.cid ?? "",
                cname: emailContacts.map((c) => c.name).filter(Boolean).join(", "),
                name: emailContacts.map((c) => c.name).filter(Boolean).join(", "),
                contactname: emailContacts.map((c) => c.name).filter(Boolean).join(", "),
                fullname: emailContacts.map((c) => c.name).filter(Boolean).join(", "),
                email: emailContacts.map((c) => c.email).filter(Boolean).join(", "),
                contactemail: emailContacts.map((c) => c.email).filter(Boolean).join(", "),
                phone: primaryContact.phone ?? "",
                phonenumber: primaryContact.phone ?? "",
                address1: (primaryContact as any).address1 ?? "",
                city: (primaryContact as any).city ?? "",
                state: (primaryContact as any).state ?? "",
                country: (primaryContact as any).country ?? "",
                zip: (primaryContact as any).zip ?? "",
                status: primaryContact.status ?? "",
            },

            // General / System variables
            {
                key: "GENERAL_INFO",
                date: new Date().toLocaleDateString(),
                currentdate: new Date().toLocaleDateString(),
                today: new Date().toLocaleDateString(),
                year: String(new Date().getFullYear()),
                severity,
            },
        ];

        // Resolve variables from HTML using the provided variable array
        const resolvedHtml = FnResolvedHtmlVariable(htmlContent, variablesArray);

        // Update editor content with the resolved HTML
        setHtmlContent(resolvedHtml);

        const sampleFileUID = attachedFiles.length > 0 ? `SAMPLE-FILE-${FnGenerateUID()}` : undefined;
        const fileType = attachedFiles.length > 0 ? "File" : undefined;

        // Send prepared notification data to Y Code
        await handleApiForMessageSending(
            alertProfile.EntID,
            resolvedHtml,
            alertProfile._AlertProfile,
            sampleFileUID,
            fileType
        );
    };

    const handleSendHtmlButtonClick = () => {
        if (emailContacts.length === 0) {
            appqaMessageProps.handleShowUserMessage?.(
                "You must have emails in right pane already checked"
            );
            return;
        }
        if (!htmlContent.trim()) {
            appqaMessageProps.handleShowUserMessage?.(
                "Please enter message content before sending."
            );
            return;
        }

        if (emailContacts.length > 9) {
            setConfirmDialog({
                isOpen: true,
                message: "You cannot send email to more than 9 contacts.",
                showOkButton: true,
                onOk: () => {
                    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                },
            });
            return;
        }

        const emails = emailContacts.map((c) => c.email).join(", ");
        const count = emailContacts.length;
        setConfirmDialog({
            isOpen: true,
            message: `Are you sure you wish to send email to all ${count} contacts? ${emails}`,
            showOkButton: false,
            onYes: () => {
                setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                void executeSendHtmlMessage();
            },
            onNo: () => {
                setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            },
        });
    };

    const handleOkButtonClick = () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        setCheckedContactKeys([]);
        setCheckedContacts([]);
        setAttachedFiles([]);
        if (fileInputRef.current) fileInputRef.current.value = "";
        setNoteDetails({
            maxAudioRecordingTime:
                maxRecordingTime?.maxAudioRecordingTime ?? 1000,
            maxVideoRecordingTime:
                maxRecordingTime?.maxVideoRecordingTime ?? 1000,
            noteId: "1",
            noteTitle: "",
            notecontent: "",
            notefile: undefined,
            noteaudio: undefined,
            notevideo: undefined,
            noteCreatedAt: new Date(),
        });
        setHtmlContent("");
        setFormattedHtml("");
        setSelectedTemplateName("");
    };

    function handleDeleteNotes(
        objectType: "audio" | "video" | "file",
        objectData?: Blob | File | undefined
    ): void {
        if (import.meta.env.DEV)
            console.log("handleDeleteNotes", objectType, objectData);
    }

    return (
        <div
            className="nz-w-100 nz-h-100 nz-appqa-notify-container"
            tabIndex={1}
            onKeyDown={handleContainerKeyDown}
            key={appqaMessageProps.uniqueName}
        >
            <div className="nz-sub-header">
                <Label
                    uniqueName={`${appqaMessageProps.uniqueName}-task-header`}
                    label={appqaMessageProps.headerText ?? "Notify"}
                />
            </div>
            <Splitter tabIndex={-1} className="nz-w-100 nz-h-100">
                <SplitterPanel
                    tabIndex={-1}
                    size={70}
                    minSize={10}
                    className="nz-d-flex-column nz-align-center nz-appqa-notify-left-pane nz-pane-1"
                >
                    {/* Email template combobox above severity */}
                    <div className="nz-w-100 nz-emailtemplate-combobox-container">
                        <div className="nz-emailtemplate-combobox-wrapper">
                            <ComboBoxControl
                                options={templateOptions}
                                label={"Email Template"}
                                value={selectedTemplateName}
                                onChange={(value) => {
                                    void handleTemplateChange(value?.toString() ?? "");
                                }}
                            />
                        </div>
                        <button
                            type="button"
                            className="nz-email-preview-btn"
                            onClick={openModal}
                            disabled={!htmlContent.trim()}
                        >
                            Preview
                        </button>
                    </div>
                    <div className="nz-w-100 nz-severity-combobox-container">
                        <ComboBoxControl
                            options={optionData ?? []}
                            label={"Severity"}
                            value={severity}
                            required={true}
                            onChange={(value) => {
                                handleValueChange(
                                    value?.toString() ?? "",
                                    "severity"
                                );
                            }}
                        />
                    </div>
                    {/* Enhanced message control area */}
                    <div className="nz-w-100 nz-h-100 nz-messagebox-container">
                        {!selectedTemplateName ? (
                            noteDetails && (
                                <Notes
                                    {...noteDetails}
                                    key={refreshToken}
                                    allowAudio={false}
                                    allowVideo={false}
                                    sendTooltip={sendButtonTooltip}
                                    handleDelete={handleDeleteNotes}
                                    sendNote={handleSendMessage}
                                />
                            )
                        ) : (
                            <div className="nz-html-editor-container nz-w-100 nz-h-100" style={{ display: "flex", flexDirection: "column" }}>
                                {loadingHtml ? (
                                    <div className="nz-html-editor-loading">Loading template...</div>
                                ) : (
                                    <>
                                        <div
                                            className="nz-html-editor-body"
                                            style={{
                                                flex: 1,
                                                minWidth: 0,
                                                minHeight: 0,
                                                overflow: "auto",
                                                backgroundColor: "#ffffff",
                                            }}
                                        >
                                            <div
                                                style={{
                                                    position: "relative",
                                                    minWidth: "100%",
                                                    width: "max-content",
                                                    minHeight: "100%",
                                                }}
                                            >
                                                <Highlight theme={themes.vsLight} code={formattedHtml || " "} language="html">
                                                    {({ className, style, tokens, getLineProps, getTokenProps }) => (
                                                        <pre
                                                            className={className}
                                                            style={{
                                                                ...style,
                                                                padding: "16px 16px 16px 48px",
                                                                fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                                                                fontSize: "14px",
                                                                lineHeight: "1.5",
                                                                margin: 0,
                                                                minHeight: "100%",
                                                                boxSizing: "border-box",
                                                                whiteSpace: "pre",
                                                                pointerEvents: "none",
                                                            }}
                                                        >
                                                            {tokens.map((line, i) => (
                                                                <div key={i} {...getLineProps({ line })} style={{ position: "relative" }}>
                                                                    <span
                                                                        style={{
                                                                            position: "absolute",
                                                                            left: "-36px",
                                                                            width: "28px",
                                                                            textAlign: "right",
                                                                            opacity: 0.4,
                                                                            userSelect: "none",
                                                                        }}
                                                                    >
                                                                        {i + 1}
                                                                    </span>
                                                                    {line.map((token, key) => (
                                                                        <span key={key} {...getTokenProps({ token })} />
                                                                    ))}
                                                                </div>
                                                            ))}
                                                        </pre>
                                                    )}
                                                </Highlight>
                                                <textarea
                                                    value={formattedHtml}
                                                    onChange={(e) => {
                                                        isUserEditingRef.current = true;
                                                        const nextVal = e.target.value;
                                                        setFormattedHtml(nextVal);
                                                        setHtmlContent(nextVal);
                                                    }}
                                                    spellCheck={false}
                                                    wrap="off"
                                                    aria-label="HTML template editor"
                                                    style={{
                                                        position: "absolute",
                                                        top: 0,
                                                        left: 0,
                                                        width: "100%",
                                                        height: "100%",
                                                        padding: "16px 16px 16px 48px",
                                                        fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                                                        fontSize: "14px",
                                                        lineHeight: "1.5",
                                                        background: "transparent",
                                                        color: "transparent",
                                                        caretColor: "#1e1e1e",
                                                        border: "none",
                                                        outline: "none",
                                                        resize: "none",
                                                        whiteSpace: "pre",
                                                        overflow: "hidden",
                                                        boxSizing: "border-box",
                                                    }}
                                                />
                                            </div>
                                        </div>
                                        <div className="nz-html-editor-action-strip">
                                            <div
                                                className="nz-html-editor-attachments-left"
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "6px",
                                                    flex: 1,
                                                    minWidth: 0,
                                                    overflow: "hidden",
                                                }}
                                            >
                                                <input
                                                    type="file"
                                                    ref={fileInputRef}
                                                    onChange={handleFileSelect}
                                                    style={{ display: "none" }}
                                                    multiple
                                                />
                                                <button
                                                    type="button"
                                                    className="nz-email-attach-btn"
                                                    title="Attach files"
                                                    onClick={() => fileInputRef.current?.click()}
                                                >
                                                    <Attach24x24 size="16px" fill="none" strokeWidth={1} />
                                                </button>
                                                {attachedFiles.map((file, idx) => (
                                                    <div
                                                        key={idx}
                                                        style={{
                                                            display: "inline-flex",
                                                            alignItems: "center",
                                                            gap: "4px",
                                                            background: "var(--bgtitlebarandstatusbar, #e5e7eb)",
                                                            borderRadius: "12px",
                                                            padding: "2px 8px",
                                                            fontSize: "11px",
                                                            maxWidth: "160px",
                                                        }}
                                                    >
                                                        <span
                                                            style={{
                                                                overflow: "hidden",
                                                                textOverflow: "ellipsis",
                                                                whiteSpace: "nowrap",
                                                            }}
                                                        >
                                                            {file.name}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveAttachedFile(idx)}
                                                            style={{
                                                                background: "none",
                                                                border: "none",
                                                                cursor: "pointer",
                                                                padding: 0,
                                                                display: "flex",
                                                                alignItems: "center",
                                                            }}
                                                            title="Remove attachment"
                                                        >
                                                            <Close24x24 size={10} />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                            <button
                                                type="button"
                                                className="nz-html-send-btn"
                                                title={sendButtonTooltip}
                                                onClick={handleSendHtmlButtonClick}
                                                disabled={isSendDisabled}
                                            >
                                                <Send24x24 size={16} />
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                </SplitterPanel>
                <SplitterPanel
                    tabIndex={-1}
                    size={30}
                    minSize={20}
                    className="nz-d-flex-column nz-appqa-notify-right-pane nz-pane-2"
                >
                    <TreeExplorerContainer
                        uniqueName={`${appqaMessageProps.uniqueName}-bs-tree`}
                        featureId={appqaMessageProps.uniqueName || "notify"}
                        wrapWithRootLabel="Businesses"
                        allowCheckbox={true}
                        defaultCheckedKeys={checkedContactKeys}
                        handleNodeCheck={handleContactNodeCheck}
                    />
                </SplitterPanel>
            </Splitter>
            <YesNoFormContainer
                isOpen={confirmDialog.isOpen}
                uniqueName={`${appqaMessageProps.uniqueName}-confirm-dialog`}
                message={confirmDialog.message}
                showOkButton={confirmDialog.showOkButton}
                handleOkButtonClick={() => {
                    if (confirmDialog.onOk) {
                        confirmDialog.onOk();
                    } else {
                        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                    }
                }}
                handleYesButtonClick={() => {
                    confirmDialog.onYes?.();
                }}
                handleNoButtonClick={() => {
                    if (confirmDialog.onNo) {
                        confirmDialog.onNo();
                    } else {
                        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                    }
                }}
            />
            {/* POPUP MODAL (Native HTML Dialog) */}
            <dialog
                ref={dialogRef}
                onClick={(e) => {
                    if (e.target === dialogRef.current) {
                        closeModal();
                    }
                }}
                style={{
                    position: 'fixed',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    margin: 0,
                    border: 'none',
                    borderRadius: '8px',
                    padding: '24px',
                    maxWidth: '650px',
                    width: '90%',
                    boxShadow: '0 8px 30px rgba(0,0,0,0.25)',
                    backgroundColor: 'var(--bgfeaturepane1, #ffffff)',
                    color: 'var(--textprimary, #333)',
                    zIndex: 9999,
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #eee', paddingBottom: '10px', marginBottom: '15px' }}>
                    <h4 style={{ margin: 0 }}>Live HTML Preview</h4>
                    <button type="button" onClick={closeModal} style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
                </div>

                {/* Live Output Container */}
                <div style={{ padding: '10px', background: '#fafafa', borderRadius: '6px', border: '1px solid #eaeaea', maxHeight: '70vh', overflow: 'auto' }}>
                    {formattedHtml ? parse(formattedHtml) : htmlContent ? parse(htmlContent) : null}
                </div>
            </dialog>
        </div>
    );
};

export default AppqaNotify;
