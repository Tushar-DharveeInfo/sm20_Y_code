
import { Key } from "rc-tree/lib/interface";
import { ITreeNode } from "../../allinterface/tree/ITreeControl";

// This function returns the expanded keys and auto-selected node data
const FnGetAutoExpandNodeKeys = async (treeData: ITreeNode[]) => {
    const keysToExpand: Key[] = [];
    let nodeToSelect: ITreeNode | null = null;
    try {
        if (!treeData || treeData.length === 0) {
            return { keysToExpand, nodeToSelect };
        }

        // Multiple nodes at root level: select the first one without expanding it
        if (treeData.length > 1) {
            return { keysToExpand, nodeToSelect: treeData[0] };
        }

        let current: ITreeNode | undefined = treeData[0];
        while (current) {
            const children: ITreeNode[] | undefined = current.children;
            if (!children || children.length === 0) {
                nodeToSelect = current;
                break;
            }
            keysToExpand.push(current.key);
            if (children.length === 1) {
                current = children[0];
            } else {
                // Multiple children found: select the first child and do not expand further
                nodeToSelect = children[0];
                break;
            }
        }

        return { keysToExpand, nodeToSelect };
    } catch (error) {
        console.error(
            "Error in function(FnGetAutoExpandNodeKeys): ",
            error
        );
        return { keysToExpand: [], nodeToSelect: null }
    }
}

export { FnGetAutoExpandNodeKeys }