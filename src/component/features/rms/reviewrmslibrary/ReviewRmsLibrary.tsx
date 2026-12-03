import { RmsEnums } from '../../../constants/Feature'
import { DeviceModel } from '../../tickets/devicelibrary/devicemodel/DeviceModel'
import { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl'
import '../../tickets/devicelibrary/DeviceLibrary.css'
import { Label } from '../../../shared/basic/label/Label'

interface IReviewRmsLibrary {
    uniqueName?: string
    featureId?: string
    headerText?: string
}

const EMPTY_SELECTED_NODE: ITreeNode = {
    key: 'review-rms-library-root',
    NodeEntityname: null,
    NodeEntID: null,
    stepNo: 0,
    parentEntID: null,
    NodeState: null,
    Description: null,
    title: 'Review RMS Library',
    children: [],
    treetype: 'Feature',
    Name: 'Review RMS Library',
    Type: 'Feature',
    icon: null,
    HasChildren: 0,
}

const ReviewRmsLibrary = (props: IReviewRmsLibrary = {}) => {
    const uniqueName = props.uniqueName ?? 'review-rms-library'
    const featureId = props.featureId ?? RmsEnums.ReviewRMSLibrary

    return (
        <div className="nz-device-library nz-wh-100 nz-d-flex-column" id={uniqueName}>
            <div className="nz-sub-header">
                <Label
                    uniqueName={`${uniqueName}-header-label`}
                    label={props.headerText || 'Review RMS Library'}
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

export { ReviewRmsLibrary }
export default ReviewRmsLibrary
