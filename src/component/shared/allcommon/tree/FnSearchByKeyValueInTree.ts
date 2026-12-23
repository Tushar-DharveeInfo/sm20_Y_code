import { ITreeNode } from "../../allinterface/tree/ITreeControl";

const KEY_VALUE_TOKEN_REGEX = /([A-Za-z0-9_.-]+)\s*:\s*(?:"([^"]*)"|'([^']*)'|(\S+))/g;

/**
 * Parses a search string containing `key:value` pairs into a key-value record.
 */
function parseSearchKeyValueRecord(searchText: string): Record<string, string> {
    const record: Record<string, string> = {};
    const trimmed = (searchText ?? "").trim();
    if (!trimmed) {
        return record;
    }

    let match: RegExpExecArray | null;
    const regex = new RegExp(KEY_VALUE_TOKEN_REGEX.source, "g");
    while ((match = regex.exec(trimmed)) !== null) {
        const key = (match[1] ?? "").trim().toLowerCase();
        const value = (match[2] ?? match[3] ?? match[4] ?? "").trim().toLowerCase();
        if (key && value) {
            record[key] = value;
        }
    }

    return record;
}

function getCaseInsensitiveValue(obj: Record<string, unknown> | undefined, keyLower: string): unknown {
    if (!obj || typeof obj !== "object") return undefined;
    for (const [k, v] of Object.entries(obj)) {
        if (k.toLowerCase() === keyLower && v !== undefined && v !== null && v !== "") {
            return v;
        }
    }
    return undefined;
}

function matchesKeyValueRecord(node: ITreeNode, criteria: Record<string, string>): boolean {
    const entries = Object.entries(criteria);
    if (entries.length === 0) {
        return false;
    }

    const raw = node as unknown as Record<string, unknown>;

    return entries.every(([field, targetVal]) => {
        const candidates: unknown[] = [];
        const direct = getCaseInsensitiveValue(raw, field);
        if (direct !== undefined) {
            candidates.push(direct);
        }

        if (field === "bid") {
            candidates.push(node.bid);
            if (String(node.NodeType ?? "").toLowerCase() === "business") {
                candidates.push(node.NodeEntID, node.EntID, node.key);
            }
        } else if (field === "cid") {
            candidates.push(node.cid);
            if (String(node.NodeType ?? "").toLowerCase() === "contact") {
                candidates.push(node.NodeEntID, node.EntID, node.key);
            }
        } else if (field === "bname" || field === "name") {
            candidates.push(node.bname, node.Name);
        } else if (field === "cname") {
            candidates.push(node.cname, node.Name);
        } else if (field === "status" || field === "bstatus" || field === "cstatus") {
            candidates.push(node.status, node.NodeState, node.Description);
        } else if (field === "email") {
            candidates.push(raw.email, raw.cemail);
        } else if (field === "tag" || field === "btag") {
            candidates.push(raw.tag, raw.btag);
        } else if (field === "tenantid") {
            candidates.push(node.tenantid, raw.tenantId, node.bid);
        }

        if (node.ticketRecord && typeof node.ticketRecord === "object") {
            const ticketVal = getCaseInsensitiveValue(node.ticketRecord as Record<string, unknown>, field);
            if (ticketVal !== undefined) {
                candidates.push(ticketVal);
            }
        }

        return candidates.some((c) => {
            if (c === undefined || c === null || typeof c === "object") return false;
            return String(c).toLowerCase().includes(targetVal);
        });
    });
}

function searchNodesByRecord(
    criteria: Record<string, string>,
    treeData: ITreeNode[],
    parentNodes: ITreeNode[] = []
): { foundNode: ITreeNode | null; parentNodes: ITreeNode[] } {
    for (const node of treeData) {
        if (matchesKeyValueRecord(node, criteria)) {
            return { foundNode: node, parentNodes };
        }

        if (node.children && node.children.length > 0) {
            const result = searchNodesByRecord(criteria, node.children, [...parentNodes, node]);
            if (result.foundNode) {
                return result;
            }
        }
    }

    return { foundNode: null, parentNodes: [] };
}

/**
 * Searches tree nodes by parsing `key:value` pairs from `searchText` into a record
 * and matching against each node's JSON fields.
 */
function FnSearchByKeyValueInTree(
    searchText: string,
    treeData: ITreeNode[]
): { foundNode: ITreeNode | null; parentNodes: ITreeNode[] } {
    try {
        const criteria = parseSearchKeyValueRecord(searchText);
        if (Object.keys(criteria).length === 0) {
            return { foundNode: null, parentNodes: [] };
        }
        return searchNodesByRecord(criteria, treeData);
    } catch (error) {
        console.error("Error in function(FnSearchByKeyValueInTree): ", error);
        return { foundNode: null, parentNodes: [] };
    }
}

export { FnSearchByKeyValueInTree, parseSearchKeyValueRecord };
