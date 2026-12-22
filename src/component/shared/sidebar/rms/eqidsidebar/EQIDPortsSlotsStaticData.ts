import type { IPropertyColumn } from "../../../allinterface/sidebar/IPropertyFormContainer";

export type IPortOrSlotRow = Record<string, unknown> & { RecID?: string };


export const powerPortsColumns: IPropertyColumn[] = [
  {
    PName: "ShapeID",
    PropertyLabel: "Shape ID",
    DisplayControl: "EditTextControl",
    SortOrder: 1,
  },
  {
    PName: "Name",
    PropertyLabel: "Port Name",
    DisplayControl: "EditTextControl",
    RequiredToAddRecord: true,
    RequiredToUpdateRecord: true,
    NullNotAllowed: true,
    SortOrder: 2,
  },
  {
    PName: "PortIndex",
    PropertyLabel: "Port Index",
    DisplayControl: "SpinControl",
    InputMask: "{0|999|1}",
    SortOrder: 3,
  },
  {
    PName: "Gender",
    PropertyLabel: "Gender",
    DisplayControl: "ComboBoxControl",
    SortOrder: 4,
    options: [
      { label: "Male (M)", value: "M" },
      { label: "Female (F)", value: "F" },
      { label: "Both (B)", value: "B" },
    ],
  },
];

export const networkPortsColumns: IPropertyColumn[] = [
  {
    PName: "ShapeID",
    PropertyLabel: "Shape ID",
    DisplayControl: "EditTextControl",
    SortOrder: 1,
  },
  {
    PName: "Name",
    PropertyLabel: "Port Name",
    DisplayControl: "EditTextControl",
    RequiredToAddRecord: true,
    RequiredToUpdateRecord: true,
    NullNotAllowed: true,
    SortOrder: 2,
  },
  {
    PName: "PortIndex",
    PropertyLabel: "Port Index",
    DisplayControl: "SpinControl",
    InputMask: "{0|999|1}",
    SortOrder: 3,
  },
  {
    PName: "Gender",
    PropertyLabel: "Gender",
    DisplayControl: "ComboBoxControl",
    SortOrder: 4,
    options: [
      { label: "Male (M)", value: "M" },
      { label: "Female (F)", value: "F" },
      { label: "Both (B)", value: "B" },
    ],
  },
  {
    PName: "PortType",
    PropertyLabel: "Port Type",
    DisplayControl: "ComboBoxControl",
    SortOrder: 5,
    options: [
      { label: "Copper", value: "Copper" },
      { label: "Fiber", value: "Fiber" },
      { label: "Other", value: "Other" },
    ],
  },
  {
    PName: "IsPortFiber",
    PropertyLabel: "Is Fiber",
    DisplayControl: "TrueFalseControl",
    SortOrder: 6,
  },
];

export const urlColumns: IPropertyColumn[] = [
  {
    PName: "URL",
    PropertyLabel: "URL",
    DisplayControl: "EditTextControl",
    RequiredToAddRecord: true,
    RequiredToUpdateRecord: true,
    NullNotAllowed: true,
    SortOrder: 1,
  },
];

export const eqidRelationColumns: IPropertyColumn[] = [
  {
    PName: "EQIDRelation",
    PropertyLabel: "EQIDRelation",
    DisplayControl: "EditTextControl",
    RequiredToAddRecord: true,
    RequiredToUpdateRecord: true,
    NullNotAllowed: true,
    SortOrder: 1,
  },
];

export interface IEQIDMenuTableConfig {
  tableName: string;
  tableLabel: string;
  fieldKey: "PowerPorts" | "NetworkPorts" | "Urls" | "EQIDRelation";
  properties: IPropertyColumn[];
  headerTitle: string;
}


export function getEQIDMenuConfig(menuKey: string): IEQIDMenuTableConfig {
  const normalizedKey = (menuKey || "").toLowerCase().replace(/[\s()_-]+/g, "");

  switch (true) {
    case normalizedKey === "url" || normalizedKey === "urls":
      return {
        tableName: "Urls",
        tableLabel: "URL",
        fieldKey: "Urls",
        properties: urlColumns,
        headerTitle: "Hardware URLs",
      };

    case normalizedKey === "eqidrelation" || normalizedKey === "eqidrelations" || normalizedKey.includes("relation"):
      return {
        tableName: "EQIDRelation",
        tableLabel: "EQIDRelation",
        fieldKey: "EQIDRelation",
        properties: eqidRelationColumns,
        headerTitle: "EQID Relations",
      };

    case normalizedKey.includes("power") || normalizedKey === "powerports":
      return {
        tableName: "PowerPorts",
        tableLabel: "Power Ports",
        fieldKey: "PowerPorts",
        properties: powerPortsColumns,
        headerTitle: "Hardware Power Ports (Optional)",
      };

    case normalizedKey.includes("network") || normalizedKey === "networkports":
    default:
      return {
        tableName: "NetworkPorts",
        tableLabel: "Network Ports",
        fieldKey: "NetworkPorts",
        properties: networkPortsColumns,
        headerTitle: "Hardware Network Ports (Optional)",
      };
  }
}
