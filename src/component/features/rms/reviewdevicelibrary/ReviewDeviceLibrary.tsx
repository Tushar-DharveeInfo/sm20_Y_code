import { RmsEnums } from '../../../constants/Feature'
import { DeviceModel } from '../../tickets/devicelibrary/devicemodel/DeviceModel'
import { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl'
import '../../tickets/devicelibrary/DeviceLibrary.css'
import { Label } from '../../../shared/basic/label/Label'

interface IReviewDeviceLibrary {
    uniqueName?: string
    featureId?: string
    headerText?: string
}

const EMPTY_SELECTED_NODE: ITreeNode = {
    key: 'review-device-library-root',
    NodeEntityname: null,
    NodeEntID: null,
    stepNo: 0,
    parentEntID: null,
    NodeState: null,
    Description: null,
    title: 'Review Device Library',
    children: [],
    treetype: 'Feature',
    Name: 'Review Device Library',
    Type: 'Feature',
    icon: null,
    HasChildren: 0,
}

const ReviewDeviceLibrary = (props: IReviewDeviceLibrary = {}) => {
    const uniqueName = props.uniqueName ?? 'review-device-library'
    const featureId = props.featureId ?? RmsEnums.ReviewDeviceLibrary

    return (
        <div className="nz-device-library nz-wh-100 nz-d-flex-column" id={uniqueName}>
            <div className="nz-sub-header">
                <Label
                    uniqueName={`${uniqueName}-header-label`}
                    label={props.headerText || 'Review Device Library'}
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

export { ReviewDeviceLibrary }
export default ReviewDeviceLibrary
