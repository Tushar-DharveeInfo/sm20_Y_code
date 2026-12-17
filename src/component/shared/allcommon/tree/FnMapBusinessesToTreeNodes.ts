import { IBusinessDoc } from "@n20a/libfsdb";
import { ITreeNode } from "../../allinterface/tree/ITreeControl";
import { IFeatureTree } from "../../allinterface/tree/ITreeForFlatDataContainer";
import { TreeNodeTitle } from "../../tree/treenodetitle/TreeNodeTitle";
import { SettingEnums } from "../../../constants/Feature";
import { FnIsClientMenuFeature, FnIsProspectMenuFeature } from "../searchfilter/FnGetClientExplorerAutoFilter";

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
        const cleanBid = (b.bid || (b as any).EntID || (b as any).id || '').toLowerCase();
        if (cleanBid && !seenBids.has(cleanBid)) {
            seenBids.add(cleanBid);
            uniqueBusinesses.push(b);
        }
    }

    if (FnIsClientMenuFeature(featureId) || FnIsProspectMenuFeature(featureId)) {
        uniqueBusinesses.sort((a, b) =>
            String(a.bname ?? a.bid ?? "").localeCompare(String(b.bname ?? b.bid ?? ""), undefined, { sensitivity: "base" })
        );
    }

    return uniqueBusinesses.map((business) => {
        const treeNode: ITreeNode = {
            key: business.bid,
            NodeEntID: business.bid,
            EntID: business.bid,
            NodeEntityname: "Business",
            NodeType: "Business",
            Name: business.bname,
            Description: business.status,
            NodeState: business.status,
            IsAuthorized: business.verified,
            title: business.bname,
            icon: null,
            children: [],
            treetype: "Business",
            Type: business.btype,
            parentEntID: null,
            stepNo: 0,
            HasChildren: 1,
            isLeaf: false,
            checkable: false,
            bid: business.bid,
            btype: business.btype,
            salesexec: business.salesexec,
            country: business.country,
            state: business.state,
            daysnoticeperiod: business.daysnoticeperiod,
            mmfinyear: business.mmfinyear,
            relatedbids: business.relatedbids,
            datecreated: business.datecreated,
            dateupdated: business.dateupdated,
            verified: business.verified,
            status: business.status,
            bname: business.bname,
            tag: business.tag,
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
