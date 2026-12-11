
import { ITreeNode } from '../../allinterface/tree/ITreeControl';
import { Image } from '../../basic/image/Image';
import { FnGetIconForTreeNode } from '../../allcommon/tree/FnGetIconForTreeNode';
import { FnGetCssVariable } from '../../../appcontainer/allcommon/FnGetCssVariable';

const TreeNodeIcon = (treeNode: ITreeNode, instanceName: string) => {
    const normalizedNodeType = treeNode.NodeType?.toString().replace('__', '').replace(' ', '');
    const lowerTreeType = treeNode.treetype?.toLowerCase();

    const createIconData = (
        iconName: string,
        tooltip?: string,
        extension: 'svg' | 'png' = 'svg'
    ) => ({
        path: FnGetIconForTreeNode(iconName),
        extension,
        tooltip,
    });

    const getImageSource = () => {
        // Device Model Tree
        if (instanceName === 'nz-device-model-tree') {

            if (treeNode.NodeType === 'Manufacturer') {
                return createIconData(
                    `${normalizedNodeType}24x24`,
                    normalizedNodeType
                );
            }

            if (lowerTreeType === 'eqtype') {
                return createIconData(
                    `${normalizedNodeType}24x24`,
                    normalizedNodeType
                );
            }

            if (lowerTreeType === 'product') {

                const eqType =
                    treeNode.EQType?.toString().replace('__', '').replace(' ', '') ||
                    'Default';

                return createIconData(
                    `${eqType}24x24`,
                    eqType
                );
            }

            if (lowerTreeType === 'view') {

                const viewName =
                    treeNode.ViewShortName?.toString().trim() ||
                    treeNode.Name?.toString().replace('__', '').replace(' ', '') ||
                    'Default';

                return createIconData(
                    `${viewName}24x24`,
                    viewName
                );
            }
        }
        if (normalizedNodeType?.toLowerCase() === 'root' || lowerTreeType === 'root') {
            return createIconData(
                `Manufacturer24x24`,
                'Manufacturers'
            );
        }
        if (normalizedNodeType?.toLowerCase() === 'mfg' || lowerTreeType === 'mfg') {
            return createIconData(
                `Manufacturer24x24`,
                'Manufacturer'
            );
        }
        if (normalizedNodeType?.toLowerCase() === 'prodline' || lowerTreeType === 'prodline') {
            return createIconData(
                `Other24x24`,
                'Product Line'
            );
        }
        if (normalizedNodeType?.toLowerCase() === 'eqtype' || lowerTreeType === 'eqtype') {
            return createIconData(
                `Device24x24`,
                'Equipment Type'
            );
        }
        if (normalizedNodeType?.toLowerCase() === 'eqid' || lowerTreeType === 'eqid') {
            return createIconData(
                `EntityvsTable24x24`,
                'EQID'
            );
        }
        if (normalizedNodeType?.toLowerCase() === 'shapestyle' || lowerTreeType === 'shapestyle') {
            return createIconData(
                `ThreeD24x24`,
                'Shape Style'
            );
        }
        if (lowerTreeType === 'view') {
            const viewName =
                treeNode.ViewShortName?.toString().trim() ||
                treeNode.Name?.toString().replace('__', '').replace(' ', '') ||
                'Default';
            return createIconData(
                `${viewName}24x24`,
                viewName
            );
        }

        // Fallback
        return createIconData('Setting24x24');
    };

    const imageSourceData = getImageSource();

    return (
        <Image
            uniqueName={`node-icon-${treeNode.Name}-${treeNode.key}`}
            source={
                <imageSourceData.path
                    fill='none'
                    strokeWidth={1}
                    size={FnGetCssVariable('--image-size-1')}
                />
            }
            w='var(--image-size-1)'
            tooltip={imageSourceData.tooltip}
            type={imageSourceData.extension === 'svg' ? 'svg' : 'png'}
        />
    );
};

export { TreeNodeIcon };