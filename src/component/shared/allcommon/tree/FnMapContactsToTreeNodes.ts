import { IContactDoc } from "@n20a/libfsdb";
import { ITreeNode } from "../../allinterface/tree/ITreeControl";
import { IFeatureTree } from "../../allinterface/tree/ITreeForFlatDataContainer";
import { TreeNodeTitle } from "../../tree/treenodetitle/TreeNodeTitle";
import { isTicketsFeature } from "../../../features/tickets/allcommon/FnFilterTicketTree";

/**
 * Maps contact records to ITreeNode[].
 * Accepts data from sample JSON or a future API response so the call  can swap sources.
 *
 * - title / Name: cname (or cid in Tickets features)
 * - IsAuthorized: monitor (rendered as check icon in TreeNodeTitle, false for Tickets)
 * - Description: status (used as node tooltip)
 * - icon: not set (null)
 */
const FnMapContactsToTreeNodes = (
    contacts: IContactDoc[],
    featureTreeProps?: IFeatureTree,
    featureId?: string,
    parentEntID?: string | null,
    handleKebabMenuSelect?: (selectedItem: any) => void
): ITreeNode[] => {
    if (!contacts?.length) {
        return [];
    }

    const isTickets = isTicketsFeature(featureId);
    // Contacts ordered by numeric CID for Tickets, A-Z by name for all other features
    const sortedContacts = [...contacts].sort((a, b) => {
        if (isTickets) {
            return String(a.cid || a.cname || '').trim().localeCompare(String(b.cid || b.cname || '').trim(), undefined, { numeric: true, sensitivity: "base" });
        }
        return String(a.cname ?? a.cid ?? "").trim().localeCompare(String(b.cname ?? b.cid ?? "").trim(), undefined, { sensitivity: "base" });
    });

    return sortedContacts.map((contact) => {
        const uniqueKey = (contact.cid && contact.cid.toLowerCase() !== contact.bid?.toLowerCase())
            ? contact.cid
            : `contact_${contact.cid || contact.bid}`;
        const displayName = isTickets ? (contact.cid || contact.cname) : (contact.cname || contact.cid);
        const cStatus = contact.cstatus ?? (contact as any).status ?? null;
        const cType = contact.ctype ?? (contact as any).contacttype ?? null;
        const treeNode: ITreeNode = {
            key: uniqueKey,
            NodeEntID: contact.cid,
            EntID: contact.cid,
            NodeEntityname: "Contact",
            NodeType: "Contact",
            Name: displayName,
            Description: isTickets ? "" : cStatus,
            NodeState: isTickets ? "" : cStatus,
            IsAuthorized: isTickets ? false : Boolean(contact.monitor),
            title: displayName,
            icon: null,
            children: [],
            treetype: "Contact",
            Type: cType,
            parentEntID: parentEntID ?? contact.bid,
            stepNo: 1,
            HasChildren: 0,
            isLeaf: true,
            checkable: !isTickets,
            bid: contact.bid,
            cid: contact.cid,
            contacttype: cType ?? undefined,
            email: contact.email,
            phone: contact.phone,
            address1: contact.address1,
            address2: contact.address2 ?? (contact as any).address_line2,
            city: contact.city,
            state: contact.state,
            country: contact.country,
            zip: contact.zip,
            datecreated: contact.datecreated,
            dateupdated: contact.dateupdated,
            monitor: contact.monitor,
            status: cStatus ?? undefined,
            cname: contact.cname,
            verified: isTickets ? false : ((contact as any).verified !== undefined ? Boolean((contact as any).verified) : Boolean(contact.monitor)),
        };

        if (featureTreeProps && featureId && !isTickets) {
            treeNode.title = TreeNodeTitle(
                treeNode,
                featureTreeProps,
                featureId,
                !featureTreeProps.hideKebabMenu,
                !featureTreeProps.hideCopyIcon,
                undefined,
                handleKebabMenuSelect
            );
        }

        return treeNode;
    });
};

export { FnMapContactsToTreeNodes };
