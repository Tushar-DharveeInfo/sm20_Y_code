interface IListItem {
    label: string;
    id: string;
    checked?: boolean;
    isAuthorized?: boolean;
    disableCheck?: boolean;
    Enabled?: boolean;
    [key: string]: any;
}

interface ICheckedListPanel {
    uniqueName: string;
    listItems: IListItem[];
    allowCheckbox: boolean;
    allowRightIcon: boolean;
    allowMulticheck: boolean;
    allowCustomCheckLogic: boolean;
    allowHeader?: boolean;
    headerText?: string;
    allowAdd?: boolean;
    allowEdit?: boolean;
    allowDelete?: boolean;
    disableAdd?: boolean;
    disableEdit?: boolean;
    disableDelete?: boolean;
    tabIndex?: string | number;
    isNotAllowSelectionWithCheckList?: boolean;
    isNotAllowSelectionUnCheck?: boolean;
    handleCustomCheck?: (value: string, name: string, isDefault?: boolean) => void;
    handleItemSelect?: (item: IListItem, listItems: IListItem[]) => void;
    handleMouseClick?: (event: any, actionCode?: string) => void;
    handleUpdatedData?: (
        dataItems: IListItem[],
        itemData: {
            name: string;
            value: string;
        }
    ) => boolean | void;
    handleClickisAuthorized?: (event: any, actionCode?: string, payload?: any) => void;
}

export type { ICheckedListPanel, IListItem };
