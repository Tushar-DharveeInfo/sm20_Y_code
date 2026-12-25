import { IBusinessDoc } from "@n20a/libfsdb";
import { ITreeNode } from "../../allinterface/tree/ITreeControl";
import { IFeatureTree } from "../../allinterface/tree/ITreeForFlatDataContainer";
import { TreeNodeTitle } from "../../tree/treenodetitle/TreeNodeTitle";
import { SettingEnums } from "../../../constants/Feature";
import { FnIsClientOrProspectFeature } from "../searchfilter/FnGetClientExplorerAutoFilter";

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

    uniqueBusinesses.sort((a, b) =>
        String(a.bname ?? a.bid ?? "").trim().localeCompare(String(b.bname ?? b.bid ?? "").trim(), undefined, { sensitivity: "base" })
    );

    return uniqueBusinesses.map((business) => {
        const bStatus = business.bstatus ?? (business as any).status ?? null;
        const bVerified = business.bverified ?? (business as any).verified;
        const treeNode: ITreeNode = {
            key: business.bid,
            NodeEntID: business.bid,
            EntID: business.bid,
            NodeEntityname: "Business",
            NodeType: "Business",
            Name: business.bname,
            Description: bStatus,
            NodeState: bStatus,
            IsAuthorized: Boolean(bVerified),
            title: business.bname,
            icon: null,
            children: [],
            treetype: "Business",
            Type: business.btype ?? null,
            parentEntID: null,
            stepNo: 0,
            HasChildren: 1,
            isLeaf: false,
            checkable: false,
            bid: business.bid,
            tenantid: (business as any).tenantid ?? (business as any).tenantId,
            btype: business.btype,
            salesexec: business.bsalesexec ?? (business as any).salesexec,
            address1: (business as any).address1 ?? (business as any).address_street,
            address2: (business as any).address2 ?? (business as any).address_line2,
            city: (business as any).city ?? (business as any).address_city,
            country: business.bcountry ?? (business as any).country,
            state: business.bstate ?? (business as any).state,
            zip: (business as any).zip ?? (business as any).address_zip,
            daysnoticeperiod: business.daysnoticeperiod,
            mmfinyear: business.mmfinyear,
            relatedbids: business.relatedbids,
            datecreated: business.datecreated,
            dateupdated: business.dateupdated,
            verified: bVerified,
            status: bStatus ?? undefined,
            bname: business.bname,
            tag: business.btag ?? (business as any).tag,
        };

        if (featureTreeProps && featureId) {
            const isSettingDeleteFeature =
                featureId === SettingEnums.Delete ||
                featureId === SettingEnums.DeleteClient ||
                featureId === SettingEnums.DeleteProspect ||
                featureId === "920" ||
                String(featureId).toLowerCase() === "delete";
            const allowKebab = (isSettingDeleteFeature || FnIsClientOrProspectFeature(featureId))
                ? !featureTreeProps.hideKebabMenu
                : false;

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
