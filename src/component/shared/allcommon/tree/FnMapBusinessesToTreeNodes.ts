import { IBusinessDoc } from "@n20a/libfsdb";
import { ITreeNode } from "../../allinterface/tree/ITreeControl";
import { IFeatureTree } from "../../allinterface/tree/ITreeForFlatDataContainer";
import { TreeNodeTitle } from "../../tree/treenodetitle/TreeNodeTitle";
import { SettingEnums } from "../../../constants/Feature";

/**
 * Maps business records to ITreeNode[].
 * Accepts data from sample JSON or a future API response so the call  can swap sources.
 *
 * - title / Name: bname
 * - IsAuthorized: verified (rendered as check icon in TreeNodeTitle)
 * - Description: status (used as node tooltip)
 * - icon: not set (null)
 */
const FnMapBusinessesToTreeNodes = (
    businesses: IBusinessDoc[],
    featureTreeProps?: IFeatureTree,
    featureId?: string,
    handleKebabMenuSelect?: (selectedItem: any) => void
): ITreeNode[] => {
    if (!businesses?.length) {
        return [];
    }

    // Deduplicate by bid (case-insensitive) to ensure unique tree keys
    const seenBids = new Set<string>();
    const uniqueBusinesses: IBusinessDoc[] = [];
    for (const b of businesses) {
        const rawBid = b.bid ? String(b.bid) : String((b as any).cid || (b as any).EntID || (b as any).id || '');
        const cleanBid = rawBid.toLowerCase();
        if (cleanBid && !seenBids.has(cleanBid)) {
            seenBids.add(cleanBid);
            uniqueBusinesses.push(b);
        }
    }

    return uniqueBusinesses.map((business: any) => {
        const id = business.bid ? String(business.bid) : String(business.cid || business.EntID || business.id || '');
        const nodeName = business.bname?.trim() ? business.bname : (business.name || business.whattodo || business.cid || "Business");
        const nodeStatus = business.status || business.bstatus || business.whattodo || "";
        const nodeVerified = Boolean(business.verified ?? business.bverified);

        const treeNode: ITreeNode = {
            key: id,
            NodeEntID: id,
            EntID: id,
            NodeEntityname: "Business",
            NodeType: "Business",
            Name: nodeName,
            Description: nodeStatus,
            NodeState: nodeStatus,
            IsAuthorized: nodeVerified,
            title: nodeName,
            icon: null,
            children: [],
            treetype: "Business",
            Type: business.btype || business.type,
            parentEntID: null,
            stepNo: 0,
            HasChildren: 1,
            isLeaf: false,
            checkable: false,
            bid: id,
            btype: business.btype || business.type,
            salesexec: business.salesexec || business.bsalesexec,
            country: business.country || business.bcountry,
            state: business.state || business.bstate,
            daysnoticeperiod: business.daysnoticeperiod,
            mmfinyear: business.mmfinyear,
            relatedbids: business.relatedbids,
            datecreated: business.datecreated,
            dateupdated: business.dateupdated,
            verified: nodeVerified,
            status: nodeStatus,
            bname: business.bname || business.name || id,
            tag: business.tag || business.btag,
        };

        if (featureTreeProps && featureId) {
            const isSettingDeleteFeature =
                featureId === SettingEnums.Delete ||
                featureId === "920" ||
                String(featureId).toLowerCase() === "delete";
            const allowKebab = isSettingDeleteFeature ? !featureTreeProps.hideKebabMenu : false;

            treeNode.title = TreeNodeTitle(
                treeNode,
                featureTreeProps,
                featureId,
                allowKebab,
                !featureTreeProps.hideCopyIcon,
                undefined,
                handleKebabMenuSelect
            );
        }

        return treeNode;
    });
};

export { FnMapBusinessesToTreeNodes };
