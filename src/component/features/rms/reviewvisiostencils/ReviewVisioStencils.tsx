import { RmsEnums } from '../../../constants/Feature'
import { DeviceModel } from '../../tickets/devicelibrary/devicemodel/DeviceModel'
import { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl'
import '../../tickets/devicelibrary/DeviceLibrary.css'
import { Label } from '../../../shared/basic/label/Label'

interface IReviewVisioStencils {
    uniqueName?: string
    featureId?: string
    headerText?: string
}

const EMPTY_SELECTED_NODE: ITreeNode = {
    key: 'review-visio-stencils-root',
    NodeEntityname: null,
    NodeEntID: null,
    stepNo: 0,
    parentEntID: null,
    NodeState: null,
    Description: null,
    title: 'Review Visio Stencils',
    children: [],
    treetype: 'Feature',
    Name: 'Review Visio Stencils',
    Type: 'Feature',
    icon: null,
    HasChildren: 0,
}

const ReviewVisioStencils = (props: IReviewVisioStencils = {}) => {
    const uniqueName = props.uniqueName ?? 'review-visio-stencils'
    const featureId = props.featureId ?? RmsEnums.ReviewVisioStencils

    return (
        <div className="nz-device-library nz-wh-100 nz-d-flex-column" id={uniqueName}>
            <div className="nz-sub-header">
                <Label
                    uniqueName={`${uniqueName}-header-label`}
                    label={props.headerText || 'Review Visio Stencils'}
                    fontWeight="bold"
                />
            </div>
            <DeviceModel
                uniqueName={`${uniqueName}-device-model`}
                featureId={featureId}
                selectedNode={EMPTY_SELECTED_NODE}
                treeData={null}
                ShowOnlyLibraryRadioB={true}
            />
        </div>
    )
}

export { ReviewVisioStencils }
export default ReviewVisioStencils
