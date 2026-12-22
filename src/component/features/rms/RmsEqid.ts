
    interface IBasicJson 
    {
        "Manufacturer": string,
        "MfgProdLine": string,
        "MfgEQType": string,
        "MfgProdNo": string,
        "MfgDesc": string
    }

    interface IDimensionsJson 
    {
        "DimUnits": string,
        "Ht": number,
        "Wd": number,
        "Dp": number,
        "isEstimatedDimension": number

        "RU": number,
        "Scale": number,
    }

    interface IWeightJson 
    {
        "WtUnits": string,
        "Wt": number,
        "isEstimatedWt": number
    }

    interface IPowerJson 
    {
      "PowerUnits": string,
      "PowerMin": number,
      "PowerMax": number,
      "PowerAvg": number,
      "isEstimatedPower": number,
      "VoltUnits": string,
      "VoltMin": number,
      "VoltMax": number,
      "AmpUnits": string,
      "AmpMin": number,

      "PowerLoadCapacity": number,
      "isEstimatedPowerLoad": number
    }

    interface IThermalJson 
    {
        "HeatUnits": string,
        "HeatMin": number,
        "HeatMax": number,
        "HeatAvg": number,
        "isEstimatedHeat": number
    }

    interface IRackJson 
    {
        "RackType": string,
        "TotalRU": number,
        "InsideWidth": number,
        "Color": string,
        "DimA": number,
        "DimB": number,
        "DimC": number,
        "DimD": number,
        "DimE": number,
        "DimF": number,
        "DimFService": number,
        "DimG": number,
        "DimH": number,
        "DimI": number,
        "DimJ": number,
        "DimR": number,
        "DimRService": number,
        "RackLoadUnits": string,
        "LoadCapacity": number,
        "isEstimatedRack": number,
        "FirstRU": number,
        "RUSpacing": number,
        "RU": number,
        "CableCapacity": string
    } 
    
    interface IProgressJson 
    {
        "ApprovedStatus": string,
        "ApprovedBy": string,
        "ApprovedDate": string,
        "DataReady": number,
        "DataApprovedBy": string,
        "DataApprovedDate": string,
        "ShapeReady": number,
        "ShapeApprovedBy": string,
        "ShapeApprovedDate": string,
        "isReleased": number,
        "ReleasedDate": string,
        "Archived": number,
        "Source": string,
        "DeviceAttribute": string,
        "isIntel": number,
        "isFacility": number,
        "isIT": number,
        "PrivateDevice": number,
        "LoginOwner": string
    }

export interface IRmsEqid 
{
  "Readonly": false,
  "EQID": "3COM964",
  "BasicJson": IBasicJson,
  "DimensionsJson": IDimensionsJson,
  "WeightJson": IWeightJson,
  "PowerJson": IPowerJson,
  "ThermalJson": IThermalJson,
  "RackJson": IRackJson,
  "ProgressJson": IProgressJson
}
